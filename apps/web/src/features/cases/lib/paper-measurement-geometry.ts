import type paper from "paper/dist/paper-core"

import type { DistanceGeometry } from "./distance-editor"
import { distancePairKey, type DistanceIntersection, type DistanceMeasurementGeometry,
  type DistanceQuadrants, type DistanceSegment } from "./distance-measurement-geometry"
import { imagePointToPixels, type ImageDimensions } from "./image-point-space"
import { projectLockedLineEndpoint } from "./paper-line-angle-lock"
import type { ImagePoint } from "../types/case-workspace"

/** Retained, non-rendered Paper paths in the viewer's scope, keyed by stable domain IDs. */
class PaperMeasurementGeometry implements DistanceMeasurementGeometry {
  private readonly paths = new Map<string, paper.Path>()
  private lockGuide?: paper.Path
  private readonly scope: paper.PaperScope
  constructor(scope: paper.PaperScope) { this.scope = scope }

  projectLineEndpoint(geometry: DistanceGeometry, endpoint: "start" | "end", point: ImagePoint, dimensions: ImageDimensions) {
    this.lockGuide ??= new this.scope.Path.Line({ from: [0, 0], to: [1, 0], insert: false })
    return projectLockedLineEndpoint(this.scope, this.lockGuide, { kind: "line", ...geometry }, endpoint, point, dimensions)
  }

  lengthPx(geometry: DistanceGeometry, dimensions: ImageDimensions) {
    return new this.scope.Point(imagePointToPixels(geometry.start, dimensions))
      .getDistance(new this.scope.Point(imagePointToPixels(geometry.end, dimensions)))
  }

  intersections(lines: readonly DistanceSegment[], dimensions: ImageDimensions,
    quadrants: DistanceQuadrants = {}, draft?: DistanceSegment): DistanceIntersection[] {
    this.scope.activate()
    const byId = new Map(lines.map(line => [line.id.toLowerCase(), line]))
    if (draft) byId.set(draft.id.toLowerCase(), draft)
    for (const [id, path] of this.paths) if (!byId.has(id)) { path.remove(); this.paths.delete(id) }
    // Reference orders Paper item IDs. Domain IDs give us the same consistent pair ordering
    // while also remaining stable after a reload or a different creation order.
    const segments = [...byId.values()].sort((a, b) => a.id.toLowerCase().localeCompare(b.id.toLowerCase()))
    const entries = segments.flatMap(line => {
      const start = imagePointToPixels(line.start, dimensions), end = imagePointToPixels(line.end, dimensions)
      if (![start.x, start.y, end.x, end.y].every(Number.isFinite) || start.x === end.x && start.y === end.y) return []
      const key = line.id.toLowerCase()
      let path = this.paths.get(key)
      if (!path) {
        path = new this.scope.Path.Line({ from: start, to: end, insert: false })
        this.paths.set(key, path)
      } else {
        const first = path.firstSegment.point, last = path.lastSegment.point
        if (first.x !== start.x || first.y !== start.y) first.set(start.x, start.y)
        if (last.x !== end.x || last.y !== end.y) last.set(end.x, end.y)
      }
      return [{ id: line.id, path }]
    })
    const result: DistanceIntersection[] = []
    type Entry = typeof entries[number]
    const addCrossing = (a: Entry, b: Entry) => {
      // As in MeasuringLine, contacts/overlaps are not crossing-angle tools.
      if (!a.path.getCrossings(b.path).length) return
      const crossing = a.path.getIntersections(b.path)[0]
      if (!crossing) return
      const center = crossing.point
      const v = a.path.lastSegment.point.subtract(a.path.firstSegment.point)
      const w = b.path.lastSegment.point.subtract(b.path.firstSegment.point)
      const turn = 2 * Math.PI
      let angle = (Math.atan2(v.x * w.y - v.y * w.x, v.dot(w)) + turn) % turn
      if (angle > Math.PI) angle -= Math.PI
      const supplementary = Math.PI - angle
      const p = Math.atan2(v.y, v.x), q = Math.atan2(w.y, w.x)
      const sectors = [{ start: p, sweep: angle }, { start: q, sweep: supplementary },
        { start: p + Math.PI, sweep: angle }, { start: q + Math.PI, sweep: supplementary }]
      const quadrant = quadrants[distancePairKey(a.id, b.id)] ?? 1
      const sector = sectors[quadrant - 1]
      result.push({ firstId: a.id, secondId: b.id, center: { x: center.x, y: center.y },
        quadrant, sectors, vectors: [{ x: v.x, y: v.y }, { x: w.x, y: w.y }], ...sector, degrees: sector.sweep * 180 / Math.PI })
    }
    if (draft) {
      const activeIndex = entries.findIndex(entry => entry.id.toLowerCase() === draft.id.toLowerCase())
      if (activeIndex < 0) return result
      // During a gesture only this line can change: compare it against the other lines once.
      entries.forEach((entry, index) => {
        if (index < activeIndex) addCrossing(entry, entries[activeIndex])
        else if (index > activeIndex) addCrossing(entries[activeIndex], entry)
      })
    } else {
      entries.forEach((entry, index) => {
        for (let next = index + 1; next < entries.length; next += 1) addCrossing(entry, entries[next])
      })
    }
    return result
  }

  remove() { this.lockGuide?.remove(); for (const path of this.paths.values()) path.remove(); this.paths.clear() }
}

export { PaperMeasurementGeometry }
