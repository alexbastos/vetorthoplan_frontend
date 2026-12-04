import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"

registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "paper/dist/paper-core") return nextResolve(`${specifier}.js`, context)
  if (context.parentURL?.includes("/node_modules/")) return nextResolve(specifier, context)
  return nextResolve(specifier.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(specifier) ? `${specifier}.ts` : specifier, context)
} })
const { placeDistanceInView, lastDistanceInProject } = await import("../src/features/cases/lib/distance-creation-placement.ts")
const { PaperMarkerScene } = await import("../src/features/cases/lib/paper-marker-scene.ts")
const { ViewerCameraPresentation } = await import("../src/features/cases/lib/viewer-camera-presentation.ts")
const { createViewerCamera, reduceViewerCamera } = await import("../src/features/cases/lib/viewer-camera.ts")
const { imagePointToNormalized } = await import("../src/features/cases/lib/image-point-space.ts")

const image = { widthPx: 2000, heightPx: 1000 }
const view = { image, bounds: { x: 400, y: 100, width: 1200, height: 800 }, rotation: 0, referenceScale: 0.5, platform: "desktop" }
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b)), `${a} != ${b}`)
const nearPoint = (a, b) => { near(a.x, b.x); near(a.y, b.y) }
const center = result => ({ x: (result.source.start.x + result.source.end.x) / 2, y: (result.source.start.y + result.source.end.y) / 2 })
const direction = result => Math.atan2(result.source.end.y - result.source.start.y, result.source.end.x - result.source.start.x) * 180 / Math.PI

test("first line uses view center, one third of its smaller bound, and negative Paper rotation", () => {
  for (const rotation of [0, 37, -70, 180]) {
    const result = placeDistanceInView({ ...view, rotation }, null)
    assert.equal(result.status, "ready")
    nearPoint(center(result), { x: 1000, y: 500 })
    near(Math.hypot(result.source.end.x - result.source.start.x, result.source.end.y - result.source.start.y), 800 / 3)
    near(result.source.end.x - 1000, Math.sin(rotation * Math.PI / 180) * 800 / 6)
    near(result.source.end.y - 500, Math.cos(rotation * Math.PI / 180) * 800 / 6)
  }
})

test("a displaced previous line supplies only direction plus 95 degrees, never center or length", () => {
  for (const angle of [0, 30, 90, -135]) {
    const radians = angle * Math.PI / 180
    const previous = { start: { x: 0.1, y: 0.15 }, end: { x: 0.1 + Math.cos(radians) * 100 / image.widthPx,
      y: 0.15 + Math.sin(radians) * 100 / image.heightPx } }
    const frozen = structuredClone(previous)
    const result = placeDistanceInView({ ...view, rotation: 61 }, previous)
    nearPoint(center(result), { x: 1000, y: 500 })
    const expected = (angle + 95) * Math.PI / 180
    near(result.source.end.x - result.source.start.x, Math.cos(expected) * 800 / 3)
    near(result.source.end.y - result.source.start.y, Math.sin(expected) * 800 / 3)
    assert.deepEqual(previous, frozen)
  }
})

test("project order includes hidden and locked LINEs without selection, labels or non-LINE tools affecting it", () => {
  const a = { type: "LINE", id: "old", start: { x: 0.2, y: 0.2 }, end: { x: 0.4, y: 0.2 } }
  const b = { type: "LINE", id: "last", visible: false, locked: true, start: { x: 0.8, y: 0.2 }, end: { x: 0.8, y: 0.8 } }
  const objects = [a, b, { type: "ANGLE", start: a.start, end: a.end }, { type: "CIRCLE", center: a.start, edge: a.end }]
  const result = placeDistanceInView(view, lastDistanceInProject(objects))
  near(Math.sin(direction(result) * Math.PI / 180), Math.sin(185 * Math.PI / 180))
  near(Math.cos(direction(result) * Math.PI / 180), Math.cos(185 * Math.PI / 180))
  assert.deepEqual(placeDistanceInView(view, lastDistanceInProject(JSON.parse(JSON.stringify(objects)))), result)
  const again = placeDistanceInView(view, lastDistanceInProject(objects))
  assert.deepEqual(again, result, "the policy does not search for collision alternatives")
  assert.notEqual(again.geometry.start, result.geometry.start)
  assert.equal(lastDistanceInProject([{ type: "CIRCLE" }]), null)
})

test("context snapshots match real Paper bounds and rotation including reflection, resize and a pending camera frame", () => {
  const scene = new PaperMarkerScene({ width: 1000, height: 800 })
  let scheduled, cancelled = 0, animationCalls = 0
  const presentation = new ViewerCameraPresentation(callback => { scheduled = callback; return 1 }, () => { cancelled++ })
  scene.bindCamera(presentation)
  try {
    assert.equal(scene.distancePlacementView("desktop"), null)
    for (const mirrored of [false, true]) for (const rotation of [0, 30, 90, -127]) for (const referenceZoom of [0.4, 2]) {
      let camera = createViewerCamera(image, { width: 1000, height: 800 }, { mirrored })
      camera = reduceViewerCamera(camera, { type: "resize", viewport: { width: 840, height: 640 } })
      camera = reduceViewerCamera(camera, { type: "rotate", degrees: rotation })
      camera = reduceViewerCamera(camera, { type: "zoom", referenceZoom })
      camera = reduceViewerCamera(camera, { type: "pan", delta: { x: 43, y: -71 } })
      presentation.set(camera)
      const pending = scene.distancePlacementView("desktop")
      assert.equal(cancelled, 0, "reading must not cancel a frame or animation")
      scheduled()
      const bounds = scene.scope.view.bounds
      near(pending.bounds.x, bounds.x); near(pending.bounds.y, bounds.y)
      near(pending.bounds.width, bounds.width); near(pending.bounds.height, bounds.height)
      near(pending.rotation, scene.scope.view.rotation)
      const result = placeDistanceInView(pending, null)
      const paperCenter = bounds.center, half = Math.min(bounds.width, bounds.height) / 6
      const expected = [new scene.scope.Point(paperCenter.x, paperCenter.y - half).rotate(-scene.scope.view.rotation, paperCenter),
        new scene.scope.Point(paperCenter.x, paperCenter.y + half).rotate(-scene.scope.view.rotation, paperCenter)]
      nearPoint(result.source.start, expected[0]); nearPoint(result.source.end, expected[1])
      if (mirrored && rotation === 30) near(pending.rotation, -150)
      pending.bounds.x = 999999
      assert.notEqual(scene.distancePlacementView("desktop").bounds.x, 999999)
    }
    presentation.animate(() => { animationCalls++; return false })
    scene.distancePlacementView("desktop")
    assert.equal(animationCalls, 0)
    scheduled()
    assert.equal(animationCalls, 1, "the reader leaves the scheduled animation intact")
    scene.bindCamera(null)
    assert.equal(scene.distancePlacementView("desktop"), null, "an unbound scene cannot reuse its previous camera")
    scene.bindCamera(presentation)
    presentation.set(null)
    assert.equal(scene.distancePlacementView("desktop"), null)
    scene.remove()
    assert.equal(scene.distancePlacementView("desktop"), null)
  } finally { scene.remove(); presentation.dispose() }
})

test("mobile translation is the literal reference offset conjugated through the existing virtual raster", () => {
  for (const platform of ["ios", "android"]) for (const k of [0.2, 0.5, 1]) for (const rotation of [0, 37, -150]) {
    for (const bounds of [view.bounds, { x: 200, y: -100, width: 1600, height: 1200 }]) {
      const local = { ...view, bounds, rotation, platform, referenceScale: k }
      const result = placeDistanceInView(local, null)
      const imageCenter = { x: image.widthPx / 2, y: image.heightPx / 2 }
      const sceneCenter = { x: k * (bounds.x + bounds.width / 2 - imageCenter.x), y: k * (bounds.y + bounds.height / 2 - imageCenter.y) }
      const half = k * Math.min(bounds.width, bounds.height) / 6, radians = -rotation * Math.PI / 180
      const ref = (sign) => ({ x: sceneCenter.x - Math.sin(radians) * half * sign + sceneCenter.x,
        y: sceneCenter.y + Math.cos(radians) * half * sign - 95 })
      nearPoint(result.source.start, { x: ref(-1).x / k + imageCenter.x, y: ref(-1).y / k + imageCenter.y })
      nearPoint(result.source.end, { x: ref(1).x / k + imageCenter.x, y: ref(1).y / k + imageCenter.y })
      const desktop = placeDistanceInView({ ...local, platform: "desktop" }, null)
      near(center(result).x - center(desktop).x, bounds.x + bounds.width / 2 - imageCenter.x)
      near(center(result).y - center(desktop).y, -95 / k)
    }
  }
})

test("external candidates keep exact geometry and report integration required without recentering or clipping", () => {
  const original = { ...view, bounds: { x: -1600, y: -800, width: 1200, height: 800 } }
  const result = placeDistanceInView(original, null)
  assert.equal(result.status, "integration-required")
  nearPoint(center(result), { x: -1000, y: -400 })
  near(Math.hypot(result.source.end.x - result.source.start.x, result.source.end.y - result.source.start.y), 800 / 3)
  assert.deepEqual(result.geometry.start, imagePointToNormalized(result.source.start, image))
  assert.deepEqual(result.geometry.end, imagePointToNormalized(result.source.end, image))
  assert.deepEqual(original.bounds, { x: -1600, y: -800, width: 1200, height: 800 })
})

test("missing, invalid or degenerate view context does not fall back to image dimensions", () => {
  for (const invalid of [null, { ...view, referenceScale: 0 }, { ...view, rotation: NaN },
    { ...view, bounds: { ...view.bounds, width: 0 } }, { ...view, image: { ...image, heightPx: Infinity } }]) {
    assert.deepEqual(placeDistanceInView(invalid, null), { status: "unavailable" })
  }
})
