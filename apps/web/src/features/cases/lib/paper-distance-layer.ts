import type paper from "paper/dist/paper-core"

import type { DistanceOverlayLayout, DistanceDrawLine, DistanceDrawIntersection } from "./distance-overlay-layout"
import type { ImagePoint } from "../types/case-workspace"
import { angularMarkerStyle } from "./measurement-marker-style"
import { updateLineEndCap } from "./paper-line-angle-lock"
import { measurementMarkerStyle } from "./measurement-marker-style"

type DistancePaperStyle = { measurement: string; anatomy: string; interest: string; comparison: string; circleStrokeWidth: number; fontFamily: string }
type LineItems = {
  group: paper.Group; line: paper.Path; circle: paper.Shape; label: paper.PointText
  endpoints: { square: paper.Shape; dot: paper.Shape; cap: paper.Path }[]
}
type IntersectionItems = { group: paper.Group; region: paper.Shape; path: paper.Path; label: paper.PointText; model?: DistanceDrawIntersection }

/** Retained graphics keyed by domain IDs. This layer never calculates or persists a clinical result. */
class PaperDistanceLayer {
  readonly root: paper.Group
  readonly crossingRoot: paper.Group
  private readonly lines = new Map<string, LineItems>()
  private readonly intersections = new Map<string, IntersectionItems>()
  private readonly scope: paper.PaperScope
  private previous: { layout: DistanceOverlayLayout | undefined; scale: number; mirrored: boolean; styleKey: string | undefined } | null = null

  constructor(scope: paper.PaperScope) {
    this.scope = scope
    this.root = new scope.Group({ name: "saved-distances" })
    this.crossingRoot = new scope.Group({ name: "distance-crossings" })
  }

  update(layout: DistanceOverlayLayout | undefined, scale: number, mirrored: boolean, style: DistancePaperStyle | undefined) {
    const styleKey = JSON.stringify(style)
    const previous = this.previous
    // Panning and hovering the editor only change the shared camera/active marker.
    if (previous && previous.layout === layout && previous.scale === scale && previous.mirrored === mirrored && previous.styleKey === styleKey) return
    this.previous = { layout, scale, mirrored, styleKey }
    this.root.visible = Boolean(layout?.lines.length)
    this.crossingRoot.visible = Boolean(layout?.lines.length && layout.intersections.length)
    const lineIds = new Set(layout?.lines.map(line => line.id))
    const intersectionIds = new Set(layout?.intersections.map(marker => marker.id))
    for (const [id, items] of this.lines) if (!lineIds.has(id)) { items.group.remove(); this.lines.delete(id) }
    for (const [id, items] of this.intersections) if (!intersectionIds.has(id)) { items.group.remove(); this.intersections.delete(id) }
    if (!layout || !style) return
    for (const line of layout.lines) {
      let items = this.lines.get(line.id)
      if (!items) { items = this.createLine(line.id); this.lines.set(line.id, items) }
      this.updateLine(items, line, scale, mirrored, style)
      // Selected geometry is supplied last. Restore order without recreating objects during a drag.
      this.root.addChild(items.group)
    }
    for (const marker of layout.intersections) {
      let items = this.intersections.get(marker.id)
      if (!items) {
        const path = new this.scope.Path({ insert: false })
        const region = new this.scope.Shape.Circle({ center: [0, 0], radius: 1, name: `intersection-region:${marker.id}`, insert: false })
        const label = new this.scope.PointText({ insert: false })
        items = { group: new this.scope.Group({ name: `intersection:${marker.id}`, children: [region, path, label], insert: false }), region, path, label }
        this.intersections.set(marker.id, items)
      }
      this.updateIntersection(items, marker, scale, mirrored, style)
      this.crossingRoot.addChild(items.group)
    }
  }

  selectionItems(ids: readonly string[], crossingId?: string): paper.Item[] {
    const selected = new Set(ids.map(id => id.toLowerCase()))
    const items: paper.Item[] = [...this.lines].filter(([id]) => selected.has(id.toLowerCase())).map(([, item]) => item.group)
    const crossing = crossingId ? this.intersections.get(crossingId) : undefined
    if (crossing) items.push(crossing.group)
    return items
  }

  pickCrossing(point: ImagePoint) {
    const scale = this.previous?.scale ?? 0
    if (!this.root.visible || !(scale > 0)) return null
    const at = new this.scope.Point(point)
    let best: { id: string; priority: number; distance: number; group: paper.Group } | null = null
    for (const items of this.intersections.values()) {
      const model = items.model
      if (!model || !items.group.visible) continue
      const distance = at.getDistance(items.region.position) * scale
      const label = items.label.visible && items.label.bounds.expand(2 / scale).contains(at)
      const arc = items.path.visible && at.getDistance(items.path.getNearestPoint(at)) * scale <= 5
      // A small crossing must stay reachable when an expanded neighbour overlaps its centre.
      const priority = distance <= 5 ? 0 : label ? 1 : arc ? 2 : distance <= model.radius * scale ? 3 : 4
      if (priority === 4) continue
      if (!best || priority < best.priority || priority === best.priority
        && (distance < best.distance - 1e-7 || Math.abs(distance - best.distance) <= 1e-7 && items.group.isAbove(best.group))) {
        best = { id: model.id, priority, distance, group: items.group }
      }
    }
    return best ? { id: best.id, priority: best.priority, distance: best.distance } : null
  }

  private createLine(id: string): LineItems {
    const line = new this.scope.Path({ insert: false })
    const circle = new this.scope.Shape.Circle({ center: [0, 0], radius: 1, insert: false })
    const label = new this.scope.PointText({ insert: false })
    const endpoints = [0, 1].map(index => ({
      square: new this.scope.Shape.Rectangle({ rectangle: new this.scope.Rectangle(-1, -1, 2, 2), insert: false }),
      dot: new this.scope.Shape.Circle({ center: [0, 0], radius: 1, insert: false }),
      cap: new this.scope.Path({ name: `distance:${id}:semicircle:${index === 0 ? "start" : "end"}`, insert: false }),
    }))
    const group = new this.scope.Group({ name: `distance:${id}`, insert: false,
      children: [circle, line, ...endpoints.flatMap(endpoint => [endpoint.square, endpoint.dot, endpoint.cap]), label] })
    return { group, line, circle, label, endpoints }
  }

  private updateLine(items: LineItems, model: DistanceDrawLine, scale: number, mirrored: boolean, style: DistancePaperStyle) {
    const color = model.reference ? style.anatomy : style.measurement
    if (items.line.segments.length !== 2) items.line.addSegments([
      new this.scope.Segment(new this.scope.Point(model.start)), new this.scope.Segment(new this.scope.Point(model.end))])
    else {
      items.line.firstSegment.point.set(model.start.x, model.start.y)
      items.line.lastSegment.point.set(model.end.x, model.end.y)
    }
    items.line.visible = model.drawLine
    items.line.strokeColor = new this.scope.Color(color)
    items.line.strokeWidth = measurementMarkerStyle.strokeWidthPx / scale
    items.circle.visible = Boolean(model.circle)
    if (model.circle) {
      items.circle.position = new this.scope.Point(model.circle.center)
      items.circle.radius = model.circle.radiusPx
      items.circle.strokeColor = new this.scope.Color(style.interest)
      items.circle.strokeWidth = style.circleStrokeWidth / scale
    }
    for (const [index, point] of [model.start, model.end].entries()) {
      const { square, dot, cap } = items.endpoints[index]
      const showCap = model.drawLine && Boolean(model.lockAngle && model.highlighted)
      square.visible = !showCap && model.drawLine && !model.reference && model.selected
      dot.visible = !showCap && model.drawLine && !model.reference && !model.selected
      cap.visible = showCap
      if (showCap) updateLineEndCap(this.scope, cap, point, index === 0 ? model.end : model.start,
        measurementMarkerStyle.handleRadiusPx / scale, color, measurementMarkerStyle.strokeWidthPx / scale)
      square.position = dot.position = new this.scope.Point(point)
      square.size = new this.scope.Size(8 / scale, 8 / scale)
      dot.radius = 3 / scale
      square.fillColor = dot.fillColor = new this.scope.Color(color)
    }
    this.updateText(items.label, model.value, model.label?.point, model.label?.angle ?? 0, scale, mirrored, color, style.fontFamily)
  }

  private updateIntersection(items: IntersectionItems, model: DistanceDrawIntersection, scale: number, mirrored: boolean, style: DistancePaperStyle) {
    items.model = model
    items.region.position = new this.scope.Point(model.center)
    items.region.radius = model.radius
    items.region.visible = model.regionVisible
    items.region.fillColor = new this.scope.Color(style.comparison)
    items.region.fillColor.alpha = angularMarkerStyle.fillOpacity
    items.region.strokeColor = model.selected ? new this.scope.Color(style.comparison) : null
    items.region.strokeWidth = 0.5 / scale
    items.path.removeSegments()
    items.path.add(new this.scope.Point(model.start))
    // Paper constructs the selected quadrant, including right angles.
    items.path.arcTo(new this.scope.Point(model.through), new this.scope.Point(model.end))
    items.path.strokeColor = new this.scope.Color(style.comparison)
    items.path.strokeWidth = (model.regionVisible ? angularMarkerStyle.strokeWidthPx : 1) / scale
    items.path.opacity = 1
    this.updateText(items.label, model.value, model.point, 0, scale, mirrored, style.comparison, style.fontFamily)
  }

  private updateText(text: paper.PointText, value: string, point: ImagePoint | undefined, angle: number,
    scale: number, mirrored: boolean, color: string, fontFamily: string) {
    text.visible = Boolean(point)
    if (!point) return
    text.matrix.reset()
    text.point = new this.scope.Point(0, 0)
    text.content = value
    text.fontFamily = fontFamily
    text.fontSize = 11 / scale
    text.justification = "center"
    text.fillColor = new this.scope.Color(color)
    text.position = new this.scope.Point(0, 0)
    text.rotate(angle, new this.scope.Point(0, 0))
    // Counteract the image reflection after rotation, leaving numbers readable on screen.
    if (mirrored) text.scale(-1, 1, new this.scope.Point(0, 0))
    text.translate(new this.scope.Point(point))
  }
}

export { PaperDistanceLayer }
export type { DistancePaperStyle }
