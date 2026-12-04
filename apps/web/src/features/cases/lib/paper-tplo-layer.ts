import type paper from "paper/dist/paper-core"

import type { ImagePoint } from "../types/case-workspace"
import { tploSavedLabel, type TploEditorDrawing, type TploOverlayLayout } from "./tplo-overlay-layout"
import { hitTestTplo, pickTplo, type TploAdjustmentTarget, type TploPickObject } from "./tplo-interaction"
import { SAW_ARC_DEGREES, SAW_SCREEN, sawArcEnd, sawControlScale, sawHandle, sawPart, type Saw, type SawEnd } from "./crescentic-saw"
import { tploRadiusPx, tploSaw, type TploGeometry } from "./tplo-geometry"
import { tploRotationHandle } from "./tplo-rotation"
import type { ViewerOverlayView } from "./viewer-editor"
import type { ViewerTploSimulation } from "./tplo-preview"

type TploPaperStyle = { blade: string; control: string; cut: string; origin: string; result: string; fontFamily: string }
type Drawing = { group: paper.Group; arc: paper.Path; cut: paper.Shape; radial: paper.Path; contour: paper.Path;
  handles: paper.Shape[]; vertices: paper.Shape[]; label: paper.PointText; result: paper.Path }

const HANDLE_RETURN_MS = 500
/** Elastic return of the rotation handle, as in the reference. */
const elastic = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : 2 ** (-10 * t) * Math.sin((t - 0.175) * 2 * Math.PI / 0.7) + 1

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
  private readonly sawTools: { group: paper.Group; sides: paper.Path; stem: paper.Path; area: paper.Shape; handle: paper.Shape; ends: paper.Shape[]; dot: paper.Shape }
  private sawPreview: TploGeometry | null = null
  private readonly onMotion?: () => void
  private precision: SawEnd | null = null
  private stretchPx = 0
  private motion: number | null = null
  private style: TploPaperStyle | null = null
  private view: ViewerOverlayView | null = null
  private editor: TploEditorDrawing | undefined
  private layout: TploOverlayLayout | undefined

  selectionItems(id: string): paper.Item[] {
    const items: paper.Item[] = [...this.saved.values()].filter(item => item.group.data.id?.toLowerCase() === id.toLowerCase()).map(item => item.group)
    if (this.editor && (!this.editor.id || this.editor.id.toLowerCase() === id.toLowerCase())) {
      items.push(this.active.group, this.sawTools.group, this.rotationLine, this.rotationRing, this.rotationLabel, this.guide, this.cursor)
    }
    if (this.result.data.id?.toLowerCase() === id.toLowerCase()) items.push(this.result)
    return items
  }

  constructor(scope: paper.PaperScope, onMotion?: () => void) {
    this.scope = scope
    this.onMotion = onMotion
    this.root = new scope.Group({ name: "tplo-graphics", visible: false })
    this.savedRoot = new scope.Group({ name: "saved-tplo", insert: false })
    this.active = this.createDrawing("active-tplo")
    this.result = new scope.Path({ name: "tplo-simulation-contour", insert: false })
    this.cursor = new scope.Shape.Circle({ center: [0, 0], radius: 1, name: "tplo-cursor", insert: false })
    this.guide = new scope.Path({ name: "tplo-placement-guide", insert: false })
    this.rotationLine = new scope.Path({ name: "tplo-rotation-line", insert: false })
    this.rotationRing = new scope.Shape.Circle({ center: [0, 0], radius: 1, name: "tplo-rotation-handle", insert: false })
    this.rotationLabel = new scope.PointText({ name: "tplo-rotation-label", insert: false })
    const ring = (name: string) => new scope.Shape.Circle({ center: [0, 0], radius: 1, name: `active-saw:${name}`, insert: false })
    const sides = new scope.Path({ name: "active-saw:sides", insert: false }), stem = new scope.Path({ name: "active-saw:stem", insert: false })
    const area = ring("area"), handle = ring("handle"), ends = [ring("start"), ring("end")], dot = ring("dot")
    this.sawTools = { sides, stem, area, handle, ends, dot, group: new scope.Group({ name: "active-saw", insert: false, children: [area, sides, stem, handle, ...ends, dot] }) }
    this.root.addChildren([this.result, this.savedRoot, this.rotationLine, this.rotationRing, this.rotationLabel, this.guide, this.cursor, this.active.group, this.sawTools.group])
  }

  update(layout: TploOverlayLayout | undefined, editor: TploEditorDrawing | undefined, simulation: ViewerTploSimulation | null | undefined,
    view: ViewerOverlayView, style: TploPaperStyle) {
    this.view = view; this.editor = editor; this.layout = layout; this.style = style
    if (!editor?.geometry || !tploSaw(editor.geometry)) { this.sawPreview = null; this.stopMotion() }
    const pixel = 1 / view.scale
    const keys = new Set(layout?.items.map(item => item.key))
    for (const [key, items] of this.saved) if (!keys.has(key)) { items.group.remove(); this.saved.delete(key) }
    for (const model of layout?.items ?? []) {
      let items = this.saved.get(model.key)
      if (!items) { items = this.createDrawing(`tplo:${model.id}`); this.saved.set(model.key, items) }
      this.savedRoot.addChild(items.group)
      this.drawGeometry(items, model.geometry, view, style, false)
      items.cut.visible = items.arc.visible = !model.editing
      items.contour.visible = !model.editing && Boolean(model.geometry.fragment?.length)
      items.radial.visible = false
      items.handles.forEach((handle, index) => { handle.visible = !model.editing && index === 0; handle.radius = (model.selected ? 4 : 3) * pixel
        handle.position = new this.scope.Point(index ? model.geometry.edge : model.geometry.center) })
      items.vertices.forEach(handle => { handle.visible = false })
      const saw = tploSaw(model.geometry)
      if (saw && !model.editing) this.drawSaw(items, saw, view, style, true)
      this.path(items.result, model.result ?? [], true, style.result, 2 * pixel)
      this.text(items.label, model.value, model.label ? tploSavedLabel(model.geometry, model.value, view) : null, view, style)
      items.group.data = { family: "tplo", id: model.id, locked: model.locked, ambiguous: model.ambiguous,
        valueSource: model.source, pointSource: model.pointSource, title: model.title }
    }
    this.path(this.result, simulation?.pointsPx ?? [], true, style.result, 2 * pixel)
    this.result.data = { source: simulation?.source, id: simulation?.id }
    const geometry = this.sawPreview ?? editor?.geometry, placement = editor?.placement
    this.sawTools.group.visible = false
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
      const saw = tploSaw(geometry)
      if (saw) this.drawActiveSaw(saw, view, style, Boolean(editor?.editable))
      // While the outline is drawn the blade stays as it was, without controls.
      if (editor?.fragmentDrawing) this.active.handles[1].visible = false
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

  /** A gesture on the blade only redraws the blade. The editor receives the result when it ends. */
  previewSaw(geometry: TploGeometry | null, stretchPx = 0) {
    const { view, style, editor } = this, changed = this.sawPreview !== geometry
    this.sawPreview = geometry
    if (geometry) { this.stopMotion(); this.stretchPx = stretchPx }
    else if (changed && this.stretchPx > 0) this.returnHandle()
    const shown = geometry ?? editor?.geometry, saw = shown && tploSaw(shown)
    if (changed && saw && view && style) this.drawActiveSaw(saw, view, style, Boolean(editor?.editable))
    return changed
  }

  setPrecision(end: SawEnd | null) { this.precision = end }

  /** The part of the selected blade under the pointer. */
  sawPart(point: ImagePoint, geometry = this.editor?.geometry) {
    const saw = geometry && tploSaw(geometry)
    return saw && this.view && this.editor?.editable ? sawPart(point, saw, this.view.scale, this.precision) : null
  }

  stopMotion() {
    if (this.motion !== null) cancelAnimationFrame(this.motion)
    this.motion = null
    this.stretchPx = 0
  }

  private returnHandle() {
    const from = this.stretchPx
    this.stopMotion()
    if (typeof requestAnimationFrame !== "function" || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return
    this.stretchPx = from
    let start: number | null = null
    const step = (now: number) => {
      start ??= now
      const progress = (now - start) / HANDLE_RETURN_MS, saw = this.editor?.geometry && tploSaw(this.editor.geometry)
      this.stretchPx = from * (1 - elastic(progress))
      this.motion = progress < 1 ? requestAnimationFrame(step) : null
      if (!saw || !this.view || !this.style) return
      this.scope.activate()
      this.drawActiveSaw(saw, this.view, this.style, Boolean(this.editor?.editable))
      this.onMotion?.()
    }
    this.motion = requestAnimationFrame(step)
  }

  private drawActiveSaw(saw: Saw, view: ViewerOverlayView, style: TploPaperStyle, editable: boolean) {
    const pixel = 1 / view.scale, { group, sides, stem, area, handle, ends, dot } = this.sawTools
    this.drawSaw(this.active, saw, view, style, false)
    group.visible = editable
    if (!editable) return
    const end = sawArcEnd(saw, saw.arcDegrees), grip = sawHandle(saw, view.scale, this.stretchPx), size = sawControlScale(saw, view.scale)
    const control = (item: paper.Shape, point: ImagePoint, radius: number) => {
      this.circle(item, point, radius * size * pixel, style.control, Math.max(1, 2 * size) * pixel, true)
      item.strokeColor!.alpha = 0.75; item.fillColor!.alpha = 0.02
    }
    this.path(sides, [saw.edge, saw.center, end], false, style.control, pixel)
    this.path(stem, [saw.center, grip], false, style.control, pixel)
    sides.strokeColor!.alpha = stem.strokeColor!.alpha = 0.75
    control(area, saw.center, SAW_SCREEN.moveRadius)
    control(handle, grip, SAW_SCREEN.handleRadius)
    ends.forEach((item, index) => control(item, index ? end : saw.edge,
      this.precision === (index ? "end" : "start") ? SAW_SCREEN.endPrecisionRadius : SAW_SCREEN.endRadius))
    this.circle(dot, saw.center, 2 * pixel, style.blade, 0, true)
  }

  private drawSaw(items: Drawing, saw: Saw, view: ViewerOverlayView, style: TploPaperStyle, selectable: boolean) {
    this.drawBlade(items, saw, view, style)
    // A nearly transparent fill makes the whole blade selectable.
    if (selectable) items.cut.fillColor = new this.scope.Color(0, 0, 0, 0.001)
    items.cut.data = { interior: selectable }
    items.radial.visible = items.contour.visible = false
    this.circle(items.handles[0], saw.center, 2 / view.scale, style.blade, 0, true)
    items.handles[1].visible = false
  }

  /** The blade looks the same before, during and after the cut. */
  private drawBlade(items: Drawing, saw: Saw, view: ViewerOverlayView, style: TploPaperStyle) {
    const pixel = 1 / view.scale, middle = sawArcEnd(saw, saw.arcDegrees / 2), end = sawArcEnd(saw, saw.arcDegrees)
    this.circle(items.cut, saw.center, tploRadiusPx(saw), style.blade, pixel, false)
    items.cut.strokeColor!.alpha = 0.6
    items.arc.removeSegments()
    items.arc.moveTo(new this.scope.Point(saw.edge))
    items.arc.arcTo(new this.scope.Point(middle), new this.scope.Point(end))
    items.arc.visible = true; items.arc.fillColor = null; items.arc.strokeColor = new this.scope.Color(style.blade)
    // Real thickness, but always thicker on screen than the circle.
    items.arc.strokeWidth = Math.max(this.layout?.sawThicknessPx ?? 0, 2 * pixel)
  }

  hitTest(point: ImagePoint, preferred?: TploAdjustmentTarget, candidate?: TploGeometry | null) {
    const view = this.view, editor = this.editor
    const geometry = candidate ?? editor?.geometry
    if (!view || !editor?.editable || editor.placement || !geometry) return null
    if (tploSaw(geometry)) {
      const part = this.sawPart(point, geometry)
      return !part ? null : part === "move" || part === "natural" ? "body" as const : "edge" as const
    }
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
    const arc = new this.scope.Path({ name: `${name}:arc`, insert: false })
    const handles = [0, 1].map(index => new this.scope.Shape.Circle({ center: [0, 0], radius: 1, name: `${name}:${index ? "edge" : "center"}`, insert: false }))
    return { group: new this.scope.Group({ name, insert: false, children: [contour, cut, arc, radial, ...handles, result, label] }),
      arc, cut, radial, contour, handles, result, label, vertices: [] }
  }

  private drawGeometry(items: Drawing, geometry: TploGeometry, view: ViewerOverlayView,
    style: TploPaperStyle, editable: boolean, focused?: TploAdjustmentTarget | null) {
    const pixel = 1 / view.scale, radius = tploRadiusPx(geometry)
    items.arc.visible = false
    items.cut.data = {}
    items.cut.visible = Number.isFinite(radius) && radius > 0
    if (items.cut.visible) this.drawBlade(items, { ...geometry, arcDegrees: geometry.arcDegrees ?? SAW_ARC_DEGREES }, view, style)
    items.radial.visible = false
    this.path(items.contour, geometry.fragment ?? [], geometry.fragmentClosed !== false && (geometry.fragment?.length ?? 0) >= 3,
      style.origin, 1.25 * pixel, [5 * pixel, 4 * pixel])
    items.handles.forEach((handle, index) => {
      handle.visible = editable
      this.circle(handle, index ? geometry.edge : geometry.center, (focused === (index ? "edge" : "center") ? 7 : 4) * pixel, index ? style.control : style.blade, 0, true)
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
