import type { ImagePoint } from "../types/case-workspace"
import type { DistanceGeometry } from "./distance-editor"
import { imagePointToPixels, type ImageDimensions } from "./image-point-space"
import { hitTestLineMarker, lineMarkerScreenDistance, moveLineMarker, resizeLineMarker, type ImageRect, type LineHit, type LineMarker } from "./line-marker-interaction"

type DistanceAdjustmentTarget = "body" | "start" | "end"
type DistancePickLine = DistanceGeometry & { id: string }
type DistancePick = { id: string; part: Exclude<LineHit, null>; distance: number }
type DistanceArrow = { key: string; shiftKey: boolean; altKey: boolean; delta?: ImagePoint }
type DistanceEndpointProjector = (marker: LineMarker, endpoint: "start" | "end", point: ImagePoint) => ImagePoint | null

function distanceLineHasValidSize(marker: LineMarker): boolean {
  const length = Math.hypot(marker.end.x - marker.start.x, marker.end.y - marker.start.y)
  // The LINE contract requires distinct endpoints, not an extra minimum measured in source pixels.
  return Number.isFinite(length) && length > 0
}

function pickDistanceLine(pointer: ImagePoint, lines: readonly DistancePickLine[], selectedId: string | null, rect: ImageRect, dimensions: ImageDimensions): DistancePick | null {
  let nearest: DistancePick | null = null
  for (const line of lines) {
    const marker: LineMarker = { kind: "line", start: imagePointToPixels(line.start, dimensions), end: imagePointToPixels(line.end, dimensions) }
    const part = hitTestLineMarker(pointer, marker, rect, dimensions.widthPx, dimensions.heightPx)
    if (!part) continue
    const hit = { id: line.id, part, distance: lineMarkerScreenDistance(pointer, marker, rect, dimensions.widthPx, dimensions.heightPx) }
    if (line.id === selectedId && part !== "body") return hit
    const tiePreferred = nearest && hit.distance === nearest.distance
      && (hit.id === selectedId && nearest.id !== selectedId || nearest.id !== selectedId && hit.id.toLowerCase() < nearest.id.toLowerCase())
    if (!nearest || hit.distance < nearest.distance || tiePreferred) nearest = hit
  }
  return nearest
}

function distanceMarkerFromKeyboard(marker: LineMarker, target: DistanceAdjustmentTarget, event: DistanceArrow, dimensions: ImageDimensions, mirrored: boolean,
  projectEndpoint?: DistanceEndpointProjector): LineMarker | null {
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return null
  const step = event.shiftKey ? 10 : 1
  const delta = event.delta ?? { x: (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0) * (mirrored ? -1 : 1),
    y: event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0 }
  const endpoint = target === "body" && event.altKey ? "end" : target
  if (endpoint !== "body" && projectEndpoint) {
    const point = projectEndpoint(marker, endpoint, { x: marker[endpoint].x + delta.x, y: marker[endpoint].y + delta.y })
    const next = point ? resizeLineMarker(marker, endpoint, point) : null
    return next && distanceLineHasValidSize(next) ? next : null
  }
  const next = endpoint === "body" ? moveLineMarker(marker, { x: 0, y: 0 }, delta, dimensions.widthPx, dimensions.heightPx, 0)
    : resizeLineMarker(marker, endpoint, {
      x: Math.max(0, Math.min(dimensions.widthPx, marker[endpoint].x + delta.x)),
      y: Math.max(0, Math.min(dimensions.heightPx, marker[endpoint].y + delta.y)),
    })
  return distanceLineHasValidSize(next) ? next : null
}

export { pickDistanceLine, distanceMarkerFromKeyboard, distanceLineHasValidSize }
export type { DistanceAdjustmentTarget, DistancePickLine, DistanceArrow, DistanceEndpointProjector }
