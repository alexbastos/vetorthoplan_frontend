import type paper from "paper/dist/paper-core"

import type { ImagePoint } from "../types/case-workspace"
import type { AngleGeometry } from "./angle-geometry"
import type { AngleHit, AnglePickObject } from "./angle-interaction"
import type { AngleEditorDrawing, AngleOverlayLayout, AngleDrawItem } from "./angle-overlay-layout"
import { measurementMarkerStyle, angularMarkerStyle } from "./measurement-marker-style"

const pointNames = ["start", "vertex", "end"] as const
type AngleItems = { group: paper.Group; line: paper.Path; arc: paper.Path; region: paper.Shape; label: paper.PointText; handles: paper.Shape[]; signature?: string }
type AnglePaperStyle = { color: string; fontFamily: string }

/** Scene-owned objects; no React state, API access or official measurement calculation. */
class PaperAngleLayer {
  readonly root: paper.Group
  private readonly scope: paper.PaperScope
  private readonly saved = new Map<string, AngleItems>()
  private readonly active: AngleItems
  private readonly placement: paper.Path
  private readonly placementHandles: paper.Shape[]
  private editor: AngleEditorDrawing | undefined
  private scale = 1
  private expanded: typeof pointNames[number] | null = null

  constructor(scope: paper.PaperScope) {
    this.scope = scope
    this.root = new scope.Group({ name: "angles" })
    this.active = this.createItems("active-angle")
    this.placement = new scope.Path({ name: "angle-placement", insert: false })
    this.placementHandles = [0, 1, 2].map(index => new scope.Shape.Circle({
      center: [0, 0], radius: 1, name: `angle-placement-point:${index}`, insert: false }))
    this.root.addChildren([this.active.group, this.placement, ...this.placementHandles])
  }

  setPrecision(point: typeof pointNames[number] | null) { this.expanded = point }

  selectionItems(id: string): paper.Item[] {
    const saved = [...this.saved].find(([key]) => key.toLowerCase() === id.toLowerCase())?.[1]
    return [...(saved ? [saved.group] : []), ...(this.editor ? [this.active.group, this.placement, ...this.placementHandles] : [])]
  }

  update(layout: AngleOverlayLayout | undefined, editor: AngleEditorDrawing | undefined,
    scale: number, mirrored: boolean, style: AnglePaperStyle) {
    this.editor = editor
    this.scale = scale
    const ids = new Set(layout?.items.map(item => item.id))
    for (const [id, items] of this.saved) if (!ids.has(id)) { items.group.remove(); this.saved.delete(id) }
    for (const model of layout?.items ?? []) {
      let items = this.saved.get(model.id)
      if (!items) { items = this.createItems(`angle:${model.id}`); this.saved.set(model.id, items) }
      const signature = JSON.stringify([model, scale, mirrored, style])
      if (items.signature !== signature) {
        this.updateSaved(items, model, scale, mirrored, style)
        items.signature = signature
      }
      this.root.addChild(items.group)
    }
    this.updateEditor(editor, scale, style.color)
    this.root.addChildren([this.active.group, this.placement, ...this.placementHandles])
    this.root.visible = Boolean(layout?.items.length || editor)
  }

  hitTest(point: ImagePoint): AngleHit {
    if (!this.editor?.editable || this.editor.placement || !this.editor.geometry) return null
    return this.hitItems(this.active, point, measurementMarkerStyle.handleRadiusPx)
  }

  pick(point: ImagePoint, allowed: readonly AnglePickObject[], selectedId: string | null) {
    const at = new this.scope.Point(point), selected = selectedId?.toLowerCase()
    let nearest: { id: string; part: Exclude<AngleHit, null>; distance: number } | null = null
    for (const angle of allowed) {
      const id = angle.id.toLowerCase(), items = this.saved.get(id)
      if (!items) continue
      const part = id === selected && this.editor?.editable && !this.editor.placement
        ? this.hitItems(this.active, point, measurementMarkerStyle.handleRadiusPx) : this.hitItems(items, point)
      if (!part) continue
      const distance = at.getDistance(items.line.getNearestPoint(at)) * this.scale
      if (id === selected && part !== "body") return { id: angle.id, part, distance }
      const preferredTie = nearest && Math.abs(distance - nearest.distance) < 1e-9
        && (id === selected || nearest.id.toLowerCase() !== selected && id < nearest.id.toLowerCase())
      if (!nearest || distance < nearest.distance - 1e-9 || preferredTie) nearest = { id: angle.id, part, distance }
    }
    return nearest
  }

  private hitItems(items: AngleItems, point: ImagePoint, handleRadiusPx = 12): AngleHit {
    if (items.line.segments.length !== 3) return null
    const [start, vertex, end] = items.line.segments.map(segment => segment.point)
    if (start.equals(vertex) || end.equals(vertex)) return null
    const at = new this.scope.Point(point)
    const distances = items.line.segments.map(segment => segment.point.getDistance(at) * this.scale)
    const candidates = distances.map((distance, index) => ({ distance, index })).filter(({ distance, index }) =>
      distance <= (items === this.active && this.expanded === pointNames[index] ? measurementMarkerStyle.precisionRadiusPx : handleRadiusPx))
    candidates.sort((a, b) => a.distance - b.distance)
    if (candidates.length) return pointNames[candidates[0].index]
    return at.getDistance(items.line.getNearestPoint(at)) * this.scale <= 8 ? "body" : null
  }

  private createItems(name: string): AngleItems {
    const line = new this.scope.Path({ name: `${name}:arms`, insert: false })
    const arc = new this.scope.Path({ name: `${name}:arc`, insert: false })
    const region = new this.scope.Shape.Circle({ center: [0, 0], radius: 1, name: `${name}:angle-region`, insert: false })
    const label = new this.scope.PointText({ name: `${name}:value`, insert: false })
    const handles = pointNames.map(point => new this.scope.Shape.Circle({ center: [0, 0], radius: 1,
      name: `${name}:${point}`, insert: false }))
    return { group: new this.scope.Group({ name, insert: false, children: [region, line, arc, label, ...handles] }), line, arc, region, label, handles }
  }

  private setArms(path: paper.Path, geometry: AngleGeometry) {
    if (path.segments.length !== 3) path.addSegments(pointNames.map(key => new this.scope.Segment(new this.scope.Point(geometry[key]))))
    else pointNames.forEach((key, index) => path.segments[index].point.set(geometry[key].x, geometry[key].y))
  }

  private updateSaved(items: AngleItems, model: AngleDrawItem, scale: number, mirrored: boolean, style: AnglePaperStyle) {
    this.setArms(items.line, model.geometry)
    items.group.data = { id: model.id, valueSource: model.source }
    items.line.visible = model.drawLine
    items.line.strokeColor = new this.scope.Color(style.color)
    items.line.strokeWidth = 2 / scale
    pointNames.forEach((key, index) => {
      const handle = items.handles[index]
      handle.position = new this.scope.Point(model.geometry[key])
      handle.radius = (model.selected ? 4 : 3) / scale
      handle.fillColor = new this.scope.Color(style.color)
      handle.visible = model.drawLine
    })
    const arc = model.decoration?.arc
    const region = model.decoration?.region
    items.region.visible = Boolean(region)
    if (region) {
      items.region.position = new this.scope.Point(region.center)
      items.region.radius = region.radius
      items.region.fillColor = new this.scope.Color(style.color)
      items.region.fillColor.alpha = angularMarkerStyle.fillOpacity
      items.region.strokeColor = null
    }
    items.arc.removeSegments()
    items.arc.visible = Boolean(arc)
    if (arc) {
      const unit = (angle: number) => new this.scope.Point(Math.cos(angle), Math.sin(angle))
      items.arc.add(unit(arc.start))
      items.arc.arcTo(unit(arc.start + arc.sweep / 2), unit(arc.start + arc.sweep))
      items.arc.scale(arc.radius, arc.radius, new this.scope.Point(0, 0))
      items.arc.translate(new this.scope.Point(arc.center))
      items.arc.strokeWidth = angularMarkerStyle.strokeWidthPx / scale
      items.arc.strokeColor = new this.scope.Color(style.color)
    }
    const text = items.label
    text.visible = Boolean(model.labelVisible && model.decoration)
    if (text.visible && model.decoration) {
      text.matrix.reset()
      text.point = new this.scope.Point(0, 0)
      text.content = model.value
      text.fontFamily = style.fontFamily
      text.fontSize = 11 / scale
      text.justification = "center"
      text.fillColor = new this.scope.Color(style.color)
      text.position = new this.scope.Point(0, 0)
      if (mirrored) text.scale(-1, 1, new this.scope.Point(0, 0))
      text.translate(new this.scope.Point(model.decoration.label))
    }
  }

  private updateEditor(editor: AngleEditorDrawing | undefined, scale: number, color: string) {
    this.active.group.visible = Boolean(editor?.geometry && !editor.placement)
    this.active.arc.visible = this.active.region.visible = this.active.label.visible = false
    if (editor?.geometry && !editor.placement) {
      this.setArms(this.active.line, editor.geometry)
      this.active.line.strokeColor = new this.scope.Color(color)
      this.active.line.strokeWidth = measurementMarkerStyle.strokeWidthPx / scale
      this.active.line.dashArray = []
      const focused = editor.hoveredPart && editor.hoveredPart !== "body" ? editor.hoveredPart : editor.focusedPart
      pointNames.forEach((key, index) => {
        const handle = this.active.handles[index]
        const precision = key === this.expanded
        const expandedVertex = key === "vertex" && (focused === "vertex" || precision)
        handle.visible = editor.editable
        handle.position = new this.scope.Point(editor.geometry![key])
        handle.radius = (precision ? measurementMarkerStyle.precisionRadiusPx : key === "vertex" && !expandedVertex ? 3 : measurementMarkerStyle.handleRadiusPx) / scale
        handle.strokeWidth = (key === "vertex" && !expandedVertex ? 0 : measurementMarkerStyle.strokeWidthPx) / scale
        handle.strokeColor = new this.scope.Color(color)
        handle.strokeColor.alpha = focused === key ? 1 : 0.75
        handle.fillColor = new this.scope.Color(color)
        handle.fillColor.alpha = key === "vertex" && !expandedVertex ? 1 : 0.02
      })
    }
    const placement = editor?.placement
    const fixed = !placement || placement.step === "start" ? [] : placement.step === "vertex"
      ? [placement.start] : [placement.start, placement.vertex]
    const points = placement && editor?.cursor ? [...fixed, editor.cursor] : fixed
    this.placement.removeSegments()
    this.placement.visible = points.length > 1
    if (this.placement.visible) {
      this.placement.addSegments(points.map(point => new this.scope.Segment(new this.scope.Point(point))))
      this.placement.strokeColor = new this.scope.Color(color)
      this.placement.strokeWidth = measurementMarkerStyle.strokeWidthPx / scale
      this.placement.dashArray = []
    }
    this.placementHandles.forEach((handle, index) => {
      const point = points[index]
      const cursor = index === fixed.length
      handle.visible = Boolean(point)
      if (!point) return
      handle.position = new this.scope.Point(point)
      const smallFixedVertex = index === 1 && !cursor
      handle.radius = (smallFixedVertex ? 3 : measurementMarkerStyle.handleRadiusPx) / scale
      handle.strokeWidth = (smallFixedVertex ? 0 : measurementMarkerStyle.strokeWidthPx) / scale
      handle.strokeColor = new this.scope.Color(color)
      handle.fillColor = new this.scope.Color(color)
      handle.fillColor.alpha = smallFixedVertex ? 1 : 0.02
      handle.opacity = cursor ? 0.65 : 1
    })
  }
}

export { PaperAngleLayer }
export type { AnglePaperStyle }
