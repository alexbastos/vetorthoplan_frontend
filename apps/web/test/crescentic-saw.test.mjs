import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"

registerHooks({ resolve(specifier, context, nextResolve) {
  if (!context.parentURL?.includes("/node_modules/") && specifier.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(specifier)) return nextResolve(`${specifier}.ts`, context)
  return nextResolve(specifier, context)
} })
const { SAW_ARC_DEGREES, SAW_RADII_MM, beginSawDrag, initialSaw, moveSaw, rotateSaw, sawArcEnd, sawHandle, sawPart, updateSawDrag } = await import("../src/features/cases/lib/crescentic-saw.ts")
const { tploInNormalized, tploInPixels, tploRadiusMm, tploWithRadius } = await import("../src/features/cases/lib/tplo-geometry.ts")
const { recalibrationChanges } = await import("../src/features/cases/lib/local-calibration.ts")

const dimensions = { widthPx: 2000, heightPx: 1000 }, scale = 0.1
const saw = () => initialSaw({ x: 1000, y: 500 }, scale, dimensions)
const close = (actual, expected, epsilon = 1e-6) => assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`)
const bearing = (value, point) => Math.atan2(point.y - value.center.y, point.x - value.center.x) * 180 / Math.PI
const opening = value => ((bearing(value, sawArcEnd(value, value.arcDegrees)) - bearing(value, value.edge)) % 360 + 360) % 360

test("a new saw has a 15 mm radius and a 90 degree arc on a non-square image", () => {
  const normalized = tploInNormalized({ ...saw(), fragment: null }, dimensions)
  const value = tploInPixels(normalized, dimensions)
  close(tploRadiusMm(value, scale), 15)
  assert.deepEqual(saw().center, { x: 1000, y: 500 })
  assert.equal(SAW_ARC_DEGREES, 90)
  close(opening({ ...value, arcDegrees: 90 }), 90)
  close(bearing(value, value.edge), 45)
  assert.deepEqual(SAW_RADII_MM, [8, 8.5, 9.5, 10, 12, 15, 18, 20, 21, 24, 27, 30, 33])
})

test("a saw that does not fit where it was asked moves inside the image and keeps its size", () => {
  const value = initialSaw({ x: 1990, y: 990 }, scale, dimensions)
  close(tploRadiusMm(value, scale), 15)
  assert.ok(value.edge.x <= 2000 && value.edge.y <= 1000)
  assert.equal(initialSaw({ x: 1000, y: 500 }, 0.001, dimensions), null)
})

test("turning and moving keep the radius and the opening, and stop at the image limits", () => {
  const turned = rotateSaw(saw(), 130, dimensions)
  close(tploRadiusMm(turned, scale), 15); close(opening(turned), 90); close(bearing(turned, turned.edge), 175)
  assert.deepEqual(turned.center, saw().center)
  const moved = moveSaw(saw(), { x: 5000, y: 10 }, dimensions)
  close(tploRadiusMm(moved, scale), 15); close(moved.edge.x, 2000); close(moved.center.y, 510)
  assert.equal(rotateSaw(moveSaw(saw(), { x: 5000, y: 0 }, dimensions), -45, dimensions), null)
})

test("another size keeps the center and the direction", () => {
  const value = { ...saw(), fragment: null }, resized = tploWithRadius(value, 24, scale, dimensions)
  assert.equal(resized.status, "available")
  close(tploRadiusMm(resized.geometry, scale), 24)
  assert.deepEqual(resized.geometry.center, value.center)
  close(bearing(resized.geometry, resized.geometry.edge), 45)
})

test("each arc end changes the opening in whole degrees without changing the radius", () => {
  const value = saw(), end = sawArcEnd(value, 90)
  const at = degrees => ({ x: 1000 + 150 * Math.cos(degrees * Math.PI / 180), y: 500 + 150 * Math.sin(degrees * Math.PI / 180) })
  const wider = updateSawDrag(beginSawDrag(value, "end", end, 1), at(155.3), dimensions).saw
  assert.equal(wider.arcDegrees, 110); assert.deepEqual(wider.edge, value.edge)
  const narrower = updateSawDrag(beginSawDrag(value, "start", value.edge, 1), at(75.2), dimensions).saw
  assert.equal(narrower.arcDegrees, 60); close(tploRadiusMm(narrower, scale), 15)
  const kept = sawArcEnd(narrower, narrower.arcDegrees)
  close(kept.x, end.x); close(kept.y, end.y)
})

test("the center moves, the handle turns, the drawn blade does both and its empty interior is free", () => {
  const value = saw(), handle = sawHandle(value, 1)
  close(Math.hypot(handle.x - 1000, handle.y - 500), 150); close(handle.y, 350)
  assert.equal(sawPart({ x: 1060, y: 500 }, value, 1), "move")
  assert.equal(sawPart(handle, value, 1), "rotate")
  assert.equal(sawPart(value.edge, value, 1), "start")
  assert.equal(sawPart({ x: 1150, y: 500 }, value, 1), "natural")
  assert.equal(sawPart({ x: 1100, y: 500 }, value, 1), null)
  // Screen sizes do not grow with the zoom, shrink with a small blade, and a tapped end grows.
  const far = sawHandle(value, 0.25)
  close(Math.hypot(far.x - 1000, far.y - 500), 200)
  assert.equal(sawPart(far, value, 0.25), "rotate"); assert.equal(sawPart({ x: 1000, y: 500 }, value, 0.25), "move"); assert.equal(sawPart(value.edge, value, 0.25), "start")
  assert.equal(sawPart({ x: 1030, y: 500 }, value, 4), null)
  const beside = { x: value.edge.x + 18, y: value.edge.y }
  assert.equal(sawPart(beside, value, 1), null); assert.equal(sawPart(beside, value, 1, "start"), "start")
  assert.equal(sawPart({ x: 1300, y: 500 }, value, 1), null)
  const turn = updateSawDrag(beginSawDrag(value, "rotate", handle, 1), { x: 1200, y: 500 }, dimensions), turned = turn.saw
  close(turn.stretchPx, 50); close(bearing(turned, turned.edge), 135); assert.deepEqual(turned.center, value.center)
  const pulled = updateSawDrag(beginSawDrag(value, "natural", { x: 1150, y: 500 }, 1), { x: 1150, y: 520 }, dimensions).saw
  close(tploRadiusMm(pulled, scale), 15); assert.notDeepEqual(pulled.center, value.center)
  assert.ok(bearing(pulled, pulled.edge) > 45)
})

test("a new scale undoes the cut and keeps the radius in millimetres, also at the image limit", () => {
  const id = "a4302086-7b81-482d-a11a-b9f4b29e11b0"
  const calibration = { kind: "REFERENCE_LINE", start: { x: 0.1, y: 0.1 }, end: { x: 0.2, y: 0.1 }, known_length_mm: 10 }
  for (const center of [{ x: 1000, y: 500 }, { x: 1890, y: 890 }]) {
    const cut = tploInNormalized({ ...initialSaw(center, scale, dimensions), fragment: null }, dimensions)
    const object = { id, type: "TPLO", center: cut.center, edge: cut.edge, rotation_degrees: 12, visible: true, locked: false,
      fragment: { points: [{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.1 }, { x: 0.1, y: 0.2 }] } }
    const document = { schema_version: 1, objects: [object], calibration: { ...calibration, known_length_mm: 20, result: { mm_per_pixel: scale } } }
    const [, change] = recalibrationChanges(document, calibration, dimensions)
    assert.equal(change.fragment, null); assert.equal(change.rotation_degrees, 0)
    const pixels = tploInPixels({ center: change.center, edge: change.edge, fragment: null }, dimensions)
    close(tploRadiusMm(pixels, 0.05), 15)
    assert.ok(pixels.edge.x <= 2000 && pixels.edge.y <= 1000)
  }
})
