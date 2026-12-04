import type { ImagePoint } from "../types/case-workspace"
import type { DistanceGeometry } from "./distance-editor"
import { imagePointToPixels, type ImageDimensions } from "./image-point-space"

function lineInPixels(line: DistanceGeometry, dimensions: ImageDimensions) {
  const start = imagePointToPixels(line.start, dimensions)
  const end = imagePointToPixels(line.end, dimensions)
  const dx = end.x - start.x, dy = end.y - start.y
  const length = Math.hypot(dx, dy)
  return length > 0 && Number.isFinite(length) ? { start, end, length, x: dx / length, y: dy / length } : null
}

// Retained for the static landing-page illustration. The clinical workspace uses
// PaperMeasurementGeometry for crossings and does not call this fallback.
type DistanceSegment = DistanceGeometry & { id: string }
type PixelSegment = NonNullable<ReturnType<typeof lineInPixels>> & { id: string }
type DistanceIntersection = {
  firstId: string; secondId: string; degrees: number
  center: ImagePoint; start: number; sweep: number; room: number
}

function intersectSegments(a: PixelSegment, b: PixelSegment): DistanceIntersection | null {
  const cross = a.x * b.y - a.y * b.x
  if (Math.abs(cross) < 1e-10) return null

  const dx = b.start.x - a.start.x, dy = b.start.y - a.start.y
  const alongA = (dx * b.y - dy * b.x) / cross
  const alongB = (dx * a.y - dy * a.x) / cross
  // Include shared endpoints despite rounding from normalized coordinates.
  const epsilon = 1e-7
  if (alongA < -epsilon || alongA > a.length + epsilon || alongB < -epsilon || alongB > b.length + epsilon) return null

  // Keep the end-to-end quadrant where possible. At an end, use the arm that exists.
  const forwardA = a.length - alongA > epsilon, forwardB = b.length - alongB > epsilon
  const signA = forwardA ? 1 : -1, signB = forwardB ? 1 : -1
  const dot = a.x * b.x + a.y * b.y
  const sweep = Math.atan2(cross * signA * signB, dot * signA * signB)
  const at = Math.max(0, Math.min(a.length, alongA))
  return {
    firstId: a.id, secondId: b.id, degrees: Math.abs(sweep) * 180 / Math.PI,
    center: { x: a.start.x + at * a.x, y: a.start.y + at * a.y },
    start: Math.atan2(a.y * signA, a.x * signA), sweep,
    room: Math.min(forwardA ? a.length - alongA : alongA, forwardB ? b.length - alongB : alongB),
  }
}

function distanceIntersections(lines: readonly DistanceSegment[], dimensions: ImageDimensions, draft?: DistanceSegment): DistanceIntersection[] {
  const inPixels = (line: DistanceSegment) => {
    const pixels = lineInPixels(line, dimensions)
    return pixels ? { ...pixels, id: line.id } : null
  }
  const segments = lines.map(inPixels).filter(segment => segment !== null)
  const intersections: DistanceIntersection[] = []
  if (draft) {
    const active = inPixels(draft)
    if (!active) return intersections
    for (const segment of segments) {
      if (segment.id === active.id) continue
      const intersection = intersectSegments(segment, active)
      if (intersection) intersections.push(intersection)
    }
    return intersections
  }
  for (const [index, a] of segments.entries()) {
    for (let next = index + 1; next < segments.length; next += 1) {
      const intersection = intersectSegments(a, segments[next])
      if (intersection) intersections.push(intersection)
    }
  }
  return intersections
}

export { distanceIntersections }
export type { DistanceIntersection }
