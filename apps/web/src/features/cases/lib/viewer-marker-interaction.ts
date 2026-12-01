import { circleDiameter, circleFromDiameter, moveCircleMarker, resizeCircleDiameter, type CircleHit, type CircleMarker } from "./circle-marker-interaction"
import { moveLineMarker, resizeLineMarker, type LineHit, type LineMarker } from "./line-marker-interaction"
import type { CalibrationMarker, ImagePoint } from "../types/case-workspace"
import type { ImageDimensions } from "./image-point-space"

type MarkerDrag =
  | { kind: "create"; markerKind: CalibrationMarker["kind"]; start: ImagePoint }
  | { kind: "resize-line"; endpoint: "start" | "end"; marker: LineMarker; pointerOffset?: ImagePoint }
  | { kind: "move-line"; marker: LineMarker; origin: ImagePoint }
  | { kind: "resize-circle-diameter"; endpoint: "start" | "end"; marker: CircleMarker; pointerOffset?: ImagePoint }
  | { kind: "move-circle"; marker: CircleMarker; origin: ImagePoint }

function markerFromDrag(drag: MarkerDrag, point: ImagePoint, dimensions: ImageDimensions, edgeInset: number): CalibrationMarker {
  const adjusted = "pointerOffset" in drag && drag.pointerOffset
    ? { x: point.x - drag.pointerOffset.x, y: point.y - drag.pointerOffset.y } : point
  if (drag.kind === "resize-line") return resizeLineMarker(drag.marker, drag.endpoint, {
    x: Math.max(0, Math.min(dimensions.widthPx - edgeInset, adjusted.x)),
    y: Math.max(0, Math.min(dimensions.heightPx - edgeInset, adjusted.y)),
  })
  if (drag.kind === "move-line") return moveLineMarker(drag.marker, drag.origin, point, dimensions.widthPx, dimensions.heightPx, edgeInset)
  if (drag.kind === "resize-circle-diameter") return resizeCircleDiameter(drag.marker, drag.endpoint, adjusted, dimensions.widthPx, dimensions.heightPx, edgeInset)
  if (drag.kind === "move-circle") return moveCircleMarker(drag.marker, drag.origin, point, dimensions.widthPx, dimensions.heightPx, edgeInset)
  return drag.markerKind === "line"
    ? { kind: "line", start: drag.start, end: point }
    : circleFromDiameter(drag.start, point)
}

function beginMarkerDrag(marker: CalibrationMarker | null, markerKind: CalibrationMarker["kind"], hit: LineHit | CircleHit, start: ImagePoint, preservePointerOffset = false): MarkerDrag {
  if (marker?.kind === "line" && markerKind === "line" && (hit === "start" || hit === "end")) {
    return { kind: "resize-line", endpoint: hit, marker,
      pointerOffset: preservePointerOffset ? { x: start.x - marker[hit].x, y: start.y - marker[hit].y } : undefined }
  } else if (marker?.kind === "line" && markerKind === "line" && hit === "body") {
    return { kind: "move-line", marker, origin: start }
  } else if (marker?.kind === "circle" && markerKind === "circle" && (hit === "start" || hit === "end")) {
    const point = circleDiameter(marker)[hit]
    return { kind: "resize-circle-diameter", endpoint: hit, marker,
      pointerOffset: preservePointerOffset ? { x: start.x - point.x, y: start.y - point.y } : undefined }
  } else if (marker?.kind === "circle" && markerKind === "circle" && hit === "edge") {
    const diameter = circleDiameter(marker)
    const endpoint = Math.hypot(start.x - diameter.start.x, start.y - diameter.start.y)
      <= Math.hypot(start.x - diameter.end.x, start.y - diameter.end.y) ? "start" : "end"
    const point = diameter[endpoint]
    return { kind: "resize-circle-diameter", endpoint, marker,
      pointerOffset: preservePointerOffset ? { x: start.x - point.x, y: start.y - point.y } : undefined }
  } else if (marker?.kind === "circle" && markerKind === "circle" && hit === "body") {
    return { kind: "move-circle", marker, origin: start }
  } else {
    return { kind: "create", markerKind, start }
  }
}

function markerFromKeyboard(marker: CalibrationMarker, event: { key: string; shiftKey: boolean; altKey: boolean; delta?: ImagePoint }, dimensions: ImageDimensions, edgeInset: number, mirrored: boolean): CalibrationMarker | null {
  const step = event.shiftKey ? 10 : 1
  const delta = { x: event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0,
    y: event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0 }
  const sourceDelta = event.delta ?? { x: mirrored ? -delta.x : delta.x, y: delta.y }
  const w = dimensions.widthPx, h = dimensions.heightPx
  if (event.altKey) {
    let next: CalibrationMarker
    if (marker.kind === "line") {
      next = resizeLineMarker(marker, "end", {
        x: Math.max(0, Math.min(w - edgeInset, marker.end.x + sourceDelta.x)), y: Math.max(0, Math.min(h - edgeInset, marker.end.y + sourceDelta.y)),
      })
    } else {
      const { end } = circleDiameter(marker)
      next = resizeCircleDiameter(marker, "end", { x: end.x + sourceDelta.x, y: end.y + sourceDelta.y }, w, h, edgeInset)
    }
    const length = next.kind === "circle" ? next.radiusPx : Math.hypot(next.end.x - next.start.x, next.end.y - next.start.y)
    if (Number.isFinite(length) && length > 0) return next
  } else {
    return marker.kind === "line" ? moveLineMarker(marker, { x: 0, y: 0 }, sourceDelta, w, h, edgeInset)
      : moveCircleMarker(marker, { x: 0, y: 0 }, sourceDelta, w, h, edgeInset)
  }
  return null
}

export { beginMarkerDrag, markerFromDrag, markerFromKeyboard }
export type { MarkerDrag }
