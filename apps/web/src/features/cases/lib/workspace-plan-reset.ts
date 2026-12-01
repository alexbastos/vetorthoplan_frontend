"use client"

import type { QueryClient } from "@tanstack/react-query"

import { casesQueryKeys as keys } from "../hooks/cases-query-keys"
import { DEFAULT_IMAGE_DISPLAY } from "../hooks/use-image-display-settings"
import type { ImagePlan } from "../schemas/image-plan.schema"
import { planResetMatches, type PlanResetInput } from "../schemas/image-plan-reset.schema"
import { type ImagePlanSaveState, type PlanIdentity, isPlanImageDeleted } from "./calibration-save-state"
import { isImageDeletionBlocking } from "./image-deletion"
import { requestPlanEditSave, checkImagePlanSave, discardPlanEditSave, isImagePlanSaveInFlight, subscribeImagePlanSave } from "./image-plan-saving"
import { workspaceHistory } from "./workspace-history"
import { existingWorkspaceViewerState } from "./workspace-viewer-state"
import { DEFAULT_TPLO_EDITOR_UI } from "./tplo-editor"

const families = ["calibration", "distance", "angle", "circle", "landmarks", "tplo", "quality"] as const
type Backups = Map<typeof families[number], Record<string, unknown>>
type ResetState = Readonly<{ canStart: boolean; pending: boolean; active: boolean; phase: ImagePlanSaveState["phase"]; version: number;
  canCheck: boolean; canRetry: boolean; canDiscard: boolean }>
const registries = new WeakMap<QueryClient, Map<string, WorkspacePlanReset>>()

class WorkspacePlanReset {
  private enabled = false
  private running = false
  private generation = 0
  private version = 0
  private viewVersion = 0
  private backup: Backups | null = null
  private listeners = new Set<() => void>()
  private state: ResetState = { canStart: false, pending: false, active: false, phase: "idle", version: 0,
    canCheck: false, canRetry: false, canDiscard: false }
  private unsubscribe: () => void

  constructor(private client: QueryClient, readonly identity: PlanIdentity, readonly matrix: string) {
    const cache = client.getQueryCache().subscribe(event => {
      const key = event.query.queryKey
      if (key[0] !== "cases" || key[2] !== identity.caseId || key[3] && key[3] !== identity.imageId) return
      if (key[1] === "image-plan" && event.type === "removed") { this.generation++; this.backup = null }
      this.publish()
    })
    const save = subscribeImagePlanSave(client, identity, () => this.publish())
    this.unsubscribe = () => { cache(); save() }
    this.publish()
  }

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  getSnapshot = () => this.state
  needsViewReset() { return this.version > this.viewVersion }
  acknowledgeViewReset(version: number) { if (version === this.version) this.viewVersion = version }
  setEnabled(value: boolean) { this.enabled = value; this.publish() }
  private planKey() { return keys.imagePlan(this.identity.caseId, this.identity.imageId) }
  private draftKey(family: typeof families[number]) { return ["cases", `image-${family}-draft`, this.identity.caseId, this.identity.imageId] as const }
  private receipt() { return this.client.getQueryData<ImagePlanSaveState>(keys.imagePlanSave(this.identity.caseId, this.identity.imageId)) }
  private plan() { return this.client.getQueryData<ImagePlan>(this.planKey()) }
  private unavailable(allowReadError = false) {
    const query = this.client.getQueryState(this.planKey())
    return !this.enabled || !this.plan() || this.plan()!.imageId.toLowerCase() !== this.identity.imageId.toLowerCase()
      || query?.fetchStatus === "fetching" || (!allowReadError && query?.status === "error") || isPlanImageDeleted(this.client, this.identity)
      || isImageDeletionBlocking(this.client, this.identity.caseId, this.identity.imageId)
  }
  private publish() {
    const receipt = this.receipt(), phase = receipt?.phase ?? "idle", flight = isImagePlanSaveInFlight(this.client, this.identity)
    const own = receipt?.edit?.kind === "plan-reset"
    const active = own && !["idle", "saved"].includes(phase)
    const operationPending = flight || phase === "saving" || phase === "checking"
    const pending = this.running || own && operationPending
    const next: ResetState = { canStart: !this.unavailable() && !this.running && !operationPending && ["idle", "saved"].includes(phase), pending,
      active, phase, version: this.version,
      canCheck: active && !flight && !this.running && ["saving", "checking", "uncertain"].includes(phase),
      canRetry: active && !flight && !this.running && phase === "error",
      canDiscard: active && !flight && !this.running && ["error", "conflict"].includes(phase) }
    if (JSON.stringify(next) === JSON.stringify(this.state)) return
    this.state = Object.freeze(next); this.listeners.forEach(listener => listener())
  }
  private captureDrafts(): Backups {
    return new Map(families.flatMap(family => {
      const value = this.client.getQueryData<Record<string, unknown> | null>(this.draftKey(family))
      return value ? [[family, structuredClone(value)] as const] : []
    }))
  }
  private clearDrafts() {
    for (const family of families) if (this.client.getQueryState(this.draftKey(family))) this.client.setQueryData(this.draftKey(family), null)
  }
  private restoreDrafts() {
    for (const [family, value] of this.backup ?? []) this.client.setQueryData(this.draftKey(family), {
      ...value, ...(value.autosave ? { autosave: { ...value.autosave as object, paused: true } } : {}) })
  }
  private complete() {
    existingWorkspaceViewerState(this.client, this.identity)?.finishReset(true)
    this.clearDrafts()
    const { caseId, imageId } = this.identity
    this.client.setQueryData(keys.imageAngleSelection(caseId, imageId), null)
    this.client.setQueryData(keys.imageCircleSelection(caseId, imageId), null)
    this.client.setQueryData(keys.imageTploEditorUi(caseId, imageId), { ...DEFAULT_TPLO_EDITOR_UI })
    this.client.setQueryData(keys.imageDisplaySettings(caseId, imageId), { ...DEFAULT_IMAGE_DISPLAY })
    this.client.setQueryData(keys.imageCalibrationIntroduction(caseId, imageId), false)
    workspaceHistory(this.client, this.identity, this.matrix).clear()
    this.backup = null; this.version++
  }
  private async submit(command: PlanResetInput, checking: boolean, recovery = false) {
    if (this.unavailable(recovery) || this.running || isImagePlanSaveInFlight(this.client, this.identity)) return false
    const generation = this.generation, query = this.client.getQueryCache().find({ queryKey: this.planKey(), exact: true })
    this.backup ??= this.captureDrafts()
    const history = workspaceHistory(this.client, this.identity, this.matrix)
    const releaseHistory = history.suspendRecording()
    const visual = existingWorkspaceViewerState(this.client, this.identity)
    visual?.suspendForReset()
    let completed = false
    this.running = true; this.clearDrafts(); this.publish()
    try {
      const result = await (checking ? checkImagePlanSave(this.client, this.identity, command)
        : requestPlanEditSave(this.client, this.identity, command))
      if (generation !== this.generation || !query || this.client.getQueryCache().find({ queryKey: this.planKey(), exact: true }) !== query
        || isPlanImageDeleted(this.client, this.identity)) return false
      if (result.phase !== "saved") { this.restoreDrafts(); return false }
      this.complete(); completed = true; return true
    } finally {
      if (!completed) visual?.finishReset(false)
      releaseHistory()
      this.running = false; this.publish()
    }
  }
  async run() {
    this.publish()
    if (!this.state.canStart) return false
    if (planResetMatches(this.plan()!.document)) {
      existingWorkspaceViewerState(this.client, this.identity)?.suspendForReset()
      this.complete(); this.publish(); return true
    }
    return this.submit({ kind: "plan-reset", baseRevision: this.plan()!.revision }, false)
  }
  recover(checking: boolean) {
    this.publish()
    const command = this.receipt()?.edit
    if (command?.kind !== "plan-reset" || !(checking ? this.state.canCheck : this.state.canRetry)) return Promise.resolve(false)
    return this.submit(command, checking, true)
  }
  discard() {
    const command = this.receipt()?.edit
    if (command?.kind !== "plan-reset" || !discardPlanEditSave(this.client, this.identity, command)) return false
    this.backup = null; this.publish(); return true
  }
  dispose() { this.enabled = false; this.generation++; this.backup = null; this.unsubscribe(); this.publish() }
}

function workspacePlanReset(client: QueryClient, identity: PlanIdentity, matrix: string) {
  let registry = registries.get(client)
  if (!registry) { registry = new Map(); registries.set(client, registry) }
  const key = JSON.stringify([identity.caseId, identity.imageId]), previous = registry.get(key)
  if (previous?.matrix === matrix) return previous
  previous?.dispose()
  const controller = new WorkspacePlanReset(client, identity, matrix)
  registry.set(key, controller); return controller
}

export { workspacePlanReset, WorkspacePlanReset }
export type { ResetState }
