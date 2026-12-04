import type { ImagePoint } from "../types/case-workspace"
import type { ImageDimensions } from "./image-point-space"

/** Everything here is in pixels of the original image. Normalized points distort angles when the sides differ. */
type Saw = { center: ImagePoint; edge: ImagePoint; arcDegrees: number }
type SawPart = "start" | "end" | "rotate" | "move" | "natural"
type SawEnd = "start" | "end"
type SawDrag = { kind: "saw-drag"; part: SawPart; initial: Saw; origin: ImagePoint; handle: ImagePoint; saw: Saw; previous: ImagePoint
  scale: number; stretchPx: number }

/** Blade sizes of the reference, always by radius. */
const SAW_RADII_MM = [8, 8.5, 9.5, 10, 12, 15, 18, 20, 21, 24, 27, 30, 33] as const
const SAW_RADIUS_MM = 15, SAW_ARC_DEGREES = 90, SAW_THICKNESS_MM = 0.6
/** Screen sizes of the reference, for a blade drawn at least `fullRadius` wide. On a smaller one they shrink with it, so the controls never cover the blade. */
const SAW_SCREEN = { fullRadius: 112.5, moveRadius: 75, handleDistance: 150, handleRadius: 20, endRadius: 10, endPrecisionRadius: 20, tolerance: 5, minHitRadius: 8 }

const finite = (point: ImagePoint) => Number.isFinite(point.x) && Number.isFinite(point.y)
const distance = (a: ImagePoint, b: ImagePoint) => Math.hypot(a.x - b.x, a.y - b.y)
const bearing = (center: ImagePoint, point: ImagePoint) => Math.atan2(point.y - center.y, point.x - center.x) * 180 / Math.PI
const offset = (point: ImagePoint, degrees: number, length: number) => ({ x: point.x + Math.cos(degrees * Math.PI / 180) * length,
  y: point.y + Math.sin(degrees * Math.PI / 180) * length })

function turn(point: ImagePoint, center: ImagePoint, degrees: number): ImagePoint {
  const angle = degrees * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle), x = point.x - center.x, y = point.y - center.y
  return { x: center.x + x * c - y * s, y: center.y + x * s + y * c }
}

/** The plan only stores points inside the image. */
function inside(saw: Saw, { widthPx, heightPx }: ImageDimensions) {
  return [saw.center, saw.edge].every(point => finite(point) && point.x >= 0 && point.y >= 0 && point.x <= widthPx && point.y <= heightPx)
}

/** Stops at the image limits and never shrinks the blade. */
function moveSaw(saw: Saw, delta: ImagePoint, { widthPx, heightPx }: ImageDimensions): Saw {
  const within = (value: number, a: number, b: number, size: number) => Math.max(-Math.min(a, b), Math.min(size - Math.max(a, b), value))
  const x = within(delta.x, saw.center.x, saw.edge.x, widthPx), y = within(delta.y, saw.center.y, saw.edge.y, heightPx)
  return { ...saw, center: { x: saw.center.x + x, y: saw.center.y + y }, edge: { x: saw.edge.x + x, y: saw.edge.y + y } }
}

/** Null when the blade is larger than the image. */
function fitSaw(saw: Saw, dimensions: ImageDimensions): Saw | null {
  const next = moveSaw(saw, { x: 0, y: 0 }, dimensions)
  return inside(next, dimensions) ? next : null
}

function initialSaw(center: ImagePoint, mmPerPixel: number, dimensions: ImageDimensions): Saw | null {
  if (!finite(center) || !Number.isFinite(mmPerPixel) || mmPerPixel <= 0) return null
  return fitSaw({ center, edge: offset(center, 45, SAW_RADIUS_MM / mmPerPixel), arcDegrees: SAW_ARC_DEGREES }, dimensions)
}

/** The arc runs clockwise on the original image, from the edge point. */
function sawArcEnd(saw: Pick<Saw, "center" | "edge">, arcDegrees: number) { return turn(saw.edge, saw.center, arcDegrees) }

function sawControlScale(saw: Pick<Saw, "center" | "edge">, scale: number) {
  return Math.min(1, distance(saw.center, saw.edge) * scale / SAW_SCREEN.fullRadius)
}

/** On the side opposite the middle of the arc ends. */
function sawHandle(saw: Saw, scale: number, stretchPx = 0): ImagePoint {
  return offset(saw.center, bearing(saw.center, saw.edge) + saw.arcDegrees / 2 + (saw.arcDegrees > 180 ? 0 : 180),
    (SAW_SCREEN.handleDistance * sawControlScale(saw, scale) + stretchPx) / scale)
}

function rotateSaw(saw: Saw, degrees: number, dimensions: ImageDimensions): Saw | null {
  const next = { ...saw, edge: turn(saw.edge, saw.center, degrees) }
  return inside(next, dimensions) ? next : null
}

function toSegment(point: ImagePoint, a: ImagePoint, b: ImagePoint) {
  const x = b.x - a.x, y = b.y - a.y, squared = x * x + y * y
  const t = squared ? Math.max(0, Math.min(1, ((point.x - a.x) * x + (point.y - a.y) * y) / squared)) : 0
  return distance(point, { x: a.x + x * t, y: a.y + y * t })
}

/** The empty interior of a selected blade belongs to the image. Only what is drawn can be taken. */
function sawPart(point: ImagePoint, saw: Saw, scale: number, expanded: SawEnd | null = null): SawPart | null {
  const near = (target: ImagePoint, radius: number) => distance(point, target) * scale <= radius
  const size = sawControlScale(saw, scale), reach = (radius: number) => Math.max(radius * size, SAW_SCREEN.minHitRadius) + 1
  const arcEnd = sawArcEnd(saw, saw.arcDegrees), center = near(saw.center, SAW_SCREEN.moveRadius * size)
  const ends = [["start", saw.edge], ["end", arcEnd]] as const
  const end = ends.filter(([name, target]) => near(target, reach(expanded === name ? SAW_SCREEN.endPrecisionRadius : SAW_SCREEN.endRadius)))
    .sort((a, b) => distance(point, a[1]) - distance(point, b[1]))[0]
  if (end) return end[0]
  if (near(sawHandle(saw, scale), reach(SAW_SCREEN.handleRadius))) return "rotate"
  if (center) return "move"
  const drawn = Math.min(Math.abs(distance(point, saw.center) - distance(saw.edge, saw.center)),
    toSegment(point, saw.center, saw.edge), toSegment(point, saw.center, arcEnd))
  return drawn * scale <= SAW_SCREEN.tolerance ? "natural" : null
}

function beginSawDrag(saw: Saw, part: SawPart, point: ImagePoint, scale: number): SawDrag {
  return { kind: "saw-drag", part, initial: saw, origin: point, handle: sawHandle(saw, scale), saw, previous: point,
    scale, stretchPx: 0 }
}

/** Pulling the blade away from its center moves and turns it at once, around the point opposite the pointer. */
function pullSaw(saw: Saw, from: ImagePoint, to: ImagePoint, dimensions: ImageDimensions): Saw | null {
  const pivot = { x: 2 * saw.center.x - from.x, y: 2 * saw.center.y - from.y }
  const before = distance(from, pivot), after = distance(to, pivot)
  if (!before || !after) return null
  let degrees = (bearing(pivot, to) - bearing(pivot, from)) % 180
  if (degrees > 90) degrees -= 180
  else if (degrees < -90) degrees += 180
  const x = (to.x - pivot.x) / after * (after - before), y = (to.y - pivot.y) / after * (after - before)
  const place = (point: ImagePoint) => turn({ x: point.x + x, y: point.y + y }, pivot, degrees)
  const next = { ...saw, center: place(saw.center), edge: place(saw.edge) }
  return inside(next, dimensions) ? next : null
}

function openSaw({ initial, part }: SawDrag, point: ImagePoint): Saw | null {
  const fixed = part === "start" ? sawArcEnd(initial, initial.arcDegrees) : initial.edge
  const sweep = bearing(initial.center, point) - bearing(initial.center, fixed)
  const arcDegrees = Math.round(((part === "start" ? -sweep : sweep) % 360 + 360) % 360)
  // A closed or empty arc has no direction left to drag.
  if (arcDegrees < 1 || arcDegrees > 359) return null
  return { ...initial, arcDegrees, edge: part === "start" ? turn(fixed, initial.center, -arcDegrees) : initial.edge }
}

/** A position the image cannot hold keeps the last valid one. */
function updateSawDrag(drag: SawDrag, point: ImagePoint, dimensions: ImageDimensions): SawDrag {
  if (!finite(point)) return drag
  const { initial, part, origin } = drag
  const delta = { x: point.x - origin.x, y: point.y - origin.y }
  let next: Saw | null
  if (part === "move") next = moveSaw(initial, delta, dimensions)
  else if (part === "natural") next = pullSaw(drag.saw, drag.previous, point, dimensions)
  else if (part === "rotate") next = rotateSaw(initial, bearing(initial.center, point) - bearing(initial.center, drag.handle), dimensions)
  else {
    const end = part === "start" ? initial.edge : sawArcEnd(initial, initial.arcDegrees)
    next = openSaw(drag, { x: end.x + delta.x, y: end.y + delta.y })
    if (next && !inside(next, dimensions)) next = null
  }
  if (!next) return drag
  // The rotation handle follows the pointer away from the blade, and never comes closer than where it rests.
  const stretchPx = part === "rotate" ? Math.max(0, (distance(point, initial.center) - distance(drag.handle, initial.center)) * drag.scale) : 0
  return { ...drag, saw: next, previous: point, stretchPx }
}

export { SAW_ARC_DEGREES, SAW_RADII_MM, SAW_SCREEN, SAW_THICKNESS_MM, beginSawDrag, fitSaw, initialSaw, moveSaw, rotateSaw, sawArcEnd, sawControlScale, sawHandle, sawPart, updateSawDrag }
export type { Saw, SawDrag, SawEnd, SawPart }
