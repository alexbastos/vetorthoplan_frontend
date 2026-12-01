import { placeOverlayLabel, type LabelBox, type LabelObstacle } from "./distance-overlay-labels"
import type { DistanceIntersection } from "./distance-measurement-geometry"
import type { SavedDistance } from "./distance-result"
import type { DistancePreview } from "./distance-preview"
import { imagePointToPixels } from "./image-point-space"
import { segmentCircleInPixels, segmentMeasureFor, type SegmentMeasure } from "./segment-measure"
import type { ViewerOverlayView } from "./viewer-editor"
import type { ImagePoint } from "../types/case-workspace"
import type { DistanceQuadrant } from "./distance-measurement-geometry"
import { angularMarkerStyle } from "./measurement-marker-style"

type DistanceOverlayData = {
  distances: readonly SavedDistance[]; selectedId: string | null; labelOnlyId?: string
  preview?: DistancePreview | null; activeGeometry?: DistancePreview["geometry"] | null
  intersections: readonly DistanceIntersection[]; emphasizeActive: boolean; hiddenValueIds?: readonly string[]
  measures?: Readonly<Record<string, SegmentMeasure>>
  /** Do not show the old saved value while its replacement has no valid preview. */
  hideActiveSaved?: boolean
  onQuadrantChange?: (firstId: string, secondId: string, quadrant: DistanceQuadrant) => void
}
type DistanceLabels = { length: (mm: number) => string; angle: (degrees: number) => string; unavailable: string }
type DistanceDrawLine = {
  id: string; start: ImagePoint; end: ImagePoint; value: string; preview: boolean
  selected: boolean; reference: boolean; drawLine: boolean; measure: SegmentMeasure
  circle: ReturnType<typeof segmentCircleInPixels>; label: { point: ImagePoint; angle: number } | null
}
type DistanceDrawIntersection = {
  id: string; value: string; point?: ImagePoint
  center: ImagePoint; regionVisible: boolean
  start: ImagePoint; end: ImagePoint; through: ImagePoint
  radius: number; sweep: number
}
type DistanceOverlayLayout = { lines: DistanceDrawLine[]; intersections: DistanceDrawIntersection[] }

function pointAt(origin: ImagePoint, angle: number, distance: number): ImagePoint {
  return { x: origin.x + Math.cos(angle) * distance, y: origin.y + Math.sin(angle) * distance }
}

function comparisonMarker(arc: DistanceIntersection, pixel: number) {
  const radius = angularMarkerStyle.radiusPx * pixel
  const at = (angle: number) => pointAt(arc.center, angle, radius)
  const start = at(arc.start), end = at(arc.start + arc.sweep)
  const through = at(arc.start + arc.sweep / 2)
  const steps = Math.ceil(Math.abs(arc.sweep) / (Math.PI / 12))
  const points = Array.from({ length: steps + 1 }, (_, index) => at(arc.start + arc.sweep * index / steps))
  return {
    start, end, through, radius, sweep: arc.sweep,
    edge: radius,
    obstacles: points.slice(1).map((end, index) => ({ start: points[index], end, padding: 2 * pixel })),
  }
}

function comparisonAngleLabel(arc: DistanceIntersection, edge: number, value: string, view: ViewerOverlayView,
  occupied: readonly LabelBox[], obstacles: readonly LabelObstacle[]) {
  const pixel = 1 / view.scale
  for (const offset of [12, 20, 28, 36]) {
    for (const fraction of [0.5, 0.32, 0.68, 0.2, 0.8]) {
      const point = pointAt(arc.center, arc.start + arc.sweep * fraction, edge + offset * pixel)
      const label = placeOverlayLabel(point, value, 0, pixel, view, occupied, obstacles)
      if (label) return label
    }
  }
  return null
}

function lengthLabel(start: ImagePoint, end: ImagePoint, crossing: ImagePoint | undefined, value: string,
  view: ViewerOverlayView, occupied: readonly LabelBox[], obstacles: readonly LabelObstacle[]) {
  const pixel = 1 / view.scale
  const dx = end.x - start.x, dy = end.y - start.y
  const length = Math.hypot(dx, dy)
  if (!length) return null
  const angle = Math.atan2(dy, dx)
  const crossT = crossing ? ((crossing.x - start.x) * dx + (crossing.y - start.y) * dy) / (length * length) : null
  const fractions = crossT === null ? [0.5, 0.6, 0.4, 0.7, 0.3, 0.8, 0.2, 0.9, 0.1]
    : [0.78, 0.68, 0.88, 0.58, 0.5, 0.22, 0.32, 0.12, 0.42].map(t => crossT <= 0.5 ? t : 1 - t)
  for (const gap of [12, 16]) {
    for (const t of fractions) {
      for (const offset of [-gap, gap]) {
        const point = { x: start.x + t * dx - offset * pixel * dy / length, y: start.y + t * dy + offset * pixel * dx / length }
        const label = placeOverlayLabel(point, value, angle, pixel, view, occupied, obstacles)
        if (label) return label
      }
    }
  }
  return null
}

function layoutDistanceOverlay(data: DistanceOverlayData, view: ViewerOverlayView, labels: DistanceLabels): DistanceOverlayLayout {
  if (!Number.isFinite(view.scale) || view.scale <= 0) return { lines: [], intersections: [] }
  const { selectedId, labelOnlyId, preview, activeGeometry, measures } = data
  const pixel = 1 / view.scale
  const hiddenValues = new Set(data.hiddenValueIds)
  const items = data.distances.filter(({ line }) => line.id !== preview?.id
    && (line.id !== labelOnlyId || preview || !data.hideActiveSaved && !view.activeGesture))
    .map(({ line, result }) => ({ id: line.id, geometry: { start: line.start, end: line.end },
      value: result.status === "available" ? labels.length(result.lengthMm) : labels.unavailable, preview: false }))
  if (preview) items.push({ id: preview.id, geometry: preview.geometry, value: labels.length(preview.lengthMm), preview: true })
  if (!items.length) return { lines: [], intersections: [] }
  const pixelItems = items.map(item => ({ ...item,
    start: imagePointToPixels(item.geometry.start, view), end: imagePointToPixels(item.geometry.end, view),
    circle: segmentCircleInPixels(item.geometry, segmentMeasureFor(item.id, measures), view),
  }))
  const ordered = [...pixelItems.filter(item => item.id !== selectedId), ...pixelItems.filter(item => item.id === selectedId)]
  const useReferenceColors = data.emphasizeActive && Boolean(selectedId) && items.length > 1
  const occupied: LabelBox[] = []
  const obstacles: LabelObstacle[] = []
  for (const { id, start, end } of pixelItems) {
    obstacles.push({ start, end, padding: 2 * pixel })
    if (id === selectedId || !useReferenceColors) {
      const padding = (id === labelOnlyId ? 8 : 6) * pixel
      obstacles.push({ start, end: start, padding }, { start: end, end, padding })
    }
  }
  if (activeGeometry && !items.some(item => item.id === labelOnlyId)) {
    const start = imagePointToPixels(activeGeometry.start, view), end = imagePointToPixels(activeGeometry.end, view)
    obstacles.push({ start, end, padding: 2 * pixel },
      { start, end: start, padding: 8 * pixel }, { start: end, end, padding: 8 * pixel })
  }
  for (const { circle } of pixelItems) {
    if (circle) obstacles.push({ center: circle.center, radius: circle.radiusPx, padding: 2 * pixel })
  }
  const crossingsByLine = new Map<string, ImagePoint>()
  const markerCells = new Set<string>()
  const markers: { drawing: DistanceDrawIntersection; intersection: DistanceIntersection; edge: number }[] = []
  // Active pairs arrive first. The panel keeps every pair even when screen space is insufficient.
  for (const intersection of data.intersections) {
    const { firstId, secondId, center } = intersection
    if (!crossingsByLine.has(firstId)) crossingsByLine.set(firstId, center)
    if (!crossingsByLine.has(secondId)) crossingsByLine.set(secondId, center)
    const cell = `${Math.floor(center.x * view.scale / 12)}:${Math.floor(center.y * view.scale / 12)}`
    if (markerCells.has(cell)) continue
    const marker = comparisonMarker(intersection, pixel)
    if (!marker) continue
    markerCells.add(cell)
    obstacles.push(...marker.obstacles)
    markers.push({ drawing: { id: `${firstId}:${secondId}`, value: labels.angle(intersection.degrees), center,
      regionVisible: selectedId === firstId || selectedId === secondId, ...marker },
      intersection, edge: marker.edge })
  }
  for (const marker of markers) {
    const label = comparisonAngleLabel(marker.intersection, marker.edge, marker.drawing.value, view, occupied, obstacles)
    if (label) { marker.drawing.point = label.point; occupied.push(label.box) }
  }
  const lengthLabels = new Map<string, ImagePoint>()
  for (const item of [...pixelItems.filter(item => item.id === selectedId), ...pixelItems.filter(item => item.id !== selectedId)]) {
    if (hiddenValues.has(item.id)) continue
    const label = lengthLabel(item.start, item.end, crossingsByLine.get(item.id), item.value, view, occupied, obstacles)
    if (label) { lengthLabels.set(item.id, label.point); occupied.push(label.box) }
  }
  return {
    lines: ordered.map(item => {
      // Orient in display space. The renderer cancels reflection for the glyphs only.
      let angle = Math.atan2(item.end.y - item.start.y, (view.mirrored ? -1 : 1) * (item.end.x - item.start.x)) * 180 / Math.PI
      if (angle >= 90) angle -= 180
      if (angle < -90) angle += 180
      const point = lengthLabels.get(item.id)
      return { ...item, selected: item.id === selectedId, reference: useReferenceColors && item.id !== selectedId,
        drawLine: item.id !== labelOnlyId, measure: segmentMeasureFor(item.id, measures), label: point ? { point, angle } : null }
    }),
    intersections: markers.map(marker => marker.drawing),
  }
}

export { layoutDistanceOverlay }
export type { DistanceOverlayData, DistanceLabels, DistanceOverlayLayout, DistanceDrawLine, DistanceDrawIntersection }
