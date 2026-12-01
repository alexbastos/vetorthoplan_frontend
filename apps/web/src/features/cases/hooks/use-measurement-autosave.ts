"use client"

import { onlineManager, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"

import type { ImagePlan } from "../schemas/image-plan.schema"
import { isCalibrationSaveLocked, type ImagePlanSaveState, type PlanIdentity } from "../lib/calibration-save-state"
import { waitForImagePlanSave } from "../lib/image-plan-saving"
import { casesQueryKeys as keys } from "./cases-query-keys"

type AutosaveEditor = { id?: string; kind: string; autosave?: { sequence: number; dueAt: number; paused?: boolean } }
type AutosaveState<Editor extends AutosaveEditor> = {
  identity: PlanIdentity; editor: Editor | null; canSave: boolean; receipt: ImagePlanSaveState
  command: () => { kind: string } | null; scheduleAutosave: (delay: number) => Editor | null
  pauseAutosave: (sequence?: number, id?: string) => void
}

/** Shared lifecycle for measurements and the singleton anatomical set; one writer per image. */
function useMeasurementAutosave<Editor extends AutosaveEditor>(family: "distance" | "angle" | "circle" | "landmarks", state: AutosaveState<Editor>,
  submit: () => Promise<ImagePlanSaveState | null | undefined>, hasChanges: (editor: Editor, plan?: ImagePlan) => boolean) {
  const client = useQueryClient(), scope = state.identity
  const draftKey = useMemo(() => family === "distance" ? keys.imageDistanceDraft(scope.caseId, scope.imageId)
    : family === "angle" ? keys.imageAngleDraft(scope.caseId, scope.imageId)
      : family === "circle" ? keys.imageCircleDraft(scope.caseId, scope.imageId)
        : keys.imageLandmarksDraft(scope.caseId, scope.imageId), [family, scope.caseId, scope.imageId])
  const subscribeOnline = useCallback((notify: () => void) => onlineManager.subscribe(notify), [])
  const online = useSyncExternalStore(subscribeOnline, () => onlineManager.isOnline(), () => true)
  const [pointerActive, setPointerActiveState] = useState(false)
  const pointerHeld = useRef(false), viewportInside = useRef(false)
  const mounted = useRef(false)
  const latest = useRef({ client, state, submit })
  latest.current = { client, state, submit }
  const confirmedCallback = useRef<{ scope: object; id?: string; sequence: number; notify: (revision: number) => void } | null>(null)
  const [flush, setFlush] = useState<{ scope: object; dueAt: number } | null>(null)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const setPointerActive = useCallback((active: boolean) => { pointerHeld.current = active; setPointerActiveState(active) }, [])
  const requestFlush = useCallback((immediate = false) => {
    setFlush({ scope: latest.current.state.identity, dueAt: Date.now() + (immediate ? 0 : 500) })
  }, [])
  const setViewportActivity = useCallback((inside: boolean) => {
    viewportInside.current = inside
    if (inside) setFlush(null)
    else requestFlush()
  }, [requestFlush])
  useEffect(() => {
    pointerHeld.current = false; viewportInside.current = false
    setPointerActiveState(false)
    setFlush({ scope, dueAt: Date.now() + 500 })
    return () => { confirmedCallback.current = null; pointerHeld.current = false }
  }, [scope])
  useEffect(() => {
    const onBlur = () => requestFlush(true)
    const onVisibility = () => { if (document.visibilityState === "hidden") requestFlush(true) }
    window.addEventListener("blur", onBlur)
    window.addEventListener("beforeunload", onBlur)
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      window.removeEventListener("blur", onBlur)
      window.removeEventListener("beforeunload", onBlur)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [requestFlush])
  const cancelAutosave = useCallback(() => {
    confirmedCallback.current = null; setFlush(null)
    latest.current.state.pauseAutosave()
  }, [])

  function queueAutosave(onConfirmed?: (revision: number) => void) {
    const editor = state.scheduleAutosave(0)
    if (!editor?.autosave) return
    confirmedCallback.current = onConfirmed ? { scope, id: editor.id, sequence: editor.autosave.sequence, notify: onConfirmed } : null
    if (onConfirmed) requestFlush(true)
    else if (!viewportInside.current) requestFlush()
  }

  async function flushBeforeNavigation(): Promise<boolean> {
    while (mounted.current && latest.current.state.identity === scope && !pointerHeld.current && onlineManager.isOnline()) {
      const previous = await waitForImagePlanSave(client, scope)
      if (previous && previous.phase !== "saved") return false
      await new Promise<void>(resolve => window.setTimeout(resolve, 0))
      if (!mounted.current || latest.current.state.identity !== scope || pointerHeld.current) return false
      const pending = client.getQueryData<Editor | null>(draftKey)
      const planKey = keys.imagePlan(scope.caseId, scope.imageId)
      const plan = client.getQueryData<ImagePlan>(planKey)
      if (!pending || !hasChanges(pending, plan)) return !isCalibrationSaveLocked(client, scope.caseId, scope.imageId)
      if (client.getQueryState(planKey)?.fetchStatus === "fetching") {
        await client.refetchQueries({ queryKey: planKey, exact: true }, { cancelRefetch: false })
        continue
      }
      const current = latest.current
      if (!pending.autosave || pending.autosave.paused || !current.state.canSave) return false
      const result = await current.submit()
      if (result?.phase !== "saved") return false
    }
    return false
  }

  const editor = state.editor
  const ready = state.canSave && ["idle", "saved"].includes(state.receipt.phase)
  const inFlight = useRef<object | null>(null)
  const [flightScope, setFlightScope] = useState<object | null>(null)
  useEffect(() => {
    if (flush?.scope !== scope || !online || !editor?.autosave || editor.autosave.paused || !ready || pointerActive || inFlight.current === scope) return
    const sequence = editor.autosave.sequence
    const timer = window.setTimeout(() => {
      const current = latest.current, live = client.getQueryData<Editor | null>(draftKey)
      if (!mounted.current || !onlineManager.isOnline() || current.state.identity !== scope || pointerHeld.current || inFlight.current === scope
        || !current.state.canSave || !["idle", "saved"].includes(current.state.receipt.phase)
        || !live || live.id !== editor.id || live.autosave?.sequence !== sequence || live.autosave.paused) return
      const command = current.state.command()
      if (!command || command.kind.endsWith("-delete") || command.kind.endsWith("-clear")) return
      inFlight.current = scope; setFlightScope(scope)
      void current.submit().then(result => {
        if (!mounted.current || latest.current.state.identity !== scope) return
        if (result?.phase !== "saved") { latest.current.state.pauseAutosave(undefined, editor.id); return }
        const continuation = confirmedCallback.current
        if (continuation?.scope === scope && continuation.id === editor.id && continuation.sequence === sequence
          && client.getQueryData<Editor | null>(draftKey)?.autosave?.sequence === sequence && result.currentRevision !== undefined) {
          confirmedCallback.current = null; continuation.notify(result.currentRevision)
        }
      }).finally(() => {
        if (inFlight.current === scope) inFlight.current = null
        if (mounted.current && latest.current.state.identity === scope) setFlightScope(value => value === scope ? null : value)
      })
    }, Math.max(0, flush.dueAt - Date.now()))
    return () => window.clearTimeout(timer)
  }, [editor, scope, pointerActive, ready, flightScope, online, flush, client, draftKey])

  return { queueAutosave, setPointerActive, setViewportActivity, cancelAutosave, flushBeforeNavigation, pointerActive }
}

export { useMeasurementAutosave }
