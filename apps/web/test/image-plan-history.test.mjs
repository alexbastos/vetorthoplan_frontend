import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"
import { imagePlanFixture } from "./fixtures/image-plan.mjs"

registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "server-only") return { shortCircuit: true, url: "data:text/javascript," }
  if (context.parentURL?.includes("/node_modules/")) return nextResolve(specifier, context)
  return nextResolve(specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier) ? `${specifier}.ts` : specifier, context)
} })

const { HistoryRestoreSchema, historyInputs, historyChanges, applyHistoryRestore, historyRestoreMatches } = await import("../src/features/cases/schemas/image-plan-history.schema.ts")
const { MAX_PLAN_EDIT_BODY_BYTES, planEditBodyLimit } = await import("../src/features/cases/schemas/image-plan-command.schema.ts")
const { saveImagePlanEditForBff } = await import("../src/lib/server/image-plan-bff.ts")
const f = imagePlanFixture(), { caseId, identity: { imageId } } = f
const lineAId = "00000000-0000-4000-8000-000000000a01"
const lineBId = "00000000-0000-4000-8000-000000000b01"
const implantId = "00000000-0000-4000-8000-000000000c01"
const point = (x, y) => ({ x, y })
const line = (id, start, end, selectedQuads = [], extras = {}) => ({ id, type: "LINE", start, end, selectedQuads, visible: true, locked: false, ...extras })
const quadA = { otherLineId: lineBId, selected: 2 }, quadB = { otherLineId: lineAId, selected: 2 }
const implant = { id: implantId, type: "IMPLANT", visible: true, locked: false, catalog_item_id: "00000000-0000-4000-8000-000000000c02",
  position: point(0.7, 0.4), rotation_degrees: 0, scale: 1, opacity: 1 }
const document = (objects, fields = {}) => ({ ...structuredClone(f.initial.document), objects, ...fields })
const read = data => async () => ({ status: 200, data })
const forbidden = () => assert.fail("invalid history must not write")

test("history snapshots contain canonical editable inputs only", () => {
  const source = document([
    line(lineAId, point(0.1, 0.2), point(0.4, 0.5), [quadA], {
      measurement: { status: "CALCULATED", values: { length: 33 }, units: { length: "mm" } },
    }),
    line(lineBId, point(0.4, 0.2), point(0.4, 0.8), [quadB]),
    { id: "00000000-0000-4000-8000-000000000d01", type: "TPLO", visible: true, locked: false, center: point(0.5, 0.5), edge: point(0.6, 0.5),
      rotation_degrees: 12, fragment: { points: [point(0.2, 0.2), point(0.4, 0.2), point(0.3, 0.4)] },
      measurement: { status: "CALCULATED", values: {}, units: {} }, simulation: { status: "SIMULATED" } },
    implant,
  ], {
    calibration: { ...f.line, result: { calibration_id: "a".repeat(64), reference_length_px: 20, mm_per_pixel: 1 } },
    radiographic_quality: {},
    tplo: { laterality: "RIGHT", projection: "UNKNOWN", image_quality: "ACCEPTABLE", eligibility: "ELIGIBLE", eligibility_reasons: ["reviewed"], notes: "server note" },
    tplo_landmarks: null,
    clinical_validation: { status: "APPROVED", orientation_confirmed: true, image_quality_confirmed: true, calibration_confirmed: true,
      anatomical_references_confirmed: true, audit: [{ decision: "APPROVED", actor_id: "00000000-0000-4000-8000-000000000777",
        reviewed_at: "2026-10-27T10:00:00Z", protocol_version: "synthetic" }] },
  })
  const inputs = historyInputs(source)
  assert.equal(inputs.objects.length, 3)
  assert.deepEqual(inputs.objects[0], { id: lineAId, type: "LINE", start: point(0.1, 0.2), end: point(0.4, 0.5), label: null, selectedQuads: [quadA] })
  assert.deepEqual(inputs.objects[2].fragment, { points: [point(0.2, 0.2), point(0.4, 0.2), point(0.3, 0.4)], label: null })
  assert.deepEqual(inputs.quality, { true_lateral: "NOT_ASSESSED", femoral_condyles_superimposed: "NOT_ASSESSED",
    stifle_and_tarsus_included: "NOT_ASSESSED", tibial_axis_centered: "NOT_ASSESSED", tibial_plateau_visible: "NOT_ASSESSED", notes: null })
  assert.deepEqual(inputs.parameters, { laterality: "RIGHT", projection: "UNKNOWN" })
  assert.equal(JSON.stringify(inputs).includes("measurement"), false)
  assert.equal(JSON.stringify(inputs).includes("simulation"), false)
  assert.equal(JSON.stringify(inputs).includes("audit"), false)
  assert.equal(JSON.stringify(inputs.objects).includes(implantId), false)
  assert.deepEqual(inputs.objectOrder, source.objects.map(object => object.id))
})

test("history restore has a 2 MiB hard budget while ordinary command budgets stay small", () => {
  const changes = Array.from({ length: 450 }, (_, index) => ({ target: "object", id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    before: null, after: { id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, type: "CIRCLE",
      center: point(0.2, 0.3), edge: point(0.4, 0.5), label: null }, index }))
  const command = HistoryRestoreSchema.parse({ kind: "history-restore", baseRevision: 0, changes })
  const bytes = new TextEncoder().encode(JSON.stringify(command)).byteLength
  assert.ok(bytes > 64 * 1024)
  assert.ok(bytes <= 2 * 1024 * 1024)
  assert.equal(MAX_PLAN_EDIT_BODY_BYTES, 2 * 1024 * 1024)
  assert.equal(planEditBodyLimit("history-restore"), 2 * 1024 * 1024)
  assert.equal(planEditBodyLimit("radiographic-quality"), 12 * 1024)
  assert.equal(planEditBodyLimit("distance-delete"), 4 * 1024)
})

test("atomic restore clears reciprocal quadrants, removes stale geometry results, preserves unrelated objects and metadata", () => {
  const current = document([
    line(lineAId, point(0.1, 0.2), point(0.4, 0.5), [quadA], {
      measurement: { status: "CALCULATED", values: { length: 33 }, units: { length: "mm" } },
    }),
    line(lineBId, point(0.4, 0.2), point(0.4, 0.8), [quadB], {
      measurement: { status: "CALCULATED", values: { length: 28 }, units: { length: "mm" } },
    }), implant,
  ], { clinical_validation: { status: "DRAFT", orientation_confirmed: false, image_quality_confirmed: false,
    calibration_confirmed: false, anatomical_references_confirmed: false,
    audit: [{ decision: "APPROVED", actor_id: "00000000-0000-4000-8000-000000000777", reviewed_at: "2026-10-27T10:00:00Z", protocol_version: "keep" }] } })
  const desired = structuredClone(current)
  desired.objects[0].start = point(0.12, 0.22)
  desired.objects[0].selectedQuads = []
  desired.objects[1].selectedQuads = []
  const changes = historyChanges(historyInputs(current), historyInputs(desired))
  const command = HistoryRestoreSchema.parse({ kind: "history-restore", baseRevision: 7, changes })
  const restored = applyHistoryRestore(current, command)
  assert.deepEqual(restored.objects.map(object => object.id), [lineAId, lineBId, implantId])
  assert.deepEqual(restored.objects[0].selectedQuads, [], "history [] means clear the complete crossing list")
  assert.deepEqual(restored.objects[1].selectedQuads, [])
  assert.equal(restored.objects[0].measurement, undefined, "changed geometry drops its stale result")
  assert.deepEqual(restored.objects[1].measurement.values, { length: 28 }, "quadrant-only change keeps measurement")
  assert.deepEqual(restored.objects[2], implant)
  assert.deepEqual(restored.clinical_validation.audit, current.clinical_validation.audit)

  const inverse = historyChanges(historyInputs(restored), historyInputs(current))
  const reversed = applyHistoryRestore(restored, { kind: "history-restore", baseRevision: 8, changes: inverse })
  assert.deepEqual(reversed.objects[0].start, point(0.1, 0.2))
  assert.equal(reversed.objects[0].measurement, undefined, "inverse geometry never resurrects a server result")
})

test("restore validates deletion references, target visibility and locked state atomically", () => {
  const current = document([line(lineAId, point(0.1, 0.2), point(0.4, 0.5), [quadA]), line(lineBId, point(0.4, 0.2), point(0.4, 0.8), [quadB])])
  const noA = document([line(lineBId, point(0.4, 0.2), point(0.4, 0.8), [quadB])])
  const broken = historyChanges(historyInputs(current), historyInputs(noA))
  assert.throws(() => applyHistoryRestore(current, { kind: "history-restore", baseRevision: 0,
    changes: broken.filter(change => change.id !== lineBId) }), /final history object graph is invalid/i)

  for (const flag of ["locked", "visible"]) {
    const guarded = document([line(lineAId, point(0.1, 0.2), point(0.4, 0.5), [], { [flag]: flag === "locked" })])
    const moved = structuredClone(guarded); moved.objects[0].start = point(0.12, 0.22)
    const command = { kind: "history-restore", baseRevision: 0, changes: historyChanges(historyInputs(guarded), historyInputs(moved)) }
    assert.throws(() => applyHistoryRestore(guarded, command), flag === "locked" ? /locked/i : /hidden/i)
  }
})

test("BFF sends calibration plus restored object inputs in one full-plan CAS PUT", async () => {
  const before = document([])
  const seededLine = { id: lineAId, type: "LINE", start: f.line.start, end: f.line.end, label: "Restored line", selectedQuads: [] }
  const after = document([seededLine], { calibration: f.line })
  const command = { kind: "history-restore", baseRevision: 0, changes: historyChanges(historyInputs(before), historyInputs(after)) }
  let writes = 0
  const result = await saveImagePlanEditForBff(caseId, imageId, command, read(f.readyImage), read(f.initial), async (path, payload) => {
    writes++
    assert.deepEqual(path, { image_id: imageId })
    assert.deepEqual(Object.keys(payload).sort(), ["base_revision", "document"])
    assert.equal(payload.base_revision, 0)
    assert.deepEqual(payload.document.calibration, f.line)
    assert.deepEqual(payload.document.objects, [{ ...seededLine, visible: true, locked: false }])
    assert.equal("measurement" in payload.document.objects[0], false)
    assert.equal("revision" in payload.document, false)
    assert.equal("clinical_validation" in payload.document, true)
    return { status: 200, data: f.persist(payload) }
  })
  assert.equal(result.status, 200)
  assert.equal(result.body.revision, 1)
  assert.equal(writes, 1)
})

test("BFF rejects forged input, stale before state and invalid target locks before PUT", async () => {
  const before = document([line(lineAId, point(0.1, 0.2), point(0.4, 0.5))])
  const after = structuredClone(before); after.objects[0].start = point(0.12, 0.22)
  const command = { kind: "history-restore", baseRevision: 3, changes: historyChanges(historyInputs(before), historyInputs(after)) }
  for (const invalid of [
    { ...command, changes: command.changes.map(change => change.target === "object" ? { ...change, after: { ...change.after, measurement: {} } } : change) },
    { ...command, changes: command.changes.map(change => change.target === "object" ? { ...change, after: { ...change.after, visible: false } } : change) },
  ]) assert.equal((await saveImagePlanEditForBff(caseId, imageId, invalid, forbidden, forbidden, forbidden)).status, 400)

  const stale = f.persist({ base_revision: 2, document: document([line(lineAId, point(0.2, 0.2), point(0.4, 0.5))], { calibration: f.line }) })
  const drift = await saveImagePlanEditForBff(caseId, imageId, command, read(f.readyImage), read(stale), forbidden)
  assert.equal(drift.status, 400)

  const locked = f.persist({ base_revision: 2, document: document([line(lineAId, point(0.1, 0.2), point(0.4, 0.5), [], { locked: true })], { calibration: f.line }) })
  const denied = await saveImagePlanEditForBff(caseId, imageId, command, read(f.readyImage), read(locked), forbidden)
  assert.equal(denied.status, 400)
})


test("deletion and recreation retain each supported object's UUID and position around opaque implants", () => {
  const objects = [line(lineAId, point(0.1, 0.2), point(0.4, 0.5)),
    { id: lineAId, type: "ANGLE", start: point(0.1, 0.2), vertex: point(0.3, 0.5), end: point(0.8, 0.7), visible: true, locked: false },
    { id: lineAId, type: "CIRCLE", center: point(0.5, 0.5), edge: point(0.6, 0.5), visible: true, locked: false },
    { id: lineAId, type: "TPLO", center: point(0.5, 0.5), edge: point(0.6, 0.5), rotation_degrees: 15, visible: true, locked: false,
      fragment: { points: [point(0.2, 0.2), point(0.8, 0.2), point(0.5, 0.8)], label: "Contour" },
      simulation: { status: "CALIBRATION_REQUIRED" } }]
  for (const object of objects) for (const index of [0, 1]) {
    const original = document(index === 0 ? [object, implant] : [implant, object])
    const removed = document([implant])
    const command = { kind: "history-restore", baseRevision: 1, changes: historyChanges(historyInputs(original), historyInputs(removed)) }
    const gone = applyHistoryRestore(original, command)
    assert.deepEqual(gone.objects, [implant])
    const restored = applyHistoryRestore(gone, { kind: "history-restore", baseRevision: 2,
      changes: historyChanges(historyInputs(gone), historyInputs(original)) })
    assert.deepEqual(restored.objects.map(object => object.id), original.objects.map(object => object.id))
    assert.deepEqual(historyInputs(restored), historyInputs(original))
    assert.equal(restored.objects[index].measurement, undefined)
    assert.equal(restored.objects[index].simulation, undefined)
    assert.deepEqual(restored.objects[1 - index], implant)
  }
})

test("scalar history restores nulls and removes absent parameter inputs without restoring derived fields", () => {
  const original = document([], { calibration: f.line,
    tplo: { laterality: "RIGHT", projection: "MEDIOLATERAL", image_quality: "LIMITED", eligibility: "PENDING", notes: "current metadata" },
    tplo_landmarks: { method: "MEDIAL_CONDYLE_CRANIAL_CRUCIATE_FULL_AXIS_V1", plateau_cranial: point(0.2, 0.2), plateau_caudal: point(0.5, 0.2),
      intercondylar_midpoint: point(0.4, 0.3), talus_center: point(0.4, 0.9) }, radiographic_quality: {} })
  const metadataChange = { kind: "history-restore", baseRevision: 0, changes: [
    { target: "parameters", before: historyInputs(original).parameters, after: { laterality: "LEFT" } },
  ] }
  const defaulted = applyHistoryRestore(original, metadataChange)
  assert.equal(defaulted.tplo.projection, "UNKNOWN")
  assert.equal(historyRestoreMatches(defaulted, metadataChange), true)
  const edited = structuredClone(original); edited.tplo.target_slope_degrees = 6; edited.tplo.blade_diameter_mm = 30
  const back = applyHistoryRestore(edited, { kind: "history-restore", baseRevision: 1,
    changes: historyChanges(historyInputs(edited), historyInputs(original)) })
  assert.equal(Object.hasOwn(back.tplo, "target_slope_degrees"), false)
  assert.equal(Object.hasOwn(back.tplo, "blade_diameter_mm"), false)
  assert.equal(back.tplo.notes, "current metadata")
  const empty = document([], { radiographic_quality: null })
  const cleared = applyHistoryRestore(original, { kind: "history-restore", baseRevision: 2,
    changes: historyChanges(historyInputs(original), historyInputs(empty)) })
  assert.equal(cleared.tplo, null); assert.equal(cleared.calibration, null)
  assert.equal(cleared.tplo_landmarks, null); assert.equal(cleared.radiographic_quality, null)
  const restored = applyHistoryRestore(cleared, { kind: "history-restore", baseRevision: 3,
    changes: historyChanges(historyInputs(cleared), historyInputs(original)) })
  assert.deepEqual(historyInputs(restored), historyInputs(original))
  assert.equal(restored.calibration.result, undefined)
  assert.equal(restored.tplo_measurement, undefined)
})
