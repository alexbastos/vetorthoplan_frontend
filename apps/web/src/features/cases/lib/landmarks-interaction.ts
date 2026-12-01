import type { ImagePoint } from "../types/case-workspace"
import { LANDMARK_POINT_NAMES, type LandmarksPointName } from "./landmarks-editor"
import { LANDMARK_SEGMENTS, landmarksGeometryIsValid, type LandmarksGeometry, type LandmarksSegment } from "./landmarks-geometry"
import type { ImageDimensions } from "./image-point-space"
import type { ImageRect } from "./line-marker-interaction"
import { measurementMarkerStyle } from "./measurement-marker-style"

type LandmarksAdjustmentTarget = "body" | LandmarksSegment | LandmarksPointName
type LandmarksHit = LandmarksAdjustmentTarget | null
type LandmarksDrag =
  | { kind: "move-landmarks"; geometry: LandmarksGeometry; origin: ImagePoint; segment?: LandmarksSegment }
  | { kind: "resize-landmarks"; geometry: LandmarksGeometry; point: LandmarksPointName; offset?: ImagePoint }

function landmarksScreenPoint(point: ImagePoint, rect: ImageRect, dimensions: ImageDimensions): ImagePoint {
  return {
    x: rect.left + point.x / dimensions.widthPx * rect.width,
    y: rect.top + point.y / dimensions.heightPx * rect.height,
  }
}

function segmentDistance(pointer: ImagePoint, start: ImagePoint, end: ImagePoint): number {
  const dx = end.x - start.x, dy = end.y - start.y
  const lengthSquared = dx * dx + dy * dy
  const progress = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1,
    ((pointer.x - start.x) * dx + (pointer.y - start.y) * dy) / lengthSquared))
  return Math.hypot(pointer.x - start.x - progress * dx, pointer.y - start.y - progress * dy)
}

function hitTestLandmarks(
  pointer: ImagePoint,
  geometry: LandmarksGeometry,
  rect: ImageRect,
  dimensions: ImageDimensions,
  preferredPoint?: LandmarksPointName,
): LandmarksHit {
  if (!Number.isFinite(rect.left) || !Number.isFinite(rect.top) || !Number.isFinite(rect.width) || !Number.isFinite(rect.height)
    || rect.width <= 0 || rect.height <= 0 || !Number.isFinite(pointer.x) || !Number.isFinite(pointer.y)
    || !landmarksGeometryIsValid(geometry, dimensions)
    || pointer.x < rect.left || pointer.x > rect.left + rect.width || pointer.y < rect.top || pointer.y > rect.top + rect.height) return null

  const screen = Object.fromEntries(LANDMARK_POINT_NAMES.map(key => [key, landmarksScreenPoint(geometry[key], rect, dimensions)])) as Record<LandmarksPointName, ImagePoint>
  let nearest: LandmarksPointName | null = null
  let nearestDistance = Infinity
  for (const key of LANDMARK_POINT_NAMES) {
    const point = screen[key]
    const distance = Math.hypot(pointer.x - point.x, pointer.y - point.y)
    // A selected coincident handle wins ties without hiding a closer point.
    if (distance <= measurementMarkerStyle.handleRadiusPx && (distance < nearestDistance || distance === nearestDistance && key === preferredPoint)) {
      nearest = key
      nearestDistance = distance
    }
  }
  if (nearest) return nearest

  const segments = LANDMARK_SEGMENTS.map(([startKey, endKey, name]) => ({ name,
    distance: segmentDistance(pointer, screen[startKey], screen[endKey]) }))
  segments.sort((a, b) => a.distance - b.distance || a.name.localeCompare(b.name))
  return segments[0].distance <= 8 ? segments[0].name : null
}

function beginLandmarksDrag(geometry: LandmarksGeometry, hit: LandmarksHit, origin: ImagePoint): LandmarksDrag | null {
  if (!hit) return null
  return hit === "body" || hit === "plateau" || hit === "mechanical-axis"
    ? { kind: "move-landmarks", geometry, origin, segment: hit === "body" ? undefined : hit }
    : { kind: "resize-landmarks", geometry, point: hit, offset: { x: geometry[hit].x - origin.x, y: geometry[hit].y - origin.y } }
}

function landmarksFromDrag(drag: LandmarksDrag, point: ImagePoint, dimensions: ImageDimensions): LandmarksGeometry | null {
  if (!landmarksGeometryIsValid(drag.geometry, dimensions) || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null

  let next: LandmarksGeometry
  if (drag.kind === "resize-landmarks") {
    next = {
      ...drag.geometry,
      [drag.point]: {
        x: Math.max(0, Math.min(dimensions.widthPx, point.x + (drag.offset?.x ?? 0))),
        y: Math.max(0, Math.min(dimensions.heightPx, point.y + (drag.offset?.y ?? 0))),
      },
    }
  } else {
    const pair = LANDMARK_SEGMENTS.find(segment => segment[2] === drag.segment)
    const movedPoints = pair ? [pair[0], pair[1]] : LANDMARK_POINT_NAMES
    const xValues = movedPoints.map(key => drag.geometry[key].x)
    const yValues = movedPoints.map(key => drag.geometry[key].y)
    const dx = Math.max(-Math.min(...xValues), Math.min(dimensions.widthPx - Math.max(...xValues), point.x - drag.origin.x))
    const dy = Math.max(-Math.min(...yValues), Math.min(dimensions.heightPx - Math.max(...yValues), point.y - drag.origin.y))
    next = { ...drag.geometry, ...Object.fromEntries(movedPoints.map(key => [key, {
      x: drag.geometry[key].x + dx,
      y: drag.geometry[key].y + dy,
    }])) } as LandmarksGeometry
  }
  return landmarksGeometryIsValid(next, dimensions) ? next : null
}

function landmarksFromKeyboard(
  geometry: LandmarksGeometry,
  target: LandmarksAdjustmentTarget,
  event: { key: string; shiftKey: boolean; altKey: boolean; delta?: ImagePoint },
  dimensions: ImageDimensions,
  mirrored: boolean,
): LandmarksGeometry | null {
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)
    || !landmarksGeometryIsValid(geometry, dimensions)) return null

  const step = event.shiftKey ? 10 : 1
  const delta = event.delta ?? {
    x: (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0) * (mirrored ? -1 : 1),
    y: event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0,
  }
  const movingLine = target === "body" || target === "plateau" || target === "mechanical-axis"
  const origin = movingLine ? { x: 0, y: 0 } : geometry[target]
  const drag = beginLandmarksDrag(geometry, target, origin)
  if (!drag) return null
  return landmarksFromDrag(drag, { x: origin.x + delta.x, y: origin.y + delta.y }, dimensions)
}

function isLandmarksDrag(drag: { kind: string }): drag is LandmarksDrag {
  return drag.kind === "move-landmarks" || drag.kind === "resize-landmarks"
}

export {
  hitTestLandmarks, beginLandmarksDrag, landmarksFromDrag, landmarksFromKeyboard, isLandmarksDrag,
}
export type { LandmarksAdjustmentTarget, LandmarksHit, LandmarksDrag }
