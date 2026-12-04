import type paper from "paper/dist/paper-core"

import type { ImagePoint } from "../types/case-workspace"
import type { CircleGeometry } from "./circle-geometry"
import type { CircleHit, CirclePickObject } from "./circle-interaction"
import type { CircleDrawItem, CircleEditorDrawing, CircleOverlayLayout } from "./circle-overlay-layout"
import { measurementMarkerStyle } from "./measurement-marker-style"

type CircleItems = {
  group: paper.Group
  outline: paper.Path
  unitSegments: CircleUnitSegment[]
  guide: paper.Path
  label: paper.PointText
  handles: paper.Shape[]
  signature?: string
}
type CircleUnitSegment = { point: ImagePoint; handleIn: ImagePoint; handleOut: ImagePoint }
type CirclePaperStyle = { color: string; strokeWidth: number; fontFamily: string }

/** Scene-owned graphics and hit testing; no React state or clinical calculation. */
class PaperCircleLayer {
  readonly root: paper.Group
  private readonly scope: paper.PaperScope
  private readonly saved = new Map<string, CircleItems>()
  private readonly active: CircleItems
  private readonly placementOutline: paper.Path
  private readonly placementOutlineUnitSegments: CircleUnitSegment[]
  private readonly placementGuide: paper.Path
  private readonly placementHandles: paper.Shape[]
  private editor: CircleEditorDrawing | undefined
  private modelsById = new Map<string, CircleDrawItem[]>()
  private scale = 1
  private expanded: "center" | "edge" | null = null

  constructor(scope: paper.PaperScope) {
    this.scope = scope
    this.root = new scope.Group({ name: "circles" })
    this.active = this.createItems("active-circle")
    this.placementOutline = new scope.Path.Circle({ center: [0, 0], radius: 1, name: "circle-placement-outline", insert: false })
    this.placementOutlineUnitSegments = this.captureUnitSegments(this.placementOutline)
    this.placementGuide = new scope.Path({ name: "circle-placement-guide", insert: false })
    this.placementHandles = [0, 1].map(index => new scope.Shape.Circle({ center: [0, 0], radius: 1,
      name: `circle-placement-point:${index}`, insert: false }))
    this.root.addChildren([this.active.group, this.placementOutline, this.placementGuide, ...this.placementHandles])
  }

  setPrecision(point: "center" | "edge" | null) { this.expanded = point }

  selectionItems(id: string): paper.Item[] {
    const models = [...this.modelsById].find(([key]) => key.toLowerCase() === id.toLowerCase())?.[1]
    const saved = models?.length === 1 && !models[0].ambiguous ? this.saved.get(models[0].key) : undefined
    return [...(saved ? [saved.group] : []), ...(this.editor ? [this.active.group, this.placementOutline, this.placementGuide, ...this.placementHandles] : [])]
  }

  precisionTarget(point: ImagePoint) {
    if (!this.editor?.editable || this.editor.placement || !this.editor.geometry) return null
    return this.nearestHandle(this.active, new this.scope.Point(point), measurementMarkerStyle.handleRadiusPx)
  }

  private nearestHandle(items: CircleItems, at: paper.Point, radius: number): "center" | "edge" | null {
    const candidates = (["center", "edge"] as const).map((point, index) => ({ point,
      distance: items.handles[index].position.getDistance(at) * this.scale,
      radius: items === this.active && this.expanded === point ? measurementMarkerStyle.precisionRadiusPx : radius,
    })).filter(item => item.distance <= item.radius).sort((a, b) => a.distance - b.distance)
    return candidates[0]?.point ?? null
  }

  update(layout: CircleOverlayLayout | undefined, editor: CircleEditorDrawing | undefined,
    scale: number, mirrored: boolean, style: CirclePaperStyle) {
    this.editor = editor
    this.scale = scale
    this.modelsById = new Map()
    const models = layout?.items ?? []
    const keys = new Set(models.map(model => model.key))
    for (const [key, items] of this.saved) if (!keys.has(key)) { items.group.remove(); this.saved.delete(key) }
    for (const model of models) {
      let items = this.saved.get(model.key)
      if (!items) { items = this.createItems(`circle:${model.key}`); this.saved.set(model.key, items) }
      const signature = JSON.stringify([model, scale, mirrored, style])
      if (items.signature !== signature) {
        this.updateSaved(items, model, scale, mirrored, style)
        items.signature = signature
      }
      this.root.addChild(items.group)
      this.modelsById.set(model.id, [...(this.modelsById.get(model.id) ?? []), model])
    }
    this.updateEditor(editor, scale, style)
    this.updatePlacement(editor, scale, style)
    this.root.addChildren([this.active.group, this.placementOutline, this.placementGuide, ...this.placementHandles])
    this.root.visible = Boolean(models.length || (editor && (editor.geometry || editor.placement)))
  }

  hitTest(point: ImagePoint): CircleHit {
    if (!this.editor?.editable || this.editor.placement || !this.editor.geometry) return null
    return this.hitItems(this.active, point, measurementMarkerStyle.handleRadiusPx)
  }

  pick(point: ImagePoint, allowed: readonly CirclePickObject[], selectedId: string | null) {
    const at = new this.scope.Point(point), selected = selectedId?.toLowerCase()
    let nearest: { id: string; part: Exclude<CircleHit, null>; distance: number } | null = null
    for (const circle of allowed) {
      const id = circle.id.toLowerCase()
      const models = this.modelsById.get(id)
      // Duplicate domain IDs are intentionally excluded from hit testing.
      const model = models?.length === 1 && !models[0].ambiguous ? models[0] : undefined
      const items = model && this.saved.get(model.key)
      if (!items) continue
      const isActive = id === selected && this.editor?.editable && !this.editor.placement && this.editor.geometry
      const hitItems = isActive ? this.active : items
      const part = this.hitItems(hitItems, point, isActive ? measurementMarkerStyle.handleRadiusPx : 12)
      if (!part) continue
      const centerDistance = at.getDistance(hitItems.handles[0].position) * this.scale
      const edgeDistance = at.getDistance(hitItems.handles[1].position) * this.scale
      const rimDistance = at.getDistance(hitItems.outline.getNearestPoint(at)) * this.scale
      const distance = part === "center" ? centerDistance : part === "edge" ? Math.min(edgeDistance, rimDistance) : rimDistance
      if (id === selected && isActive && part !== "body") return { id: circle.id, part, distance }
      const preferredTie = nearest && Math.abs(distance - nearest.distance) < 1e-9
        && (id === selected || nearest.id.toLowerCase() !== selected && id < nearest.id.toLowerCase())
      if (!nearest || distance < nearest.distance - 1e-9 || preferredTie) nearest = { id: circle.id, part, distance }
    }
    return nearest
  }

  private hitItems(items: CircleItems, point: ImagePoint, handleRadiusPx = 12): CircleHit {
    if (!items.outline.segments.length || !items.outline.visible) return null
    const at = new this.scope.Point(point)
    const handle = this.nearestHandle(items, at, handleRadiusPx)
    if (handle) return handle
    const rimDistance = at.getDistance(items.outline.getNearestPoint(at)) * this.scale
    if (rimDistance <= 8) return "edge"
    return items.outline.contains(at) ? "body" : null
  }

  private createItems(name: string): CircleItems {
    const outline = new this.scope.Path.Circle({ center: [0, 0], radius: 1, name: `${name}:outline`, insert: false })
    const guide = new this.scope.Path({ name: `${name}:radial-guide`, insert: false })
    const label = new this.scope.PointText({ name: `${name}:value`, insert: false })
    const handles = ["center", "edge"].map(key => new this.scope.Shape.Circle({ center: [0, 0], radius: 1,
      name: `${name}:${key}`, insert: false }))
    return { group: new this.scope.Group({ name, insert: false, children: [outline, guide, label, ...handles] }),
      outline, unitSegments: this.captureUnitSegments(outline), guide, label, handles }
  }

  private captureUnitSegments(outline: paper.Path): CircleUnitSegment[] {
    return outline.segments.map(segment => ({
      point: { x: segment.point.x, y: segment.point.y },
      handleIn: { x: segment.handleIn.x, y: segment.handleIn.y },
      handleOut: { x: segment.handleOut.x, y: segment.handleOut.y },
    }))
  }

  private setCircleSegments(outline: paper.Path, unitSegments: CircleUnitSegment[], geometry: CircleGeometry, radius: number) {
    unitSegments.forEach((unit, index) => {
      const segment = outline.segments[index]
      segment.point.set(geometry.center.x + unit.point.x * radius, geometry.center.y + unit.point.y * radius)
      segment.handleIn.set(unit.handleIn.x * radius, unit.handleIn.y * radius)
      segment.handleOut.set(unit.handleOut.x * radius, unit.handleOut.y * radius)
    })
  }

  private setGuide(guide: paper.Path, geometry: CircleGeometry) {
    guide.removeSegments()
    guide.addSegments([geometry.center, geometry.edge].map(point => new this.scope.Segment(new this.scope.Point(point))))
  }

  private setHandle(handle: paper.Shape, point: ImagePoint, scale: number, color: string,
    focused: boolean, fillOpacity = 0.02) {
    handle.visible = true
    handle.position = new this.scope.Point(point)
    handle.radius = measurementMarkerStyle.handleRadiusPx / scale
    handle.strokeWidth = measurementMarkerStyle.strokeWidthPx / scale
    handle.strokeColor = new this.scope.Color(color)
    handle.strokeColor.alpha = focused ? 1 : 0.75
    handle.fillColor = new this.scope.Color(color)
    handle.fillColor.alpha = fillOpacity
  }

  private updateSaved(items: CircleItems, model: CircleDrawItem, scale: number, mirrored: boolean, style: CirclePaperStyle) {
    this.setCircleSegments(items.outline, items.unitSegments, model.geometry, model.radius)
    items.group.data = { id: model.id, valueSource: model.source, ambiguous: model.ambiguous }
    items.outline.visible = model.drawCircle
    items.outline.strokeColor = new this.scope.Color(style.color)
    items.outline.strokeWidth = style.strokeWidth / scale
    items.outline.fillColor = null
    items.outline.dashArray = []
    items.guide.visible = false
    items.label.visible = Boolean(model.labelVisible)
    if (items.label.visible) {
      const text = items.label
      text.matrix.reset()
      text.point = new this.scope.Point(0, 0)
      text.content = model.value
      text.fontFamily = style.fontFamily
      text.fontSize = 11 / scale
      text.justification = "center"
      text.fillColor = new this.scope.Color(style.color)
      text.position = new this.scope.Point(0, 0)
      if (mirrored) text.scale(-1, 1, new this.scope.Point(0, 0))
      text.translate(new this.scope.Point(model.label))
    }
    const points = [model.geometry.center, model.geometry.edge]
    points.forEach((point, index) => {
      const handle = items.handles[index]
      handle.position = new this.scope.Point(point)
      handle.radius = (model.selected ? 4 : 3) / scale
      handle.fillColor = new this.scope.Color(style.color)
      handle.strokeColor = null
      handle.visible = model.drawCircle
    })
  }

  private updateEditor(editor: CircleEditorDrawing | undefined, scale: number, style: CirclePaperStyle) {
    const geometry = editor?.geometry
    const valid = Boolean(geometry && Math.hypot(geometry.edge.x - geometry.center.x, geometry.edge.y - geometry.center.y) > 0
      && !editor?.placement)
    this.active.group.visible = valid
    this.active.label.visible = false
    this.active.guide.visible = Boolean(valid)
    if (!valid || !geometry || !editor) return

    this.setCircleSegments(this.active.outline, this.active.unitSegments, geometry,
      Math.hypot(geometry.edge.x - geometry.center.x, geometry.edge.y - geometry.center.y))
    this.active.outline.visible = true
    this.active.outline.strokeColor = new this.scope.Color(style.color)
    this.active.outline.strokeWidth = style.strokeWidth / scale
    this.active.outline.fillColor = null
    this.active.outline.dashArray = []
    this.setGuide(this.active.guide, geometry)
    this.active.guide.strokeColor = new this.scope.Color(style.color)
    this.active.guide.strokeColor.alpha = 0.35
    this.active.guide.strokeWidth = measurementMarkerStyle.strokeWidthPx / scale
    this.active.guide.dashArray = []
    const focused = editor.hoveredPart === "center" || editor.hoveredPart === "edge" ? editor.hoveredPart : editor.focusedPart
    this.active.handles.forEach((handle, index) => {
      handle.visible = editor.editable
      if (editor.editable) this.setHandle(handle, index === 0 ? geometry.center : geometry.edge, scale, style.color, focused === (index === 0 ? "center" : "edge"))
      if (editor.editable && this.expanded === (index ? "edge" : "center")) handle.radius = measurementMarkerStyle.precisionRadiusPx / scale
    })
  }

  private updatePlacement(editor: CircleEditorDrawing | undefined, scale: number, style: CirclePaperStyle) {
    const placement = editor?.placement
    const center = placement?.step === "edge" ? placement.center : null
    const cursor = editor?.cursor ?? null
    const radius = center && cursor ? Math.hypot(cursor.x - center.x, cursor.y - center.y) : 0
    this.placementOutline.visible = Boolean(center && radius > 0)
    if (center && radius > 0) {
      this.setCircleSegments(this.placementOutline, this.placementOutlineUnitSegments, { center, edge: cursor! }, radius)
      this.placementOutline.strokeColor = new this.scope.Color(style.color)
      this.placementOutline.strokeWidth = style.strokeWidth / scale
      this.placementOutline.fillColor = null
      this.placementOutline.dashArray = []
    }
    const points = center ? [center, cursor] : cursor ? [cursor] : []
    this.placementGuide.removeSegments()
    this.placementGuide.visible = Boolean(center && cursor)
    if (center && cursor) {
      this.placementGuide.addSegments([center, cursor].map(point => new this.scope.Segment(new this.scope.Point(point))))
      this.placementGuide.strokeColor = new this.scope.Color(style.color)
      this.placementGuide.strokeColor.alpha = 0.35
      this.placementGuide.strokeWidth = measurementMarkerStyle.strokeWidthPx / scale
      this.placementGuide.dashArray = []
    }
    this.placementHandles.forEach((handle, index) => {
      const point = points[index]
      handle.visible = Boolean(point)
      if (!point) return
      this.setHandle(handle, point, scale, style.color, index === 1 && Boolean(cursor))
      handle.opacity = index === 1 && cursor ? 0.65 : 1
    })
  }
}

export { PaperCircleLayer }
export type { CirclePaperStyle }
