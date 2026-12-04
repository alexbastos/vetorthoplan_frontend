import { onlineManager, type QueryClient } from "@tanstack/react-query"

import { casesQueryKeys as keys } from "../hooks/cases-query-keys"
import type { ImagePlan } from "../schemas/image-plan.schema"
import { isWorkspaceCommit, type SavePlanEditInput, type WorkspaceCommitInput } from "../schemas/image-plan-command.schema"
import type { ViewerState } from "../schemas/image-plan-viewer-state.schema"
import type { ImagePlanSaveState, PlanIdentity } from "./calibration-save-state"
import { checkImagePlanSave, discardPlanEditSave, isImagePlanSaveInFlight, requestPlanEditSave, resendPlanCommit, subscribeImagePlanSave } from "./image-plan-saving"
import { isTemporaryPlanError } from "../services/image-plan-api"
import { WorkspacePlanChanges, type PlanCapture, type PlanChange } from "./workspace-plan-changes"
import { workspacePlan, type WorkspacePlanDraft } from "./workspace-plan-draft"

type WorkspaceSaveState = Readonly<{
  phase: "idle" | "saving" | "error" | "conflict" | "uncertain"
  dirty: boolean
  /** Grows with every concluded local change. */
  edits: number
}>
/** Camera and filters of the same image. They join the next write instead of opening their own. */
type WorkspaceView = {
  pending: () => ViewerState | null
  /** The service refused this view. The measures are sent without it. */
  refuse: (viewerState: ViewerState | null) => void
}
type Sent = { command: WorkspaceCommitInput; capture: PlanCapture | null }
const registries = new WeakMap<QueryClient, Map<string, WorkspacePlanSaving>>()

/** The matrix starts with the original image size, needed to estimate a scale before it is confirmed. */
function matrixDimensions(matrix: string) {
  try {
    const [widthPx, heightPx] = JSON.parse(matrix) as unknown[]
    return typeof widthPx === "number" && typeof heightPx === "number" ? { widthPx, heightPx } : null
  } catch { return null }
}

/** Accumulates the concluded changes of one image and sends them through its single writer. */
class WorkspacePlanSaving {
  readonly matrix: string
  private client: QueryClient
  private identity: PlanIdentity
  private changes: WorkspacePlanChanges | null = null
  private sent: Sent | null = null
  private view: WorkspaceView | null = null
  private refused: WorkspacePlanDraft["plan"]["document"] | null = null
  private running: Promise<boolean> | null = null
  private state: WorkspaceSaveState = { phase: "idle", dirty: false, edits: 0 }
  private listeners = new Set<() => void>()
  private requested = false
  private interactionActive = false
  private disposed = false
  private unsubscribe: () => void

  constructor(client: QueryClient, identity: PlanIdentity, matrix: string) {
    this.client = client
    this.identity = { caseId: identity.caseId, imageId: identity.imageId }
    this.matrix = matrix
    const planHash = JSON.stringify(this.planKey())
    const cache = client.getQueryCache().subscribe(event => {
      if (event.query.queryHash !== planHash) return
      if (event.type === "removed") { this.forget(); return }
      const plan = this.plan()
      if (event.type === "updated" && plan) this.changes?.observe(plan)
    })
    const writer = subscribeImagePlanSave(client, this.identity, () => this.drain())
    const online = onlineManager.subscribe(() => this.drain())
    this.unsubscribe = () => { cache(); writer(); online() }
  }

  subscribe = (notify: () => void) => { this.listeners.add(notify); return () => { this.listeners.delete(notify) } }
  getSnapshot = () => this.state
  private planKey() { return keys.imagePlan(this.identity.caseId, this.identity.imageId) }
  private plan() { return this.client.getQueryData<ImagePlan>(this.planKey()) }
  private open(plan: ImagePlan): WorkspacePlanChanges {
    if (!this.changes) {
      this.changes = new WorkspacePlanChanges(plan, matrixDimensions(this.matrix))
      this.changes.subscribe(() => this.publish())
    }
    return this.changes
  }

  attachView(view: WorkspaceView) {
    this.view = view
    return () => { if (this.view === view) this.view = null }
  }

  /** Conclude one local action. Performs no request. */
  stage(changes: readonly PlanChange[]): "staged" | "unchanged" | "rejected" | "unavailable" {
    const plan = this.plan()
    if (this.disposed || !plan) return "unavailable"
    const result = this.open(plan).stage(changes)
    if (result === "staged") this.publish({ edits: this.state.edits + 1 })
    return result
  }

  /** Write everything pending once. True means the captured set was confirmed or nothing was left. */
  flush(): Promise<boolean> {
    if (this.running) return this.running
    const plan = this.plan()
    if (this.disposed || !onlineManager.isOnline()) return Promise.resolve(false)
    if (this.sent) return this.check()
    // Even a purely visual write goes through the changes, which keep open editors on their plan.
    const capture = plan ? this.open(plan).capture() : null
    if (!capture && this.state.dirty) return Promise.resolve(false)
    const viewerState = this.view?.pending() ?? undefined
    if (!plan || !capture && !viewerState) return Promise.resolve(true)
    const command: WorkspaceCommitInput = { kind: "workspace-commit", baseRevision: capture?.baseRevision ?? plan.revision,
      changes: capture?.changes ?? [], ...(viewerState ? { viewerState } : {}) }
    const sent = this.sent = { command, capture }
    return this.run(sent, () => requestPlanEditSave(this.client, this.identity, command))
  }

  /** Automatic save. Waits for the gesture, the connection and the current write; a refused set is not repeated. */
  requestFlush() { this.requested = true; this.drain() }
  cancelFlush() { this.requested = false }
  setInteractionActive(active: boolean) { this.interactionActive = active; this.drain() }
  private drain() {
    if (!this.requested || this.disposed || this.interactionActive || this.running || !onlineManager.isOnline()
      || isImagePlanSaveInFlight(this.client, this.identity)) return
    this.requested = false
    if (this.refused && this.refused === this.changes?.getSnapshot().document) return
    void this.flush()
  }

  async flushBeforeLeavingImage(): Promise<boolean> {
    do { if (!await this.flush()) return false } while (this.state.dirty)
    return true
  }

  /** Read the plan to learn what happened to an unresolved write, and repeat it only if nothing changed there. */
  check(): Promise<boolean> {
    const sent = this.sent
    if (this.running) return this.running
    if (this.disposed || !sent) return Promise.resolve(false)
    return this.run(sent, async () => {
      const result = await checkImagePlanSave(this.client, this.identity, sent.command)
      return result.code === "SAVE_NOT_CONFIRMED" ? resendPlanCommit(this.client, this.identity, sent.command) : result
    })
  }

  /** Explicit user decision to drop the local changes. An unresolved write can only be checked. */
  discard(): boolean {
    if (this.disposed || this.sent) return false
    const receipt = this.client.getQueryData<ImagePlanSaveState>(keys.imagePlanSave(this.identity.caseId, this.identity.imageId))
    if (receipt && isWorkspaceCommit(receipt.edit) && ["error", "conflict"].includes(receipt.phase)
      && !discardPlanEditSave(this.client, this.identity, receipt.edit)) return false
    this.refused = null
    this.changes?.discard()
    // An open editor still holds the geometry that was just dropped.
    for (const family of ["distance", "angle", "circle", "landmarks", "tplo"]) {
      const key = ["cases", `image-${family}-draft`, this.identity.caseId, this.identity.imageId]
      if (this.client.getQueryData(key)) this.client.setQueryData(key, null)
    }
    this.publish({ phase: "idle" })
    return true
  }

  private run(sent: Sent, request: () => Promise<ImagePlanSaveState>): Promise<boolean> {
    this.publish({ phase: "saving" })
    this.running = request().then(result => this.settle(sent, result)).finally(() => { this.running = null; this.drain() })
    return this.running
  }

  private async settle(sent: Sent, result: ImagePlanSaveState): Promise<boolean> {
    if (this.disposed || sent !== this.sent || !this.changes) return false
    if (["saving", "checking", "uncertain"].includes(result.phase)) { this.publish({ phase: "uncertain" }); return false }
    const plan = this.plan(), { capture, command } = sent
    this.sent = null
    // A repeated write may lose to its own first attempt. The plan decides, not the refusal.
    const confirmed = plan && (capture ? result.phase !== "error" && this.changes.acknowledge(capture, plan) : result.phase === "saved")
    if (confirmed) {
      this.refused = null
      this.changes.observe(plan)
      this.publish({ phase: "idle" })
      return true
    }
    if (capture) this.changes.release(capture)
    if (plan) this.changes.observe(plan)
    // Another writer held the image: nothing was sent, so there is nothing to recover.
    const busy = result.code === "OPERATION_BLOCKED"
    // An outage refuses nothing: the same set is sent again by the next automatic save.
    const temporary = result.phase === "error" && isTemporaryPlanError(result.code)
    if (!busy && !temporary && result.phase === "error" && command.viewerState) {
      // A refused camera or filter must never hold the measures back. Try them alone, once.
      this.view?.refuse(command.viewerState)
      if (!capture) {
        discardPlanEditSave(this.client, this.identity, command)
        this.publish({ phase: "idle" })
        return false
      }
      const { viewerState: _viewerState, ...measures } = command
      const again = this.changes.capture()
      if (!again) return false
      const next = this.sent = { command: { ...measures, changes: again.changes }, capture: again }
      const saved = await this.settle(next, await requestPlanEditSave(this.client, this.identity, next.command))
      // The measures failed on their own, so nothing shows that the view was the problem.
      if (!saved) this.view?.refuse(null)
      return saved
    }
    if (result.phase === "conflict" && plan && plan.revision > command.baseRevision && !this.changes.getSnapshot().diverged) {
      // Someone saved only their view, or another field we do not edit: nothing of theirs can be overwritten.
      this.requested = true
      this.publish({ phase: "idle" })
      return false
    }
    if (!busy) this.refused = temporary ? null : capture?.document ?? null
    this.publish({ phase: busy ? "idle" : result.phase === "error" ? "error" : "conflict" })
    return false
  }

  private publish(change: Partial<WorkspaceSaveState> = {}) {
    const snapshot = this.changes?.getSnapshot()
    const key = keys.imageWorkspaceDraft(this.identity.caseId, this.identity.imageId)
    const draft = this.client.getQueryData<WorkspacePlanDraft>(key)
    if (snapshot && (draft?.plan !== snapshot.working || draft.confirmed !== snapshot.plan || draft.dirty !== snapshot.dirty)) {
      // Structural sharing would rebuild the objects whose identity the scene relies on.
      this.client.setQueryDefaults(key, { gcTime: Infinity, structuralSharing: false })
      this.client.setQueryData<WorkspacePlanDraft>(key, { plan: snapshot.working, confirmed: snapshot.plan, dirty: snapshot.dirty })
    }
    const next = { ...this.state, ...change, dirty: snapshot?.dirty ?? false }
    if (snapshot?.diverged) next.phase = "conflict"
    if (JSON.stringify(next) === JSON.stringify(this.state)) return
    this.state = Object.freeze(next)
    this.listeners.forEach(notify => notify())
  }

  /** The plan left this context: late responses and pending changes end with it. */
  private forget() {
    this.changes = null
    this.sent = null
    this.refused = null
    this.requested = false
    this.client.removeQueries({ queryKey: keys.imageWorkspaceDraft(this.identity.caseId, this.identity.imageId), exact: true })
    this.publish({ phase: "idle" })
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.unsubscribe()
    this.forget()
  }
}

/** One instance per organization client, case, image and matrix. */
function workspacePlanSaving(client: QueryClient, identity: PlanIdentity, matrix: string): WorkspacePlanSaving {
  let registry = registries.get(client)
  if (!registry) { registry = new Map(); registries.set(client, registry) }
  const key = JSON.stringify([identity.caseId, identity.imageId]), previous = registry.get(key)
  if (previous?.matrix === matrix) return previous
  previous?.dispose()
  const saving = new WorkspacePlanSaving(client, identity, matrix)
  registry.set(key, saving)
  return saving
}

/** Conclude a tool's edit locally, reported like any other save so each tool keeps one completion path. */
function concludePlanEdit(client: QueryClient, identity: PlanIdentity, matrix: string, edit: SavePlanEditInput & PlanChange): ImagePlanSaveState {
  const result = workspacePlanSaving(client, identity, matrix).stage([edit])
  if (result === "staged" || result === "unchanged") {
    return { phase: "saved", edit, currentRevision: workspacePlan(client, identity.caseId, identity.imageId)?.revision }
  }
  return { phase: "error", edit, code: result === "rejected" ? "VALIDATION_ERROR" : "CLINICAL_CONTEXT_CHANGED" }
}

export { concludePlanEdit, workspacePlanSaving }
export type { WorkspacePlanSaving }
