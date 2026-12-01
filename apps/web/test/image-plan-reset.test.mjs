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
const { PlanResetSchema, applyPlanReset, planResetMatches } = await import("../src/features/cases/schemas/image-plan-reset.schema.ts")
const { applyPlanCommand, planCommandMatches } = await import("../src/features/cases/schemas/image-plan-command.schema.ts")
const f = imagePlanFixture(), { caseId, identity: { imageId } } = f
const command = { kind: "plan-reset", baseRevision: 7 }
const read = data => async () => ({ status: 200, data })
const forbidden = () => assert.fail("must not contact this operation")

function populatedPlanDocument() {
  const document = publishedPopulatedDocument(f)
  document.calibration = f.line
  document.objects[1].visible = false
  document.objects.push(
    { id: "00000000-0000-4000-8000-000000000902", type: "ANGLE", visible: true, locked: false,
      start: { x: 0.2, y: 0.2 }, vertex: { x: 0.5, y: 0.5 }, end: { x: 0.8, y: 0.3 }, label: "Angle" },
    { id: "00000000-0000-4000-8000-000000000903", type: "CIRCLE", visible: false, locked: false,
      center: { x: 0.3, y: 0.4 }, edge: { x: 0.4, y: 0.4 }, label: "Circle" },
    { id: "00000000-0000-4000-8000-000000000904", type: "IMPLANT", visible: false, locked: false,
      catalog_item_id: "00000000-0000-4000-8000-000000000905", position: { x: 0.6, y: 0.7 },
      rotation_degrees: 12, scale: 1.2, opacity: 0.8, variant: "Synthetic", view: "Lateral" },
  )
  document.tplo_correction = { status: "CALCULATED", preoperative_tpa_degrees: 24, current_slope_degrees: 24,
    target_slope_degrees: 6, blade_diameter_mm: 12, rotation_mm: 4, table_version: "table-1", table_source: "fixture",
    table_entries_sha256: "d".repeat(64), acceptance: "PASS", clinically_validated: false }
  document.viewport = { zoom: 2.5, pan_x: -0.2, pan_y: 0.5 }
  document.image_transform = { crop: { x: 0.1, y: 0.2, width: 0.5, height: 0.6 }, rotation_degrees: 37,
    result: { status: "CALCULATED", crop_box_px: [100, 200, 600, 800], output_size_px: [500, 600] } }
  return document
}

const planAt = (document, revision = 7) => f.persist({ base_revision: revision - 1, document })
const save = (input, current, write = forbidden) => saveImagePlanEditForBff(caseId, imageId, input,
  read(f.readyImage), read(current), write)

test("reset is strict and rejects forged plan fields before reading or writing", async () => {
  for (const value of [
    { kind: "plan-reset", baseRevision: 0, document: {} },
    { ...command, objects: [] }, { ...command, clinical_validation: null }, { ...command, audit: [] },
    { ...command, calibration: null }, { ...command, confirm: true }, { kind: "reset", baseRevision: 7 },
    { kind: "plan-reset", baseRevision: -1 }, { kind: "plan-reset", baseRevision: 1.5 },
  ]) {
    assert.equal(PlanResetSchema.safeParse(value).success, false)
    const result = await saveImagePlanEditForBff(caseId, imageId, value, forbidden, forbidden, forbidden)
    assert.equal(result.status, 400)
    assert.equal(result.body.error.uncertain, false)
  }
})

test("reset clears every object family and planning input while preserving clinical review", () => {
  const source = populatedPlanDocument()
  source.viewer_state = { version: 1, camera: null, display: { brightness: 100, contrast: 100, inverted: false } }
  const before = structuredClone(source)
  const reset = applyPlanCommand(source, command)
  assert.equal(reset.calibration, null)
  assert.equal(reset.viewer_state, null)
  assert.deepEqual(reset.objects, [])
  assert.equal(reset.tplo, null)
  assert.equal(reset.tplo_landmarks, null)
  assert.equal(reset.radiographic_quality, null)
  assert.deepEqual(reset.additional_measurements_input, { landmarks: {}, reference_values: {} })
  assert.equal("additional_measurements" in reset, false)
  assert.equal("tplo_measurement" in reset, false)
  assert.equal("tplo_correction" in reset, false)
  assert.deepEqual(reset.viewport, { zoom: 1, pan_x: 0, pan_y: 0 })
  assert.deepEqual(reset.image_transform, { crop: null, rotation_degrees: 0 })
  assert.deepEqual(reset.clinical_validation, source.clinical_validation)
  assert.equal(reset.schema_version, source.schema_version)
  assert.equal(planResetMatches(reset), false)
  const acknowledged = structuredClone(reset)
  acknowledged.clinical_validation = { ...source.clinical_validation, status: "DRAFT", orientation_confirmed: false,
    image_quality_confirmed: false, calibration_confirmed: false, anatomical_references_confirmed: false }
  assert.equal(planResetMatches(acknowledged), true)
  assert.equal(planResetMatches({ ...acknowledged, viewer_state: source.viewer_state }), false)
  assert.deepEqual(source, before)
})

test("reset makes one revision-checked PUT, clears hidden and implant objects, and acknowledges the next revision", async () => {
  const current = planAt(populatedPlanDocument()), before = structuredClone(current)
  let imageReads = 0, planReads = 0, writes = 0
  const result = await saveImagePlanEditForBff(caseId, imageId, command,
    async path => { imageReads++; assert.deepEqual(path, { image_id: imageId }); return { status: 200, data: f.readyImage } },
    async path => { planReads++; assert.deepEqual(path, { image_id: imageId }); return { status: 200, data: current } },
    async (path, payload) => {
      writes++
      assert.deepEqual(path, { image_id: imageId })
      assert.deepEqual(Object.keys(payload).sort(), ["base_revision", "document"])
      assert.equal(payload.base_revision, 7)
      assert.deepEqual(payload.document, applyPlanReset(current.document))
      assert.equal(payload.document.objects.some(object => object.type === "IMPLANT"), false)
      assert.deepEqual(payload.document.additional_measurements_input, { landmarks: {}, reference_values: {} })
      assert.deepEqual(payload.document.clinical_validation.audit, current.document.clinical_validation.audit)
      const saved = f.persist(payload)
      saved.document.additional_measurements = current.document.additional_measurements
      saved.document.tplo_measurement = current.document.tplo_measurement
      saved.document.tplo_correction = current.document.tplo_correction
      saved.document.clinical_validation = { ...current.document.clinical_validation, status: "DRAFT", orientation_confirmed: false,
        image_quality_confirmed: false, calibration_confirmed: false, anatomical_references_confirmed: false, audit: [] }
      return { status: 200, data: saved }
    })
  assert.equal(result.status, 200)
  assert.equal(result.body.revision, 8)
  assert.equal(writes, 1)
  assert.equal(imageReads, 1)
  assert.equal(planReads, 1)
  assert.deepEqual(current, before)
  assert.equal(result.body.document.additional_measurements.length, 1)
  assert.equal(planCommandMatches(result.body, command), true)
  const mismatched = structuredClone(result.body)
  mismatched.document.objects.push({ id: "00000000-0000-4000-8000-000000000906", type: "IMPLANT",
    catalog_item_id: "00000000-0000-4000-8000-000000000905", position: { x: 0.5, y: 0.5 },
    rotation_degrees: 0, scale: 1, opacity: 1, visible: true, locked: false })
  assert.equal(planCommandMatches(mismatched, command), false)
})

test("reset refuses locked objects and stale revisions before PUT", async () => {
  const current = planAt(populatedPlanDocument())
  const locked = structuredClone(current)
  locked.document.objects[2].locked = true
  let writes = 0
  const lockedResult = await save(command, locked, async () => { writes++; return { status: 200, data: current } })
  assert.equal(lockedResult.status, 400)
  assert.equal(lockedResult.body.error.uncertain, false)
  assert.equal(writes, 0)
  const conflict = await save({ ...command, baseRevision: 6 }, current, async () => { writes++; return { status: 200, data: current } })
  assert.equal(conflict.status, 409)
  assert.equal(conflict.body.error.code, "PLAN_REVISION_CONFLICT")
  assert.equal(conflict.body.error.currentRevision, 7)
  assert.equal(writes, 0)
})

test("reset does not require calibration or image dimensions", async () => {
  const document = populatedPlanDocument()
  document.calibration = null
  const current = planAt(document)
  const image = { ...f.readyImage, kind: "DICOM", width_px: null, height_px: null, pixel_spacing_mm: [0.5, 1] }
  const result = await saveImagePlanEditForBff(caseId, imageId, command, read(image), read(current), async (_path, payload) => {
    const saved = f.persist(payload)
    saved.document.clinical_validation = null
    return { status: 200, data: saved }
  })
  assert.equal(result.status, 200)
  assert.equal(result.body.document.calibration, null)
  assert.deepEqual(result.body.document.objects, [])
})

test("reset respects backend refusal and reports uncertain outcomes after a PUT starts", async () => {
  const current = planAt(populatedPlanDocument())
  const refusal = await save(command, current, async () => ({ status: 409, data: { code: "PLAN_SAVE_NOT_ALLOWED" } }))
  assert.equal(refusal.status, 409)
  assert.equal(refusal.body.error.code, "PLAN_SAVE_NOT_ALLOWED")
  assert.equal(refusal.body.error.uncertain, false)
  const uncertain = await save(command, current, async () => { throw new TypeError("lost response") })
  assert.equal(uncertain.status, 503)
  assert.equal(uncertain.body.error.uncertain, true)
  const invalidAck = await save(command, current, async (_path, payload) => {
    const saved = f.persist(payload)
    saved.revision = 10
    return { status: 200, data: saved }
  })
  assert.equal(invalidAck.status, 502)
  assert.equal(invalidAck.body.error.uncertain, true)
  const staleReview = await save(command, current, async (_path, payload) => {
    const saved = f.persist(payload)
    saved.document.clinical_validation = { ...current.document.clinical_validation, status: "APPROVED",
      orientation_confirmed: true, image_quality_confirmed: true, calibration_confirmed: true, anatomical_references_confirmed: true }
    return { status: 200, data: saved }
  })
  assert.equal(staleReview.status, 502)
  assert.equal(staleReview.body.error.uncertain, true)
})
