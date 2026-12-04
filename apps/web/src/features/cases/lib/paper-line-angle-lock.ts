import type paper from "paper/dist/paper-core"

import type { LineMarker } from "./line-marker-interaction"
import type { ImageDimensions } from "./image-point-space"
import type { ImagePoint } from "../types/case-workspace"

/** Same supporting segment as the reference's clone().scale(2).getNearestPoint().
 * The caller retains the non-rendered guide instead of allocating a path per frame.
 */
function projectLockedLineEndpoint(scope: paper.PaperScope, guide: paper.Path, marker: LineMarker,
  endpoint: "start" | "end", pointer: ImagePoint, dimensions: ImageDimensions): ImagePoint | null {
  const fixed = marker[endpoint === "start" ? "end" : "start"]
  const moving = marker[endpoint], vector = new scope.Point(moving).subtract(new scope.Point(fixed))
  const lengthSquared = vector.dot(vector)
  if (!(lengthSquared > 0)) return null
  guide.firstSegment.point = new scope.Point(fixed).subtract(vector.multiply(.5))
  guide.lastSegment.point = new scope.Point(fixed).add(vector.multiply(1.5))
  const projected = guide.getNearestPoint(new scope.Point(pointer)).subtract(new scope.Point(fixed))
  let progress = projected.dot(vector) / lengthSquared
  if (!(progress > 0)) return null // A locked endpoint cannot cross its opposite or collapse the line.
  // Keep the current backend's [0,1] coordinates without independently clamping x/y,
  // which would rotate a diagonal line at an image edge.
  for (const [axis, maximum] of [["x", dimensions.widthPx], ["y", dimensions.heightPx]] as const) {
    if (vector[axis] > 0) progress = Math.min(progress, (maximum - fixed[axis]) / vector[axis])
    else if (vector[axis] < 0) progress = Math.min(progress, -fixed[axis] / vector[axis])
  }
  if (!(progress > 0) || !Number.isFinite(progress)) return null
  if (Math.abs(progress - 1) <= 1e-12) return { ...moving } // Nearest-point numeric noise is not a new edit.
  const point = new scope.Point(fixed).add(vector.multiply(progress))
  return { x: Math.max(0, Math.min(dimensions.widthPx, point.x)), y: Math.max(0, Math.min(dimensions.heightPx, point.y)) }
}

/** The flat diameter passes through the actual endpoint; the arc faces outward. */
function updateLineEndCap(scope: paper.PaperScope, path: paper.Path, point: ImagePoint, other: ImagePoint,
  radius: number, color: string, strokeWidth: number) {
  const outward = new scope.Point(point).subtract(new scope.Point(other))
  path.visible = outward.length > 0
  if (!path.visible) return
  outward.length = radius
  const center = new scope.Point(point), normal = outward.rotate(90, new scope.Point(0, 0))
  path.removeSegments()
  path.add(center.add(normal))
  path.arcTo(center.add(outward), center.subtract(normal))
  path.closePath()
  path.strokeColor = new scope.Color(color)
  path.strokeWidth = strokeWidth
  path.fillColor = null
}

export { projectLockedLineEndpoint, updateLineEndCap }
