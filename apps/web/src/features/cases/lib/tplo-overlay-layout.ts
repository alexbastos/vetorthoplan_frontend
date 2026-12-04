import type { ImagePoint } from "../types/case-workspace"
import { SAW_ARC_DEGREES, SAW_THICKNESS_MM } from "./crescentic-saw"
import { tploInPixels, tploRadiusPx, type TploGeometry } from "./tplo-geometry"
import type { SavedTplo } from "./tplo-result"
import type { TploAdjustmentTarget, TploHit } from "./tplo-interaction"
import type { TploPlacement } from "./tplo-placement"
import type { ViewerOverlayView } from "./viewer-editor"

type TploOverlayData = {
  objects: readonly SavedTplo[]; selectedId: string | null
  labelOnlyId?: string | null; dirtyId?: string | null; showResult?: boolean
  sawArcDegrees?: Readonly<Record<string, number>>; mmPerPixel?: number
}
type TploEditorDrawing = {
  id?: string; geometry: TploGeometry | null; editable: boolean; placement: TploPlacement | null
  cursor: ImagePoint | null; fragmentDrawing: boolean; hoveredPart: TploHit; focusedPart?: TploAdjustmentTarget
  rotation?: { degrees: number; preview: boolean; label: string }
}
type TploDrawSaved = {
  key: string; id: string; geometry: TploGeometry; selected: boolean; editing: boolean; locked: boolean; ambiguous: boolean
  source: "draft" | "official" | "unavailable"; value: string; title: string; label: ImagePoint | null
  result: readonly ImagePoint[] | null; pointSource?: "server" | "matrix"
}
/** The thickness is the real one, so it follows the zoom. */
type TploOverlayLayout = { items: readonly TploDrawSaved[]; sawThicknessPx?: number }

function tploSavedLabel(geometry: TploGeometry, value: string, view: ViewerOverlayView) {
  const pixel = 1 / view.scale, radius = tploRadiusPx(geometry)
  const margin = Math.min((value.length * 3.5 + 4) * pixel, view.widthPx / 2)
  return { x: Math.max(margin, Math.min(view.widthPx - margin, geometry.center.x)),
    y: Math.max(12 * pixel, Math.min(view.heightPx - 12 * pixel, geometry.center.y - radius - 12 * pixel)) }
}

function layoutTploOverlay(data: TploOverlayData, view: ViewerOverlayView, format: {
  values: (radius: number, rotation: number) => string; name: (index: number) => string; draft: string; unavailable: string
}): TploOverlayLayout {
  if (![view.scale, view.widthPx, view.heightPx].every(value => Number.isFinite(value) && value > 0)) return { items: [] }
  const selectedKey = data.selectedId?.toLowerCase(), visible = data.objects.filter(item => item.object.visible !== false)
  const ordered = [...visible.filter(item => item.object.id.toLowerCase() !== selectedKey), ...visible.filter(item => item.object.id.toLowerCase() === selectedKey)]
  const items: TploDrawSaved[] = []
  for (const item of ordered) {
    if (!item.origin) continue
    const id = item.object.id.toLowerCase(), selected = !item.ambiguous && id === selectedKey
    const geometry = { ...tploInPixels(item.origin, view), arcDegrees: data.sawArcDegrees?.[id] ?? SAW_ARC_DEGREES }, radius = tploRadiusPx(geometry)
    if (!Number.isFinite(radius) || radius <= 0) continue
    const local = id === data.dirtyId?.toLowerCase() || selected && Boolean(view.activeGesture)
    const official = item.measurement.status === "available" && !local
    const value = item.measurement.status === "available" && !local
      ? format.values(item.measurement.radiusMm, item.measurement.rotationDegrees) : local ? format.draft : format.unavailable
    // An uncut blade shows its size only in the panel.
    const label = geometry.fragment && selected && !view.activeGesture ? tploSavedLabel(geometry, value, view) : null
    const result = selected && data.showResult && !local && item.simulation.status === "available" ? item.simulation : null
    items.push({ key: `${id}:${data.objects.indexOf(item)}`, id, geometry, selected, editing: id === data.labelOnlyId?.toLowerCase(),
      locked: item.object.locked, ambiguous: item.ambiguous, source: local ? "draft" : official ? "official" : "unavailable",
      value, title: `${item.object.label?.trim() || format.name(visible.indexOf(item) + 1)}: ${value}`,
      label, result: result?.pointsPx ?? null, pointSource: result?.pointSource })
  }
  return { items, sawThicknessPx: data.mmPerPixel ? SAW_THICKNESS_MM / data.mmPerPixel : undefined }
}

export { layoutTploOverlay, tploSavedLabel }
export type { TploOverlayData, TploEditorDrawing, TploDrawSaved, TploOverlayLayout }
