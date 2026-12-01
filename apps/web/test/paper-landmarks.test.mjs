import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"

registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "paper/dist/paper-core") return nextResolve(`${specifier}.js`, context)
  if (specifier.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(specifier)) return nextResolve(`${specifier}.ts`, context)
  return nextResolve(specifier, context)
} })

const { default: paper } = await import("paper/dist/paper-core.js")
const { PaperLandmarksLayer } = await import("../src/features/cases/lib/paper-landmarks-layer.ts")
const { beginLandmarksDrag, landmarksFromDrag, landmarksFromKeyboard, hitTestLandmarks } = await import("../src/features/cases/lib/landmarks-interaction.ts")
const { layoutLandmarksEditor, layoutLandmarksOverlay } = await import("../src/features/cases/lib/landmarks-overlay-layout.ts")
const { landmarksCommandFromEditor } = await import("../src/features/cases/lib/landmarks-editor.ts")
const { acknowledgeLandmarksAutosave, canContinueLandmarksAutosave } = await import("../src/features/cases/lib/landmarks-autosave.ts")

const dimensions = { widthPx: 1000, heightPx: 500 }
const geometry = { plateau_cranial: { x: 200, y: 100 }, plateau_caudal: { x: 400, y: 150 },
  intercondylar_midpoint: { x: 300, y: 100 }, talus_center: { x: 350, y: 450 } }
const view = { ...dimensions, scale: 1, mirrored: false }
const labels = { degrees: value => `${value.toFixed(1)} degrees`, official: value => `TPA ${value}`,
  preview: value => `Preview ${value}`, pending: "Pending", unavailable: "Unavailable" }
const method = "CONVENTIONAL_FULL_MECHANICAL_AXIS_V1"
const landmarks = { method, ...Object.fromEntries(Object.entries(geometry).map(([name, point]) => [name, { x: point.x / 1000, y: point.y / 500 }])) }

test("TPA retains screen-sized rings and independently picks its two Paper segments", () => {
  const scope = new paper.PaperScope()
  scope.setup(new scope.Size(600, 400))
  scope.view.autoUpdate = false
  const layer = new PaperLandmarksLayer(scope)
  try {
    for (const scale of [0.25, 1, 4]) for (const mirrored of [false, true]) {
      layer.update(undefined, { geometry, editable: true, placement: null, cursor: null, hoveredPart: null },
        { ...dimensions, scale, mirrored }, { color: "green", fontFamily: "sans-serif" })
      const handle = scope.project.getItem({ name: "active-tpa:plateau_cranial" })
      const line = scope.project.getItem({ name: "active-tpa:plateau" })
      assert.equal(handle.radius * scale, 20)
      assert.equal(handle.fillColor.alpha, 0.02)
      assert.equal(line.strokeWidth * scale, 2)
      assert.equal(layer.hitTest(geometry.plateau_cranial), "plateau_cranial")
      assert.equal(layer.hitTest({ x: 325, y: 275 }), "mechanical-axis")
      assert.deepEqual({ x: line.firstSegment.point.x, y: line.firstSegment.point.y }, geometry.plateau_cranial)
    }
    layer.update(undefined, { geometry, editable: false, placement: null, cursor: null, hoveredPart: null }, view, { color: "green", fontFamily: "sans-serif" })
    assert.equal(layer.hitTest(geometry.plateau_cranial), null)
  } finally { scope.remove() }
})

test("grabbing a ring off center preserves the point and moving a line retains the other anatomical axis", () => {
  const origin = { x: 213, y: 107 }
  const drag = beginLandmarksDrag(geometry, "plateau_cranial", origin)
  assert.deepEqual(landmarksFromDrag(drag, origin, dimensions), geometry)
  const moved = landmarksFromDrag(drag, { x: 233, y: 117 }, dimensions)
  assert.deepEqual(moved.plateau_cranial, { x: 220, y: 110 })
  assert.deepEqual(moved.talus_center, geometry.talus_center)
  const line = landmarksFromDrag(beginLandmarksDrag(geometry, "plateau", { x: 300, y: 125 }), { x: 320, y: 135 }, dimensions)
  assert.deepEqual(line.plateau_caudal, { x: 420, y: 160 })
  assert.deepEqual(line.intercondylar_midpoint, geometry.intercondylar_midpoint)
  assert.deepEqual(line.talus_center, geometry.talus_center)
  const clamped = landmarksFromDrag(beginLandmarksDrag(geometry, "mechanical-axis", { x: 325, y: 275 }), { x: 9000, y: 9000 }, dimensions)
  assert.equal(clamped.talus_center.y, 500)
  assert.deepEqual(clamped.plateau_cranial, geometry.plateau_cranial)
  const nudged = landmarksFromKeyboard(geometry, "plateau", { key: "ArrowLeft", shiftKey: false, altKey: false }, dimensions, true)
  assert.equal(nudged.plateau_cranial.x, 201)
  assert.deepEqual(nudged.talus_center, geometry.talus_center)
  assert.equal(hitTestLandmarks({ x: 325, y: 275 }, geometry, { left: 0, top: 0, width: 1000, height: 500 }, dimensions), "mechanical-axis")
})

test("partial creation draws only its available axis and cannot become a save command", () => {
  const partial = { kind: "landmarks-set", baseRevision: 5, activePoint: "plateau_caudal", landmarks: { method, plateau_cranial: landmarks.plateau_cranial } }
  assert.equal(landmarksCommandFromEditor(partial), null)
  const drawing = layoutLandmarksEditor({ geometry: null, editable: true, hoveredPart: null,
    placement: { activePoint: "plateau_caudal", landmarks: { method, plateau_cranial: geometry.plateau_cranial } }, cursor: geometry.plateau_caudal }, view)
  assert.equal(drawing.segments.length, 1)
  assert.equal(drawing.segments[0].name, "plateau")
  assert.equal(drawing.segments[0].provisional, true)
  assert.equal(drawing.points.length, 2)
})

test("saved and preview values retain provenance and unavailable official values stay unavailable", () => {
  const saved = { landmarks, revision: 7, result: { tpa: { status: "available", degrees: 22.5 } } }
  assert.equal(layoutLandmarksOverlay({ saved }, view, labels).value, "TPA 22.5 degrees")
  const preview = layoutLandmarksOverlay({ saved, labelOnly: true, preview: { geometry: landmarks, values: { tpaDegrees: 24 } } }, view, labels)
  assert.equal(preview.source, "preview")
  assert.equal(preview.value, "Preview 24.0 degrees")
  assert.equal(preview.segments.length, 0)
  assert.equal(layoutLandmarksOverlay({ saved: { ...saved, result: { tpa: { status: "unavailable" } } } }, view, labels).value, "Unavailable")
  assert.equal(layoutLandmarksOverlay({ saved, valueVisible: false }, view, labels).label, null)
})

test("an earlier save advances only its acknowledged revision and retains newer local points", () => {
  const command = { kind: "landmarks-set", baseRevision: 5, landmarks }
  const newer = { ...landmarks, talus_center: { x: 0.37, y: 0.91 } }
  const editor = { ...command, landmarks: newer, activePoint: "talus_center", sessionId: "local-session", localSequence: 3,
    autosave: { sequence: 3, dueAt: 0 } }
  const confirmed = { imageId: "image", revision: 6, document: { objects: [], tplo_landmarks: landmarks } }
  assert.equal(canContinueLandmarksAutosave(editor, command, { ...confirmed, revision: 5 }, { phase: "saving" }), true)
  const acknowledged = acknowledgeLandmarksAutosave(editor, command, confirmed)
  assert.equal(acknowledged.baseRevision, 6)
  assert.deepEqual(acknowledged.landmarks, newer)
  assert.equal(acknowledged.activePoint, "talus_center")
  assert.equal(acknowledged.sessionId, "local-session")
  assert.equal(landmarksCommandFromEditor(acknowledged).baseRevision, 6)
  assert.deepEqual(Object.keys(landmarksCommandFromEditor(acknowledged)).sort(), ["baseRevision", "kind", "landmarks"])
  assert.equal(acknowledgeLandmarksAutosave(editor, command, { ...confirmed, revision: 8 }).autosave.paused, true)
  assert.equal(acknowledgeLandmarksAutosave(editor, command, { ...confirmed, document: { objects: [], tplo_landmarks: newer } }).autosave.paused, true)
  assert.equal(canContinueLandmarksAutosave(editor, command, confirmed, { phase: "conflict" }), false)
})

test("the shared writer acknowledges a delayed response without clearing a newer TPA adjustment", { timeout: 5000 }, async () => {
  const { QueryClient } = await import("@tanstack/react-query")
  const { imagePlanFixture, publishedPopulatedDocument } = await import("./fixtures/image-plan.mjs")
  const { requestPlanEditSave } = await import("../src/features/cases/lib/image-plan-saving.ts")
  const { applyPlanCommand } = await import("../src/features/cases/schemas/image-plan-command.schema.ts")
  const { casesQueryKeys: keys } = await import("../src/features/cases/hooks/cases-query-keys.ts")
  const f = imagePlanFixture(), identity = { caseId: f.caseId, imageId: f.identity.imageId }
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })
  const planKey = keys.imagePlan(identity.caseId, identity.imageId), draftKey = keys.imageLandmarksDraft(identity.caseId, identity.imageId)
  const initial = f.publicPlan(f.persist({ base_revision: 7, document: { ...publishedPopulatedDocument(f), calibration: f.line, tplo_landmarks: landmarks } }))
  const submitted = { ...landmarks, talus_center: { x: 0.36, y: 0.89 } }
  const command = { kind: "landmarks-set", baseRevision: initial.revision, landmarks: submitted }
  const editor = { ...command, activePoint: "talus_center", sessionId: "active-session", localSequence: 1, autosave: { sequence: 1, dueAt: 0 } }
  client.setQueryData(planKey, initial)
  client.setQueryData(draftKey, editor)
  let respond, didStart
  const response = new Promise(resolve => { respond = resolve }), started = new Promise(resolve => { didStart = resolve })
  let requests = 0
  try {
    const saving = requestPlanEditSave(client, identity, command, { fetchImpl: async (_url, init) => {
      requests += 1
      assert.equal(init.method, "PATCH")
      assert.deepEqual(JSON.parse(init.body), command)
      didStart()
      return response
    } })
    await started
    const newer = { ...editor, landmarks: { ...submitted, talus_center: { x: 0.39, y: 0.94 } }, localSequence: 2, autosave: { sequence: 2, dueAt: 0 } }
    client.setQueryData(draftKey, newer)
    respond(Response.json({ ...initial, revision: initial.revision + 1, document: applyPlanCommand(initial.document, command) }))
    const result = await saving
    assert.equal(result.phase, "saved")
    assert.equal(requests, 1)
    const retained = client.getQueryData(draftKey)
    assert.deepEqual(retained.landmarks, newer.landmarks)
    assert.equal(retained.baseRevision, initial.revision + 1)
    assert.equal(retained.autosave.sequence, 2)
    assert.deepEqual(client.getQueryData(planKey).document.tplo_landmarks, submitted)
    assert.equal(landmarksCommandFromEditor(retained).landmarks.talus_center.x, 0.39)
  } finally { client.clear() }
})
