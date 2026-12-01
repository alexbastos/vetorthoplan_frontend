import type paper from "paper/dist/paper-core"

import type { ImagePoint } from "../types/case-workspace"
import { tploSavedLabel, type TploEditorDrawing, type TploOverlayLayout } from "./tplo-overlay-layout"
import { hitTestTplo, pickTplo, type TploAdjustmentTarget, type TploPickObject } from "./tplo-interaction"
import { tploRadiusPx, type TploGeometry } from "./tplo-geometry"
import { tploRotationHandle } from "./tplo-rotation"
import type { ViewerOverlayView } from "./viewer-editor"
import type { ViewerTploSimulation } from "./tplo-preview"

type TploPaperStyle = { cut: string; origin: string; result: string; fontFamily: string }
type Drawing = { group: paper.Group; cut: paper.Shape; radial: paper.Path; contour: paper.Path;
  handles: paper.Shape[]; vertices: paper.Shape[]; label: paper.PointText; result: paper.Path }

class PaperTploLayer {
  readonly root: paper.Group
  private readonly scope: paper.PaperScope
  private readonly saved = new Map<string, Drawing>()
  private readonly savedRoot: paper.Group
  private readonly active: Drawing
  private readonly result: paper.Path
  private readonly cursor: paper.Shape
  private readonly guide: paper.Path
  private readonly rotationLine: paper.Path
  private readonly rotationRing: paper.Shape
  private readonly rotationLabel: paper.PointText
  private view: ViewerOverlayView | null = null
  private editor: TploEditorDrawing | undefined
  private layout: TploOverlayLayout | undefined

  constructor(scope: paper.PaperScope) {
    this.scope = scope
    this.root = new scope.Group({ name: "tplo-graphics", visible: false })
    this.savedRoot = new scope.Group({ name: "saved-tplo", insert: false })
    this.active = this.createDrawing("active-tplo")
    this.result = new scope.Path({ name: "tplo-simulation-contour", insert: false })
    this.cursor = new scope.Shape.Circle({ center: [0, 0], radius: 1, name: "tplo-cursor", insert: false })
    this.guide = new scope.Path({ name: "tplo-placement-guide", insert: false })
    this.rotationLine = new scope.Path({ name: "tplo-rotation-line", insert: false })
    this.rotationRing = new scope.Shape.Circle({ center: [0, 0], radius: 1, name: "tplo-rotation-handle", insert: false })
    this.rotationLabel = new scope.PointText({ name: "tplo-rotation-label", insert: false })
    this.root.addChildren([this.result, this.savedRoot, this.rotationLine, this.rotationRing, this.rotationLabel, this.guide, this.cursor, this.active.group])
  }

  update(layout: TploOverlayLayout | undefined, editor: TploEditorDrawing | undefined, simulation: ViewerTploSimulation | null | undefined,
    view: ViewerOverlayView, style: TploPaperStyle) {
    this.view = view; this.editor = editor; this.layout = layout
    const pixel = 1 / view.scale
    const keys = new Set(layout?.items.map(item => item.key))
    for (const [key, items] of this.saved) if (!keys.has(key)) { items.group.remove(); this.saved.delete(key) }
    for (const model of layout?.items ?? []) {
      let items = this.saved.get(model.key)
      if (!items) { items = this.createDrawing(`tplo:${model.id}`); this.saved.set(model.key, items) }
      this.savedRoot.addChild(items.group)
      this.drawGeometry(items, model.geometry, view, style, false)
      items.cut.visible = !model.editing
      items.contour.visible = !model.editing && Boolean(model.geometry.fragment?.length)
      items.radial.visible = false
      items.handles.forEach((handle, index) => { handle.visible = !model.editing; handle.radius = (model.selected ? 4 : 3) * pixel
        handle.position = new this.scope.Point(index ? model.geometry.edge : model.geometry.center) })
      items.vertices.forEach(handle => { handle.visible = false })
      this.path(items.result, model.result ?? [], true, style.result, 2 * pixel)
      this.text(items.label, model.value, model.label ? tploSavedLabel(model.geometry, model.value, view) : null, view, style)
      items.group.data = { family: "tplo", id: model.id, locked: model.locked, ambiguous: model.ambiguous,
        valueSource: model.source, pointSource: model.pointSource, title: model.title }
    }
    this.path(this.result, simulation?.pointsPx ?? [], true, style.result, 2 * pixel)
    this.result.data = { source: simulation?.source, id: simulation?.id }
    const geometry = editor?.geometry, placement = editor?.placement
    this.active.group.visible = Boolean(editor && (geometry || placement))
    this.cursor.visible = this.guide.visible = false
    if (placement) {
      const center = placement.step === "edge" ? placement.center : null, cursor = editor?.cursor
      const radius = center && cursor ? Math.hypot(cursor.x - center.x, cursor.y - center.y) : 0
      this.active.cut.visible = Number.isFinite(radius) && radius > 0
      if (center && this.active.cut.visible) this.circle(this.active.cut, center, radius, style.cut, 1.25 * pixel, false, [5 * pixel, 4 * pixel])
      this.path(this.active.radial, center && cursor && radius > 0 ? [center, cursor] : [], false, style.cut, 1.25 * pixel, [2 * pixel, 4 * pixel])
      this.active.contour.visible = false
      this.active.handles.forEach((handle, index) => { handle.visible = index === 0 && Boolean(center)
        if (center) this.circle(handle, center, 4 * pixel, style.cut, 0, true) })
      this.active.vertices.forEach(handle => { handle.visible = false })
      if (cursor) this.circle(this.cursor, cursor, 6 * pixel, style.cut, 1.25 * pixel, false, [], 0.7)
    } else if (geometry) {
      const focused = editor?.hoveredPart ?? editor?.focusedPart
      this.drawGeometry(this.active, geometry, view, style, Boolean(editor?.editable), focused)
      if (editor?.fragmentDrawing && editor.cursor) {
        const last = geometry.fragment?.at(-1)
        this.path(this.guide, last ? [last, editor.cursor] : [], false, style.origin, 1.25 * pixel, [3 * pixel, 4 * pixel])
        this.circle(this.cursor, editor.cursor, 6 * pixel, style.origin, 1.25 * pixel, false, [], 0.7)
      }
    }
    const rotation = geometry && editor?.rotation, handle = geometry && rotation && tploRotationHandle(geometry, rotation.degrees, view.scale)
    this.rotationLine.visible = this.rotationRing.visible = this.rotationLabel.visible = Boolean(handle)
    if (handle && geometry && rotation) {
      this.path(this.rotationLine, [geometry.center, handle], false, style.cut, 1.25 * pixel, [2 * pixel, 4 * pixel])
      this.circle(this.rotationRing, handle, 7 * pixel, style.cut, 1.5 * pixel, false)
      this.text(this.rotationLabel, rotation.label, { x: handle.x, y: handle.y - 17 * pixel }, view, style, false)
    }
    this.root.visible = Boolean(layout?.items.length || editor || simulation)
  }

  hitTest(point: ImagePoint, preferred?: TploAdjustmentTarget, candidate?: TploGeometry | null) {
    const view = this.view, editor = this.editor
    const geometry = candidate ?? editor?.geometry
    if (!view || !editor?.editable || editor.placement || !geometry) return null
    return hitTestTplo({ x: point.x * view.scale, y: point.y * view.scale }, geometry,
      { left: 0, top: 0, width: view.widthPx * view.scale, height: view.heightPx * view.scale }, view, preferred)
  }

  pick(point: ImagePoint, objects: readonly TploPickObject[], selectedId: string | null, preferred?: TploAdjustmentTarget) {
    const view = this.view
    if (!view) return null
    const ids = new Set(this.layout?.items.filter(item => !item.ambiguous).map(item => item.id))
    if (this.editor?.id) ids.add(this.editor.id.toLowerCase())
    return pickTplo({ x: point.x * view.scale, y: point.y * view.scale }, objects.filter(item => ids.has(item.id.toLowerCase())), selectedId,
      { left: 0, top: 0, width: view.widthPx * view.scale, height: view.heightPx * view.scale }, view, preferred)
  }

  private createDrawing(name: string): Drawing {
    const cut = new this.scope.Shape.Circle({ center: [0, 0], radius: 1, name: `${name}:cut`, insert: false })
    const radial = new this.scope.Path({ name: `${name}:radial`, insert: false }), contour = new this.scope.Path({ name: `${name}:contour`, insert: false })
    const result = new this.scope.Path({ name: `${name}:result`, insert: false }), label = new this.scope.PointText({ name: `${name}:label`, insert: false })
    const handles = [0, 1].map(index => new this.scope.Shape.Circle({ center: [0, 0], radius: 1, name: `${name}:${index ? "edge" : "center"}`, insert: false }))
    return { group: new this.scope.Group({ name, insert: false, children: [contour, cut, radial, ...handles, result, label] }),
      cut, radial, contour, handles, result, label, vertices: [] }
  }

  private drawGeometry(items: Drawing, geometry: TploGeometry, view: ViewerOverlayView,
    style: TploPaperStyle, editable: boolean, focused?: TploAdjustmentTarget | null) {
    const pixel = 1 / view.scale, radius = tploRadiusPx(geometry)
    items.cut.visible = Number.isFinite(radius) && radius > 0
    if (items.cut.visible) this.circle(items.cut, geometry.center, radius, style.cut, 1.25 * pixel, false)
    this.path(items.radial, [geometry.center, geometry.edge], false, style.cut, 1.25 * pixel, [2 * pixel, 4 * pixel])
    this.path(items.contour, geometry.fragment ?? [], geometry.fragmentClosed !== false && (geometry.fragment?.length ?? 0) >= 3,
      style.origin, 1.25 * pixel, [5 * pixel, 4 * pixel])
    items.handles.forEach((handle, index) => {
      handle.visible = editable
      this.circle(handle, index ? geometry.edge : geometry.center, (focused === (index ? "edge" : "center") ? 7 : 4) * pixel, style.cut, 0, true)
      handle.visible = editable
    })
    const points = editable ? geometry.fragment ?? [] : []
    while (items.vertices.length > points.length) items.vertices.pop()!.remove()
    points.forEach((point, index) => {
      let handle = items.vertices[index]
      if (!handle) { handle = new this.scope.Shape.Circle({ center: [0, 0], radius: 1, insert: false, name: `tplo-vertex:${index}` })
        items.vertices.push(handle); items.group.addChild(handle) }
      this.circle(handle, point, (typeof focused === "object" && focused?.vertex === index ? 7 : 4) * pixel, style.origin, 0, true)
    })
  }

  private path(path: paper.Path, points: readonly ImagePoint[], closed: boolean, color: string, width: number, dash: number[] = []) {
    path.visible = points.length > 0
    while (path.segments.length > points.length) path.removeSegment(path.segments.length - 1)
    points.forEach((point, index) => { if (path.segments[index]) path.segments[index].point.set(point.x, point.y)
      else path.add(new this.scope.Point(point)) })
    path.closed = closed; path.fillColor = null; path.strokeColor = new this.scope.Color(color); path.strokeWidth = width; path.dashArray = dash
  }

  private circle(shape: paper.Shape, point: ImagePoint, radius: number, color: string, width: number, filled: boolean, dash: number[] = [], opacity = 1) {
    shape.visible = true; shape.position = new this.scope.Point(point); shape.radius = radius
    shape.fillColor = filled ? new this.scope.Color(color) : null; shape.strokeColor = width ? new this.scope.Color(color) : null
    shape.strokeWidth = width; shape.dashArray = dash; shape.opacity = opacity
  }

  private text(text: paper.PointText, value: string, point: ImagePoint | null, view: ViewerOverlayView, style: TploPaperStyle, centered = true) {
    text.visible = Boolean(point)
    if (!point) return
    text.matrix.reset(); text.point = new this.scope.Point(0, 0)
    text.content = value; text.fontFamily = style.fontFamily; text.fontSize = 11 / view.scale
    text.justification = "center"; text.fillColor = new this.scope.Color(style.cut)
    if (centered) text.position = new this.scope.Point(0, 0)
    if (view.mirrored) text.scale(-1, 1, new this.scope.Point(0, 0))
    text.translate(new this.scope.Point(point))
    text.data.cameraAnchor = { x: point.x, y: point.y }
  }
}

export { PaperTploLayer }
export type { TploPaperStyle }
