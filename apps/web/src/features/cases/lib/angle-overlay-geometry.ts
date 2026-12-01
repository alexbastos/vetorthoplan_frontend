import { normalizedAngleRotation, type AngleGeometry } from "./angle-geometry"
import { imagePointToPixels, type ImageDimensions } from "./image-point-space"
import { angularMarkerStyle } from "./measurement-marker-style"

function angleOverlayGeometry(geometry: AngleGeometry, view: ImageDimensions & { scale: number }, labelWidth = 80) {
  const vertex = imagePointToPixels(geometry.vertex, view)
  const pixel = 1 / view.scale
  const clampLabel = (x: number, y: number) => {
    const marginX = Math.min((labelWidth / 2 + 4) * pixel, view.widthPx / 2)
    const marginY = Math.min(12 * pixel, view.heightPx / 2)
    return { x: Math.max(marginX, Math.min(view.widthPx - marginX, x)), y: Math.max(marginY, Math.min(view.heightPx - marginY, y)) }
  }
  const empty = () => ({ path: null, arc: null, region: null, label: clampLabel(vertex.x, vertex.y - 14 * pixel) })
  if (normalizedAngleRotation(geometry) === null) return empty()
  const firstPoint = imagePointToPixels(geometry.start, view), lastPoint = imagePointToPixels(geometry.end, view)
  const a = { x: firstPoint.x - vertex.x, y: firstPoint.y - vertex.y }
  const b = { x: lastPoint.x - vertex.x, y: lastPoint.y - vertex.y }
  const lengthA = Math.hypot(a.x, a.y), lengthB = Math.hypot(b.x, b.y)
  if (!lengthA || !lengthB) return empty()
  const cross = a.x / lengthA * (b.y / lengthB) - a.y / lengthA * (b.x / lengthB)
  const dot = a.x / lengthA * (b.x / lengthB) + a.y / lengthA * (b.y / lengthB)
  const delta = cross === 0 && dot < 0 ? Math.PI : Math.atan2(cross, dot)
  const start = Math.atan2(a.y, a.x)
  // Visual decoration follows the rays in original pixels. It does not supply
  // the displayed measurement: previews and API values retain their own source.
  const radius = angularMarkerStyle.radiusPx * pixel
  const at = (radians: number, distance = radius) => ({ x: vertex.x + distance * Math.cos(radians), y: vertex.y + distance * Math.sin(radians) })
  const first = at(start), last = at(start + delta)
  const label = at(start + delta / 2, radius + 14 * pixel)
  return {
    arc: Math.abs(delta) > 1e-12 ? { center: vertex, start, sweep: delta, radius } : null,
    region: { center: vertex, radius },
    path: Math.abs(delta) > 1e-12 ? `M ${first.x} ${first.y} A ${radius} ${radius} 0 0 ${delta >= 0 ? 1 : 0} ${last.x} ${last.y}` : null,
    label: clampLabel(label.x, label.y),
  }
}

export { angleOverlayGeometry }
