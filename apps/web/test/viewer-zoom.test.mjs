import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"

registerHooks({ resolve(specifier, context, next) {
  return next(specifier.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(specifier) ? `${specifier}.ts` : specifier, context)
} })
const { ViewerZoomController, canViewerZoomButton } = await import("../src/features/cases/lib/viewer-zoom-controller.ts")
const { ViewerCameraPresentation } = await import("../src/features/cases/lib/viewer-camera-presentation.ts")
const { createViewerCamera, reduceViewerCamera, getViewerCameraProjection } = await import("../src/features/cases/lib/viewer-camera.ts")
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`)

function setup(referenceZoom = 0.952) {
  let now = 0, serial = 0, camera = createViewerCamera({ widthPx: 2000, heightPx: 1000 }, { width: 1000, height: 800 })
  camera = reduceViewerCamera(camera, { type: "zoom", referenceZoom })
  const tasks = new Map(), frames = new Map(), applied = [], commits = [], received = [], interrupted = []
  const presentation = new ViewerCameraPresentation(callback => { frames.set(++serial, callback); return serial }, id => frames.delete(id))
  presentation.set(camera)
  function frame() { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback()) }
  frame(); presentation.subscribe(value => received.push(value))
  const controller = new ViewerZoomController({
    getCamera: () => camera,
    zoom: value => { camera = reduceViewerCamera(camera, { type: "zoom", referenceZoom: value }); presentation.set(camera); applied.push(value) },
    animate: callback => presentation.animate(callback), settle: () => presentation.settle(),
    consolidate: () => commits.push({ now, camera }), interrupt: () => interrupted.push(now),
  }, { now: () => now, timeout: (callback, delay) => { const id = ++serial; tasks.set(id, { at: now + delay, callback }); return id }, clear: id => tasks.delete(id) })
  function advance(milliseconds) {
    const until = now + milliseconds
    for (;;) {
      const pending = [...tasks].filter(([, value]) => value.at <= until).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0]
      if (!pending) break
      now = pending[1].at; tasks.delete(pending[0]); pending[1].callback()
    }
    now = until
  }
  return { controller, tasks, frames, presentation, applied, commits, received, interrupted, advance, frame,
    get camera() { return camera }, change(command) { camera = reduceViewerCamera(camera, command); presentation.set(camera) } }
}

test("wheel consumes the latest delta at 25 ms, rounds reference zoom to three decimals and uses the shared single frame", () => {
  const s = setup()
  assert.equal(s.controller.wheel(-100), true)
  s.advance(10); s.controller.wheel(-200)
  s.advance(14); assert.equal(s.frames.size, 0)
  s.advance(1); assert.equal(s.frames.size, 1)
  s.frame(); assert.deepEqual(s.applied, [0.967])
  assert.equal(s.frames.size, 1); assert.equal(s.received.length, 2)
  s.frame(); assert.deepEqual(s.applied, [0.967, 0.982])
  near(s.camera.scale, 0.491)
  assert.deepEqual(s.camera.center, { x: 1000, y: 500 })
  s.controller.dispose()
})

test("wheel maxWait processes a continuous stream at its 25 ms deadline without summing discarded raw deltas", () => {
  const s = setup()
  for (const delta of [-100, -200, -300]) { s.controller.wheel(delta); s.advance(10) }
  s.frame(); assert.deepEqual(s.applied, [0.975])
  s.controller.wheel(-400); s.advance(10); s.controller.wheel(-500); s.advance(10)
  s.controller.wheel(-600); s.frame()
  assert.deepEqual(s.applied, [0.975, 1.045])
  s.controller.dispose()
})

test("100 ms stops the wheel animation and a separate 500 ms consolidates the last pose", () => {
  const s = setup()
  s.controller.wheel(-1000); s.advance(25); s.frame()
  s.advance(99); assert.equal(s.commits.length, 0); assert.equal(s.frames.size, 1)
  s.advance(1); assert.equal(s.frames.size, 0)
  const pose = s.camera
  s.frame(); assert.equal(s.camera, pose)
  s.advance(499); assert.equal(s.commits.length, 0)
  s.advance(1); assert.deepEqual(s.commits, [{ now: 625, camera: pose }])
  s.controller.dispose()
})

test("a buffered wheel group survives the previous idle deadline and restarts with factor one", () => {
  for (const gap of [75, 85]) {
    const s = setup()
    s.controller.wheel(-100); s.advance(25); s.frame()
    s.advance(gap); s.controller.wheel(-200); s.advance(25); s.frame()
    assert.deepEqual(s.applied, [0.96, 0.975])
    s.advance(599); assert.equal(s.commits.length, 0)
    s.advance(1); assert.equal(s.commits.length, 1)
    s.controller.dispose()
  }
})

test("wheel accumulation clamps its factor, preserves one-frame overshoot and reverses without cursor compensation", () => {
  const s = setup(33.32)
  s.change({ type: "rotate", degrees: 90 }); s.change({ type: "mirror", mirrored: true })
  s.change({ type: "pan", delta: { x: 40, y: -20 } }); s.frame()
  const center = s.camera.center
  s.controller.wheel(-1e9); s.advance(25); s.frame()
  near(s.applied.at(-1), 39.984)
  s.frame(); assert.equal(s.applied.length, 1)
  s.controller.wheel(1e9); s.advance(25); s.frame()
  near(s.applied.at(-1), 31.987)
  assert.deepEqual(s.camera.center, center)
  assert.equal(s.camera.rotation, 90); assert.equal(s.camera.mirrored, true)
  s.controller.dispose()
})

test("button hold uses round2 reference factors each frame, ignores repeated starts and stops on release", () => {
  const s = setup()
  s.controller.hold(1, "button"); s.controller.hold(1, "button")
  assert.equal(s.interrupted.length, 1); assert.equal(s.frames.size, 1)
  s.frame(); s.frame(); s.frame()
  assert.deepEqual(s.applied, [0.97, 0.99, 1.01])
  const late = [...s.frames.values()][0]
  s.controller.release("button"); late()
  assert.equal(s.applied.length, 3); assert.equal(s.frames.size, 0); assert.equal(s.commits.length, 1)
  s.controller.dispose()
})

test("buttons reject the next out-of-limit value while keyboard admits its reference overshoot", () => {
  const s = setup(33.32)
  assert.equal(s.controller.canButton(1), false)
  assert.equal(s.controller.hold(1, "button"), false)
  s.controller.hold(1, "keyboard"); s.frame()
  near(s.applied.at(-1), 33.99)
  s.frame(); assert.equal(s.frames.size, 1)
  s.controller.release("keyboard")
  s.controller.doubleTap(); near(s.applied.at(-1), 33.33)
  s.controller.dispose()
  const lower = setup(0.27)
  assert.equal(lower.controller.canButton(-1), false)
  lower.controller.hold(-1, "keyboard"); lower.frame()
  near(lower.applied.at(-1), 0.26)
  lower.controller.release("keyboard"); lower.controller.dispose()
  const equality = setup(32.04)
  equality.controller.hold(1, "button"); equality.frame()
  near(equality.applied.at(-1), 32.68)
  assert.equal(equality.controller.canButton(1), false)
  equality.frame(); near(equality.applied.at(-1), 33.33)
  equality.frame(); assert.equal(equality.frames.size, 1)
  equality.controller.dispose()
})

test("an accessible click applies one reference button step, and doubletap multiplies by 1.2 with clamp", () => {
  const s = setup()
  s.controller.click(1); assert.deepEqual(s.applied, [0.97])
  assert.equal(s.frames.size, 0); assert.equal(s.commits.length, 1)
  s.controller.doubleTap(); near(s.applied.at(-1), 1.164)
  assert.equal(s.commits.length, 2); assert.equal(s.frames.size, 0)
  s.controller.dispose()
})

test("a new wheel burst invalidates the previous delayed consolidation", () => {
  const s = setup()
  s.controller.wheel(-100); s.advance(25); s.frame(); s.advance(100)
  const old = [...s.tasks.values()][0].callback
  s.advance(475); s.controller.wheel(100)
  old(); assert.equal(s.commits.length, 0)
  s.advance(25); s.frame(); s.advance(599); assert.equal(s.commits.length, 0)
  s.advance(1); assert.equal(s.commits.length, 1)
  s.controller.dispose()
})

test("lifecycle cancellation/disposal invalidates extracted timer and frame callbacks and leaves no pending work", () => {
  const s = setup()
  s.controller.wheel(-500)
  const pending = [...s.tasks.values()][0].callback
  s.controller.cancel(); pending(); s.advance(1000)
  assert.equal(s.applied.length, 0); assert.equal(s.commits.length, 0); assert.equal(s.tasks.size, 0)
  s.controller.hold(1, "keyboard")
  const lateFrame = [...s.frames.values()][0]
  s.controller.dispose(); lateFrame()
  assert.equal(s.frames.size, 0); assert.equal(s.applied.length, 0)
  assert.equal(s.controller.wheel(-100), false); assert.equal(s.controller.hold(1, "keyboard"), false)
  s.controller.doubleTap(); assert.equal(s.tasks.size, 0)
})

test("source changes are exclusive and releasing another source cannot stop the current hold", () => {
  const s = setup()
  s.controller.wheel(-100); s.advance(25); s.frame()
  s.controller.hold(-1, "button"); s.controller.release("keyboard"); s.frame()
  assert.deepEqual(s.applied, [0.96, 0.94])
  s.advance(1000); assert.equal(s.commits.length, 0)
  s.controller.release("button"); assert.equal(s.commits.length, 1)
  s.controller.dispose()
})

test("suspended input and nonfinite/zero deltas do nothing; rounding cannot create a noninvertible camera", () => {
  const s = setup(1e-6)
  s.controller.wheel(-1); s.advance(25); s.frame()
  assert.equal(s.applied.length, 0); assert.ok(s.camera.scale > 0); assert.equal(s.frames.size, 0)
  s.change({ type: "resize", viewport: { width: 0, height: 0 } }); s.frame()
  assert.equal(s.controller.hold(1, "keyboard"), false)
  for (const delta of [0, NaN, Infinity, -Infinity]) assert.equal(s.controller.wheel(delta), false)
  assert.equal(canViewerZoomButton(null, 1), false)
  s.controller.dispose()
})

test("the shared presentation applies animated zoom once per frame alongside pending state, and old owners cannot stop a replacement", () => {
  const s = setup()
  let first = 0, second = 0
  const stopFirst = s.presentation.animate(() => { first++; return true })
  const stopSecond = s.presentation.animate(() => { second++; return true })
  stopFirst(); s.change({ type: "pan", delta: { x: 10, y: 0 } })
  assert.equal(s.frames.size, 1)
  s.frame(); assert.equal(first, 0); assert.equal(second, 1); assert.equal(s.received.length, 2)
  stopSecond(); s.presentation.settle(); assert.equal(s.frames.size, 0)
  s.presentation.dispose(); s.controller.dispose()
})

test("a resize preserves pose and updates the limits consulted by the next zoom operation", () => {
  const s = setup(50)
  s.change({ type: "resize", viewport: { width: 100, height: 100 } }); s.frame()
  const before = s.camera
  near(getViewerCameraProjection(before).referenceLimits.max, 200)
  s.controller.click(1)
  near(s.applied.at(-1), 51)
  assert.deepEqual(s.camera.center, before.center)
  assert.equal(s.camera.referenceScale, before.referenceScale)
  s.controller.dispose()
})
