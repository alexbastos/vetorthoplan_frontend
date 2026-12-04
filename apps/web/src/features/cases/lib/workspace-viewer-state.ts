"use client"

import type { QueryClient } from "@tanstack/react-query"

import { casesQueryKeys as keys } from "../hooks/cases-query-keys"
import { DEFAULT_IMAGE_DISPLAY, type ImageDisplaySettings } from "../hooks/use-image-display-settings"
import type { ImagePlan } from "../schemas/image-plan.schema"
import { ViewerStateSchema, viewerStateMatches, type ViewerState } from "../schemas/image-plan-viewer-state.schema"
import { planCommandMatches } from "../schemas/image-plan-command.schema"
import { isPlanImageDeleted, imagePlanSaveCommand, type PlanIdentity, type ImagePlanSaveState } from "./calibration-save-state"
import { isImageDeletionBlocking } from "./image-deletion"
import { workspacePlanSaving, type WorkspacePlanSaving } from "./workspace-plan-saving"
import { getViewerCameraProjection, type ViewerCamera } from "./viewer-camera"
import { workspaceHistory } from "./workspace-history"

type VisualCamera = ViewerState["camera"]
type CameraAdapter = { read: () => ViewerCamera | null; apply: (camera: VisualCamera) => boolean; settle: () => void; isInteracting?: () => boolean }
type VisualState = Readonly<{
  ready: boolean; dirty: boolean; incompatible: boolean
  phase: "idle" | "error" | "conflict"
  canRetry: boolean; canDiscard: boolean
}>
const initialState: VisualState = { ready: false, dirty: false, incompatible: false, phase: "idle", canRetry: false, canDiscard: false }
const registries = new WeakMap<QueryClient, Map<string, WorkspaceViewerState>>()
const resolved = (phase?: string) => !phase || phase === "idle" || phase === "saved"

class WorkspaceViewerState {
  private listeners = new Set<() => void>()
  private state: VisualState = initialState
  private active = false
  private enabled = false
  private disposed = false
  private hydrated = false
  private cameraHydrated = false
  private hydrating = false
  private displayHeld = false
  private incompatible = false
  private localConflict = false
  private latest: ViewerState | null = null
  private confirmed: ViewerState | null = null
  private dirty = false
  private refused: ViewerState | null = null
  /** Stays on until a view is accepted, so each new pose is not reported as another failure. */
  private refusing = false
  private saving: WorkspacePlanSaving
  private generation = 0
  private revision: number | null = null
  private camera: CameraAdapter | null = null
  private queued = false
  private clinicalCreations = new Set<object>()
  private unsubscribe: () => void

  constructor(private client: QueryClient, readonly identity: PlanIdentity, readonly matrix: string,
    private dimensions: { widthPx: number | null; heightPx: number | null }) {
    const cache = client.getQueryCache().subscribe(event => {
      const key = event.query.queryKey
      if (key[0] !== "cases" || key[2] !== identity.caseId || key[3] !== identity.imageId) return
      if (event.type === "removed" && key[1] === "image-plan") { this.dispose(); return }
      this.schedule()
    })
    this.saving = workspacePlanSaving(client, identity, matrix)
    const detach = this.saving.attachView({ pending: () => this.pending(), refuse: value => { this.refused = value; this.refusing = value !== null; this.publish() } })
    this.unsubscribe = () => { cache(); detach() }
  }

  subscribe = (notify: () => void) => { this.listeners.add(notify); return () => { this.listeners.delete(notify) } }
  getSnapshot = () => this.state
  isDisposed() { return this.disposed }
  isActive() { return this.active }
  private planKey() { return keys.imagePlan(this.identity.caseId, this.identity.imageId) }
  private displayKey() { return keys.imageDisplaySettings(this.identity.caseId, this.identity.imageId) }
  private plan() { return this.client.getQueryData<ImagePlan>(this.planKey()) }
  private receipt() { return this.client.getQueryData<ImagePlanSaveState>(keys.imagePlanSave(this.identity.caseId, this.identity.imageId)) }
  private unavailable(allowReadError = false) {
    const query = this.client.getQueryState(this.planKey()), plan = this.plan()
    return !this.active || this.disposed || !plan || plan.imageId.toLowerCase() !== this.identity.imageId.toLowerCase()
      || query?.status !== "success" && !(allowReadError && query?.status === "error") || query?.fetchStatus === "fetching"
      || isPlanImageDeleted(this.client, this.identity) || isImageDeletionBlocking(this.client, this.identity.caseId, this.identity.imageId)
  }
  private display() {
    const current = { ...DEFAULT_IMAGE_DISPLAY, ...this.client.getQueryData<ImageDisplaySettings>(this.displayKey()) }
    return { brightness: current.brightness, contrast: current.contrast, inverted: current.inverted }
  }
  private cameraValue(camera = this.camera?.read()): VisualCamera {
    const { widthPx, heightPx } = this.dimensions
    if (!camera || !widthPx || !heightPx || !getViewerCameraProjection(camera)
      || camera.image.widthPx !== widthPx || camera.image.heightPx !== heightPx) return null
    return { coordinate_space: "ORIGINAL_IMAGE_PIXELS", width_px: widthPx, height_px: heightPx,
      center: { ...camera.center }, scale: camera.scale, reference_scale: camera.referenceScale,
      rotation_degrees: camera.rotation, mirrored: camera.mirrored }
  }
  private validMatrix(camera: VisualCamera) {
    return !camera || camera.width_px === this.dimensions.widthPx && camera.height_px === this.dimensions.heightPx
  }
  private hydrate() {
    if (this.hydrated || this.hydrating || this.unavailable()) return
    const saved = this.plan()!.document.viewer_state ?? null
    const parsed = ViewerStateSchema.nullable().safeParse(saved)
    if (!parsed.success || !this.validMatrix(parsed.data?.camera ?? null)) { this.incompatible = true; return }
    const value = this.dirty && this.latest ? this.latest : parsed.data
    this.hydrating = true
    try {
      this.client.setQueryData<ImageDisplaySettings>(this.displayKey(), current => ({ ...DEFAULT_IMAGE_DISPLAY, ...current,
        ...(value?.display ?? { brightness: 100, contrast: 100, inverted: false }), mirrored: value?.camera?.mirrored ?? false }))
      this.confirmed = parsed.data; this.revision = this.plan()!.revision
      this.latest = value ?? { version: 1, camera: null, display: this.display() }
      this.hydrated = true; this.incompatible = false
    } finally { this.hydrating = false }
  }
  private restoreCamera() {
    if (!this.active || !this.hydrated || this.cameraHydrated || this.hydrating || !this.camera) return
    const before = this.camera.read()
    if (!before || !getViewerCameraProjection(before)) return
    this.hydrating = true
    try {
      if (!this.camera.apply(this.latest?.camera ?? null)) return
      this.cameraHydrated = true
      this.latest = { version: 1, camera: this.cameraValue(), display: this.display() }
      const camera = this.camera.read(), history = workspaceHistory(this.client, this.identity, this.matrix)
      if (!this.dirty) {
        history.clear()
        if (camera) history.seedCamera({ center: camera.center, scale: camera.scale, rotation: camera.rotation, mirrored: camera.mirrored })
      }
    } finally { this.hydrating = false }
  }
  private observe() {
    if (this.disposed) return
    this.hydrate()
    this.restoreCamera()
    const plan = this.plan(), receipt = this.receipt(), command = imagePlanSaveCommand(receipt)
    if (this.hydrated && plan && plan.revision !== this.revision) {
      const own = command && plan.revision === command.baseRevision + 1 && ["saving", "checking", "saved"].includes(receipt!.phase)
        && planCommandMatches(plan, command)
      if (this.dirty && !own || !viewerStateMatches(plan.document.viewer_state, this.confirmed) && !own) this.localConflict = true
      else {
        this.revision = plan.revision; this.confirmed = plan.document.viewer_state ?? null
        if (own && "viewerState" in command && command.viewerState) this.refusing = false
        if (this.dirty) this.dirty = !viewerStateMatches(this.latest, this.confirmed)
      }
    }
    if (this.hydrated && !this.displayHeld && !this.hydrating) this.captureDisplay()
    this.publish()
  }
  private schedule() {
    if (this.queued || this.disposed) return
    this.queued = true
    queueMicrotask(() => {
      this.queued = false
      this.observe()
    })
  }
  private publish() {
    const refused = this.refused !== null && this.dirty && viewerStateMatches(this.refused, this.latest)
    const next: VisualState = { dirty: this.dirty, incompatible: this.incompatible,
      ready: this.hydrated && (!this.latest?.camera || this.cameraHydrated) && !this.incompatible && !this.disposed,
      phase: this.localConflict ? "conflict" : refused || this.refusing ? "error" : "idle",
      canRetry: refused && this.enabled, canDiscard: this.localConflict || refused || this.dirty && !this.enabled }
    if (JSON.stringify(next) === JSON.stringify(this.state)) return
    this.state = Object.freeze(next); this.listeners.forEach(listener => listener())
  }
  /** View to include in the next write. Never holds a write back: what is not ready waits for another one. */
  private pending(): ViewerState | null {
    if (this.displayHeld || this.camera?.isInteracting?.()) return null
    this.camera?.settle(); this.captureDisplay(); this.observe()
    const { caseId, imageId } = this.identity
    // Quality is still written over an exact revision of the confirmed plan.
    const direct = this.client.getQueryData(keys.imageQualityDraft(caseId, imageId))
    if (!this.dirty || !this.latest || !this.enabled || !this.hydrated || this.incompatible || this.localConflict
      || this.unavailable() || direct || this.clinicalCreations.size || viewerStateMatches(this.refused, this.latest)) return null
    return structuredClone(this.latest)
  }

  activate(enabled: boolean) {
    if (this.disposed) return
    this.active = true; this.enabled = enabled
    this.observe()
  }
  /** A local creation can outlive a clinical draft (scale/fit or FIFO handoff).
   * Keep capturing the camera, but let that intent retain the shared writer's
   * next revision. Release is synchronous and idempotent; draining is deferred
   * so the caller can install the next draft before visual autosave resumes. */
  holdClinicalCreation() {
    if (this.disposed) return () => {}
    const lease = {}
    this.clinicalCreations.add(lease); this.publish()
    return () => {
      if (!this.clinicalCreations.delete(lease)) return
      this.publish(); this.schedule()
    }
  }
  deactivate() {
    this.active = false; this.enabled = false; this.displayHeld = false
    if (!this.dirty && resolved(this.receipt()?.phase)) this.hydrated = false
    this.generation++; this.publish()
  }
  attachCamera(camera: CameraAdapter) {
    this.camera = camera; this.observe()
    return () => { if (this.camera === camera) { this.camera = null; this.cameraHydrated = false } }
  }
  cameraAvailable() { this.observe() }
  setDisplayInteraction(held: boolean) {
    this.displayHeld = held
    if (!held) { this.captureDisplay(); this.schedule() }
    this.publish()
  }
  private capture(value: ViewerState) {
    if (!this.active || !this.enabled || !this.hydrated || this.hydrating || this.incompatible || this.disposed) return
    const parsed = ViewerStateSchema.safeParse(value)
    if (!parsed.success || !this.validMatrix(parsed.data.camera)) { this.incompatible = true; this.publish(); return }
    if (!viewerStateMatches(parsed.data, this.latest)) {
      this.latest = parsed.data
      this.dirty = !viewerStateMatches(this.latest, this.confirmed)
      this.publish()
    }
  }
  captureCamera(camera: ViewerCamera) {
    if (!this.cameraHydrated) return
    if (this.dimensions.widthPx && this.dimensions.heightPx
      && (camera.image.widthPx !== this.dimensions.widthPx || camera.image.heightPx !== this.dimensions.heightPx)) {
      this.incompatible = true; this.publish(); return
    }
    this.capture({ version: 1, camera: this.cameraValue(camera), display: this.display() })
    this.schedule()
  }
  captureDisplay() {
    if (this.displayHeld || !this.latest) return
    this.capture({ ...this.latest, display: this.display() })
  }
  hasUnsavedChanges() { return this.dirty }
  finishInteraction() { this.displayHeld = false; this.camera?.settle(); this.captureDisplay() }
  /** Ask again for a view the service refused. */
  retry() {
    this.refused = null
    this.publish()
    return this.saving.flush()
  }
  discard() {
    if (this.saving.getSnapshot().phase === "saving" || this.unavailable()) return false
    this.refused = null; this.refusing = false; this.dirty = false; this.localConflict = false; this.hydrated = false; this.cameraHydrated = false
    this.hydrate(); this.restoreCamera(); this.publish(); return this.hydrated
  }
  dispose() {
    if (this.disposed) return
    this.disposed = true; this.generation++; this.active = false; this.enabled = false
    this.clinicalCreations.clear()
    this.camera = null; this.unsubscribe(); this.publish()
  }
}

function workspaceViewerState(client: QueryClient, identity: PlanIdentity, matrix: string,
  dimensions: { widthPx: number | null; heightPx: number | null }) {
  let registry = registries.get(client)
  if (!registry) { registry = new Map(); registries.set(client, registry) }
  const key = JSON.stringify([identity.caseId, identity.imageId]), previous = registry.get(key)
  if (previous?.matrix === matrix && !previous.isDisposed()) return previous
  previous?.dispose()
  const controller = new WorkspaceViewerState(client, identity, matrix, dimensions)
  registry.set(key, controller); return controller
}

function clearWorkspaceViewerState(client: QueryClient, caseId: string) {
  const registry = registries.get(client)
  for (const [key, controller] of registry ?? []) if (controller.identity.caseId === caseId) {
    controller.deactivate()
    queueMicrotask(() => {
      if (registry?.get(key) !== controller || controller.isActive()) return
      controller.dispose(); registry.delete(key)
    })
  }
}

function existingWorkspaceViewerState(client: QueryClient, identity: PlanIdentity) {
  return registries.get(client)?.get(JSON.stringify([identity.caseId, identity.imageId]))
}

export { WorkspaceViewerState, workspaceViewerState, clearWorkspaceViewerState, existingWorkspaceViewerState }
export type { VisualState }
