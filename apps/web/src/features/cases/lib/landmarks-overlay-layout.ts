import type { ImagePoint } from "../types/case-workspace"
import { LANDMARK_POINT_NAMES, type LandmarksPointName } from "./landmarks-editor"
import { LANDMARK_SEGMENTS, landmarksGeometryIsValid, landmarksInPixels, type LandmarksGeometry, type LandmarksSegment } from "./landmarks-geometry"
import type { LandmarksAdjustmentTarget, LandmarksHit } from "./landmarks-interaction"
import type { LandmarksPlacementState } from "./landmarks-placement"
import type { LandmarksPreview } from "./landmarks-preview"
import type { SavedLandmarks } from "./landmarks-result"
import { measurementMarkerStyle } from "./measurement-marker-style"
import type { ViewerOverlayView } from "./viewer-editor"

type LandmarksOverlayData = { saved: SavedLandmarks | null; valueVisible?: boolean; preview?: LandmarksPreview | null; labelOnly?: boolean }
type LandmarksEditorDrawing = {
  /** Original image pixels. Clinical input remains normalized in the domain model. */
  geometry: LandmarksGeometry | null; editable: boolean; hoveredPart: LandmarksHit; focusedPart?: LandmarksAdjustmentTarget
  placement: LandmarksPlacementState | null; cursor: ImagePoint | null
}
type LandmarkDrawPoint = { name: LandmarksPointName; point: ImagePoint; label: ImagePoint; radius: number; ring: boolean; opacity: number }
type LandmarkDrawSegment = { name: LandmarksSegment; start: ImagePoint; end: ImagePoint; provisional: boolean }
type LandmarksDrawing = { points: LandmarkDrawPoint[]; segments: LandmarkDrawSegment[] }
type LandmarksOverlayLayout = LandmarksDrawing & {
  value: string; label: ImagePoint | null; source: "preview" | "official" | "unavailable"; revision?: number
}
type LandmarksLabels = { degrees: (value: number) => string; official: (value: string) => string; preview: (value: string) => string; pending: string; unavailable: string }

function finitePoint(point: ImagePoint | undefined | null): point is ImagePoint {
  return Boolean(point && Number.isFinite(point.x) && Number.isFinite(point.y))
}

function layoutLandmarksDrawing(points: Partial<LandmarksGeometry>, view: ViewerOverlayView,
  editable = false, provisionalPoint?: LandmarksPointName): LandmarksDrawing {
  if (![view.widthPx, view.heightPx, view.scale].every(value => Number.isFinite(value) && value > 0)) return { points: [], segments: [] }
  const pixel = 1 / view.scale, radius = editable ? measurementMarkerStyle.handleRadiusPx : 3
  const marginX = Math.min(8 * pixel, view.widthPx / 2), marginY = Math.min(8 * pixel, view.heightPx / 2)
  return {
    points: LANDMARK_POINT_NAMES.flatMap((name, index) => {
      const point = points[name]
      if (!finitePoint(point)) return []
      return [{ name, point, radius: radius * pixel, ring: editable, opacity: name === provisionalPoint ? 0.65 : 1,
        label: { x: Math.max(marginX, Math.min(view.widthPx - marginX, point.x + (index < 2 ? 1 : -1) * (radius + 8) * pixel * (view.mirrored ? -1 : 1))),
          y: Math.max(marginY, Math.min(view.heightPx - marginY, point.y + (index === 0 || index === 3 ? 1 : -1) * (radius + 6) * pixel)) } }]
    }),
    segments: LANDMARK_SEGMENTS.flatMap(([startName, endName, name]) => {
      const start = points[startName], end = points[endName]
      return finitePoint(start) && finitePoint(end) ? [{ name, start, end, provisional: provisionalPoint === startName || provisionalPoint === endName }] : []
    }),
  }
}

function layoutLandmarksEditor(editor: LandmarksEditorDrawing | undefined, view: ViewerOverlayView): LandmarksDrawing {
  if (!editor) return { points: [], segments: [] }
  if (editor.placement) {
    const points = { ...editor.placement.landmarks }
    if (editor.editable && finitePoint(editor.cursor)) points[editor.placement.activePoint] = editor.cursor
    return layoutLandmarksDrawing(points, view, editor.editable, editor.cursor ? editor.placement.activePoint : undefined)
  }
  return editor.geometry && landmarksGeometryIsValid(editor.geometry, view)
    ? layoutLandmarksDrawing(editor.geometry, view, editor.editable) : { points: [], segments: [] }
}

/** Presentation only: official values are read from the guarded backend result. */
function layoutLandmarksOverlay(data: LandmarksOverlayData, view: ViewerOverlayView, labels: LandmarksLabels): LandmarksOverlayLayout {
  const empty: LandmarksOverlayLayout = { points: [], segments: [], value: "", label: null, source: "unavailable" }
  const geometry = data.preview?.geometry ?? data.saved?.landmarks
  if (!geometry || !Number.isFinite(view.scale) || view.scale <= 0) return empty
  const points = landmarksInPixels(geometry, view)
  if (!landmarksGeometryIsValid(points, view)) return empty
  const tpa = data.saved?.result.tpa
  const value = data.preview ? data.preview.values ? labels.preview(labels.degrees(data.preview.values.tpaDegrees)) : labels.pending
    : tpa?.status === "available" ? labels.official(labels.degrees(tpa.degrees)) : labels.unavailable
  const pixel = 1 / view.scale, marginX = Math.min((value.length * 3.5 + 4) * pixel, view.widthPx / 2), marginY = Math.min(12 * pixel, view.heightPx / 2)
  return { ...(data.labelOnly ? { points: [], segments: [] } : layoutLandmarksDrawing(points, view)), value,
    source: data.preview ? "preview" : tpa?.status === "available" ? "official" : "unavailable", revision: data.preview ? undefined : data.saved?.revision,
    label: data.valueVisible !== false && (!view.activeGesture || !data.labelOnly || data.preview) ? {
      x: Math.max(marginX, Math.min(view.widthPx - marginX, (points.plateau_cranial.x + points.plateau_caudal.x) / 2)),
      y: Math.max(marginY, Math.min(view.heightPx - marginY, (points.plateau_cranial.y + points.plateau_caudal.y) / 2 - 32 * pixel)),
    } : null }
}

export { LANDMARK_SEGMENTS, layoutLandmarksDrawing, layoutLandmarksEditor, layoutLandmarksOverlay }
export type { LandmarksSegment, LandmarksDrawing, LandmarksOverlayData, LandmarksEditorDrawing, LandmarksOverlayLayout }
