import { z } from "zod"

import type { ImagePlan, SaveCalibrationInput } from "../schemas/image-plan.schema"
import type { ImageDimensions } from "./image-point-space"
import { withLocalScale } from "./local-calibration"
import { applyPlanCommand, type PlanSaveCommand, type SaveAngleInput, type SaveCircleInput, type SaveDistanceInput,
  type SaveLandmarksInput, type SaveRadiographicQualityInput, type SaveTploInput, type HistoryRestoreInput } from "../schemas/image-plan-command.schema"
import { applyPlanChanges, containsPlanChanges, planChanges, type WorkspaceCommitInput } from "../schemas/image-plan-commit.schema"

type PlanDocument = ImagePlan["document"]
type WithoutRevision<Command> = Command extends unknown ? Omit<Command, "baseRevision"> : never
/** A concluded edit. The revision belongs to the write that eventually carries it. */
type PlanChange = WithoutRevision<SaveDistanceInput | SaveAngleInput | SaveCircleInput | SaveLandmarksInput
  | SaveTploInput | SaveRadiographicQualityInput | HistoryRestoreInput | SaveCalibrationInput>
/** One write in progress: what was sent, against which revision. Never updated by later edits. */
type PlanCapture = Readonly<{ baseRevision: number; document: PlanDocument; changes: WorkspaceCommitInput["changes"] }>
type PlanChangesSnapshot = Readonly<{
  /** Last plan confirmed by the service, the only source of official results. */
  plan: ImagePlan
  /** Confirmed inputs plus every local change. Edited geometry carries no official result. */
  document: PlanDocument
  /** The same document for open editors. Its revision only changes when the inputs change elsewhere. */
  working: ImagePlan
  dirty: boolean; saving: boolean; diverged: boolean
}>

/** Inputs that cannot be read cannot be proven unchanged. */
function sameInputs(left: PlanDocument, right: PlanDocument): boolean {
  try { return planChanges(left, right).length === 0 } catch { return false }
}

/** Carry what changed between two local documents onto a newly confirmed one. */
function rebase(confirmed: PlanDocument, from: PlanDocument, to: PlanDocument): PlanDocument {
  const changes = planChanges(from, to)
  return changes.length ? applyPlanChanges(confirmed, changes) : confirmed
}

/** Accumulates concluded edits of one image, across tools, until a write carries them.
 * Staging never performs HTTP, and a confirmation never owns the displayed geometry. */
class WorkspacePlanChanges {
  private listeners = new Set<() => void>()
  private plan: ImagePlan
  private document: PlanDocument
  private origin: number
  private flight: PlanCapture | null = null
  private remote: ImagePlan | null = null
  private snapshot: PlanChangesSnapshot
  private dimensions: ImageDimensions | null

  constructor(plan: ImagePlan, dimensions: ImageDimensions | null = null) {
    this.dimensions = dimensions
    this.plan = plan
    this.document = plan.document
    this.origin = plan.revision
    this.snapshot = this.read()
  }

  subscribe = (notify: () => void) => { this.listeners.add(notify); return () => { this.listeners.delete(notify) } }
  getSnapshot = () => this.snapshot

  /** Conclude one local action. Related changes are accepted or refused together. */
  stage(changes: readonly PlanChange[]): "staged" | "unchanged" | "rejected" {
    let next = this.document
    try {
      for (const change of changes) next = applyPlanCommand(next, { ...change, baseRevision: this.plan.revision } as PlanSaveCommand)
      if (!planChanges(this.document, next).length) return "unchanged"
      next = this.reuseConfirmed(next)
    } catch (error) {
      if (error instanceof z.ZodError) return "rejected"
      throw error
    }
    this.document = next
    this.publish()
    return "staged"
  }

  /** Freeze everything pending for a single write. Later edits stay out of it. */
  capture(): PlanCapture | null {
    if (this.flight || this.remote) return null
    const changes = planChanges(this.plan.document, this.document)
    if (!changes.length) return null
    this.flight = { baseRevision: this.plan.revision, document: this.document, changes }
    this.publish()
    return this.flight
  }

  /** Accept the plan that confirms a capture, keeping edits made since it was taken. */
  acknowledge(capture: PlanCapture, plan: ImagePlan): boolean {
    if (capture !== this.flight || plan.revision <= capture.baseRevision || !containsPlanChanges(plan.document, capture.changes)) return false
    // Our write produces exactly the next revision. Beyond it, other sessions may have written too.
    if (plan.revision !== capture.baseRevision + 1 && !sameInputs(capture.document, plan.document)) return false
    this.flight = null
    this.adopt(plan, capture.document)
    return true
  }

  /** The write definitely did not happen. An uncertain one must stay captured until it is checked. */
  release(capture: PlanCapture) {
    if (capture !== this.flight) return
    this.flight = null
    this.publish()
  }

  /** Follow the confirmed plan. During a write, only its own outcome may replace the base. */
  observe(plan: ImagePlan) {
    if (this.flight || plan.revision <= (this.remote ?? this.plan).revision) return
    const same = sameInputs(this.plan.document, plan.document)
    if (same || this.document === this.plan.document) {
      if (!same) this.origin = plan.revision
      this.adopt(plan, this.plan.document)
    } else {
      this.remote = plan
      this.publish()
    }
  }

  /** Explicit user decision: drop every local change and show the confirmed plan. */
  discard(): boolean {
    if (this.flight) return false
    if (this.remote) { this.plan = this.remote; this.origin = this.plan.revision }
    this.document = this.plan.document
    this.remote = null
    this.publish()
    return true
  }

  private adopt(plan: ImagePlan, from: PlanDocument) {
    const document = rebase(plan.document, from, this.document)
    this.plan = plan
    this.document = document === plan.document ? document : this.reuseConfirmed(document)
    this.remote = null
    this.publish()
  }

  /** Inputs back at their confirmed value recover the confirmed object and its official result. */
  private reuseConfirmed(next: PlanDocument): PlanDocument {
    const changes = planChanges(this.plan.document, next)
    if (!changes.length) return this.plan.document
    if (this.dimensions && changes.some(change => change.target === "calibration")) return withLocalScale(next, this.dimensions)
    const changed = new Set(changes.flatMap(change => change.target === "object" ? [change.id] : []))
    const confirmed = new Map(this.plan.document.objects.map(object => [object.id.toLowerCase(), object]))
    const objects = next.objects.map(object => changed.has(object.id.toLowerCase()) ? object : confirmed.get(object.id.toLowerCase()) ?? object)
    return { ...(changes.every(change => change.target === "object") ? this.plan.document : next), objects }
  }

  private read(): PlanChangesSnapshot {
    const working = this.document === this.plan.document && this.origin === this.plan.revision ? this.plan
      : { ...this.plan, revision: this.origin, document: this.document }
    return Object.freeze({ plan: this.plan, document: this.document, working, saving: this.flight !== null, diverged: this.remote !== null,
      dirty: this.flight !== null || this.document !== this.plan.document })
  }

  private publish() {
    this.snapshot = this.read()
    this.listeners.forEach(notify => notify())
  }
}

export { WorkspacePlanChanges }
export type { PlanCapture, PlanChange, PlanChangesSnapshot }
