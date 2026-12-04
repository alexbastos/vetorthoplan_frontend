import type { CalibrationInput, ImagePlan } from "../schemas/image-plan.schema"
import { fitSaw } from "./crescentic-saw"
import type { ImageDimensions } from "./image-point-space"
import { tploInNormalized, tploInPixels, tploRadiusPx } from "./tplo-geometry"
import type { PlanChange } from "./workspace-plan-changes"

type PlanDocument = ImagePlan["document"]
/** Never issued by the service, so no official result can pass as measured under a local scale. */
const LOCAL_CALIBRATION_ID = "0".repeat(64)

function localScale(calibration: CalibrationInput, { widthPx, heightPx }: ImageDimensions) {
  const line = calibration.kind === "REFERENCE_LINE"
  const [from, to] = line ? [calibration.start, calibration.end] : [calibration.center, calibration.edge]
  const reference_length_px = Math.hypot((to.x - from.x) * widthPx, (to.y - from.y) * heightPx) * (line ? 1 : 2)
  return { calibration_id: LOCAL_CALIBRATION_ID, reference_length_px,
    mm_per_pixel: (line ? calibration.known_length_mm : calibration.known_diameter_mm) / reference_length_px }
}

/** Apply a scale the service has not confirmed yet. Lengths measured under the previous one are dropped. */
function withLocalScale(document: PlanDocument, dimensions: ImageDimensions): PlanDocument {
  const { calibration } = document
  return { ...document, calibration: calibration && { ...calibration, result: localScale(calibration, dimensions) },
    objects: document.objects.map(object => {
      if (object.type === "ANGLE" || object.type === "IMPLANT" || !object.measurement && !("simulation" in object)) return object
      const { measurement: _measurement, ...rest } = object
      if (rest.type !== "TPLO") return rest
      const { simulation: _simulation, ...tplo } = rest
      return tplo
    }) }
}

/** A new scale undoes the cuts, as in the reference: the saw stays in place and keeps its size in millimetres. */
function recalibrationChanges(document: PlanDocument, calibration: CalibrationInput, dimensions: ImageDimensions): PlanChange[] {
  const previous = document.calibration?.result?.mm_per_pixel, { mm_per_pixel } = localScale(calibration, dimensions)
  const cuts = previous ? document.objects.flatMap((object): PlanChange[] => {
    if (object.type !== "TPLO" || object.locked) return []
    const saw = { center: object.center, edge: object.edge, fragment: null }, pixels = tploInPixels(saw, dimensions)
    const ratio = previous / mm_per_pixel
    // Near the limits it moves inside the image instead of changing size.
    const resized = tploRadiusPx(pixels) ? fitSaw({ center: pixels.center, arcDegrees: 0, edge: { x: pixels.center.x + (pixels.edge.x - pixels.center.x) * ratio,
      y: pixels.center.y + (pixels.edge.y - pixels.center.y) * ratio } }, dimensions) : null
    const { center, edge } = resized ? tploInNormalized({ ...resized, fragment: null }, dimensions, saw) : saw
    return [{ kind: "tplo-update", id: object.id, center, edge, fragment: null, rotation_degrees: object.fragment ? 0 : object.rotation_degrees }]
  }) : []
  return [{ calibration }, ...cuts]
}

export { recalibrationChanges, withLocalScale }
