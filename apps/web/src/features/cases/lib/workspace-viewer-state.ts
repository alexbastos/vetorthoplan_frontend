"use client"

import { onlineManager, type QueryClient } from "@tanstack/react-query"

import { casesQueryKeys as keys } from "../hooks/cases-query-keys"
import { DEFAULT_IMAGE_DISPLAY, type ImageDisplaySettings } from "../hooks/use-image-display-settings"
import type { ImagePlan } from "../schemas/image-plan.schema"
import { ViewerStateSchema, viewerStateMatches, type ViewerState } from "../schemas/image-plan-viewer-state.schema"
import { isViewerStateCommand, planCommandMatches } from "../schemas/image-plan-command.schema"
import { isPlanImageDeleted, imagePlanSaveCommand, type PlanIdentity, type ImagePlanSaveState } from "./calibration-save-state"
import { hasOtherImagePlanDraft } from "./image-plan-draft"
import { isImageDeletionBlocking } from "./image-deletion"
import { requestPlanEditSave, checkImagePlanSave, discardPlanEditSave, isImagePlanSaveInFlight, subscribeImagePlanSave } from "./image-plan-saving"
import { getViewerCameraProjection, type ViewerCamera } from "./viewer-camera"
import { workspaceHistory } from "./workspace-history"

type VisualCamera = ViewerState["camera"]
type CameraAdapter = { read: () => ViewerCamera | null; apply: (camera: VisualCamera) => boolean; settle: () => void; isInteracting?: () => boolean }
type VisualState = Readonly<{
  ready: boolean; dirty: boolean; saving: boolean; waiting: boolean; incompatible: boolean
  phase: "idle" | "saving" | "saved" | "error" | "conflict" | "uncertain" | "checking"
  canSave: boolean; canCheck: boolean; canRetry: boolean; canDiscard: boolean
}>
const initialState: VisualState = { ready: false, dirty: false, saving: false, waiting: false, incompatible: false,
  phase: "idle", canSave: false, canCheck: false, canRetry: false, canDiscard: false }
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
  private resetHeld = false
  private incompatible = false
  private localConflict = false
  private latest: ViewerState | null = null
  private confirmed: ViewerState | null = null
  private dirty = false
  private requested = false
  private running: Promise<boolean> | null = null
  private generation = 0
  private revision: number | null = null
  private camera: CameraAdapter | null = null
  private queued = false
  private unsubscribe: () => void

  constructor(private client: QueryClient, readonly identity: PlanIdentity, readonly matrix: string,
    private dimensions: { widthPx: number | null; heightPx: number | null }) {
    const cache = client.getQueryCache().subscribe(event => {
      const key = event.query.queryKey
      if (key[0] !== "cases" || key[2] !== identity.caseId || key[3] !== identity.imageId) return
      if (event.type === "removed" && key[1] === "image-plan") { this.dispose(); return }
      this.schedule()
    })
    const writer = subscribeImagePlanSave(client, identity, () => this.schedule())
    const online = onlineManager.subscribe(() => this.schedule())
    this.unsubscribe = () => { cache(); writer(); online() }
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
    if (this.hydrated || this.hydrating || this.resetHeld || this.unavailable()) return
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
    if (!this.active || !this.hydrated || this.cameraHydrated || this.hydrating || this.resetHeld || !this.camera) return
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
    if (this.hydrated && plan && !this.running && !this.resetHeld && plan.revision !== this.revision) {
      const own = command && plan.revision === command.baseRevision + 1 && ["saving", "checking", "saved"].includes(receipt!.phase)
        && planCommandMatches(plan, command)
      if (this.dirty && !own || !viewerStateMatches(plan.document.viewer_state, this.confirmed) && !own) this.localConflict = true
      else {
        this.revision = plan.revision; this.confirmed = plan.document.viewer_state ?? null
        if (this.dirty) this.dirty = !viewerStateMatches(this.latest, this.confirmed)
      }
    }
    if (this.hydrated && !this.displayHeld && !this.hydrating && !this.resetHeld) this.captureDisplay()
    this.publish()
  }
  private schedule() {
    if (this.queued || this.disposed) return
    this.queued = true
    queueMicrotask(() => {
      this.queued = false
      this.observe()
      if (this.requested && !this.running && this.canDrain()) void this.flush()
    })
  }
  private publish() {
    const receipt = this.receipt(), own = isViewerStateCommand(receipt?.edit), phase = this.localConflict ? "conflict" : own ? receipt!.phase : "idle"
    const pending = Boolean(this.running) || own && ["saving", "checking"].includes(phase)
    const ready = this.hydrated && (!this.latest?.camera || this.cameraHydrated) && !this.incompatible && !this.resetHeld && !this.disposed
    const next: VisualState = { ready, dirty: this.dirty, saving: pending, waiting: this.requested && !pending,
      incompatible: this.incompatible, phase,
      canSave: ready && this.active && this.enabled && this.dirty && !pending && resolved(phase),
      canCheck: own && !pending && !this.unavailable(true) && phase === "uncertain",
      canRetry: own && !pending && this.enabled && !this.unavailable(true) && phase === "error",
      canDiscard: this.localConflict || this.dirty && !this.enabled && !pending || own && !pending && ["error", "conflict"].includes(phase) }
    if (JSON.stringify(next) === JSON.stringify(this.state)) return
    this.state = Object.freeze(next); this.listeners.forEach(listener => listener())
  }
  private canDrain() {
    const receipt = this.receipt()
    return this.active && this.enabled && this.hydrated && !this.resetHeld && !this.incompatible && !this.localConflict
      && !this.displayHeld && !this.unavailable() && onlineManager.isOnline()
      && !this.camera?.isInteracting?.()
      && this.plan()?.revision === this.revision
      && resolved(receipt?.phase) && !isImagePlanSaveInFlight(this.client, this.identity)
      && !hasOtherImagePlanDraft(this.client, this.identity.caseId, this.identity.imageId, "viewer")
  }

  activate(enabled: boolean) {
    if (this.disposed) return
    this.active = true; this.enabled = enabled
    this.observe()
  }
  deactivate() {
    this.active = false; this.enabled = false; this.requested = false; this.displayHeld = false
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
  }
  private capture(value: ViewerState) {
    if (!this.active || !this.enabled || !this.hydrated || this.hydrating || this.resetHeld || this.incompatible || this.disposed) return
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
  hasUnsavedChanges() {
    const receipt = this.receipt()
    return this.dirty || isViewerStateCommand(receipt?.edit) && !resolved(receipt?.phase)
  }
  finishInteraction() { this.displayHeld = false; this.camera?.settle(); this.captureDisplay() }
  async flush(): Promise<boolean> {
    if (this.running) return this.running
    this.requested = true
    if (this.displayHeld || this.camera?.isInteracting?.()) { this.publish(); return false }
    this.camera?.settle(); this.captureDisplay(); this.observe()
    if (!this.dirty) { this.requested = false; this.publish(); return !this.incompatible && !this.localConflict }
    if (!this.canDrain() || !this.latest) { this.publish(); return false }
    const generation = this.generation, query = this.client.getQueryCache().find({ queryKey: this.planKey(), exact: true })
    const current = () => !this.disposed && this.active && generation === this.generation
      && query === this.client.getQueryCache().find({ queryKey: this.planKey(), exact: true }) && !isPlanImageDeleted(this.client, this.identity)
    const drain = async () => {
      while (current() && this.dirty && this.latest && this.canDrain()) {
        const command = { kind: "viewer-state-set" as const, baseRevision: this.plan()!.revision, viewerState: structuredClone(this.latest) }
        const result = await requestPlanEditSave(this.client, this.identity, command)
        if (!current()) return false
        if (result.phase !== "saved") {
          if (result.code !== "OPERATION_BLOCKED") this.requested = false
          return false
        }
        this.confirmed = command.viewerState; this.revision = command.baseRevision + 1
        this.dirty = !viewerStateMatches(this.latest, this.confirmed)
      }
      if (!this.dirty) this.requested = false
      return !this.dirty
    }
    this.running = Promise.resolve().then(drain).finally(() => { this.running = null; this.publish(); this.schedule() })
    this.publish()
    return this.running
  }
  async recover(checking: boolean) {
    const command = this.receipt()?.edit
    if (!isViewerStateCommand(command) || !(checking ? this.state.canCheck : this.state.canRetry) || this.unavailable(true)) return false
    const generation = this.generation
    const result = await (checking ? checkImagePlanSave(this.client, this.identity, command!) : requestPlanEditSave(this.client, this.identity, command!))
    if (this.disposed || generation !== this.generation || result.phase !== "saved") { this.publish(); return false }
    this.confirmed = command!.viewerState; this.revision = this.plan()!.revision
    this.dirty = !viewerStateMatches(this.latest, this.confirmed); this.publish()
    return true
  }
  discard() {
    const command = this.receipt()?.edit
    if (isViewerStateCommand(command) && !resolved(this.receipt()?.phase) && !discardPlanEditSave(this.client, this.identity, command!)) return false
    if (this.running || isImagePlanSaveInFlight(this.client, this.identity) || this.unavailable()) return false
    this.requested = false; this.dirty = false; this.localConflict = false; this.hydrated = false; this.cameraHydrated = false
    this.hydrate(); this.restoreCamera(); this.publish(); return this.hydrated
  }
  suspendForReset() { this.resetHeld = true; this.requested = false; this.generation++; this.publish() }
  finishReset(success: boolean) {
    if (this.disposed) return
    if (success) {
      this.latest = this.confirmed = null; this.dirty = false; this.localConflict = false; this.incompatible = false
      this.revision = this.plan()?.revision ?? null; this.hydrated = false; this.cameraHydrated = false
    } else this.resetHeld = false
    this.publish()
  }
  cameraReset() {
    if (!this.resetHeld) return
    this.resetHeld = false; this.hydrated = true; this.cameraHydrated = true; this.latest = { version: 1, camera: this.cameraValue(), display: this.display() }
    this.confirmed = this.plan()?.document.viewer_state ?? null; this.revision = this.plan()?.revision ?? null; this.publish()
  }
  dispose() {
    if (this.disposed) return
    this.disposed = true; this.generation++; this.active = false; this.enabled = false; this.requested = false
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
