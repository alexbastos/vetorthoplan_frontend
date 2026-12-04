import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"
import { imagePlanFixture, publishedPopulatedDocument } from "./fixtures/image-plan.mjs"

registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "server-only") return { shortCircuit: true, url: "data:text/javascript," }
  if (context.parentURL?.includes("/node_modules/")) return nextResolve(specifier, context)
  return nextResolve(specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier) ? `${specifier}.ts` : specifier, context)
} })

const { ViewerStateSchema, viewerStateMatches } = await import("../src/features/cases/schemas/image-plan-viewer-state.schema.ts")
const { PlanDocumentSchema } = await import("../src/features/cases/schemas/image-plan.schema.ts")
const { applyPlanCommand, isViewerStateCommand, planCommandMatches, planCommandOwner, SavePlanEditSchema,
  SaveViewerStateSchema } = await import("../src/features/cases/schemas/image-plan-command.schema.ts")
const { getImagePlanForBff, saveImagePlanEditForBff } = await import("../src/lib/server/image-plan-bff.ts")
const f = imagePlanFixture()
const { caseId, identity: { imageId } } = f
const validState = {
  version: 1,
  camera: {
    coordinate_space: "ORIGINAL_IMAGE_PIXELS",
    width_px: 2000,
    height_px: 1000,
    center: { x: 800, y: 600 },
    scale: 0.5,
    reference_scale: 0.25,
    rotation_degrees: -90,
    mirrored: true,
  },
  display: { brightness: 120, contrast: 80, inverted: false },
}
const command = { kind: "viewer-state-set", baseRevision: 7, viewerState: validState }
const read = data => async () => ({ status: 200, data })
const currentPlan = (document, revision = 7) => ({ image_id: imageId, revision, document, updated_at: "2026-11-30T10:00:00Z" })
const response = (payload, document = payload.document) => ({ status: 200, data: {
  image_id: imageId, revision: payload.base_revision + 1, document, updated_at: "2026-11-30T10:01:00Z",
} })
const withoutViewerState = document => {
  const copy = structuredClone(document)
  delete copy.viewer_state
  return copy
}

test("viewer state and command schemas accept the published shape and reject incomplete or unsafe values", () => {
  assert.deepEqual(ViewerStateSchema.parse(validState), validState)
  assert.equal(SaveViewerStateSchema.parse(command).kind, "viewer-state-set")
  assert.equal(SavePlanEditSchema.safeParse(command).success, true)
  assert.equal(isViewerStateCommand(command), true)
  assert.equal(planCommandOwner(command), "viewer")
  assert.equal(SaveViewerStateSchema.safeParse({ ...command, confirm: true }).success, false)
  assert.equal(SaveViewerStateSchema.safeParse({ ...command, viewer_state: validState }).success, false)
  assert.equal(SaveViewerStateSchema.safeParse({ ...command, viewerState: { ...validState, extra: true } }).success, false)
  assert.equal(ViewerStateSchema.safeParse({ ...validState, extra: true }).success, false)
  assert.equal(ViewerStateSchema.safeParse({ ...validState, camera: null }).success, true)

  const invalidStates = [
    { ...validState, version: 2 },
    { ...validState, camera: { ...validState.camera, width_px: 0 } },
    { ...validState, camera: { ...validState.camera, width_px: 2000.5 } },
    { ...validState, camera: { ...validState.camera, coordinate_space: "PREVIEW_PIXELS" } },
    { ...validState, camera: { ...validState.camera, center: { x: Infinity, y: 0 } } },
    { ...validState, camera: { ...validState.camera, center: { x: "800", y: 0 } } },
    { ...validState, camera: { ...validState.camera, scale: 0 } },
    { ...validState, camera: { ...validState.camera, scale: -1 } },
    { ...validState, camera: { ...validState.camera, scale: Number.MIN_VALUE, reference_scale: 1 } },
    { ...validState, camera: { ...validState.camera, scale: 1e308, reference_scale: 1e-308 } },
    { ...validState, camera: { ...validState.camera, scale: 1e308, reference_scale: 1e308, center: { x: 2, y: 0 } } },
    { ...validState, camera: { ...validState.camera, rotation_degrees: 180 } },
    { ...validState, camera: { ...validState.camera, mirrored: 1 } },
    { ...validState, display: { ...validState.display, brightness: 201 } },
    { ...validState, display: { ...validState.display, contrast: -1 } },
    { ...validState, display: { ...validState.display, inverted: 0 } },
    { ...validState, display: { ...validState.display, extra: true } },
    { ...validState, camera: { ...validState.camera, center: { x: 1 } } },
  ]
  for (const invalid of invalidStates) assert.equal(ViewerStateSchema.safeParse(invalid).success, false)
})

test("legacy plans and explicit null remain valid while strict matching normalizes both absent forms", () => {
  const legacy = { schema_version: 1, calibration: null, objects: [] }
  assert.equal(PlanDocumentSchema.safeParse(legacy).success, true)
  assert.equal(PlanDocumentSchema.safeParse({ ...legacy, viewer_state: null }).success, true)
  assert.equal(viewerStateMatches(undefined, null), true)
  assert.equal(viewerStateMatches(validState, { display: validState.display, camera: validState.camera, version: 1 }), true)
  assert.equal(viewerStateMatches(validState, { ...validState, unknown: 1 }), false)
  assert.equal(viewerStateMatches(validState, { ...validState, display: { ...validState.display, brightness: 120.0001 } }), false)
})

test("visual command changes only viewer_state and acknowledgement requires its exact values and newer revision", () => {
  const document = publishedPopulatedDocument(f)
  const before = structuredClone(document)
  const updated = applyPlanCommand(document, command)
  assert.deepEqual(updated, { ...document, viewer_state: validState })
  assert.deepEqual(document, before)
  const acknowledged = { imageId, revision: 8, document: updated, updatedAt: "2026-11-30T10:01:00Z" }
  assert.equal(planCommandMatches(acknowledged, command), true)
  assert.equal(planCommandMatches({ ...acknowledged, revision: 7 }, command), false)
  const different = structuredClone(acknowledged)
  different.document.viewer_state.display.brightness = 121
  assert.equal(planCommandMatches(different, command), false)
  const invalid = structuredClone(acknowledged)
  invalid.document.viewer_state.extra = true
  assert.equal(planCommandMatches(invalid, command), false)
})

test("GET validates saved camera dimensions against original image metadata", async () => {
  const document = { ...publishedPopulatedDocument(f), viewer_state: validState }
  const get = (image, plan) => getImagePlanForBff(caseId, imageId, read(image), read(plan))
  const matching = await get(f.readyImage, currentPlan(document))
  assert.equal(matching.status, 200)
  assert.deepEqual(matching.body.document.viewer_state, validState)
  const mismatch = await get(f.readyImage, currentPlan({ ...document, viewer_state: {
    ...validState, camera: { ...validState.camera, width_px: 1999 },
  } }))
  assert.equal(mismatch.status, 502)
  assert.equal(mismatch.body.error.code, "INVALID_RESPONSE")
  const missingDimensions = await get({ ...f.readyImage, width_px: null, height_px: null }, currentPlan(document))
  assert.equal(missingDimensions.status, 409)
  assert.equal(missingDimensions.body.error.code, "IMAGE_DIMENSIONS_REQUIRED")
})

test("pure visual BFF save needs no calibration and preserves the full clinical document", async () => {
  const document = publishedPopulatedDocument(f)
  document.viewer_state = { ...validState, camera: null }
  const before = structuredClone(document)
  const current = currentPlan(document)
  let writes = 0
  const result = await saveImagePlanEditForBff(caseId, imageId, command, read(f.readyImage), read(current), async (_path, payload) => {
    writes++
    assert.equal(payload.base_revision, 7)
    assert.deepEqual(withoutViewerState(payload.document), withoutViewerState(before))
    return response(payload)
  })
  assert.equal(result.status, 200, JSON.stringify(result))
  assert.equal(result.body.revision, 8)
  assert.equal(writes, 1)
  assert.deepEqual(withoutViewerState(result.body.document), withoutViewerState(before))
  assert.deepEqual(result.body.document.viewer_state, validState)
  assert.equal(result.body.document.calibration, null)

  for (const [image, expectedCode] of [
    [{ ...f.readyImage, width_px: null, height_px: null }, "IMAGE_DIMENSIONS_REQUIRED"],
    [{ ...f.readyImage, width_px: 1999 }, "VALIDATION_ERROR"],
  ]) {
    let attempted = 0
    const invalid = await saveImagePlanEditForBff(caseId, imageId, command, read(image), read(current), async () => {
      attempted++
      return response({ base_revision: 7 })
    })
    assert.equal(invalid.body.error.code, expectedCode)
    assert.equal(attempted, 0)
  }
})

test("reported 132-degree rotation payload is valid and preserves the document while upstream owns a 422 refusal", async () => {
  const reported = { kind: "viewer-state-set", baseRevision: 206, viewerState: {
    version: 1, camera: { coordinate_space: "ORIGINAL_IMAGE_PIXELS", width_px: 2368, height_px: 1013,
      center: { x: 985.7778157076291, y: 704.5791607990889 }, scale: 0.3234797297297297,
      reference_scale: 0.34375, rotation_degrees: 132.436229788535, mirrored: false },
    display: { brightness: 100, contrast: 100, inverted: false },
  } }
  assert.deepEqual(SaveViewerStateSchema.parse(reported), reported)
  const document = publishedPopulatedDocument(f), before = structuredClone(document)
  const image = { ...f.readyImage, width_px: 2368, height_px: 1013 }
  for (const status of [200, 422]) {
    let sent
    const result = await saveImagePlanEditForBff(caseId, imageId, reported, read(image), read(currentPlan(document, 206)), async (_path, payload) => {
      sent = structuredClone(payload)
      // A synthetic refusal isolates response mapping; it does not reproduce the deployed backend's validator.
      return status === 200 ? response(payload) : { status: 422, data: { code: "VALIDATION_ERROR" } }
    })
    assert.deepEqual(sent, { base_revision: 206, document: { ...before, viewer_state: reported.viewerState } })
    assert.deepEqual(document, before)
    assert.equal(result.status, status)
    if (status === 422) assert.deepEqual(result.body.error, { code: "VALIDATION_ERROR", retryable: false, uncertain: false })
  }
})

test("visual BFF acknowledgement refuses clinical result or review mutations", async () => {
  const document = publishedPopulatedDocument(f)
  const current = currentPlan(document)
  const mutations = [
    saved => { saved.tplo_measurement.tpa_degrees += 1 },
    saved => { saved.clinical_validation.audit[0].protocol_version = "changed" },
  ]
  for (const mutate of mutations) {
    const result = await saveImagePlanEditForBff(caseId, imageId, command, read(f.readyImage), read(current), async (_path, payload) => {
      const saved = structuredClone(payload.document)
      mutate(saved)
      return response(payload, saved)
    })
    assert.equal(result.status, 502)
    assert.equal(result.body.error.code, "INVALID_RESPONSE")
    assert.equal(result.body.error.uncertain, true)
  }
})

test("clinical BFF acknowledgements must preserve the latest viewer state", async () => {
  const document = { ...publishedPopulatedDocument(f), viewer_state: validState }
  const current = currentPlan(document)
  const clinicalCommand = { kind: "radiographic-quality", baseRevision: 7, quality: document.radiographic_quality }
  const result = await saveImagePlanEditForBff(caseId, imageId, clinicalCommand, read(f.readyImage), read(current), async (_path, payload) => {
    assert.deepEqual(payload.document.viewer_state, validState)
    const saved = structuredClone(payload.document)
    saved.viewer_state.display.brightness = 99
    return response(payload, saved)
  })
  assert.equal(result.status, 502)
  assert.equal(result.body.error.code, "INVALID_RESPONSE")
  assert.equal(result.body.error.uncertain, true)
})
