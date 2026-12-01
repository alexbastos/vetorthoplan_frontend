import type { ImagePoint } from "../types/case-workspace"
import type { AngleGeometry } from "./angle-geometry"
import { angleInPixels, type AngleAdjustmentTarget, type AngleHit } from "./angle-interaction"
import { angleOverlayGeometry } from "./angle-overlay-geometry"
import type { PendingAnglePlacement } from "./angle-placement"
import type { AnglePreview } from "./angle-preview"
import { isAngleDegrees, type AngleResult, type SavedAngle } from "./angle-result"
import type { ViewerOverlayView } from "./viewer-editor"

type AngleOverlayData = {
  angles: readonly SavedAngle[]; selectedId: string | null; labelOnlyId?: string
  preview?: AnglePreview | null; hiddenValueIds?: readonly string[]
}
type AngleEditorDrawing = {
  /** Original image pixels; the domain model remains normalized. */
  geometry: AngleGeometry | null; editable: boolean; hoveredPart: AngleHit; focusedPart?: AngleAdjustmentTarget
  placement: PendingAnglePlacement | null; cursor: ImagePoint | null
}
type AngleDrawItem = {
  id: string; geometry: AngleGeometry; value: string; selected: boolean; drawLine: boolean
  source: "preview" | "official" | "unavailable"; labelVisible: boolean
  decoration: ReturnType<typeof angleOverlayGeometry> | null
}
type AngleOverlayLayout = { items: AngleDrawItem[] }
type AngleLabels = { degrees: (degrees: number) => string; preview: (value: string) => string; pending: string; unavailable: string }

function layoutAngleOverlay(data: AngleOverlayData, view: ViewerOverlayView, labels: AngleLabels): AngleOverlayLayout {
  if (![view.scale, view.widthPx, view.heightPx].every(value => Number.isFinite(value) && value > 0)) return { items: [] }
  const previewId = data.preview?.id.toLowerCase(), selectedKey = data.selectedId?.toLowerCase()
  const labelOnlyKey = data.labelOnlyId?.toLowerCase()
  const hidden = new Set(data.hiddenValueIds?.map(id => id.toLowerCase()))
  const items: { id: string; geometry: AngleGeometry; result: AngleResult; preview: boolean }[] = data.angles
    .filter(({ angle }) => angle.id.toLowerCase() !== previewId)
    .map(({ angle, result }) => ({ id: angle.id.toLowerCase(), geometry: angle, result, preview: false }))
  if (data.preview) items.push({ id: data.preview.id.toLowerCase(), geometry: data.preview.geometry, preview: true,
    result: isAngleDegrees(data.preview.degrees) ? { status: "available", degrees: data.preview.degrees } : { status: "unavailable", reason: "missing" } })
  const ordered = [...items.filter(item => item.id !== selectedKey), ...items.filter(item => item.id === selectedKey)]
  return { items: ordered.map(item => {
    const formatted = item.result.status === "available" ? labels.degrees(item.result.degrees) : null
    const value = formatted !== null ? item.preview ? labels.preview(formatted) : formatted : item.preview ? labels.pending : labels.unavailable
    const hideOldValue = Boolean(view.activeGesture && item.id === labelOnlyKey && !item.preview)
    return { id: item.id, geometry: angleInPixels(item.geometry, view), value, selected: item.id === selectedKey,
      source: item.preview ? "preview" : item.result.status === "available" ? "official" : "unavailable",
      drawLine: item.id !== labelOnlyKey, labelVisible: !hidden.has(item.id) && !hideOldValue,
      decoration: hideOldValue ? null : angleOverlayGeometry(item.geometry, view, value.length * 7) }
  }) }
}

export { layoutAngleOverlay }
export type { AngleOverlayData, AngleEditorDrawing, AngleDrawItem, AngleOverlayLayout }
