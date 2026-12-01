import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"

const snapshotPath = new URL("../../../docs/openapi/clinical-api.openapi.json", import.meta.url)
const metadataPath = new URL("../../../docs/openapi/clinical-api.snapshot.json", import.meta.url)
const generatedPath = new URL("../src/generated/clinical-api.ts", import.meta.url)

const metadata = JSON.parse(readFileSync(metadataPath, "utf8"))
const snapshotBytes = readFileSync(snapshotPath)
const sourceBytes = readFileSync(new URL(metadata.sourceFile, snapshotPath))
const generatedBytes = readFileSync(generatedPath)
const document = JSON.parse(snapshotBytes.toString("utf8"))
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex")
const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

assert(snapshotBytes.length === metadata.byteLength, "OpenAPI byte length differs from snapshot metadata")
assert(sha256(snapshotBytes) === metadata.sha256, "OpenAPI SHA-256 differs from snapshot metadata")
assert(sourceBytes.length === metadata.sourceByteLength, "Source byte length differs from snapshot metadata")
assert(sha256(sourceBytes) === metadata.sourceSha256, "Source SHA-256 differs from snapshot metadata")
assert(snapshotBytes.equals(sourceBytes), "Canonical OpenAPI differs from the preserved source")
assert(sha256(generatedBytes) === metadata.generatedSha256, "Generated types differ from snapshot metadata")
assert(document.openapi === metadata.openapiVersion, "OpenAPI version differs from snapshot metadata")
assert(document.info.title === metadata.apiTitle, "API title differs from snapshot metadata")
assert(document.info.version === metadata.apiVersion, "API version differs from snapshot metadata")
assert((document.info["x-git-branch"] ?? null) === metadata.backendBranch, "Backend branch differs from snapshot metadata")
assert((document.info["x-git-commit"] ?? null) === metadata.backendRevision, "Backend revision differs from snapshot metadata")
assert((document.info["x-generated-at"] ?? null) === metadata.sourceGeneratedAtUtc, "Source generation time differs from snapshot metadata")
assert(Object.keys(document.paths ?? {}).length === metadata.pathCount, "Path count differs from snapshot metadata")
assert(
  Object.values(document.paths ?? {}).reduce(
    (count, path) => count + Object.keys(path).filter((key) => /^(get|post|put|patch|delete|head|options|trace)$/.test(key)).length,
    0,
  ) === metadata.operationCount,
  "Operation count differs from snapshot metadata",
)
assert(
  Object.keys(document.components?.schemas ?? {}).length === metadata.schemaCount,
  "Schema count differs from snapshot metadata",
)

let referenceCount = 0
const visit = (value) => {
  if (Array.isArray(value)) return value.forEach(visit)
  if (value === null || typeof value !== "object") return
  if (typeof value.$ref === "string") {
    assert(value.$ref.startsWith("#/"), `External reference requires explicit handling: ${value.$ref}`)
    const tokens = value.$ref.slice(2).split("/").map((token) => token.replaceAll("~1", "/").replaceAll("~0", "~"))
    let target = document
    for (const token of tokens) {
      assert(target !== null && typeof target === "object" && Object.hasOwn(target, token), `Unresolved reference: ${value.$ref}`)
      target = target[token]
    }
    referenceCount += 1
  }
  Object.values(value).forEach(visit)
}
visit(document)
assert(referenceCount === metadata.referenceCount, "Resolved reference count differs from snapshot metadata")

const listSchema = document.components.schemas.CaseListResponse
assert(listSchema.required?.includes("next_cursor"), "Case list must require next_cursor")
assert(listSchema.required?.includes("status_counts"), "Case list must require status_counts")
assert(
  listSchema.properties?.status_counts?.propertyNames?.$ref === "#/components/schemas/CaseStatus",
  "Case status counts must use CaseStatus keys",
)

const createCase = document.paths["/api/v1/cases"]?.post
assert(
  createCase?.parameters?.some((parameter) => parameter.in === "header" && parameter.name === "Idempotency-Key"),
  "Case creation must declare Idempotency-Key",
)
assert(
  createCase?.responses?.[409]?.content?.["application/json"]?.schema?.$ref ===
    "#/components/schemas/IdempotencyKeyConflictResponse",
  "Case creation must declare the idempotency conflict response",
)
assert(
  createCase?.responses?.[422]?.content?.["application/json"]?.schema?.$ref ===
    "#/components/schemas/CreateCaseValidationErrorResponse",
  "Case creation must declare typed validation errors",
)

const schemas = document.components.schemas
assert(
  document.paths["/api/v1/cases/{case_id}/image-uploads"]?.post?.responses?.[409]?.description?.toLowerCase().includes("duplicado"),
  "Upload session creation must document duplicate conflicts",
)
assert(
  schemas.ErrorResponse.properties?.details?.description?.includes("IMAGE_UPLOAD_DUPLICATE"),
  "Clinical errors must document IMAGE_UPLOAD_DUPLICATE",
)
assert(schemas.CreateCaseRequest.required?.includes("sex"), "Case creation must require sex")
assert(
  schemas.CreateCaseRequest.properties?.sex?.$ref === "#/components/schemas/BiologicalSex",
  "Case creation sex must be a non-null BiologicalSex",
)
for (const field of ["age_source", "age_reference_date"]) {
  assert(schemas.CaseResponse.required?.includes(field), `Case response must declare ${field}`)
}
assert(schemas.ImageResponse.required?.includes("job_id"), "Image response must declare job_id")
for (const status of ["FAILED", "CANCELLED"]) {
  assert(schemas.ImageUploadStatus.enum?.includes(status), `Image status must include ${status}`)
}
assert(
  document.paths["/api/v1/cases/{case_id}/image-uploads"]?.post?.parameters?.some(
    (parameter) => parameter.in === "header" && parameter.name === "Idempotency-Key" && parameter.required === true,
  ),
  "Upload session creation must require Idempotency-Key",
)
for (const [path, method, status] of [
  ["/health/ready", "get", 200],
  ["/api/v1/images/{image_id}/job", "get", 200],
  ["/api/v1/jobs/{job_id}/retry", "post", 202],
  ["/api/v1/image-uploads/{upload_id}", "delete", 204],
  ["/api/v1/images/{image_id}", "delete", 204],
  ["/api/v1/images/{image_id}/plan", "get", 200],
  ["/api/v1/images/{image_id}/plan", "put", 200],
  ["/api/v1/tplo/clinical-protocol", "get", 200],
  ["/api/v1/tplo/rotation-table", "get", 200],
  ["/api/v1/images/{image_id}/plan/finalize", "post", 200],
  ["/api/v1/images/{image_id}/plan/finalization", "get", 200],
]) {
  assert(document.paths[path]?.[method]?.responses?.[status], `Missing clinical operation: ${method.toUpperCase()} ${path} (${status})`)
}

for (const field of ["radiographic_quality", "additional_measurements_input", "additional_measurements"]) {
  assert(schemas.PlanDocument.properties?.[field], `Plan document must preserve ${field}`)
}
for (const field of ["reference_tpa_degrees", "tpa_absolute_error_degrees", "tpa_max_absolute_error_degrees", "acceptance", "clinical_protocol_version"]) {
  assert(schemas.TploClinicalMeasurement.properties?.[field], `TPLO measurement must declare ${field}`)
}
assert(schemas.TploAdditionalMeasurementInput.properties?.landmarks?.maxProperties === 40, "Additional landmarks must retain their 40-property bound")
assert(schemas.TploAdditionalMeasurementInput.properties?.reference_values?.maxProperties === 50, "Reference values must retain their 50-property bound")
const requiredMeasurements = schemas.TploClinicalValidation.properties?.required_measurements
assert(requiredMeasurements?.maxItems === 50 && requiredMeasurements.items?.type === "string" && !requiredMeasurements.items?.enum,
  "Required measurements must allow configured names, up to 50 items")
assert(schemas.TploClinicalValidation.properties?.audit?.items?.$ref === "#/components/schemas/TploClinicalReviewAudit", "Clinical review must retain its typed audit")
assert(schemas.FinalizeImagePlanRequest.properties?.base_revision?.minimum === 1, "Finalization must require a persisted plan revision")

for (const field of ["viewport", "image_transform"]) assert(schemas.PlanDocument.properties?.[field], `Plan must preserve ${field}`)
const viewerState = schemas.PlanDocument.properties?.viewer_state
assert(
  viewerState?.anyOf?.some(item => item.$ref === "#/components/schemas/ViewerState") &&
    viewerState.anyOf.some(item => item.type === "null") &&
    !schemas.PlanDocument.required?.includes("viewer_state"),
  "Plan document must allow an optional nullable viewer_state",
)
assert(
  schemas.ViewerState.required?.includes("version") &&
    schemas.ViewerState.required?.includes("camera") &&
    schemas.ViewerState.required?.includes("display") &&
    schemas.ViewerState.properties?.version?.type === "integer" &&
    schemas.ViewerState.properties?.version?.const === 1 &&
    schemas.ViewerState.properties?.camera?.anyOf?.some(item => item.$ref === "#/components/schemas/ViewerCamera") &&
    schemas.ViewerState.properties?.camera?.anyOf?.some(item => item.type === "null") &&
    schemas.ViewerState.properties?.display?.$ref === "#/components/schemas/ViewerDisplay" &&
    schemas.ViewerState.additionalProperties === false,
  "Viewer state must require version, nullable camera, and display",
)
assert(
  schemas.ViewerCamera.additionalProperties === false &&
    ["coordinate_space", "width_px", "height_px", "center", "scale", "reference_scale", "rotation_degrees", "mirrored"]
      .every(field => schemas.ViewerCamera.required?.includes(field)) &&
    schemas.ViewerCamera.properties?.coordinate_space?.const === "ORIGINAL_IMAGE_PIXELS" &&
    schemas.ViewerCamera.properties?.width_px?.type === "integer" &&
    schemas.ViewerCamera.properties?.width_px?.exclusiveMinimum === 0 &&
    schemas.ViewerCamera.properties?.height_px?.type === "integer" &&
    schemas.ViewerCamera.properties?.height_px?.exclusiveMinimum === 0 &&
    schemas.ViewerCamera.properties?.center?.$ref === "#/components/schemas/ViewerCenter" &&
    schemas.ViewerCamera.properties?.scale?.type === "number" &&
    schemas.ViewerCamera.properties?.scale?.exclusiveMinimum === 0 &&
    schemas.ViewerCamera.properties?.reference_scale?.type === "number" &&
    schemas.ViewerCamera.properties?.reference_scale?.exclusiveMinimum === 0 &&
    schemas.ViewerCamera.properties?.rotation_degrees?.minimum === -180 &&
    schemas.ViewerCamera.properties?.rotation_degrees?.exclusiveMaximum === 180 &&
    schemas.ViewerCamera.properties?.mirrored?.type === "boolean",
  "Viewer camera must retain its coordinate space, positive dimensions, closed model, and rotation bounds",
)
assert(
  schemas.ViewerCenter.additionalProperties === false &&
    schemas.ViewerCenter.required?.includes("x") &&
    schemas.ViewerCenter.required?.includes("y") &&
    schemas.ViewerCenter.properties?.x?.type === "number" &&
    schemas.ViewerCenter.properties?.y?.type === "number",
  "Viewer center must retain its closed numeric coordinates",
)
assert(
  schemas.ViewerDisplay.additionalProperties === false &&
    schemas.ViewerDisplay.required?.includes("brightness") &&
    schemas.ViewerDisplay.required?.includes("contrast") &&
    schemas.ViewerDisplay.required?.includes("inverted") &&
    schemas.ViewerDisplay.properties?.brightness?.minimum === 0 &&
    schemas.ViewerDisplay.properties?.brightness?.maximum === 200 &&
    schemas.ViewerDisplay.properties?.contrast?.minimum === 0 &&
    schemas.ViewerDisplay.properties?.contrast?.maximum === 200 &&
    schemas.ViewerDisplay.properties?.inverted?.type === "boolean",
  "Viewer display must retain closed fields and filter bounds",
)
assert(
  schemas.PlanLine.properties?.selectedQuads?.type === "array" &&
  schemas.PlanLine.properties?.selectedQuads?.maxItems === 499 &&
    schemas.PlanLine.properties?.selectedQuads?.items?.$ref === "#/components/schemas/SelectedQuad" &&
    !schemas.PlanLine.required?.includes("selectedQuads") &&
    schemas.SelectedQuad.additionalProperties === false &&
    schemas.SelectedQuad.required?.includes("otherLineId") &&
    schemas.SelectedQuad.required?.includes("selected") &&
    schemas.SelectedQuad.properties?.otherLineId?.format === "uuid" &&
    schemas.SelectedQuad.properties?.selected?.type === "integer" &&
    schemas.SelectedQuad.properties?.selected?.minimum === 1 &&
    schemas.SelectedQuad.properties?.selected?.maximum === 4,
  "Plan lines must retain optional selectedQuads with bounded, closed quad entries",
)
assert(
  document.paths["/api/v1/images/{image_id}/plan"]?.put?.responses?.[422]?.content?.["application/json"]?.schema?.$ref ===
    "#/components/schemas/ErrorResponse",
  "Plan update must declare typed ErrorResponse validation failures",
)
for (const name of ["PlanLine", "PlanAngle", "PlanCircle", "PlanTplo", "PlanImplant"]) {
  assert(schemas[name].properties?.visible?.default === true, `${name} must declare visibility`)
  assert(schemas[name].properties?.locked?.default === false, `${name} must declare locking`)
}
assert(schemas.PlanViewport.properties?.zoom?.minimum === 0.1 && schemas.PlanViewport.properties?.zoom?.maximum === 20, "Viewport must retain zoom bounds")
assert(schemas.PlanImageTransform.properties?.result?.anyOf?.some(item => item.$ref === "#/components/schemas/PlanImageTransformResult"), "Image transform must retain its derived result")
assert(schemas.PlanTploSimulation.properties?.transformed_fragment_points_px, "TPLO simulation must retain transformed points")
assert(document.paths["/api/v1/images/{image_id}/plan/export"]?.post?.responses?.[200]?.content?.["image/png"], "Plan export must document its PNG response")

console.log(`Clinical OpenAPI ${metadata.apiVersion}: ${metadata.pathCount} paths, ${metadata.operationCount} operations, ${metadata.schemaCount} schemas, ${referenceCount} resolved references; checksums OK.`)
