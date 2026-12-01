import type paper from "paper/dist/paper-core"

import type { ImagePoint } from "../types/case-workspace"
import { LANDMARK_POINT_NAMES, type LandmarksPointName } from "./landmarks-editor"
import { LANDMARK_SEGMENTS, layoutLandmarksEditor, type LandmarksDrawing, type LandmarksEditorDrawing, type LandmarksOverlayLayout } from "./landmarks-overlay-layout"
import type { LandmarksHit } from "./landmarks-interaction"
import { measurementMarkerStyle } from "./measurement-marker-style"
import type { ViewerOverlayView } from "./viewer-editor"

type LandmarksPaperStyle = { color: string; fontFamily: string }
type DrawingItems = { group: paper.Group; lines: paper.Path[]; handles: paper.Shape[]; numbers: paper.PointText[] }

/** Retained two-line graphics, shared with the viewer's PaperScope. No clinical calculation or transport. */
class PaperLandmarksLayer {
  readonly root: paper.Group
  private readonly saved: DrawingItems
  private readonly active: DrawingItems
  private readonly label: paper.PointText
  private editor?: LandmarksEditorDrawing
  private scale = 1
  private expanded: LandmarksPointName | null = null

  private savedSignature?: string
  private readonly scope: paper.PaperScope

  constructor(scope: paper.PaperScope) {
    this.scope = scope
    this.saved = this.createDrawing("saved-tpa")
    this.active = this.createDrawing("active-tpa")
    this.label = new scope.PointText({ name: "tpa-value", insert: false })
    this.root = new scope.Group({ name: "landmarks", children: [this.saved.group, this.active.group, this.label] })
  }

  setPrecision(point: LandmarksPointName | null) { this.expanded = point }

  update(layout: LandmarksOverlayLayout | undefined, editor: LandmarksEditorDrawing | undefined,
    view: ViewerOverlayView, style: LandmarksPaperStyle) {
    this.editor = editor
    this.scale = view.scale
    const signature = JSON.stringify([layout, view.scale, view.mirrored, style])
    if (signature !== this.savedSignature) {
      this.draw(this.saved, layout ?? { points: [], segments: [] }, view, style)
      this.label.visible = Boolean(layout?.label)
      if (layout?.label) this.setText(this.label, layout.value, layout.label, view, style, 11)
      this.saved.group.data = { valueSource: layout?.source, revision: layout?.revision }
      this.savedSignature = signature
    }
    this.draw(this.active, layoutLandmarksEditor(editor, view), view, style, editor)
    this.root.visible = Boolean(layout || editor)
  }

  hitTest(point: ImagePoint, preferredPoint?: LandmarksPointName): LandmarksHit {
    if (!this.editor?.editable || this.editor.placement || !this.editor.geometry) return null
    const at = new this.scope.Point(point)
    let nearest: LandmarksPointName | null = null, distance = Infinity
    for (const [index, name] of LANDMARK_POINT_NAMES.entries()) {
      const candidate = this.active.handles[index].position.getDistance(at) * this.scale
      const radius = this.expanded === name ? measurementMarkerStyle.precisionRadiusPx : measurementMarkerStyle.handleRadiusPx
      if (candidate <= radius && (candidate < distance || candidate === distance && name === preferredPoint)) {
        distance = candidate; nearest = name
      }
    }
    if (nearest) return nearest
    let segment: LandmarksHit = null
    distance = 8
    for (const [index, pair] of LANDMARK_SEGMENTS.entries()) {
      const line = this.active.lines[index]
      if (!line.visible || line.length === 0) continue
      const candidate = at.getDistance(line.getNearestPoint(at)) * this.scale
      if (candidate <= distance) { distance = candidate; segment = pair[2] }
    }
    return segment
  }

  private createDrawing(name: string): DrawingItems {
    const lines = LANDMARK_SEGMENTS.map(pair => new this.scope.Path.Line({ from: [0, 0], to: [0, 0], name: `${name}:${pair[2]}`, insert: false }))
    const handles = LANDMARK_POINT_NAMES.map(point => new this.scope.Shape.Circle({ center: [0, 0], radius: 1, name: `${name}:${point}`, insert: false }))
    const numbers = LANDMARK_POINT_NAMES.map(point => new this.scope.PointText({ name: `${name}:number:${point}`, insert: false }))
    return { group: new this.scope.Group({ name, insert: false, children: [...lines, ...handles, ...numbers] }), lines, handles, numbers }
  }

  private draw(items: DrawingItems, drawing: LandmarksDrawing, view: ViewerOverlayView, style: LandmarksPaperStyle, editor?: LandmarksEditorDrawing) {
    items.group.visible = Boolean(drawing.points.length || drawing.segments.length)
    const focused = editor?.hoveredPart ?? editor?.focusedPart
    LANDMARK_SEGMENTS.forEach((pair, index) => {
      const model = drawing.segments.find(segment => segment.name === pair[2]), line = items.lines[index]
      line.visible = Boolean(model)
      if (!model) return
      line.firstSegment.point.set(model.start.x, model.start.y)
      line.lastSegment.point.set(model.end.x, model.end.y)
      line.strokeColor = new this.scope.Color(style.color)
      line.strokeWidth = measurementMarkerStyle.strokeWidthPx / view.scale
      line.dashArray = []
      line.opacity = model.provisional ? 0.65 : 1
    })
    LANDMARK_POINT_NAMES.forEach((name, index) => {
      const model = drawing.points.find(point => point.name === name), handle = items.handles[index], number = items.numbers[index]
      handle.visible = number.visible = Boolean(model)
      if (!model) return
      handle.position = new this.scope.Point(model.point)
      handle.radius = editor?.editable && !editor.placement && this.expanded === name ? measurementMarkerStyle.precisionRadiusPx / view.scale : model.radius
      handle.strokeColor = model.ring ? new this.scope.Color(style.color) : null
      handle.strokeWidth = measurementMarkerStyle.strokeWidthPx / view.scale
      handle.fillColor = new this.scope.Color(style.color)
      handle.fillColor.alpha = model.ring ? 0.02 : 1
      handle.opacity = model.opacity * (model.ring && focused !== name ? 0.75 : 1)
      this.setText(number, String(index + 1), model.label, view, style, 10)
      number.opacity = model.opacity
    })
  }

  private setText(text: paper.PointText, content: string, position: ImagePoint, view: ViewerOverlayView, style: LandmarksPaperStyle, size: number) {
    text.matrix.reset()
    text.point = new this.scope.Point(0, 0)
    text.content = content; text.fontFamily = style.fontFamily; text.fontSize = size / view.scale
    text.justification = "center"; text.fillColor = new this.scope.Color(style.color)
    text.position = new this.scope.Point(0, 0)
    if (view.mirrored) text.scale(-1, 1, new this.scope.Point(0, 0))
    text.translate(new this.scope.Point(position))
  }
}

export { PaperLandmarksLayer }
export type { LandmarksPaperStyle }
