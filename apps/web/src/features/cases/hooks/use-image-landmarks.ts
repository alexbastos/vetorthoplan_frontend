"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react"

import { calibrationGeometryIssue } from "../lib/calibration-editor"
import { IDLE_CALIBRATION_SAVE, isCalibrationSaveLocked, isPlanImageDeleted, type ImagePlanSaveState } from "../lib/calibration-save-state"
import { acknowledgeLandmarksAutosave, canContinueLandmarksAutosave } from "../lib/landmarks-autosave"
import { isCaseDeletionLocked } from "../lib/case-deletion"
import { IDLE_DELETION, type ImageDeletionState } from "../lib/image-deletion"
import { closeOtherCleanMeasurementEditor, hasOtherImagePlanDraft } from "../lib/image-plan-draft"
import { imagePlanQueryOptions } from "../lib/image-plan-query-options"
import { discardPlanEditSave, isImagePlanSaveInFlight, requestPlanEditSave, subscribeImagePlanSave } from "../lib/image-plan-saving"
import { changeLandmarksGeometry, landmarksGeometryFromEditor, changeLandmarksPoint, LANDMARK_POINT_NAMES, landmarksCommandFromEditor,
  landmarksEditorFromCommand, landmarksEditorFromPlan, landmarksEditorHasChanges, landmarksEditorMatchesCommand, placeLandmarksPoint, selectLandmarksPoint,
  type LandmarksEditor, type LandmarksPointName } from "../lib/landmarks-editor"
import { isLandmarksCommand, type SaveLandmarksInput } from "../schemas/image-plan-command.schema"
import { landmarksMatches, type ImagePlan, type TploLandmarksInput } from "../schemas/image-plan.schema"
import type { CaseImage } from "../types/case-image"
import type { ImagePoint } from "../types/case-workspace"
import { landmarksInNormalized, landmarksInPixels, type LandmarksGeometry } from "../lib/landmarks-geometry"
import { landmarksFromKeyboard, type LandmarksAdjustmentTarget } from "../lib/landmarks-interaction"
import { casesQueryKeys as keys } from "./cases-query-keys"
import { useOtherImagePlanDraft } from "./use-image-plan-drafts"
import { useLandmarksSaveRecovery } from "./use-landmarks-save-recovery"
import { useWorkspaceDraft, useWorkspaceSnapshot } from "./use-workspace-draft"

type LandmarksClearCommand = Extract<SaveLandmarksInput, { kind: "landmarks-clear" }>

function geometryContextOf(image: CaseImage): string {
  return JSON.stringify([image.widthPx, image.heightPx, image.kind, image.pixelSpacingMm, image.imagerPixelSpacingMm])
}

function useImageLandmarks(image: CaseImage, ready: boolean, caseLocked: boolean, options: {
  active: boolean; toolActive: boolean; calibrationEditing: boolean
}) {
  const client = useQueryClient()
  const identity = { caseId: image.caseId, imageId: image.id }
  const draftKey = keys.imageLandmarksDraft(image.caseId, image.id), planKey = keys.imagePlan(image.caseId, image.id)
  const draft = useWorkspaceDraft<LandmarksEditor>("image-landmarks-draft", image.caseId, image.id)
  const draftQuery = client.getQueryCache().find({ queryKey: draftKey, exact: true })
  const available = ready && image.status === "READY" && !caseLocked && !options.calibrationEditing
  const geometryContext = geometryContextOf(image)
  const scope = useRef({ client, ...identity, draftQuery, available, active: options.active, toolActive: options.toolActive, geometryContext, generation: 0 })
  if (scope.current.client !== client || scope.current.caseId !== image.caseId || scope.current.imageId !== image.id
    || scope.current.draftQuery !== draftQuery || scope.current.available !== available || scope.current.active !== options.active
    || scope.current.toolActive !== options.toolActive || scope.current.geometryContext !== geometryContext) {
    scope.current = { client, ...identity, draftQuery, available, active: options.active, toolActive: options.toolActive, geometryContext,
      generation: scope.current.generation + 1 }
  }
  const context = scope.current, generation = context.generation
  const mounted = useRef(false), submitting = useRef<object | null>(null)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const captured = useLandmarksSaveRecovery(image, caseLocked)
  const deletion = useQuery<ImageDeletionState>({ queryKey: keys.imageDeletion(image.caseId, image.id), queryFn: async () => IDLE_DELETION,
    enabled: false, initialData: IDLE_DELETION, gcTime: Infinity }).data
  const deleting = caseLocked || ["deleting", "checking", "uncertain", "deleted"].includes(deletion.phase)
  const planQuery = useQuery(imagePlanQueryOptions(client, identity, { enabled: options.active && image.status === "READY" && !deleting }))
  const subscribeWriter = useCallback((notify: () => void) => subscribeImagePlanSave(client,
    { caseId: image.caseId, imageId: image.id }, notify), [client, image.caseId, image.id])
  const writerPending = useSyncExternalStore(subscribeWriter, () => isImagePlanSaveInFlight(client, identity), () => false)
  const plan = useWorkspaceSnapshot<ImagePlan>("image-plan", image.caseId, image.id) ?? undefined
  const planReceipt = useWorkspaceSnapshot<ImagePlanSaveState>("image-plan-save", image.caseId, image.id) ?? IDLE_CALIBRATION_SAVE
  const receipt = isLandmarksCommand(planReceipt.edit) ? planReceipt : IDLE_CALIBRATION_SAVE
  const automatic = useRef<{ owner: object; command: SaveLandmarksInput } | null>(null)
  const otherIntent = useOtherImagePlanDraft(image.caseId, image.id, "landmarks")
  const localEditor = draft ?? (captured.active && captured.command ? landmarksEditorFromCommand(captured.command) : null)
  const activeAutomatic = automatic.current?.owner === context ? automatic.current.command
    : writerPending && ["saving", "saved"].includes(planReceipt.phase) && isLandmarksCommand(planReceipt.edit) ? planReceipt.edit : undefined
  const continuing = canContinueLandmarksAutosave(localEditor, activeAutomatic, plan, planReceipt)
  const editor = continuing && localEditor && activeAutomatic && plan && plan.revision !== localEditor.baseRevision
    ? acknowledgeLandmarksAutosave(localEditor, activeAutomatic, plan) : localEditor
  const issue = calibrationGeometryIssue(image)
  const save = useMutation({ mutationFn: ({ input, owner }: { input: SaveLandmarksInput; owner: typeof context }) =>
    requestPlanEditSave(owner.client, owner, input), retry: false, networkMode: "always" })
  const mutationPending = save.isPending && save.variables?.owner === context
  const locked = mutationPending || writerPending || captured.pending || isCalibrationSaveLocked(client, image.caseId, image.id)
  const hasChanges = Boolean(editor && landmarksEditorHasChanges(editor, plan))
  const needsRebase = Boolean(editor && plan && editor.baseRevision !== plan.revision)
  const canAccess = options.active && available && !deleting && !locked && !otherIntent
    && Boolean(plan && plan.imageId.toLowerCase() === image.id.toLowerCase()) && !planQuery.isFetching && !planQuery.isError
  const canOpen = canAccess && !issue && captured.receipt.phase !== "conflict"
  const canSelect = canAccess && !captured.active
  const canClear = canSelect && options.toolActive && !needsRebase && Boolean(plan?.document.tplo_landmarks)
    && editor?.kind !== "landmarks-clear"
  const canAdjust = options.active && available && options.toolActive && !deleting && !otherIntent && !issue && !needsRebase
    && Boolean(plan && plan.imageId.toLowerCase() === image.id.toLowerCase()) && !planQuery.isError
    && (!locked || continuing) && receipt.phase !== "conflict" && editor?.kind !== "landmarks-clear"
  const canEdit = canAdjust && (!planQuery.isFetching || Boolean(editor?.kind === "landmarks-set" && editor.autosave && !editor.autosave.paused))
  const input = editor && landmarksCommandFromEditor(editor)
  const geometry = editor ? landmarksGeometryFromEditor(editor) : null
  const canSave = canAccess && options.toolActive && !needsRebase && captured.receipt.phase !== "conflict" && hasChanges
    && Boolean(input && (input.kind === "landmarks-clear" || !issue))
  const canRetryRead = options.active && available && !deleting && !locked && !otherIntent && !planQuery.isFetching

  function live() {
    return mounted.current && !caseLocked && scope.current.generation === generation && scope.current.client === client
      && scope.current.caseId === image.caseId && scope.current.imageId === image.id
      && Boolean(draftQuery && scope.current.draftQuery === draftQuery && client.getQueryCache().find({ queryKey: draftKey, exact: true }) === draftQuery)
      && !isPlanImageDeleted(client, identity) && !isCaseDeletionLocked(client, image.caseId)
      && !["deleting", "checking", "uncertain", "deleted"].includes(client.getQueryData<ImageDeletionState>(keys.imageDeletion(image.caseId, image.id))?.phase ?? "idle")
  }
  function currentEditor(): LandmarksEditor | null {
    const stored = client.getQueryData<LandmarksEditor | null>(draftKey)
    if (stored) {
      const receipt = client.getQueryData<ImagePlanSaveState>(keys.imagePlanSave(image.caseId, image.id)) ?? IDLE_CALIBRATION_SAVE
      const command = automatic.current?.owner === context ? automatic.current.command : isLandmarksCommand(receipt.edit) ? receipt.edit : undefined
      const current = client.getQueryData<ImagePlan>(planKey)
      return command && current && stored.baseRevision !== current.revision && canContinueLandmarksAutosave(stored, command, current, receipt)
        ? acknowledgeLandmarksAutosave(stored, command, current) : stored
    }
    const receipt = client.getQueryData<ImagePlanSaveState>(keys.imagePlanSave(image.caseId, image.id))
    return receipt && isLandmarksCommand(receipt.edit) && receipt.phase !== "idle" && receipt.phase !== "saved"
      ? landmarksEditorFromCommand(receipt.edit) : null
  }
  function editableNow(requireGeometry = true, localAdjustment = false): ImagePlan | null {
    const current = client.getQueryData<ImagePlan>(planKey)
    const receipt = client.getQueryData<ImagePlanSaveState>(keys.imagePlanSave(image.caseId, image.id))
    const cachedImage = client.getQueryData<CaseImage[]>(keys.images(image.caseId))?.find(item => item.id === image.id)
    const input = automatic.current?.owner === context ? automatic.current.command
      : isImagePlanSaveInFlight(client, identity) && receipt && ["saving", "saved"].includes(receipt.phase) && isLandmarksCommand(receipt.edit) ? receipt.edit : undefined
    const ownAdjustment = localAdjustment && canContinueLandmarksAutosave(currentEditor(), input, current, receipt ?? IDLE_CALIBRATION_SAVE)
    const active = currentEditor()
    return live() && (localAdjustment ? canEdit : canAccess) && (submitting.current !== context || ownAdjustment) && current
      && (current.revision === plan?.revision || ownAdjustment)
      && current.imageId.toLowerCase() === image.id.toLowerCase()
      && (!requireGeometry || !issue && (!cachedImage || !calibrationGeometryIssue(cachedImage) && geometryContextOf(cachedImage) === geometryContext))
      && (!cachedImage || cachedImage.status === "READY")
      && (!isImagePlanSaveInFlight(client, identity) || ownAdjustment) && (!isCalibrationSaveLocked(client, image.caseId, image.id) || ownAdjustment)
      && !hasOtherImagePlanDraft(client, image.caseId, image.id, "landmarks")
      && receipt?.phase !== "conflict"
      && (client.getQueryState(planKey)?.fetchStatus !== "fetching" || localAdjustment && active?.kind === "landmarks-set" && active.autosave && !active.autosave.paused)
      && client.getQueryState(planKey)?.status !== "error" ? current : null
  }

  // Reopening resumes the one local intent or edits the saved set. Entry alone
  // never writes, rebases a stale draft, or derives points from calibration.
  function open({ newOnly = false }: { newOnly?: boolean } = {}): boolean {
    const current = editableNow()
    if (!current) return false
    const active = currentEditor()
    if (newOnly && (active || current.document.tplo_landmarks)) return false
    if (!closeOtherCleanMeasurementEditor(client, image.caseId, image.id, "landmarks")) return false
    if (active) return true
    scope.current = { ...scope.current, generation: scope.current.generation + 1 }
    client.setQueryData(draftKey, { ...landmarksEditorFromPlan(current), sessionId: crypto.randomUUID(), localSequence: 0 })
    return true
  }
  function selectSaved(): boolean {
    const current = editableNow(false)
    return Boolean(canSelect && current?.document.tplo_landmarks
      && closeOtherCleanMeasurementEditor(client, image.caseId, image.id, "landmarks"))
  }
  function confirmClear(baseRevision: number, expectedEditor: LandmarksEditor | null, expectedLandmarks: TploLandmarksInput): LandmarksClearCommand | null {
    const current = editableNow(false), active = currentEditor()
    if (!canClear || !options.toolActive || !current || current.revision !== baseRevision
      || JSON.stringify(active) !== JSON.stringify(expectedEditor)
      || active && (active.kind !== "landmarks-set" || active.baseRevision !== baseRevision)
      || !landmarksMatches(current.document.tplo_landmarks, expectedLandmarks)) return null
    const receipt = client.getQueryData<ImagePlanSaveState>(keys.imagePlanSave(image.caseId, image.id))
    if (receipt && receipt.phase !== "idle" && receipt.phase !== "saved"
      || !closeOtherCleanMeasurementEditor(client, image.caseId, image.id, "landmarks")) return null
    const command: LandmarksClearCommand = { kind: "landmarks-clear", baseRevision }
    // This synchronous transition is submitted using the exact confirmed token.
    // Ordinary edit submission still requires its rendered editor snapshot.
    client.setQueryData<LandmarksEditor>(draftKey, { ...command })
    return command
  }
  function update(change: (current: LandmarksEditor) => LandmarksEditor | null, selection = false, strictSnapshot = false): boolean {
    const current = editableNow(true, true), active = currentEditor()
    if (!canEdit || !options.toolActive || !current || !active || active.kind !== "landmarks-set" || active.baseRevision !== current.revision
      || editor?.kind !== "landmarks-set" || active.sessionId !== editor.sessionId
      || (selection || strictSnapshot) && JSON.stringify(active) !== JSON.stringify(editor)) return false
    const next = change(active)
    if (!next) return false
    // Selection changes invalidate old callbacks; geometry commits keep the session
    // stable so acknowledgements never interrupt an in-progress local adjustment.
    if (selection) scope.current = { ...scope.current, generation: scope.current.generation + 1 }
    client.setQueryData(draftKey, next.kind === "landmarks-set" ? { ...next, localSequence: (active.localSequence ?? 0) + 1 } : next)
    return true
  }
  function selectPoint(point: LandmarksPointName): boolean {
    return update(active => selectLandmarksPoint(active, point), true)
  }
  function placePoint(point: ImagePoint, expectedPoint: LandmarksPointName): boolean {
    return update(active => placeLandmarksPoint(active, expectedPoint, point), false, true)
  }
  function changePoint(name: LandmarksPointName, point: ImagePoint): boolean {
    return update(active => changeLandmarksPoint(active, name, point))
  }
  function changeGeometry(value: LandmarksGeometry): boolean {
    return update(active => changeLandmarksGeometry(active, value))
  }
  function nudge(target: LandmarksAdjustmentTarget, event: { key: string; shiftKey: boolean; altKey: boolean }, mirrored: boolean): boolean {
    return update(active => {
      const geometry = landmarksGeometryFromEditor(active)
      if (!geometry || !image.widthPx || !image.heightPx) return null
      const dimensions = { widthPx: image.widthPx, heightPx: image.heightPx }
      const next = landmarksFromKeyboard(landmarksInPixels(geometry, dimensions), target, event, dimensions, mirrored)
      return next ? changeLandmarksGeometry(active, landmarksInNormalized(next, dimensions, geometry)) : null
    })
  }
  function command(expectedDeletion?: LandmarksClearCommand): SaveLandmarksInput | null {
    const active = currentEditor(), current = editableNow(active?.kind !== "landmarks-clear")
    if (!options.toolActive || !current || !active || (expectedDeletion ? expectedDeletion.kind !== "landmarks-clear"
      || !landmarksEditorMatchesCommand(active, expectedDeletion) : JSON.stringify(active) !== JSON.stringify(editor))
      || active.baseRevision !== current.revision || !landmarksEditorHasChanges(active, current)) return null
    return landmarksCommandFromEditor(active)
  }
  function closeCleanEditor(): boolean {
    if (!live()) return false
    const active = currentEditor(), current = client.getQueryData<ImagePlan>(planKey)
    if (!active) return true
    const receipt = client.getQueryData<ImagePlanSaveState>(keys.imagePlanSave(image.caseId, image.id))
    if (receipt && isLandmarksCommand(receipt.edit) && receipt.phase !== "idle" && receipt.phase !== "saved"
      || submitting.current === context || isImagePlanSaveInFlight(client, identity) || isCalibrationSaveLocked(client, image.caseId, image.id)
      || landmarksEditorHasChanges(active, current)) return false
    scope.current = { ...scope.current, generation: scope.current.generation + 1 }
    client.setQueryData(draftKey, null)
    return true
  }
  function discard(): boolean {
    if (!live() || submitting.current === context || isImagePlanSaveInFlight(client, identity) || isCalibrationSaveLocked(client, image.caseId, image.id)) return false
    const active = currentEditor()
    if (JSON.stringify(active) !== JSON.stringify(editor)) return false
    const receipt = client.getQueryData<ImagePlanSaveState>(keys.imagePlanSave(image.caseId, image.id))
    const own = receipt && isLandmarksCommand(receipt.edit) && receipt.phase !== "idle" && receipt.phase !== "saved" ? receipt.edit : null
    if (own && (!captured.active || !captured.command
      || !landmarksEditorMatchesCommand(landmarksEditorFromCommand(captured.command), own)
      || !discardPlanEditSave(client, identity, own))) return false
    if (active) {
      scope.current = { ...scope.current, generation: scope.current.generation + 1 }
      client.setQueryData(draftKey, null)
    }
    return true
  }
  async function submit(expectedDeletion?: LandmarksClearCommand, background = false): Promise<ImagePlanSaveState | null> {
    if (!live() || submitting.current === context) return null
    const value = command(expectedDeletion)
    if (!value) return null
    submitting.current = context
    if (background) automatic.current = { owner: context, command: value }
    try {
      const result = await save.mutateAsync({ input: value, owner: context })
      return live() ? result : { phase: "error", code: "CLINICAL_CONTEXT_CHANGED" }
    } finally { if (automatic.current?.owner === context) automatic.current = null; if (submitting.current === context) submitting.current = null }
  }
  async function checkSave() {
    if (!live()) return
    const result = await captured.check()
    return live() ? result : { phase: "error" as const, code: "CLINICAL_CONTEXT_CHANGED" }
  }
  function refreshRead() {
    if (!live() || !canRetryRead || submitting.current === context || isCalibrationSaveLocked(client, image.caseId, image.id)
      || isImagePlanSaveInFlight(client, identity) || hasOtherImagePlanDraft(client, image.caseId, image.id, "landmarks")
      || client.getQueryState(planKey)?.fetchStatus === "fetching") return
    return planQuery.refetch()
  }

  function scheduleAutosave(delay: number): LandmarksEditor | null {
    if (!editableNow(true, true)) return null
    const active = currentEditor()
    if (active?.kind !== "landmarks-set" || !landmarksGeometryFromEditor(active) || !landmarksCommandFromEditor(active)) return null
    const receipt = client.getQueryData<ImagePlanSaveState>(keys.imagePlanSave(image.caseId, image.id)) ?? IDLE_CALIBRATION_SAVE
    const next: LandmarksEditor = { ...active, autosave: { sequence: (active.autosave?.sequence ?? 0) + 1, dueAt: Date.now() + delay,
      paused: active.baseRevision !== client.getQueryData<ImagePlan>(planKey)?.revision || !["idle", "saved", "saving"].includes(receipt.phase) } }
    client.setQueryData(draftKey, next)
    return next
  }
  function pauseAutosave(expectedSequence?: number) {
    if (!live()) return
    const active = client.getQueryData<LandmarksEditor | null>(draftKey)
    if (active?.kind === "landmarks-set" && active.autosave && (expectedSequence === undefined || active.autosave.sequence === expectedSequence)) {
      client.setQueryData(draftKey, { ...active, autosave: { ...active.autosave, paused: true } })
    }
  }

  return { identity: context, planQuery, plan, editor, geometry, contextGeneration: generation, activePoint: editor?.kind === "landmarks-set" ? editor.activePoint : null,
    placement: editor?.kind === "landmarks-set" ? editor.landmarks : null,
    placedPoints: editor?.kind === "landmarks-set" ? LANDMARK_POINT_NAMES.filter(point => Boolean(editor.landmarks[point])) : [],
    complete: Boolean(input && input.kind === "landmarks-set"), receipt, recovery: { ...captured, receipt, active: captured.active && !continuing, check: checkSave, discard },
    hasChanges, needsRebase, canOpen, canSelect, canClear, canEdit, canAdjust, canSave, canRetryRead, locked, deleting, otherIntent, issue,
    open, selectSaved, confirmClear, selectPoint, placePoint, changePoint, changeGeometry, nudge, command, closeCleanEditor, discard,
    scheduleAutosave, pauseAutosave, save: { ...save, isPending: mutationPending }, submit, refreshRead }
}

export { useImageLandmarks }
export type ImageLandmarksState = ReturnType<typeof useImageLandmarks>
export type { LandmarksClearCommand }
