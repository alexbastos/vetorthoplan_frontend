import type { ImagePoint } from "../types/case-workspace"
import type { DistanceGeometry } from "./distance-editor"
import type { ImageDimensions } from "./image-point-space"
import type { DistanceQuadrant } from "./line-quadrants"

type DistanceQuadrants = Readonly<Record<string, DistanceQuadrant>>
type DistanceSegment = DistanceGeometry & { id: string }
type DistanceIntersection = {
  firstId: string; secondId: string; degrees: number; quadrant: DistanceQuadrant
  center: ImagePoint; start: number; sweep: number
  /** Angles of the four sectors in original image coordinates, independent of the camera. */
  sectors: readonly { start: number; sweep: number }[]
  vectors: readonly [ImagePoint, ImagePoint]
}

function distancePairKey(firstId: string, secondId: string) {
  return [firstId.toLowerCase(), secondId.toLowerCase()].sort().join(":")
}

function quadrantAtPoint(intersection: DistanceIntersection, point: ImagePoint): DistanceQuadrant {
  const [v, w] = intersection.vectors
  const positiveAngle = (vector: ImagePoint) => (Math.atan2(vector.y, vector.x) * 180 / Math.PI + 360) % 360
  const a = positiveAngle(v), b = positiveAngle(w)
  const sectorA = Math.floor(a / 90) + 1, sectorB = Math.floor(b / 90) + 1
  // Reference R3: classify the click against both supporting lines, including wrap at 0°.
  let mapping = 1
  if (a >= b) {
    if (sectorA === 3 && sectorB === 1 || sectorA === 4 && sectorB === 2) mapping = 180 + b > a ? 1 : 2
    else if (sectorA === 4 && sectorB === 1) mapping = 2
  } else {
    if (sectorA === 1 && sectorB === 3 || sectorA === 2 && sectorB === 4) mapping = b - 180 > a ? 1 : 2
    else mapping = sectorA === 1 && sectorB === 4 ? 1 : 2
  }
  const offset = { x: intersection.center.x - point.x, y: intersection.center.y - point.y }
  const first = v.x * offset.y - v.y * offset.x >= 0
  const second = w.x * offset.y - w.y * offset.x >= 0
  const pairs = mapping === 1 ? [[false, false], [true, false], [true, true], [false, true]]
    : [[false, true], [false, false], [true, false], [true, true]]
  return (pairs.findIndex(pair => pair[0] === first && pair[1] === second) + 1) as DistanceQuadrant
}

/** Display geometry only. Official measurements and calibration belong to the API. */
interface DistanceMeasurementGeometry {
  /** Source pixels throughout, independent of camera zoom, rotation and reflection. */
  projectLineEndpoint?(geometry: DistanceGeometry, endpoint: "start" | "end", point: ImagePoint, dimensions: ImageDimensions): ImagePoint | null
  lengthPx(geometry: DistanceGeometry, dimensions: ImageDimensions): number
  intersections(lines: readonly DistanceSegment[], dimensions: ImageDimensions,
    quadrants?: DistanceQuadrants, draft?: DistanceSegment): DistanceIntersection[]
}

export { distancePairKey, quadrantAtPoint }
export type { DistanceQuadrant, DistanceQuadrants, DistanceSegment, DistanceIntersection, DistanceMeasurementGeometry }
