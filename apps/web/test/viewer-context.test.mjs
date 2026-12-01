import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"

registerHooks({ resolve(specifier, context, next) {
  if (specifier === "paper/dist/paper-core") return next(`${specifier}.js`, context)
  return next(specifier.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(specifier) ? `${specifier}.ts` : specifier, context)
} })
const { ViewerContextController, viewerPlatform, pickContextTarget } = await import("../src/features/cases/lib/viewer-context-controller.ts")
const { createViewerCamera, reduceViewerCamera, getViewerCameraProjection } = await import("../src/features/cases/lib/viewer-camera.ts")
function setup(target = {}, platform = "desktop") {
  let now = 0, serial = 0, key = "image-a"
  const timers = new Map(), pans = [], selected = [], deselected = [], toggles = [], settled = []
  const controller = new ViewerContextController({ key: () => key,
    resolve: () => ({ route: "camera", canPan: true, selected: false, chrome: true, ...target }),
    pan: delta => pans.push(delta), settle: () => settled.push(true), toggleChrome: () => toggles.push(now),
  }, { now: () => now, timeout: (callback, delay) => { timers.set(++serial, { callback, at: now + delay }); return serial }, clear: id => timers.delete(id) }, platform)
  const emit = (event, x = 0, y = 0, extra = {}) => controller.recognized({ event, center: { x, y }, maxPointers: 1, ...extra })
  return { controller, timers, pans, selected, deselected, toggles, settled, emit,
    key(value) { key = value }, advance(ms) { now += ms; for (const [id, timer] of timers) if (timer.at <= now) { timers.delete(id); timer.callback() } } }
}

test("panstart rebases after recognition, move applies only incremental screen deltas and panend adds no final jump", () => {
  const s = setup()
  s.controller.start({ x: 100, y: 100 })
  s.emit("panstart", 106, 101); assert.equal(s.pans.length, 0)
  s.emit("panmove", 116, 111); s.emit("panmove", 120, 110); s.emit("panend", 200, 200)
  assert.deepEqual(s.pans, [{ x: 10, y: 10 }, { x: 4, y: -1 }]); assert.equal(s.settled.length, 1)
  s.emit("tap"); s.advance(300); assert.equal(s.toggles.length, 0)
})

test("selection dispatches on the first tap immediately and never turns an unselected body drag into clinical editing", () => {
  const selected = []
  const s = setup({ select: () => selected.push(true), chrome: false })
  assert.equal(s.controller.start({ x: 0, y: 0 }), true)
  s.emit("tap"); assert.equal(selected.length, 1); assert.equal(s.timers.size, 0)
  s.controller.start({ x: 0, y: 0 }); s.emit("panstart", 6); s.emit("panmove", 16); s.emit("panend", 20)
  assert.equal(selected.length, 1); assert.deepEqual(s.pans, [{ x: 10, y: 0 }])
})

test("tool ownership and blocked/Android pan never apply a camera delta, while background tap can deselect", () => {
  for (const route of ["tool", "blocked", "camera"]) {
    const deselected = [], s = setup({ route, canPan: false, selected: true, deselect: () => deselected.push(true) }, "android")
    s.controller.start({ x: 0, y: 0 }); s.emit("tap")
    assert.equal(deselected.length, route === "camera" ? 1 : 0)
    s.controller.start({ x: 0, y: 0 }); s.emit("panstart", 6); s.emit("panmove", 16)
    assert.equal(s.pans.length, 0); assert.equal(s.toggles.length, 0)
  }
})

test("desktop chrome alone waits 300 ms and doubletap cancels its timer without delaying selection", () => {
  const s = setup()
  s.controller.start({ x: 0, y: 0 }); s.emit("tap"); s.advance(299)
  assert.equal(s.toggles.length, 0)
  s.emit("doubletap"); s.advance(1); assert.equal(s.toggles.length, 0)
  s.controller.start({ x: 0, y: 0 }); s.emit("tap"); s.advance(300)
  assert.equal(s.toggles.length, 1)
  for (const platform of ["ios", "android"]) {
    const mobile = setup({}, platform)
    mobile.controller.start({ x: 0, y: 0 }); mobile.emit("tap"); mobile.advance(300)
    assert.equal(mobile.toggles.length, 0); assert.equal(mobile.timers.size, 0)
  }
})

test("fallback obeys >5 threshold and <250 ms/<9 tap gates, without panning back on release", () => {
  const selected = [], s = setup({ select: () => selected.push(true) })
  s.controller.start({ x: 0, y: 0 }, true); s.controller.rawMove({ x: 5, y: 0 })
  assert.equal(s.pans.length, 0); s.controller.rawEnd({ x: 5, y: 0 }); assert.equal(selected.length, 1)
  s.controller.start({ x: 0, y: 0 }, true); s.controller.rawMove({ x: 6, y: 0 }); s.controller.rawMove({ x: 16, y: 1 })
  s.controller.rawEnd({ x: 0, y: 0 }); assert.deepEqual(s.pans, [{ x: 10, y: 1 }]); assert.equal(selected.length, 1)
  s.controller.start({ x: 0, y: 0 }, true); s.advance(250); s.controller.rawEnd({ x: 0, y: 0 })
  assert.equal(selected.length, 1)
})

test("multiple pointers, lifecycle cancellation, stale contexts and disposal invalidate pending chrome and movement", () => {
  const s = setup()
  s.controller.start({ x: 0, y: 0 }); s.emit("tap")
  const late = [...s.timers.values()][0].callback
  s.controller.input({ maxPointers: 2, phase: "move" }); late(); assert.equal(s.toggles.length, 0)
  s.controller.start({ x: 0, y: 0 }); s.emit("panstart", 6)
  s.key("image-b"); s.emit("panmove", 16); assert.equal(s.pans.length, 0)
  s.controller.start({ x: 0, y: 0 }); s.emit("tap"); s.controller.dispose(); s.advance(1000)
  assert.equal(s.toggles.length, 0); assert.equal(s.controller.start({ x: 0, y: 0 }), false)
})

test("the same screen pan delta follows the pointer through the shared inverse under rotation and reflection", () => {
  for (const degrees of [-137, 0, 90]) for (const mirrored of [false, true]) {
    let camera = createViewerCamera({ widthPx: 1000, heightPx: 500 }, { width: 600, height: 400 }, { mirrored })
    camera = reduceViewerCamera(camera, { type: "rotate", degrees })
    const before = getViewerCameraProjection(camera).pan, s = setup()
    s.controller.start({ x: 0, y: 0 }); s.emit("panstart", 6); s.emit("panmove", 26, 10)
    camera = reduceViewerCamera(camera, { type: "pan", delta: s.pans[0] })
    const after = getViewerCameraProjection(camera).pan
    assert.ok(Math.abs(after.x - before.x - 20) < 1e-9); assert.ok(Math.abs(after.y - before.y - 10) < 1e-9)
  }
})

test("platform detection centralizes Android and iOS/iPadOS without replacing Hammer input detection", () => {
  assert.equal(viewerPlatform({ userAgent: "Mozilla Android", platform: "Linux", maxTouchPoints: 5 }), "android")
  assert.equal(viewerPlatform({ userAgent: "Mozilla iPhone", platform: "iPhone", maxTouchPoints: 5 }), "ios")
  assert.equal(viewerPlatform({ userAgent: "Mozilla Mac", platform: "MacIntel", maxTouchPoints: 5 }), "ios")
  assert.equal(viewerPlatform({ userAgent: "Mozilla Windows", platform: "Win32", maxTouchPoints: 10 }), "desktop")
})

test("context picking uses 5/15 CSS pixels independently of zoom and excludes hidden geometry", () => {
  for (const scale of [0.1, 1, 4]) {
    const shape = { id: "line", kind: "line", start: { x: 100, y: 100 }, end: { x: 500, y: 100 } }
    const at = { x: 300, y: 100 + 10 / scale }
    assert.equal(pickContextTarget(at, [shape], scale, 5, null), null)
    assert.equal(pickContextTarget(at, [shape], scale, 15, null)?.id, "line")
    assert.equal(pickContextTarget(at, [{ ...shape, visible: false }], scale, 15, null), null)
  }
})

test("Paper navigation resolves a rendered label child to its saved parent and ignores a hidden layer", async () => {
  const { PaperMarkerScene } = await import("../src/features/cases/lib/paper-marker-scene.ts")
  const scene = new PaperMarkerScene({ width: 600, height: 400 })
  try {
    scene.update({ view: { widthPx: 1000, heightPx: 500, width: 600, height: 400, scale: 1, pan: { x: 0, y: 0 }, mirrored: false },
      marker: null, editable: false, activePart: null, color: "cyan", circleColor: "yellow", circleStrokeWidth: 1.25,
      distances: { layout: { lines: [{ id: "saved-label", start: { x: 200, y: 250 }, end: { x: 800, y: 250 }, value: "123 mm",
        reference: false, selected: true, drawLine: true, circle: null, label: { point: { x: 500, y: 180 }, angle: 0 } }], intersections: [] },
        style: { measurement: "cyan", interest: "yellow", anatomy: "green", comparison: "orange", circleStrokeWidth: 1.25, fontFamily: "sans-serif" } } })
    const group = scene.scope.project.getItem({ name: "distance:saved-label" }), label = group.children.find(item => item.className === "PointText")
    const center = label.bounds.center
    assert.deepEqual(scene.navigationTarget({ x: center.x, y: center.y }, 5), { family: "distance", id: "saved-label" })
    group.visible = false
    assert.equal(scene.navigationTarget({ x: center.x, y: center.y }, 5), null)
  } finally { scene.remove() }
})
