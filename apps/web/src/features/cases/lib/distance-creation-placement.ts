import type { ImagePoint } from "../types/case-workspace"
import { PlanPointSchema } from "../schemas/image-plan.schema"
import type { DistanceGeometry } from "./distance-editor"
import { imagePointToNormalized, imagePointToPixels, type ImageDimensions } from "./image-point-space"
import type { ViewerPlatform } from "./viewer-context-controller"

/** Bounds are the inverse-projected viewport AABB in ORIGINAL image pixels,
 * equivalent to Paper view.bounds. Rotation is Paper's matrix decomposition,
 * including reflection, rather than the camera's rotation command. */
type DistancePlacementView = {
  bounds: { x: number; y: number; width: number; height: number }
  rotation: number
  image: ImageDimensions
  referenceScale: number
  platform: ViewerPlatform
}
type DistancePlacementReader = () => DistancePlacementView | null
type DistancePlacementResult =
  | { status: "ready"; geometry: DistanceGeometry; source: DistanceGeometry }
  | { status: "integration-required"; geometry: DistanceGeometry; source: DistanceGeometry }
  | { status: "unavailable" }
type DistanceCreationResult = Exclude<DistancePlacementResult, { status: "ready" }>
  | { status: "created" | "blocked" }
type DistanceRepositionResult = Exclude<DistancePlacementResult, { status: "ready" }>
  | { status: "placed" | "unchanged" | "blocked" }

/** Domain project order is document.objects order, including hidden LINEs.
 * Selection/drawing order never changes the creation reference. */
function lastDistanceInProject(objects: readonly ({ type: string } & Partial<DistanceGeometry>)[]): DistanceGeometry | null {
  for (let index = objects.length - 1; index >= 0; index--) {
    const object = objects[index]
    if (object.type === "LINE" && object.start && object.end) return { start: object.start, end: object.end }
  }
  return null
}

/** VPOP dO, transported into the existing original-pixel scene. Never fits,
 * clamps, shortens or searches around another object. Admission is separate. */
function placeDistanceInView(view: DistancePlacementView | null, previous: DistanceGeometry | null): DistancePlacementResult {
  if (!view) return { status: "unavailable" }
  const { bounds, rotation, image, referenceScale, platform } = view
  if (![bounds.x, bounds.y, bounds.width, bounds.height, rotation, image.widthPx, image.heightPx, referenceScale].every(Number.isFinite)
    || bounds.width <= 0 || bounds.height <= 0 || image.widthPx <= 0 || image.heightPx <= 0 || referenceScale <= 0) return { status: "unavailable" }
  const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }
  const halfLength = Math.min(bounds.height, bounds.width) / 6
  let radians = -rotation * Math.PI / 180
  if (previous) {
    const start = imagePointToPixels(previous.start, image), end = imagePointToPixels(previous.end, image)
    if (![start.x, start.y, end.x, end.y].every(Number.isFinite)) return { status: "unavailable" }
    radians = Math.atan2(end.y - start.y, end.x - start.x) + 5 * Math.PI / 180
  }
  // Existing virtual raster: q = k * (p - imageCenter), k = referenceScale.
  // dO adds (bounds.center.x, -95) in q, so its conjugate in original pixels is
  // (center.x - imageCenter.x, -95/k). It is independent of current view zoom.
  const offset: ImagePoint = platform === "desktop" ? { x: 0, y: 0 }
    : { x: center.x - image.widthPx / 2, y: -95 / referenceScale }
  const dx = -Math.sin(radians) * halfLength, dy = Math.cos(radians) * halfLength
  const source = {
    start: { x: center.x - dx + offset.x, y: center.y - dy + offset.y },
    end: { x: center.x + dx + offset.x, y: center.y + dy + offset.y },
  }
  if (![source.start.x, source.start.y, source.end.x, source.end.y].every(Number.isFinite)
    || source.start.x === source.end.x && source.start.y === source.end.y) return { status: "unavailable" }
  const geometry = { start: imagePointToNormalized(source.start, image), end: imagePointToNormalized(source.end, image) }
  if (![geometry.start.x, geometry.start.y, geometry.end.x, geometry.end.y].every(Number.isFinite)) return { status: "unavailable" }
  return { status: PlanPointSchema.safeParse(geometry.start).success && PlanPointSchema.safeParse(geometry.end).success
    ? "ready" : "integration-required", geometry, source }
}

export { lastDistanceInProject, placeDistanceInView }
export type { DistancePlacementView, DistancePlacementReader, DistancePlacementResult, DistanceCreationResult, DistanceRepositionResult }
