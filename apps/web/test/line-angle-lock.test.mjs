import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"
import paper from "paper/dist/paper-core.js"

registerHooks({ resolve(specifier, context, next) {
  return next(!context.parentURL?.includes("/node_modules/") && specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)
    ? `${specifier}.ts` : specifier, context)
} })
const { PaperMeasurementGeometry } = await import("../src/features/cases/lib/paper-measurement-geometry.ts")
const { updateLineEndCap } = await import("../src/features/cases/lib/paper-line-angle-lock.ts")
const { distanceMarkerFromKeyboard } = await import("../src/features/cases/lib/distance-line-interaction.ts")
const dimensions = { widthPx: 1000, heightPx: 500 }
const diagonal = { kind: "line", start: { x: 200, y: 100 }, end: { x: 600, y: 300 } }
function setup(work) {
  const scope = new paper.PaperScope(); scope.setup(new paper.Size(1000, 500))
  const geometry = new PaperMeasurementGeometry(scope)
  try { work(geometry, scope) } finally { geometry.remove(); scope.remove() }
}
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`)

test("angle lock projects both endpoints onto the original axis using Paper's nearest point", () => setup(geometry => {
  for (const endpoint of ["start", "end"]) {
    const projected = geometry.projectLineEndpoint(diagonal, endpoint, { x: 400, y: 150 }, dimensions)
    near(projected.x, 380); near(projected.y, 190)
  }
}))

test("angle lock keeps the reference's doubled guide and refuses inversion and collapse", () => setup(geometry => {
  const line = { kind: "line", start: { x: 200, y: 250 }, end: { x: 600, y: 250 } }
  assert.deepEqual(geometry.projectLineEndpoint(line, "end", { x: 900, y: 400 }, dimensions), { x: 800, y: 250 })
  const start = geometry.projectLineEndpoint(line, "start", { x: 50, y: 50 }, dimensions)
  near(start.x, 50); near(start.y, 250)
  assert.equal(geometry.projectLineEndpoint(line, "end", { x: 100, y: 400 }, dimensions), null)
  assert.equal(geometry.projectLineEndpoint(line, "end", line.start, dimensions), null)
  assert.equal(geometry.projectLineEndpoint({ ...line, end: line.start }, "end", line.end, dimensions), null)
}))

test("diagonal angle lock stops at image bounds without independent x/y distortion", () => setup(geometry => {
  const point = geometry.projectLineEndpoint({ kind: "line", start: { x: 200, y: 100 }, end: { x: 800, y: 400 } },
    "end", { x: 1500, y: 900 }, dimensions)
  assert.deepEqual(point, { x: 1000, y: 500 })
  const vertical = { kind: "line", start: { x: 500, y: 100 }, end: { x: 500, y: 400 } }
  assert.deepEqual(geometry.projectLineEndpoint(vertical, "start", { x: -500, y: -500 }, dimensions), { x: 500, y: 0 })
}))

test("endpoint keyboard adjustment shares projection while reference-style whole-line translation stays available", () => setup(geometry => {
  const project = (marker, endpoint, point) => geometry.projectLineEndpoint(marker, endpoint, point, dimensions)
  const next = distanceMarkerFromKeyboard(diagonal, "end", { key: "ArrowRight", shiftKey: true, altKey: false }, dimensions, false, project)
  near(next.end.x, 608); near(next.end.y, 304); assert.deepEqual(next.start, diagonal.start)
  const body = distanceMarkerFromKeyboard(diagonal, "body", { key: "ArrowRight", shiftKey: false, altKey: false }, dimensions, false, project)
  assert.deepEqual(body.start, { x: 201, y: 100 }); assert.deepEqual(body.end, { x: 601, y: 300 })
}))

test("locked end caps keep the flat diameter centered at the measurement point at either screen radius", () => setup((geometry, scope) => {
  const path = new scope.Path({ insert: false }), point = { x: 200, y: 250 }, other = { x: 800, y: 250 }
  for (const zoom of [.25, 1, 3]) for (const radiusPx of [20, 100]) {
    updateLineEndCap(scope, path, point, other, radiusPx / zoom, "#00ddff", 2 / zoom)
    near(path.bounds.right, point.x); near(path.bounds.left, point.x - radiusPx / zoom)
    near(path.bounds.top, point.y - radiusPx / zoom); near(path.bounds.bottom, point.y + radiusPx / zoom)
    const midpoint = path.firstSegment.point.add(path.lastSegment.point).divide(2)
    near(midpoint.x, point.x); near(midpoint.y, point.y)
    assert.equal(path.closed, true); assert.equal(path.fillColor, null)
  }
  path.remove()
}))
