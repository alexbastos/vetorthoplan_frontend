import type { ImagePoint } from "../types/case-workspace"
import type { CircleGeometry } from "./circle-geometry"
import { circleInPixels } from "./circle-interaction"
import type { CircleAdjustmentTarget, CircleHit } from "./circle-interaction"
import type { PendingCirclePlacement } from "./circle-placement"
import type { CirclePreview } from "./circle-preview"
import { circleMeasureFor, isCircleValues, type CircleMeasure, type CircleResult, type SavedCircle } from "./circle-result"
import type { ViewerOverlayView } from "./viewer-editor"

type CircleOverlayData = {
  circles: readonly SavedCircle[]
  selectedId: string | null
  labelOnlyId?: string
  preview?: CirclePreview | null
  measures?: Readonly<Record<string, CircleMeasure>>
  hiddenValueIds?: readonly string[]
  measure?: CircleMeasure
}

type CircleEditorDrawing = {
  /** Original image pixels; the domain model remains normalized. */
  geometry: CircleGeometry | null
  editable: boolean
  hoveredPart: CircleHit
  focusedPart?: CircleAdjustmentTarget
  placement: PendingCirclePlacement | null
  cursor: ImagePoint | null
}

type CircleDrawItem = {
  /** Stable within the source list, including when persisted IDs are ambiguous. */
  key: string
  id: string
  geometry: CircleGeometry
  radius: number
  measure: CircleMeasure
  value: string
  selected: boolean
  ambiguous: boolean
  drawCircle: boolean
  source: "preview" | "official" | "unavailable"
  labelVisible: boolean
  label: ImagePoint
}

type CircleOverlayLayout = { items: CircleDrawItem[] }
type CircleLabels = {
  length: (mm: number) => string
  symbol: (measure: CircleMeasure) => string
  preview: (formatted: string) => string
  pending: string
  unavailable: string
}

function layoutCircleOverlay(data: CircleOverlayData, view: ViewerOverlayView, labels: CircleLabels): CircleOverlayLayout {
  if (![view.scale, view.widthPx, view.heightPx].every(value => Number.isFinite(value) && value > 0)) return { items: [] }

  const previewKey = data.preview?.id.toLowerCase()
  const selectedKey = data.selectedId?.toLowerCase()
  const labelOnlyKey = data.labelOnlyId?.toLowerCase()
  const hidden = new Set(data.hiddenValueIds?.map(id => id.toLowerCase()))
  // A duplicate domain ID has no safe preview target. Keep every saved circle,
  // even when its ambiguous peers share the preview's ID.
  const preview = data.preview && !data.circles.some(item => item.ambiguous && item.circle.id.toLowerCase() === previewKey)
    ? data.preview : null

  const models: { key: string; id: string; geometry: CircleGeometry; result: CircleResult; ambiguous: boolean; preview: boolean }[] =
    data.circles.flatMap(({ circle, result, ambiguous }, index) => {
      if (circle.id.toLowerCase() === preview?.id.toLowerCase()) return []
      const geometry = circleInPixels(circle, view)
      const id = circle.id.toLowerCase()
      return [{ key: ambiguous ? `${id}:${index}` : id, id, geometry, result, ambiguous, preview: false }]
    })
  if (preview) models.push({ key: preview.id.toLowerCase(), id: preview.id.toLowerCase(),
    geometry: circleInPixels(preview.geometry, view), preview: true, ambiguous: false,
    result: isCircleValues(preview.values) ? { status: "available", values: preview.values } : { status: "unavailable", reason: "missing" } })

  const ordered = [...models.filter(item => item.id !== selectedKey), ...models.filter(item => item.id === selectedKey)]
  const items: CircleDrawItem[] = []
  for (const item of ordered) {
    const { center, edge } = item.geometry
    const radius = Math.hypot(edge.x - center.x, edge.y - center.y)
    if (!Number.isFinite(radius) || radius <= 0 || ![center.x, center.y, edge.x, edge.y].every(Number.isFinite)) continue

    const measure = circleMeasureFor(item.id, data.measures, data.measure)
    const values = !item.ambiguous && item.result.status === "available" && isCircleValues(item.result.values) ? item.result.values : null
    const formatted = values ? labels.length(values[measure]) : null
    const value = formatted === null
      ? item.preview ? labels.pending : labels.unavailable
      : `${labels.symbol(measure)} ${item.preview ? labels.preview(formatted) : formatted}`
    const source = item.preview ? "preview" : values ? "official" : "unavailable"
    const hideOldValue = Boolean(view.activeGesture && item.id === labelOnlyKey && !item.preview)
    const marginX = Math.min((value.length * 3.5 + 4) / view.scale, view.widthPx / 2)
    const marginY = Math.min(12 / view.scale, view.heightPx / 2)
    const label = { x: Math.max(marginX, Math.min(view.widthPx - marginX, center.x)),
      y: Math.max(marginY, Math.min(view.heightPx - marginY, center.y - radius - 12 / view.scale)) }

    items.push({ key: item.key, id: item.id, geometry: item.geometry, radius, measure, value,
      selected: !item.ambiguous && item.id === selectedKey, ambiguous: item.ambiguous,
      drawCircle: item.id !== labelOnlyKey || item.ambiguous, source,
      labelVisible: !hidden.has(item.id) && !hideOldValue, label })
  }
  return { items }
}

export { layoutCircleOverlay }
export type { CircleOverlayData, CircleEditorDrawing, CircleDrawItem, CircleOverlayLayout, CircleLabels }
