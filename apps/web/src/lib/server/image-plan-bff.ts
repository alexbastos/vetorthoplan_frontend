import "server-only"

import type { GetImagePath, GetImagePlanPath, SaveImagePlanPath, SaveImagePlanRequest } from "@vetorthoplan/api-client/clinical-contract"
import { z } from "zod"

import type { HistoryChange } from "../../features/cases/schemas/image-plan-history.schema"
import { ImagePlanSchema, SaveCalibrationSchema, UpstreamImagePlanSchema, type ImagePlan } from "../../features/cases/schemas/image-plan.schema"
import { viewerStateMatches } from "../../features/cases/schemas/image-plan-viewer-state.schema"
import { applyPlanCommand, hasUniquePlanObjectIds, isTploCommand, planCommandMatches, planCommandOwner,
  isHistoryRestoreCommand, isViewerStateCommand, isWorkspaceCommit, SavePlanEditTransportSchema, type PlanOperation } from "../../features/cases/schemas/image-plan-command.schema"
import { preservesPlanInputs } from "../../features/cases/schemas/image-plan-commit.schema"
import { ImageSchema } from "./case-images-bff"

type Reader<Path> = (path: Path, signal?: AbortSignal) => Promise<{ status: number; data: unknown }>
type Writer = (path: SaveImagePlanPath, input: SaveImagePlanRequest, signal?: AbortSignal) => Promise<{ status: number; data: unknown }>
type ErrorCode = "ACCESS_DENIED" | "IMAGE_NOT_FOUND" | "IMAGE_NOT_READY" | "IMAGE_DIMENSIONS_REQUIRED" |
  "CALIBRATION_GEOMETRY_UNSUPPORTED" | "CALIBRATION_REQUIRED" | "PLAN_REVISION_CONFLICT" | "PLAN_SAVE_NOT_ALLOWED" |
  "CLINICAL_VALIDATION_INVALID" | "VALIDATION_ERROR" | "INVALID_RESPONSE" | "SERVICE_UNAVAILABLE"
type Failure = { status: 400 | 403 | 404 | 409 | 422 | 502 | 503; body: { error: {
  code: ErrorCode; retryable: boolean; uncertain: boolean; currentRevision?: number
} } }
type Result = { status: 200; body: ImagePlan } | Failure
const uuid = z.string().uuid()
const upstreamError = z.object({ code: z.string() })
const conflictRevision = z.object({ details: z.object({ current_revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER) }) })

async function imageForPlan(caseId: string, imageId: string, readImage: Reader<GetImagePath>, signal?: AbortSignal) {
  const response = await readImage({ image_id: imageId }, signal)
  if (response.status !== 200) return { error: mapStatus(response.status, response.data) }
  const image = ImageSchema.safeParse(response.data)
  if (!image.success) return { error: failure(502, "INVALID_RESPONSE") }
  if (image.data.id.toLowerCase() !== imageId.toLowerCase() || image.data.case_id.toLowerCase() !== caseId.toLowerCase()) {
    return { error: failure(404, "IMAGE_NOT_FOUND") }
  }
  if (image.data.status !== "READY") return { error: failure(409, "IMAGE_NOT_READY") }
  return { image: image.data }
}

function projectPlan(data: unknown, imageId: string): ImagePlan | null {
  const parsed = UpstreamImagePlanSchema.safeParse(data)
  if (!parsed.success || parsed.data.image_id.toLowerCase() !== imageId.toLowerCase()) return null
  const plan = parsed.data
  const projected = ImagePlanSchema.safeParse({ imageId: plan.image_id, revision: plan.revision, document: plan.document, updatedAt: plan.updated_at })
  return projected.success ? projected.data : null
}

async function getImagePlanForBff(caseId: string, imageId: string, readImage: Reader<GetImagePath>, readPlan: Reader<GetImagePlanPath>, signal?: AbortSignal): Promise<Result> {
  if (!uuid.safeParse(caseId).success || !uuid.safeParse(imageId).success) return failure(400, "VALIDATION_ERROR")
  try {
    if (signal?.aborted) return failure(503, "SERVICE_UNAVAILABLE")
    const checked = await imageForPlan(caseId, imageId, readImage, signal)
    if (checked.error) return checked.error
    const response = await readPlan({ image_id: imageId }, signal)
    if (response.status !== 200) return mapStatus(response.status, response.data)
    const plan = projectPlan(response.data, imageId)
    if (!plan) return failure(502, "INVALID_RESPONSE")
    const camera = plan.document.viewer_state?.camera
    if (camera) {
      if (checked.image.width_px === null || checked.image.height_px === null) return failure(409, "IMAGE_DIMENSIONS_REQUIRED")
      if (camera.width_px !== checked.image.width_px || camera.height_px !== checked.image.height_px) return failure(502, "INVALID_RESPONSE")
    }
    return { status: 200, body: plan }
  } catch (error) { return failure(error instanceof SyntaxError ? 502 : 503, error instanceof SyntaxError ? "INVALID_RESPONSE" : "SERVICE_UNAVAILABLE") }
}

async function saveImageCalibrationForBff(caseId: string, imageId: string, value: unknown,
  readImage: Reader<GetImagePath>, readPlan: Reader<GetImagePlanPath>, write: Writer, signal?: AbortSignal): Promise<Result> {
  const input = SaveCalibrationSchema.safeParse(value)
  if (!uuid.safeParse(caseId).success || !uuid.safeParse(imageId).success || !input.success) return failure(400, "VALIDATION_ERROR")
  return savePlanCommand(caseId, imageId, input.data, readImage, readPlan, write, signal)
}

async function saveImagePlanEditForBff(caseId: string, imageId: string, value: unknown,
  readImage: Reader<GetImagePath>, readPlan: Reader<GetImagePlanPath>, write: Writer, signal?: AbortSignal): Promise<Result> {
  const input = SavePlanEditTransportSchema.safeParse(value)
  if (!uuid.safeParse(caseId).success || !uuid.safeParse(imageId).success || !input.success) return failure(400, "VALIDATION_ERROR")
  return savePlanCommand(caseId, imageId, input.data, readImage, readPlan, write, signal)
}

async function savePlanCommand(caseId: string, imageId: string, input: PlanOperation,
  readImage: Reader<GetImagePath>, readPlan: Reader<GetImagePlanPath>, write: Writer, signal?: AbortSignal): Promise<Result> {
  let attempted = false
  try {
    if (signal?.aborted) return failure(503, "SERVICE_UNAVAILABLE")
    const checked = await imageForPlan(caseId, imageId, readImage, signal)
    if (checked.error) return checked.error
    const image = checked.image!
    const commit = isWorkspaceCommit(input) ? input : null
    const camera = (isViewerStateCommand(input) ? input : commit)?.viewerState?.camera
    if (camera) {
      if (image.width_px === null || image.height_px === null) return failure(409, "IMAGE_DIMENSIONS_REQUIRED")
      if (camera.width_px !== image.width_px || camera.height_px !== image.height_px) {
        return failure(400, "VALIDATION_ERROR")
      }
    }
    const owner = isTploCommand(input) ? "tplo" : planCommandOwner(input)
    const history = isHistoryRestoreCommand(input) ? input : commit
    const historyChanges: readonly HistoryChange[] = history?.changes ?? []
    const historyObjectChanges = historyChanges.filter(change => change.target === "object")
    const historyObjectEdit = historyObjectChanges.length > 0
    const historyRestoresCalibration = historyChanges.some(change => change.target === "calibration" && change.after !== null)
    // Removing a measure has the same gates as editing it, except when restoring history.
    const historyMeasurementEdit = historyObjectChanges.some(change => {
      const object = change.after ?? (commit && change.before)
      return object && ["LINE", "ANGLE", "CIRCLE"].includes(object.type)
    })
    const measurementEdit = owner === "distance" || owner === "angle" || owner === "circle" || historyMeasurementEdit
    // Object measures retain their existing Tools gates. TPA uses original
    // dimensions without requiring a scale. Clearing references edits no geometry.
    const landmarksGeometry = "kind" in input && input.kind === "landmarks-set"
      || historyChanges.some(change => change.target === "landmarks" && change.after !== null)
    const calibrationGeometry = owner === "calibration" || historyChanges.some(change => change.target === "calibration")
    const historyTploGeometry = historyObjectChanges.some(change => change.after?.type === "TPLO"
      && (change.before?.type !== "TPLO" || JSON.stringify([change.before.center, change.before.edge, change.before.rotation_degrees, change.before.fragment?.points])
        !== JSON.stringify([change.after.center, change.after.edge, change.after.rotation_degrees, change.after.fragment?.points])))
    const tploGeometry = "kind" in input && (input.kind === "tplo-create" || input.kind === "tplo-update") || historyTploGeometry
    const tploObjectEdit = isTploCommand(input) && input.kind !== "tplo-parameters-set"
      || historyObjectChanges.some(change => change.before?.type === "TPLO" || change.after?.type === "TPLO")
    const geometryRequired = measurementEdit || calibrationGeometry || landmarksGeometry || tploGeometry
    if (geometryRequired && (!image.width_px || !image.height_px)) return failure(409, "IMAGE_DIMENSIONS_REQUIRED")
    if (geometryRequired && image.kind === "DICOM" && [image.pixel_spacing_mm, image.imager_pixel_spacing_mm].some(spacing =>
      spacing && Math.abs(spacing[0] / spacing[1] - 1) > 1e-6)) return failure(409, "CALIBRATION_GEOMETRY_UNSUPPORTED")
    const response = await readPlan({ image_id: imageId }, signal)
    if (response.status !== 200) return mapStatus(response.status, response.data)
    const current = projectPlan(response.data, imageId)
    if (!current) return failure(502, "INVALID_RESPONSE")
    if ((measurementEdit || tploObjectEdit || historyObjectEdit) && !hasUniquePlanObjectIds(current.document)) return failure(502, "INVALID_RESPONSE")
    if (current.revision !== input.baseRevision) return failure(409, "PLAN_REVISION_CONFLICT", false, current.revision)
    if ((measurementEdit || tploGeometry) && !current.document.calibration?.result && !historyRestoresCalibration) return failure(409, "CALIBRATION_REQUIRED")
    if (signal?.aborted) return failure(503, "SERVICE_UNAVAILABLE")
    // Merge only the command's allowed field into the latest confirmed document.
    // The backend alone recomputes derived measurements and validates transitions.
    let document: ImagePlan["document"]
    try { document = applyPlanCommand(current.document, input) }
    catch (error) {
      // Only a local command refusal is definitive validation. A failure after
      // write starts must retain uncertainty, even when its exception is ZodError.
      if (error instanceof z.ZodError) return failure(400, "VALIDATION_ERROR")
      throw error
    }
    const payload: SaveImagePlanRequest = { base_revision: current.revision, document }
    attempted = true
    const saved = await write({ image_id: imageId }, payload, signal)
    if (saved.status !== 200) return mapStatus(saved.status, saved.data, true)
    const plan = projectPlan(saved.data, imageId)
    if (!plan || plan.revision !== current.revision + 1 || !planCommandMatches(plan, input)) return failure(502, "INVALID_RESPONSE", true)
    const visualOnly = isViewerStateCommand(input) || commit?.changes.length === 0
    if (visualOnly && !sameDocumentExceptViewerState(plan.document, document)) return failure(502, "INVALID_RESPONSE", true)
    if (commit && !preservesPlanInputs(document, plan.document)) return failure(502, "INVALID_RESPONSE", true)
    if (!isViewerStateCommand(input)
      && !viewerStateMatches(plan.document.viewer_state, document.viewer_state)) return failure(502, "INVALID_RESPONSE", true)
    return { status: 200, body: plan }
  } catch (error) {
    return failure(error instanceof SyntaxError ? 502 : 503, error instanceof SyntaxError ? "INVALID_RESPONSE" : "SERVICE_UNAVAILABLE", attempted)
  }
}

function mapStatus(status: number, data: unknown, attempted = false): Failure {
  // Details differ by error code. Read the optional revision hint separately;
  // an absent or malformed hint must not hide a recognized refusal.
  const parsed = upstreamError.safeParse(data)
  if (status === 404) return failure(404, "IMAGE_NOT_FOUND")
  if (status === 403) return failure(403, "ACCESS_DENIED")
  if (status === 409) {
    if (parsed.success && parsed.data.code === "PLAN_REVISION_CONFLICT") {
      const revision = conflictRevision.safeParse(data)
      return failure(409, "PLAN_REVISION_CONFLICT", false, revision.success ? revision.data.details.current_revision : undefined)
    }
    return failure(409, parsed.success && parsed.data.code === "IMAGE_NOT_READY" ? "IMAGE_NOT_READY" : "PLAN_SAVE_NOT_ALLOWED")
  }
  if (status === 400 || status === 422) return failure(status, parsed.success && parsed.data.code === "CLINICAL_VALIDATION_INVALID" ? "CLINICAL_VALIDATION_INVALID" : "VALIDATION_ERROR")
  return failure(status === 401 || status === 429 || status >= 500 ? 503 : 502,
    status === 401 || status === 429 || status >= 500 ? "SERVICE_UNAVAILABLE" : "INVALID_RESPONSE", attempted)
}

function failure(status: Failure["status"], code: ErrorCode, uncertain = false, currentRevision?: number): Failure {
  return { status, body: { error: { code, retryable: status === 503 && !uncertain, uncertain,
    ...(currentRevision === undefined ? {} : { currentRevision }) } } }
}

function sameDocumentExceptViewerState(left: ImagePlan["document"], right: ImagePlan["document"]): boolean {
  const { viewer_state: _leftViewerState, ...leftClinical } = left
  const { viewer_state: _rightViewerState, ...rightClinical } = right
  return sameJson(leftClinical, rightClinical)
}

function sameJson(left: unknown, right: unknown): boolean {
  if (left === right) return true
  if (left === null || right === null || typeof left !== typeof right) return false
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length
      && left.every((value, index) => sameJson(value, right[index]))
  }
  if (typeof left !== "object" || typeof right !== "object") return false
  const leftRecord = left as Record<string, unknown>, rightRecord = right as Record<string, unknown>
  const leftKeys = Object.keys(leftRecord).sort(), rightKeys = Object.keys(rightRecord).sort()
  return leftKeys.length === rightKeys.length && leftKeys.every((key, index) => key === rightKeys[index]
    && sameJson(leftRecord[key], rightRecord[key]))
}

export { getImagePlanForBff, saveImageCalibrationForBff, saveImagePlanEditForBff }
