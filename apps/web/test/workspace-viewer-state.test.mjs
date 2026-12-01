import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test, { afterEach } from "node:test"
import { QueryClient, onlineManager } from "@tanstack/react-query"
import { imagePlanFixture } from "./fixtures/image-plan.mjs"

registerHooks({ resolve(specifier, context, nextResolve) {
  if (context.parentURL?.includes("/node_modules/")) return nextResolve(specifier, context)
  return nextResolve(specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier) ? `${specifier}.ts` : specifier, context)
} })
const { workspaceViewerState, clearWorkspaceViewerState } = await import("../src/features/cases/lib/workspace-viewer-state.ts")
const { workspacePlanReset } = await import("../src/features/cases/lib/workspace-plan-reset.ts")
const { hasImagePlanDraft } = await import("../src/features/cases/lib/image-plan-draft.ts")
const { createViewerCamera, reduceViewerCamera, getViewerCameraProjection, transformViewerPoint } = await import("../src/features/cases/lib/viewer-camera.ts")
const { applyPlanCommand } = await import("../src/features/cases/schemas/image-plan-command.schema.ts")
const { casesQueryKeys: keys } = await import("../src/features/cases/hooks/cases-query-keys.ts")
const f = imagePlanFixture(), identity = { caseId: f.caseId, imageId: f.identity.imageId }
const originalFetch = globalThis.fetch, clients = []
const tick = () => new Promise(resolve => setImmediate(resolve))
const deferred = () => { let resolve; const promise = new Promise(yes => { resolve = yes }); return { promise, resolve } }
const pose = (extra = {}) => ({ version: 1, camera: { coordinate_space: "ORIGINAL_IMAGE_PIXELS", width_px: 2000, height_px: 1000,
  center: { x: 800, y: 600 }, scale: 0.5, reference_scale: 0.5, rotation_degrees: 90, mirrored: true },
  display: { brightness: 120, contrast: 80, inverted: false }, ...extra })

afterEach(() => { globalThis.fetch = originalFetch; onlineManager.setOnline(true); clients.splice(0).forEach(client => client.clear()) })

function setup(saved = pose(), { enabled = true, attach = true, viewport = { width: 1000, height: 700 } } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } }); clients.push(client)
  let plan = { imageId: identity.imageId, revision: 7, updatedAt: "2026-11-30T15:00:00Z",
    document: { schema_version: 1, calibration: null, objects: [], viewer_state: saved } }
  const planKey = keys.imagePlan(identity.caseId, identity.imageId), displayKey = keys.imageDisplaySettings(identity.caseId, identity.imageId)
  client.setQueryData(planKey, plan)
  const controller = workspaceViewerState(client, identity, "original-2000x1000", { widthPx: 2000, heightPx: 1000 })
  let camera = createViewerCamera({ widthPx: 2000, heightPx: 1000 }, viewport)
  const adapter = { read: () => camera, settle() {}, apply: saved => {
    if (!camera || !getViewerCameraProjection(camera)) return false
    camera = saved ? reduceViewerCamera(camera, { type: "restore", pose: { center: saved.center, scale: saved.scale,
      referenceScale: saved.reference_scale, rotation: saved.rotation_degrees, mirrored: saved.mirrored } })
      : reduceViewerCamera(reduceViewerCamera(camera, { type: "mirror", mirrored: false }), { type: "reset" })
    return true
  } }
  controller.activate(enabled)
  const detach = attach ? controller.attachCamera(adapter) : () => {}
  const commands = [], requests = []
  const server = async (_url, init) => {
    requests.push(init.method)
    if (init.method === "PATCH") {
      const command = JSON.parse(init.body); commands.push(command)
      if (command.baseRevision !== plan.revision) return Response.json({ error: { code: "PLAN_REVISION_CONFLICT", currentRevision: plan.revision } }, { status: 409 })
      plan = { ...plan, revision: plan.revision + 1, document: applyPlanCommand(plan.document, command) }
    }
    return Response.json(plan)
  }
  globalThis.fetch = server
  return { client, controller, adapter, detach, commands, requests, server, planKey, displayKey,
    camera: () => camera, plan: () => plan,
    local: command => { camera = reduceViewerCamera(camera, command); controller.captureCamera(camera) },
    resize: next => { camera = reduceViewerCamera(camera, { type: "resize", viewport: next }); controller.cameraAvailable() },
    setCamera: value => { camera = value },
    setPlan: value => { plan = value; client.setQueryData(planKey, plan) } }
}

test("remote pose restores absolute original pixels and reflection once; reads and viewport changes do not write", async () => {
  const s = setup()
  assert.equal(s.controller.getSnapshot().ready, true)
  assert.deepEqual(s.camera().center, { x: 800, y: 600 })
  assert.equal(s.camera().scale, 0.5); assert.equal(s.camera().referenceScale, 0.5); assert.equal(s.camera().mirrored, true)
  const view = getViewerCameraProjection(s.camera())
  const projected = transformViewerPoint(view.matrix, { x: 1200, y: 650 })
  assert.ok(Math.abs(projected.x - 475) < 1e-9); assert.ok(Math.abs(projected.y - 150) < 1e-9)
  assert.equal(s.client.getQueryData(s.displayKey).brightness, 120)
  s.resize({ width: 600, height: 400 }); await tick()
  assert.equal(s.camera().scale, 0.5); assert.deepEqual(s.camera().center, { x: 800, y: 600 })
  assert.equal(s.controller.getSnapshot().dirty, false)
  assert.equal(await s.controller.flush(), true); assert.deepEqual(s.requests, [])
})

test("visual gestures coalesce locally and a newer pose survives an older ACK using serialized successors", async () => {
  const s = setup(), entered = deferred(), gate = deferred()
  s.local({ type: "pan", delta: { x: 15, y: 10 } }); s.local({ type: "zoom", referenceZoom: 3 })
  assert.equal(hasImagePlanDraft(s.client, identity.caseId, identity.imageId), false)
  assert.deepEqual(s.requests, [])
  globalThis.fetch = async (url, init) => { if (!s.requests.length) { entered.resolve(); await gate.promise }; return s.server(url, init) }
  const pending = s.controller.flush(); await entered.promise
  s.local({ type: "pan", delta: { x: 40, y: -10 } })
  const latest = structuredClone(s.camera())
  s.client.setQueryData(s.displayKey, current => ({ ...current, brightness: 140 })); s.controller.captureDisplay()
  gate.resolve(); assert.equal(await pending, true); await tick()
  assert.equal(s.commands.length, 2)
  assert.deepEqual(s.commands.map(command => command.baseRevision), [7, 8])
  assert.deepEqual(s.camera().center, latest.center)
  assert.deepEqual(s.plan().document.viewer_state.camera.center, latest.center)
  assert.equal(s.plan().document.viewer_state.display.brightness, 140)
  assert.equal(s.controller.getSnapshot().dirty, false)
})

test("visual flush waits for clinical drafts without discarding them or changing their revisions", async () => {
  const s = setup(), draftKey = keys.imageDistanceDraft(identity.caseId, identity.imageId)
  const draft = { kind: "distance-create", id: "6129163f-bd5b-4c56-b7bc-73f7aa114040", baseRevision: 7,
    geometry: { start: { x: 0.2, y: 0.3 }, end: { x: 0.7, y: 0.3 } }, label: null }
  s.client.setQueryData(draftKey, draft)
  s.local({ type: "pan", delta: { x: 25, y: 15 } })
  assert.equal(await s.controller.flush(), false)
  assert.deepEqual(s.requests, []); assert.deepEqual(s.client.getQueryData(draftKey), draft)
  assert.equal(s.controller.getSnapshot().waiting, true)
  s.client.setQueryData(draftKey, null)
  for (let i = 0; i < 8 && !s.commands.length; i++) await tick()
  await tick()
  assert.equal(s.commands.length, 1); assert.equal(s.commands[0].baseRevision, 7)
  assert.equal(s.controller.getSnapshot().dirty, false)
})

test("an own visual ACK keeps a clean selected editor current and never advances edits made during the request", async () => {
  const s = setup(), draftKey = keys.imageDistanceDraft(identity.caseId, identity.imageId)
  const line = { id: "6129163f-bd5b-4c56-b7bc-73f7aa114040", type: "LINE", start: { x: 0.2, y: 0.3 }, end: { x: 0.7, y: 0.3 }, label: null, visible: true, locked: false }
  s.setPlan({ ...s.plan(), document: { ...s.plan().document, objects: [line] } })
  const selected = { kind: "distance-update", id: line.id, baseRevision: 7, geometry: { start: line.start, end: line.end }, label: null, sessionId: "selected" }
  s.client.setQueryData(draftKey, selected)
  assert.equal(hasImagePlanDraft(s.client, identity.caseId, identity.imageId), false)
  s.local({ type: "pan", delta: { x: 10, y: 0 } })
  assert.equal(await s.controller.flush(), true)
  assert.deepEqual(s.client.getQueryData(draftKey), { ...selected, baseRevision: 8 })
  assert.equal(hasImagePlanDraft(s.client, identity.caseId, identity.imageId), false)
  const entered = deferred(), gate = deferred()
  globalThis.fetch = async (url, init) => { entered.resolve(); await gate.promise; return s.server(url, init) }
  s.local({ type: "pan", delta: { x: 15, y: 0 } })
  const pending = s.controller.flush(); await entered.promise
  const changed = { ...s.client.getQueryData(draftKey), geometry: { start: { x: 0.25, y: 0.35 }, end: line.end } }
  s.client.setQueryData(draftKey, changed)
  gate.resolve(); assert.equal(await pending, true)
  assert.deepEqual(s.client.getQueryData(draftKey), changed)
  assert.equal(s.client.getQueryData(draftKey).baseRevision, 8)
  assert.equal(s.plan().revision, 9)
  assert.equal(hasImagePlanDraft(s.client, identity.caseId, identity.imageId), true)
})

test("external revision blocks queued visual intent; explicit discard restores the server pose without an automatic rebase", async () => {
  const s = setup()
  s.local({ type: "pan", delta: { x: 25, y: 0 } })
  const remote = pose({ camera: { ...pose().camera, center: { x: 1400, y: 700 }, rotation_degrees: -45 } })
  s.setPlan({ ...s.plan(), revision: 8, document: { ...s.plan().document, viewer_state: remote } }); await tick()
  assert.equal(s.controller.getSnapshot().phase, "conflict")
  assert.equal(await s.controller.flush(), false); assert.deepEqual(s.requests, [])
  assert.equal(s.controller.discard(), true)
  assert.deepEqual(s.camera().center, remote.camera.center); assert.equal(s.camera().rotation, -45)
  assert.equal(s.controller.getSnapshot().dirty, false)
})

test("an uncertain visual save is checked by GET and keeps a newer local pose for an explicit successor", async () => {
  const s = setup(), before = structuredClone(s.plan())
  let visible = before
  globalThis.fetch = async (url, init) => {
    if (init.method === "PATCH") { await s.server(url, init); throw new Error("network lost") }
    s.requests.push("GET"); return Response.json(visible)
  }
  s.local({ type: "pan", delta: { x: 30, y: 0 } })
  assert.equal(await s.controller.flush(), false)
  assert.equal(s.controller.getSnapshot().phase, "uncertain")
  s.local({ type: "pan", delta: { x: 20, y: 0 } }); const center = { ...s.camera().center }
  s.client.getQueryCache().find({ queryKey: s.planKey, exact: true }).setState({ status: "error", error: new Error("background GET failed") })
  await tick(); assert.equal(s.controller.getSnapshot().canCheck, true)
  visible = s.plan()
  assert.equal(await s.controller.recover(true), true)
  assert.deepEqual(s.requests, ["PATCH", "GET", "GET"])
  assert.deepEqual(s.camera().center, center); assert.equal(s.controller.getSnapshot().dirty, true)
  globalThis.fetch = s.server
  assert.equal(await s.controller.flush(), true); assert.equal(s.commands.length, 2)
  assert.equal(s.commands[1].baseRevision, 8)
})

test("GET recovery cannot hide an incompatible visual ACK that also changed clinical data", async () => {
  const s = setup()
  globalThis.fetch = async (url, init) => {
    const response = await s.server(url, init)
    if (init.method !== "PATCH") return response
    s.setPlan({ ...s.plan(), document: { ...s.plan().document, clinical_validation: {
      status: "DRAFT", orientation_confirmed: true, image_quality_confirmed: false,
      calibration_confirmed: false, anatomical_references_confirmed: false } } })
    return Response.json({ error: { code: "INVALID_RESPONSE", retryable: false, uncertain: true } }, { status: 502 })
  }
  s.local({ type: "pan", delta: { x: 30, y: 0 } })
  assert.equal(await s.controller.flush(), false)
  assert.equal(s.controller.getSnapshot().phase, "conflict")
  assert.equal(s.controller.getSnapshot().dirty, true)
  assert.deepEqual(s.requests, ["PATCH", "GET"])
  assert.equal(s.commands.length, 1)
})

test("StrictMode-style cleanup can reactivate the same controller and final teardown removes its queue", async () => {
  const s = setup()
  clearWorkspaceViewerState(s.client, identity.caseId)
  s.controller.activate(true)
  await tick()
  assert.equal(s.controller.isDisposed(), false)
  assert.equal(workspaceViewerState(s.client, identity, "original-2000x1000", { widthPx: 2000, heightPx: 1000 }) === s.controller, true)
  clearWorkspaceViewerState(s.client, identity.caseId); await tick()
  assert.equal(s.controller.isDisposed(), true)
  assert.equal(workspaceViewerState(s.client, identity, "original-2000x1000", { widthPx: 2000, heightPx: 1000 }) === s.controller, false)
})

test("display-only state works without a measured canvas; invalid matrix and read-only navigation cannot write", async () => {
  const display = setup(pose({ camera: null }), { attach: false })
  display.client.setQueryData(display.displayKey, current => ({ ...current, contrast: 150 })); display.controller.captureDisplay()
  assert.equal(await display.controller.flush(), true)
  assert.equal(display.commands[0].viewerState.camera, null)
  clearWorkspaceViewerState(display.client, identity.caseId)
  const invalid = setup(pose({ camera: { ...pose().camera, width_px: 1000 } }))
  assert.equal(invalid.controller.getSnapshot().incompatible, true)
  assert.equal(await invalid.controller.flush(), false); assert.deepEqual(invalid.requests, [])
  const reader = setup(pose(), { enabled: false })
  reader.local({ type: "pan", delta: { x: 30, y: 0 } })
  assert.equal(reader.controller.getSnapshot().dirty, false); assert.equal(await reader.controller.flush(), true)
  assert.deepEqual(reader.requests, [])
})

test("reset invalidates a queued visual pose and cannot resurrect it after clinical drafts are cleared", async () => {
  const s = setup(), reset = workspacePlanReset(s.client, identity, "original-2000x1000")
  reset.setEnabled(true)
  s.local({ type: "pan", delta: { x: 35, y: 10 } })
  onlineManager.setOnline(false)
  assert.equal(await s.controller.flush(), false)
  assert.equal(await reset.run(), true)
  s.setCamera(createViewerCamera({ widthPx: 2000, heightPx: 1000 }, { width: 1000, height: 700 }))
  s.controller.cameraReset(); onlineManager.setOnline(true); await tick()
  assert.equal(s.plan().document.viewer_state, null)
  assert.equal(s.controller.getSnapshot().dirty, false)
  assert.equal(await s.controller.flush(), true)
  assert.deepEqual(s.commands.map(command => command.kind), ["plan-reset"])
})

test("closing a session cancels automatic draining and old callbacks cannot activate another image context", async () => {
  const s = setup(), gate = deferred(), entered = deferred()
  s.local({ type: "pan", delta: { x: 30, y: 0 } })
  globalThis.fetch = async (url, init) => { entered.resolve(); await gate.promise; return s.server(url, init) }
  const pending = s.controller.flush(); await entered.promise
  s.controller.deactivate(); s.detach(); gate.resolve()
  assert.equal(await pending, false)
  await tick(); assert.equal(s.commands.length, 1)
  assert.equal(s.controller.getSnapshot().canSave, false)
  s.controller.activate(true); s.controller.attachCamera(s.adapter); await tick()
  assert.equal(s.controller.getSnapshot().dirty, false)
  assert.equal(await s.controller.flush(), true); assert.equal(s.commands.length, 1)
  clearWorkspaceViewerState(s.client, identity.caseId)
})

test("a remote update arriving after a visual ACK cannot be used as the revision for a queued successor", async () => {
  const s = setup(), entered = deferred(), gate = deferred()
  s.local({ type: "pan", delta: { x: 30, y: 0 } })
  globalThis.fetch = async (url, init) => { entered.resolve(); await gate.promise; return s.server(url, init) }
  const unsubscribe = s.client.getQueryCache().subscribe(event => {
    if (event.query.queryKey[1] !== "image-plan-save" || event.query.state.data?.phase !== "saved") return
    const current = s.plan()
    if (current.revision !== 8) return
    s.setPlan({ ...current, revision: 9, document: { ...current.document,
      viewer_state: pose({ camera: { ...pose().camera, center: { x: 300, y: 400 } } }) } })
  })
  const pending = s.controller.flush(); await entered.promise
  s.local({ type: "pan", delta: { x: 20, y: 0 } })
  gate.resolve(); assert.equal(await pending, false); await tick()
  assert.equal(s.commands.length, 1)
  assert.equal(s.controller.getSnapshot().phase, "conflict")
  assert.equal(await s.controller.flush(), false); assert.equal(s.commands.length, 1)
  unsubscribe()
})

test("held display adjustments only consolidate at release and never issue a request per input change", async () => {
  const s = setup()
  s.controller.setDisplayInteraction(true)
  for (const brightness of [130, 140, 150]) {
    s.client.setQueryData(s.displayKey, current => ({ ...current, brightness })); await tick()
  }
  assert.equal(s.controller.getSnapshot().dirty, false)
  assert.deepEqual(s.requests, [])
  assert.equal(await s.controller.flush(), false)
  s.controller.setDisplayInteraction(false)
  assert.equal(s.controller.getSnapshot().dirty, true)
  assert.equal(await s.controller.flush(), true)
  assert.equal(s.commands.length, 1); assert.equal(s.commands[0].viewerState.display.brightness, 150)
})
