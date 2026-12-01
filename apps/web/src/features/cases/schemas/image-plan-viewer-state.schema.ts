import { z } from "zod"

const finiteNumber = z.number().finite()
const ViewerCenterSchema = z.object({ x: finiteNumber, y: finiteNumber }).strict()
const ViewerCameraSchema = z.object({
  coordinate_space: z.literal("ORIGINAL_IMAGE_PIXELS"),
  width_px: z.number().int().positive(),
  height_px: z.number().int().positive(),
  center: ViewerCenterSchema,
  scale: finiteNumber.positive(),
  reference_scale: finiteNumber.positive(),
  rotation_degrees: finiteNumber.min(-180).lt(180),
  mirrored: z.boolean(),
}).strict().superRefine((camera, context) => {
  const { scale, reference_scale: referenceScale, center, rotation_degrees: rotation } = camera
  const ratio = scale / referenceScale
  const radians = rotation * Math.PI / 180
  const cosine = Math.cos(radians)
  const sine = Math.sin(radians)
  const x = camera.mirrored ? -center.x : center.x
  const transformedCenterX = scale * (cosine * x - sine * center.y)
  const transformedCenterY = scale * (sine * x + cosine * center.y)
  if (!Number.isFinite(1 / scale) || !Number.isFinite(1 / referenceScale)
    || !Number.isFinite(ratio) || ratio <= 0
    || !Number.isFinite(transformedCenterX) || !Number.isFinite(transformedCenterY)) {
    context.addIssue({ code: "custom", message: "The camera transform must be representable as finite numbers" })
  }
})
const ViewerDisplaySchema = z.object({
  brightness: finiteNumber.min(0).max(200),
  contrast: finiteNumber.min(0).max(200),
  inverted: z.boolean(),
}).strict()
const ViewerStateSchema = z.object({
  version: z.literal(1),
  camera: ViewerCameraSchema.nullable(),
  display: ViewerDisplaySchema,
}).strict()

type ViewerState = z.infer<typeof ViewerStateSchema>

function viewerStateMatches(left: ViewerState | null | undefined, right: ViewerState | null | undefined): boolean {
  const normalizedLeft = left == null ? null : ViewerStateSchema.safeParse(left)
  const normalizedRight = right == null ? null : ViewerStateSchema.safeParse(right)
  if (normalizedLeft === null || normalizedRight === null) return normalizedLeft === normalizedRight
  return normalizedLeft.success && normalizedRight.success
    && JSON.stringify(normalizedLeft.data) === JSON.stringify(normalizedRight.data)
}

export { ViewerStateSchema, viewerStateMatches }
export type { ViewerState }
