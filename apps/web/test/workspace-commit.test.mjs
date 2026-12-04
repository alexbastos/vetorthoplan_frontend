import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"
import { imagePlanFixture, publishedPopulatedDocument } from "./fixtures/image-plan.mjs"

registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "server-only") return { shortCircuit: true, url: "data:text/javascript," }
  if (context.parentURL?.includes("/node_modules/")) return nextResolve(specifier, context)
  return nextResolve(specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier) ? `${specifier}.ts` : specifier, context)
} })
const { saveImagePlanEditForBff } = await import("../src/lib/server/image-plan-bff.ts")
const { SavePlanEditSchema, planEditBodyLimit } = await import("../src/features/cases/schemas/image-plan-command.schema.ts")
const { WorkspacePlanChanges } = await import("../src/features/cases/lib/workspace-plan-changes.ts")

const { recalibrationChanges } = await import("../src/features/cases/lib/local-calibration.ts")

const f = imagePlanFixture(), { caseId, identity: { imageId } } = f
const uuid = suffix => `00000000-0000-4000-8000-000000000${suffix}`
const A = uuid("a01"), B = uuid("b01"), C = uuid("c01"), IMPLANT = uuid("902"), TPLO = uuid("901")
const point = (x, y) => ({ x, y })
const line = (id, y, extra = {}) => ({ id, type: "LINE", start: point(0.1, y), end: point(0.4, y), label: null, visible: true, locked: false, ...extra })
const implant = { id: IMPLANT, type: "IMPLANT", visible: true, locked: false, catalog_item_id: uuid("abc"), position: point(0.5, 0.5),
  rotation_degrees: 12, scale: 1, opacity: 0.8, variant: "Synthetic", view: "Lateral" }
const calibration = f.persist({ base_revision: 0, document: { ...f.initial.document, calibration: f.line } }).document.calibration
const viewerState = { version: 1, camera: null, display: { brightness: 120, contrast: 90, inverted: true } }
const moveLine = (id, y, extra = {}) => ({ kind: "distance-update", id, start: point(0.1, y), end: point(0.4, y), ...extra })
const createLine = (id, y, extra = {}) => ({ kind: "distance-create", id, start: point(0.1, y), end: point(0.4, y), label: null, ...extra })
const removeLine = id => ({ kind: "distance-delete", id })

function stored(objects = [line(A, 0.1), line(C, 0.3), implant], extra = {}) {
  const populated = publishedPopulatedDocument(f)
  return { ...f.initial, revision: 8, updated_at: "2026-12-03T12:00:00Z",
    document: { ...populated, calibration: structuredClone(calibration), objects, ...extra } }
}
function commit(plan, edits, extra = {}) {
  const changes = new WorkspacePlanChanges(f.publicPlan(structuredClone(plan)))
  for (const edit of edits) assert.equal(changes.stage([edit]), "staged")
  return { kind: "workspace-commit", baseRevision: plan.revision, changes: changes.capture()?.changes ?? [], ...extra }
}
async function execute(input, plan = stored(), { image = f.readyImage, answer = document => document } = {}) {
  const writes = []
  const result = await saveImagePlanEditForBff(caseId, imageId, input, async () => ({ status: 200, data: image }),
    async () => ({ status: 200, data: plan }), async (_path, payload) => {
      writes.push(payload)
      return { status: 200, data: { ...plan, revision: payload.base_revision + 1, document: answer(structuredClone(payload.document)) } }
    })
  return { result, writes }
}
const refused = ({ result, writes }, status, code) => {
  assert.equal(result.status, status); assert.equal(result.body.error.code, code); assert.equal(writes.length, 0)
}

test("several objects, references and the visual state are saved by one write", async () => {
  const plan = stored(), landmarks = { ...plan.document.tplo_landmarks, talus_center: point(0.45, 0.9) }
  const { result, writes } = await execute(commit(plan, [moveLine(A, 0.2), createLine(B, 0.5, { selectedQuads: [{ otherLineId: A, selected: 2 }] }),
    removeLine(C), { kind: "landmarks-set", landmarks }], { viewerState }), plan)
  assert.equal(result.status, 200)
  assert.equal(writes.length, 1)
  const { document, base_revision } = writes[0]
  assert.equal(base_revision, 8)
  assert.deepEqual(document.objects.map(object => object.id), [A, IMPLANT, B])
  assert.equal(document.objects[0].start.y, 0.2)
  assert.deepEqual(document.objects[0].selectedQuads, [{ otherLineId: B, selected: 2 }])
  assert.deepEqual(document.objects[1], implant)
  assert.deepEqual(document.tplo_landmarks, landmarks)
  assert.equal(Object.hasOwn(document, "tplo_measurement"), false)
  assert.deepEqual(document.viewer_state, viewerState)
  for (const field of ["calibration", "tplo", "clinical_validation", "radiographic_quality", "additional_measurements"]) {
    assert.deepEqual(document[field], plan.document[field], field)
  }
})

test("a stale revision is a conflict and writes nothing", async () => {
  const plan = stored(), input = commit(plan, [moveLine(A, 0.2)])
  refused(await execute(input, { ...plan, revision: 9 }), 409, "PLAN_REVISION_CONFLICT")
})

test("the browser cannot send documents, results or empty commits", () => {
  const valid = commit(stored(), [moveLine(A, 0.2)]), [change] = valid.changes
  assert.equal(SavePlanEditSchema.safeParse(valid).success, true)
  for (const invalid of [
    { ...valid, document: {} }, { ...valid, changes: [] }, { ...valid, changes: [change, change] },
    { ...valid, changes: [{ ...change, after: { ...change.after, measurement: { status: "CALCULATED" } } }] },
  ]) assert.equal(SavePlanEditSchema.safeParse(invalid).success, false)
  assert.equal(planEditBodyLimit("workspace-commit"), 2 * 1024 * 1024)
})

test("a locked object refuses the whole commit", async () => {
  const input = commit(stored(), [moveLine(A, 0.2), moveLine(C, 0.4)])
  refused(await execute(input, stored([line(A, 0.1), line(C, 0.3, { locked: true }), implant])), 400, "VALIDATION_ERROR")
})

test("deleting a line clears the quadrant kept by a locked partner", async () => {
  const plan = stored([line(A, 0.1, { selectedQuads: [{ otherLineId: C, selected: 3 }] }),
    line(C, 0.3, { locked: true, selectedQuads: [{ otherLineId: A, selected: 3 }] })])
  const { result, writes } = await execute(commit(plan, [removeLine(A)]), plan)
  assert.equal(result.status, 200)
  assert.deepEqual(writes[0].document.objects.map(object => [object.id, object.locked, object.selectedQuads]), [[C, true, []]])
})

test("a hidden line can still be edited", async () => {
  const plan = stored([line(A, 0.1, { visible: false })])
  const { result, writes } = await execute(commit(plan, [moveLine(A, 0.2)]), plan)
  assert.equal(result.status, 200)
  assert.equal(writes[0].document.objects[0].visible, false)
})

test("inputs that contradict the confirmed plan are refused", async () => {
  const move = commit(stored(), [moveLine(A, 0.2)]), create = commit(stored(), [createLine(B, 0.5)])
  refused(await execute(move, stored([line(A, 0.9), line(C, 0.3)])), 400, "VALIDATION_ERROR")
  refused(await execute(move, stored([line(C, 0.3)])), 400, "VALIDATION_ERROR")
  refused(await execute(create, stored([line(A, 0.1), { ...implant, id: B }])), 400, "VALIDATION_ERROR")
})

test("a quadrant choice without its reciprocal pair is refused", async () => {
  const input = commit(stored(), [moveLine(A, 0.1, { selectedQuads: [{ otherLineId: C, selected: 2 }] })])
  refused(await execute({ ...input, changes: input.changes.filter(change => change.id === A) }), 400, "VALIDATION_ERROR")
})

test("a commit cannot exceed 500 objects", async () => {
  const many = Array.from({ length: 500 }, (_, index) => line(`00000000-0000-4000-8000-${String(index).padStart(12, "0")}`, 0.1))
  const input = commit(stored(many.slice(1)), [createLine(B, 0.5)])
  refused(await execute(input, stored(many)), 400, "VALIDATION_ERROR")
})

test("measurements keep requiring a calibrated image with supported geometry", async () => {
  const plan = stored(undefined, { calibration: null })
  for (const edits of [[moveLine(A, 0.2)], [removeLine(A)]]) refused(await execute(commit(plan, edits), plan), 409, "CALIBRATION_REQUIRED")
  const input = commit(stored(), [moveLine(A, 0.2)])
  refused(await execute(input, stored(), { image: { ...f.readyImage, width_px: null } }), 409, "IMAGE_DIMENSIONS_REQUIRED")
  refused(await execute(input, stored(), { image: { ...f.readyImage, kind: "DICOM", pixel_spacing_mm: [0.1, 0.2] } }), 409, "CALIBRATION_GEOMETRY_UNSUPPORTED")
})

test("a purely visual commit needs no calibration and accepts no clinical change", async () => {
  const plan = stored(undefined, { calibration: null }), input = { kind: "workspace-commit", baseRevision: 8, changes: [], viewerState }
  const { result, writes } = await execute(input, plan)
  assert.equal(result.status, 200)
  assert.deepEqual(writes[0].document, { ...plan.document, viewer_state: viewerState })
  const changed = await execute(input, plan, { answer: document => ({ ...document, clinical_validation: null }) })
  assert.equal(changed.result.body.error.code, "INVALID_RESPONSE")
})

test("a saved camera must describe the original image", async () => {
  const camera = { coordinate_space: "ORIGINAL_IMAGE_PIXELS", width_px: 10, height_px: 10, center: point(5, 5), scale: 1,
    reference_scale: 1, rotation_degrees: 0, mirrored: false }
  refused(await execute(commit(stored(), [moveLine(A, 0.2)], { viewerState: { ...viewerState, camera } })), 400, "VALIDATION_ERROR")
})

test("a response that loses part of the plan is uncertain, while new official results are accepted", async () => {
  const input = commit(stored(), [moveLine(A, 0.2)])
  const recalculated = await execute(input, stored(), { answer: document => ({ ...document, objects: document.objects.map(object =>
    object.type === "LINE" ? { ...object, measurement: { status: "CALCULATED", values: { length: 12 }, units: { length: "mm" } } } : object) }) })
  assert.equal(recalculated.result.status, 200)
  for (const answer of [
    document => ({ ...document, objects: document.objects.filter(object => object.id !== A) }),
    document => ({ ...document, objects: document.objects.filter(object => object.id !== C) }),
    document => ({ ...document, objects: document.objects.filter(object => object.id !== IMPLANT) }),
    document => ({ ...document, viewer_state: viewerState }),
  ]) {
    const { result } = await execute(input, stored(), { answer })
    assert.equal(result.body.error?.code, "INVALID_RESPONSE")
    assert.equal(result.body.error.uncertain, true)
  }
})

test("a TPLO edit drops its stale simulation and preserves its presentation", async () => {
  const tplo = publishedPopulatedDocument(f).objects.find(object => object.id === TPLO), plan = stored([tplo])
  const { writes } = await execute(commit(plan, [{ kind: "tplo-update", id: TPLO, center: tplo.center, edge: point(0.6, 0.5),
    rotation_degrees: 5, fragment: tplo.fragment }]), plan)
  const [saved] = writes[0].document.objects
  assert.equal(saved.rotation_degrees, 5)
  assert.equal(Object.hasOwn(saved, "simulation"), false)
  assert.equal(saved.label, tplo.label)
})

test("a new scale is applied locally, undoes the cut and is saved with the pending measures", async () => {
  const dimensions = { widthPx: f.readyImage.width_px, heightPx: f.readyImage.height_px }
  const saw = { id: TPLO, type: "TPLO", center: point(0.5, 0.5), edge: point(0.6, 0.5), rotation_degrees: 12, label: null, visible: true, locked: false,
    fragment: { points: [point(0.4, 0.4), point(0.6, 0.4), point(0.5, 0.6)], label: null } }
  const measured = line(A, 0.1, { measurement: { status: "CALCULATED", calibration_id: calibration.result.calibration_id, values: { length: 30 }, units: { length: "mm" } } })
  const plan = stored([measured, saw]), changes = new WorkspacePlanChanges(f.publicPlan(structuredClone(plan)), dimensions)
  const { result: _result, ...reference } = calibration, next = { ...reference, known_length_mm: reference.known_length_mm * 2 }
  changes.stage([createLine(B, 0.5)])
  assert.equal(changes.stage(recalibrationChanges(changes.getSnapshot().document, next, dimensions)), "staged")

  const local = changes.getSnapshot().document, cut = local.objects.find(object => object.id === TPLO)
  const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9 * Math.abs(expected), `${actual} ~ ${expected}`)
  close(local.calibration.result.mm_per_pixel, calibration.result.mm_per_pixel * 2)
  assert.equal(local.objects[0].measurement, undefined)
  assert.deepEqual([cut.fragment, cut.rotation_degrees, cut.center], [null, 0, saw.center])
  // Twice the millimetres per pixel: the same saw takes half the pixels.
  close(cut.edge.x - cut.center.x, 0.05)

  const capture = changes.capture()
  const { result, writes } = await execute({ kind: "workspace-commit", baseRevision: capture.baseRevision, changes: capture.changes }, plan)
  assert.equal(result.status, 200)
  assert.equal(writes.length, 1)
  assert.deepEqual(writes[0].document.calibration, next)
  assert.deepEqual(writes[0].document.objects.map(object => object.id), [A, TPLO, B])
  assert.equal(changes.acknowledge(capture, result.body), true)
  assert.equal(changes.getSnapshot().dirty, false)
})
