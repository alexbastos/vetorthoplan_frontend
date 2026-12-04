"use client"

import type { QueryClient } from "@tanstack/react-query"

import { casesQueryKeys as keys } from "../hooks/cases-query-keys"
import type { ImagePlan } from "../schemas/image-plan.schema"
import { applyPlanCommand, planCommandMatches, SaveRadiographicQualitySchema, type PlanSaveCommand } from "../schemas/image-plan-command.schema"
import { historyInputs, historyChanges, type HistoryRestoreInput } from "../schemas/image-plan-history.schema"
import { distanceCommandFromEditor, distanceEditorFromCommand, type DistanceEditor } from "./distance-editor"
import { angleCommandFromEditor, angleEditorFromCommand, type AngleEditor } from "./angle-editor"
import { circleCommandFromEditor, circleEditorFromCommand, type CircleEditor } from "./circle-editor"
import { landmarksCommandFromEditor, type LandmarksEditor } from "./landmarks-editor"
import { tploEditorFromPlan, DEFAULT_TPLO_EDITOR_UI } from "./tplo-editor"
import { tploCommandFromDraft, type TploDraft } from "./tplo-draft"
import { workspacePlan } from "./workspace-plan-draft"
import { workspacePlanSaving } from "./workspace-plan-saving"
import { imagePlanSaveOwner, isPlanImageDeleted, type PlanIdentity, type ImagePlanSaveState } from "./calibration-save-state"
import { isImageDeletionBlocking } from "./image-deletion"
import { requestPlanEditSave, checkImagePlanSave, discardPlanEditSave, isImagePlanSaveInFlight, subscribeImagePlanSave } from "./image-plan-saving"
import { ViewerHistory, historyValue, type HistoryDirection } from "./viewer-history"
import type { CameraPoint } from "./viewer-camera"
import { DEFAULT_IMAGE_DISPLAY } from "../hooks/use-image-display-settings"
import { qualityHasChanges, type ImageQualityDraft } from "./image-quality-draft"

type CameraHistoryPose = { center: CameraPoint; scale: number; rotation: number; mirrored: boolean }
/** A calibration in progress is not a plan state: only its applied scale can be undone. */
type Family = "distance" | "angle" | "circle" | "landmarks" | "tplo" | "quality"
type PartialDrafts = Partial<Record<Family, Record<string, unknown>>>
type ClinicalHistoryState = { inputs: ReturnType<typeof historyInputs>; partial: PartialDrafts }
type HistoryReason = "unavailable" | "pending" | "uncertain" | "error" | "conflict"
type HistoryState = Readonly<{ canUndo: boolean; canRedo: boolean; busy: boolean; reason: HistoryReason | null; canCheck: boolean; canRetry: boolean; canDiscard: boolean }>
type PendingRestore = { direction: HistoryDirection; target: ClinicalHistoryState; command: HistoryRestoreInput; backup: PartialDrafts }
const families: Family[] = ["distance", "angle", "circle", "landmarks", "tplo", "quality"]
const registries = new WeakMap<QueryClient, Map<string, WorkspaceHistory>>()
const emptyState: HistoryState = { canUndo: false, canRedo: false, busy: false, reason: null, canCheck: false, canRetry: false, canDiscard: false }
const localDraft = (draft: Record<string, unknown>) => Object.fromEntries(Object.entries(draft)
  .filter(([key]) => !["baseRevision", "autosave", "sessionId", "localSequence"].includes(key)))

class WorkspaceHistory {
  private ledger = new ViewerHistory()
  private state: HistoryState = emptyState
  private listeners = new Set<() => void>()
  private unsubscribe: () => void
  private queued = false
  private disposed = false
  private replaying = false
  private interactionActive = false
  private recordingHolds = 0
  private pending: PendingRestore | null = null
  private deferred: { channel: "camera" | "display"; value: unknown }[] = []
  private generation = 0
  private enabled = false
  private compatible = true
  private camera: { apply: (pose: CameraHistoryPose) => boolean } | null = null
  private lastPlan: ReturnType<typeof historyInputs> | null = null
  private lastRevision: number | null = null
  private lastWorkingRevision: number | null = null

  constructor(private client: QueryClient, readonly identity: PlanIdentity, readonly matrix: string) {
    this.ledger.subscribe(() => this.publish())
    const unsubscribeCache = client.getQueryCache().subscribe(event => {
      const key = event.query.queryKey
      if (key[0] !== "cases" || key[2] !== identity.caseId || key[3] !== identity.imageId) return
      if (event.type === "removed" && key[1] === "image-plan") { this.clear(); return }
      this.schedule()
    })
    const unsubscribeSave = subscribeImagePlanSave(client, identity, () => this.schedule())
    this.unsubscribe = () => { unsubscribeCache(); unsubscribeSave() }
    this.captureChange()
  }

  subscribe = (notify: () => void) => { this.listeners.add(notify); return () => { this.listeners.delete(notify) } }
  getSnapshot = () => this.state
  setEnabled(enabled: boolean) { this.enabled = enabled; this.publish() }
  setInteractionActive(active: boolean) {
    if (this.disposed) return
    this.interactionActive = active
    if (!active) this.captureChange()
    else this.publish()
  }
  suspendRecording() {
    this.recordingHolds++
    let active = true
    return () => {
      if (!active) return
      active = false; this.recordingHolds--
      if (!this.disposed) this.captureChange()
    }
  }
  private draftKey(family: Family) { return ["cases", `image-${family}-draft`, this.identity.caseId, this.identity.imageId] as const }
  /** History follows what the user sees: confirmed inputs plus every concluded local change. */
  private plan() { return workspacePlan(this.client, this.identity.caseId, this.identity.imageId) }
  private confirmed() { return this.client.getQueryData<ImagePlan>(keys.imagePlan(this.identity.caseId, this.identity.imageId)) }
  private receipt() { return this.client.getQueryData<ImagePlanSaveState>(keys.imagePlanSave(this.identity.caseId, this.identity.imageId)) }
  /** Quality still writes directly over the confirmed plan. */
  private baseOf(family: Family) { return (family === "quality" ? this.confirmed() : this.plan())?.revision }
  private drafts(): PartialDrafts {
    return Object.fromEntries(families.flatMap(family => {
      const draft = this.client.getQueryData<Record<string, unknown> | null>(this.draftKey(family))
      return draft ? [[family, structuredClone(draft)]] : []
    }))
  }

  private capture(): ClinicalHistoryState | null {
    const plan = this.plan()
    if (!plan) return null
    let document = plan.document
    const partial: PartialDrafts = {}
    for (const [family, raw] of Object.entries(this.drafts()) as [Family, Record<string, unknown>][]) {
      if (String(raw.kind).endsWith("-delete") || raw.kind === "landmarks-clear") continue
      if (family === "quality" && !qualityHasChanges(raw as ImageQualityDraft, plan)) continue
      if ((family === "angle" || family === "circle") && ["start", "center"].includes(String((raw.placement as { step?: string })?.step))) continue
      if (family === "landmarks" && Object.keys(raw.landmarks as object ?? {}).length <= 1) continue
      if (family === "tplo" && raw.kind === "tplo-create" && !raw.center && !raw.edge) continue
      let command: PlanSaveCommand | null = null
      if (family === "distance") command = distanceCommandFromEditor(raw as DistanceEditor)
      else if (family === "angle") command = angleCommandFromEditor(raw as AngleEditor)
      else if (family === "circle") command = circleCommandFromEditor(raw as CircleEditor)
      else if (family === "landmarks") command = landmarksCommandFromEditor(raw as LandmarksEditor)
      else if (family === "tplo") command = tploCommandFromDraft(raw as TploDraft)
      else if (family === "quality") {
        const quality = SaveRadiographicQualitySchema.safeParse({ kind: "radiographic-quality", baseRevision: plan.revision, quality: raw.quality })
        if (quality.success) command = quality.data
      }
      try {
        if (command) document = applyPlanCommand(document, command)
        else partial[family] = localDraft(raw)
      } catch { partial[family] = localDraft(raw) }
    }
    return { inputs: historyInputs(document), partial }
  }

  private schedule() {
    if (this.queued || this.disposed) return
    this.queued = true
    queueMicrotask(() => { this.queued = false; if (!this.disposed) this.captureChange() })
  }

  private captureChange() {
    const plan = this.plan()
    let captured: ClinicalHistoryState | null, nextPlan: ReturnType<typeof historyInputs>
    try {
      captured = this.capture()
      if (!plan || !captured) { this.publish(); return }
      nextPlan = historyInputs(plan.document)
      this.compatible = true
    } catch {
      this.compatible = false; this.lastPlan = null; this.ledger.clear(); this.publish(); return
    }
    const receipt = this.receipt(), command = receipt?.edit ?? receipt?.draft
    const confirmed = this.confirmed()
    // The working plan keeps its revision across local edits and our own saves.
    const own = this.lastWorkingRevision === plan.revision
      || command && confirmed && this.lastRevision === command.baseRevision && confirmed.revision === command.baseRevision + 1
        && ["saving", "checking", "saved"].includes(receipt!.phase) && planCommandMatches(confirmed, command)
    if (!this.replaying && this.lastPlan && historyValue(this.lastPlan) !== historyValue(nextPlan) && !own) this.ledger.clear()
    this.lastPlan = nextPlan
    this.lastRevision = confirmed?.revision ?? null
    this.lastWorkingRevision = plan.revision
    if (!this.replaying && !this.pending && !this.interactionActive && !this.recordingHolds) this.ledger.record("clinical", captured)
    {
      const display = { ...DEFAULT_IMAGE_DISPLAY, ...this.client.getQueryData<Record<string, unknown>>(keys.imageDisplaySettings(this.identity.caseId, this.identity.imageId)) }
      this.recordTransient("display", Object.fromEntries(Object.entries(display).filter(([key]) => key !== "mirrored")))
    }
    this.publish()
  }

  private blocked(): HistoryReason | null {
    if (!this.enabled || !this.compatible || this.disposed || !this.plan() || !this.camera || isPlanImageDeleted(this.client, this.identity)
      || isImageDeletionBlocking(this.client, this.identity.caseId, this.identity.imageId)) return "unavailable"
    const receipt = this.receipt()
    if (this.interactionActive || this.ledger.busy) return "pending"
    // Undoing is a local edit. Only the writes that replace its base have to finish first.
    if (receipt && !["workspace", "viewer"].includes(imagePlanSaveOwner(receipt) ?? "")) {
      if (receipt.phase === "saving" || receipt.phase === "checking") return "pending"
      if (receipt.phase === "uncertain" || receipt.phase === "error" || receipt.phase === "conflict") return receipt.phase
    }
    if (this.client.getQueryState(keys.imagePlan(this.identity.caseId, this.identity.imageId))?.fetchStatus === "fetching") return "pending"
    if ((Object.entries(this.drafts()) as [Family, Record<string, unknown>][]).some(([family, draft]) => draft.baseRevision !== this.baseOf(family))) return "conflict"
    return null
  }

  private publish() {
    const reason = this.blocked(), receipt = this.receipt()
    const recovery = receipt?.edit?.kind === "history-restore" && !isImagePlanSaveInFlight(this.client, this.identity)
    const next: HistoryState = { canUndo: !reason && Boolean(this.ledger.peek("undo")), canRedo: !reason && Boolean(this.ledger.peek("redo")),
      busy: this.ledger.busy || reason === "pending", reason,
      canCheck: Boolean(recovery && ["uncertain", "saving", "checking"].includes(receipt!.phase)), canRetry: Boolean(recovery && receipt?.phase === "error"),
      canDiscard: Boolean(recovery && ["error", "conflict"].includes(receipt!.phase)) }
    if (historyValue(next) === historyValue(this.state)) return
    this.state = Object.freeze(next); this.listeners.forEach(notify => notify())
  }

  attachCamera(apply: (pose: CameraHistoryPose) => boolean) {
    const owner = { apply }; this.camera = owner; this.publish()
    return () => { if (this.camera === owner) { this.camera = null; this.publish() } }
  }

  seedCamera(pose: CameraHistoryPose) {
    const current = this.ledger.snapshot("camera")
    if (current && historyValue(current) !== historyValue(pose)) this.ledger.clear()
    this.ledger.record("camera", pose)
    if (!this.ledger.snapshot("clinical")) this.captureChange()
  }
  private recordTransient(channel: "camera" | "display", value: unknown) {
    if (this.ledger.busy || this.pending) {
      const previous = this.deferred.findLast(entry => entry.channel === channel)?.value ?? this.ledger.snapshot(channel)
      if (historyValue(previous) !== historyValue(value)) this.deferred.push({ channel, value: structuredClone(value) })
    } else this.ledger.record(channel, value)
  }
  private finishReplay() {
    if (!this.pending && !this.ledger.busy) {
      for (const entry of this.deferred.splice(0)) this.ledger.record(entry.channel, entry.value)
    }
    this.captureChange()
  }
  recordCamera(pose: CameraHistoryPose) { this.recordTransient("camera", pose); this.publish() }

  private restoreDrafts(drafts: PartialDrafts, paused: boolean) {
    for (const family of families) {
      const value = drafts[family]
      if (value) this.client.setQueryData(this.draftKey(family), { ...structuredClone(value), baseRevision: paused ? value.baseRevision ?? this.baseOf(family) : this.baseOf(family),
        sessionId: crypto.randomUUID(), localSequence: 1, ...(paused && value.autosave ? { autosave: { ...(value.autosave as object), paused: true } } : {}) })
      else if (this.client.getQueryState(this.draftKey(family))) this.client.setQueryData(this.draftKey(family), null)
    }
  }

  private restoreSelection(changes: HistoryRestoreInput["changes"]) {
    const plan = this.plan()!
    const change = changes.findLast(change => change.target === "object" && change.after)
    if (!change || change.target !== "object") return
    const object = plan.document.objects.find(object => object.id.toLowerCase() === change.id.toLowerCase())
    if (!object || object.visible === false || object.locked) return
    const common = { baseRevision: plan.revision, id: object.id }
    if (object.type === "LINE") this.client.setQueryData(this.draftKey("distance"), distanceEditorFromCommand({
      ...common, kind: "distance-update", start: object.start, end: object.end, selectedQuads: object.selectedQuads }))
    if (object.type === "ANGLE") {
      this.client.setQueryData(keys.imageAngleSelection(this.identity.caseId, this.identity.imageId), object.id)
      this.client.setQueryData(this.draftKey("angle"), angleEditorFromCommand({ ...common, kind: "angle-update", start: object.start, vertex: object.vertex, end: object.end }))
    }
    if (object.type === "CIRCLE") {
      this.client.setQueryData(keys.imageCircleSelection(this.identity.caseId, this.identity.imageId), object.id)
      this.client.setQueryData(this.draftKey("circle"), circleEditorFromCommand({ ...common, kind: "circle-update", center: object.center, edge: object.edge }))
    }
    if (object.type === "TPLO") {
      this.client.setQueryData(keys.imageTploEditorUi(this.identity.caseId, this.identity.imageId), { ...DEFAULT_TPLO_EDITOR_UI, selectedId: object.id })
      this.client.setQueryData(this.draftKey("tplo"), tploEditorFromPlan(plan, object.id))
    }
  }

  private async finish(pending: PendingRestore, checking = false): Promise<boolean> {
    const generation = this.generation
    if (!checking) this.restoreDrafts({}, false)
    const result = await (checking ? checkImagePlanSave(this.client, this.identity, pending.command)
      : requestPlanEditSave(this.client, this.identity, pending.command))
    if (generation !== this.generation || this.disposed) return false
    if (result.phase !== "saved") { this.restoreDrafts(pending.backup, true); return false }
    this.restoreDrafts(pending.target.partial, false)
    if (!Object.keys(pending.target.partial).length) this.restoreSelection(pending.command.changes)
    this.pending = null
    return true
  }

  async run(direction: HistoryDirection) {
    this.captureChange()
    if (this.blocked()) return false
    try { return await this.ledger.step(direction, async (entry, target) => {
      this.replaying = true
      try {
        if (entry.channel === "camera") {
          const pose = target as CameraHistoryPose
          this.client.setQueryData(keys.imageDisplaySettings(this.identity.caseId, this.identity.imageId), (value: object | undefined) => ({ ...DEFAULT_IMAGE_DISPLAY, ...value, mirrored: pose.mirrored }))
          return this.camera?.apply(pose) ?? false
        }
        if (entry.channel === "display") {
          this.client.setQueryData(keys.imageDisplaySettings(this.identity.caseId, this.identity.imageId), (value: { mirrored?: boolean } | undefined) => ({ ...target as object, mirrored: value?.mirrored ?? false }))
          return true
        }
        const value = target as ClinicalHistoryState, changes = historyChanges(historyInputs(this.plan()!.document), value.inputs)
        const backup = this.drafts()
        this.restoreDrafts({}, false)
        if (!changes.length) { this.restoreDrafts(value.partial, false); return true }
        const result = workspacePlanSaving(this.client, this.identity, this.matrix).stage([{ kind: "history-restore", changes }])
        if (result !== "staged" && result !== "unchanged") { this.restoreDrafts(backup, true); return false }
        this.restoreDrafts(value.partial, false)
        if (!Object.keys(value.partial).length) this.restoreSelection(changes)
        return true
      } finally { this.replaying = false }
    }) } finally { this.finishReplay() }
  }

  async recover(checking: boolean) {
    const command = this.receipt()?.edit
    if (command?.kind !== "history-restore" || isImagePlanSaveInFlight(this.client, this.identity)) return false
    const pending = this.pending
    if (!pending) {
      const result = await (checking ? checkImagePlanSave(this.client, this.identity, command) : requestPlanEditSave(this.client, this.identity, command))
      if (result.phase === "saved") { this.ledger.clear(); this.captureChange(); return true }
      return false
    }
    this.replaying = true
    try { return await this.ledger.step(pending.direction, () => this.finish(pending, checking)) }
    finally { this.replaying = false; this.finishReplay() }
  }

  discard() {
    const command = this.receipt()?.edit
    if (command?.kind !== "history-restore" || !discardPlanEditSave(this.client, this.identity, command)) return false
    this.pending = null; this.deferred = []; this.ledger.clear(); this.captureChange(); return true
  }
  clear() { this.generation++; this.pending = null; this.deferred = []; this.lastPlan = null; this.lastRevision = null; this.lastWorkingRevision = null; this.ledger.clear(); this.publish() }
  dispose() { this.disposed = true; this.unsubscribe(); this.clear() }
}

function workspaceHistory(client: QueryClient, identity: PlanIdentity, matrix: string) {
  let registry = registries.get(client)
  if (!registry) { registry = new Map(); registries.set(client, registry) }
  const key = JSON.stringify([identity.caseId, identity.imageId]), previous = registry.get(key)
  if (previous?.matrix === matrix) return previous
  previous?.dispose()
  const history = new WorkspaceHistory(client, identity, matrix); registry.set(key, history)
  return history
}

function clearWorkspaceHistory(client: QueryClient, caseId: string) {
  const registry = registries.get(client)
  for (const history of registry?.values() ?? []) if (history.identity.caseId === caseId) history.clear()
}

export { WorkspaceHistory, workspaceHistory, clearWorkspaceHistory }
export type { CameraHistoryPose, ClinicalHistoryState, HistoryState }
