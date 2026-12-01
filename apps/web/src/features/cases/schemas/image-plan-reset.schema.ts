import { z } from "zod"

import { SaveCalibrationSchema, type ImagePlan } from "./image-plan.schema"

const PlanResetSchema = z.object({
  kind: z.literal("plan-reset"),
  baseRevision: SaveCalibrationSchema.shape.baseRevision,
}).strict()

type PlanResetInput = z.infer<typeof PlanResetSchema>

function applyPlanReset(document: ImagePlan["document"]): ImagePlan["document"] {
  const {
    additional_measurements_input: _additionalMeasurementsInput,
    additional_measurements: _additionalMeasurements,
    tplo_measurement: _tploMeasurement,
    tplo_correction: _tploCorrection,
    ...retained
  } = document
  return {
    ...retained,
    calibration: null,
    viewer_state: null,
    objects: [],
    tplo: null,
    tplo_landmarks: null,
    radiographic_quality: null,
    ...(document.additional_measurements_input === undefined ? {} : { additional_measurements_input: { landmarks: {}, reference_values: {} } }),
    ...(document.viewport === undefined ? {} : { viewport: { zoom: 1, pan_x: 0, pan_y: 0 } }),
    ...(document.image_transform === undefined ? {} : { image_transform: { crop: null, rotation_degrees: 0 } }),
  }
}

function planResetMatches(document: ImagePlan["document"]): boolean {
  const quality = document.radiographic_quality
  const emptyQuality = quality == null || quality.notes == null
    && [quality.true_lateral, quality.femoral_condyles_superimposed, quality.stifle_and_tarsus_included,
      quality.tibial_axis_centered, quality.tibial_plateau_visible].every(value => value === "NOT_ASSESSED")
  const inputs = document.additional_measurements_input
  const emptyAdditionalInputs = Object.keys(inputs?.landmarks ?? {}).length === 0
    && Object.keys(inputs?.reference_values ?? {}).length === 0
  const viewport = document.viewport
  const defaultViewport = viewport === undefined || viewport.zoom === 1 && viewport.pan_x === 0 && viewport.pan_y === 0
  const transform = document.image_transform
  const defaultTransform = transform === undefined || transform.crop == null && transform.rotation_degrees === 0
  const validation = document.clinical_validation
  const resetValidation = validation == null || validation.status === "DRAFT"
    && !validation.orientation_confirmed && !validation.image_quality_confirmed
    && !validation.calibration_confirmed && !validation.anatomical_references_confirmed
  return document.calibration === null
    && document.viewer_state === null
    && document.objects.length === 0
    && document.tplo == null
    && document.tplo_landmarks == null
    && emptyQuality
    && emptyAdditionalInputs
    && defaultViewport
    && defaultTransform
    && resetValidation
}

export { PlanResetSchema, applyPlanReset, planResetMatches }
export type { PlanResetInput }
