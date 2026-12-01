import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createHash } from "node:crypto"
import { registerHooks } from "node:module"
import { spawnSync } from "node:child_process"
import test, { after, afterEach } from "node:test"
import { JSDOM } from "jsdom"

registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(specifier)) return nextResolve(`${specifier}.ts`, context)
  return nextResolve(specifier, context)
} })

const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true })
Object.defineProperties(globalThis, { window: { configurable: true, value: dom.window }, document: { configurable: true, value: dom.window.document },
  navigator: { configurable: true, value: dom.window.navigator } })
Object.defineProperty(dom.window.CSSStyleDeclaration.prototype, "touchAction", { configurable: true,
  get() { return this.getPropertyValue("touch-action") }, set(value) { this.setProperty("touch-action", value) } })
dom.window.PointerEvent = class extends dom.window.MouseEvent {
  constructor(type, init = {}) { super(type, init); Object.defineProperties(this, {
    pointerId: { value: init.pointerId ?? 1 }, pointerType: { value: init.pointerType ?? "touch" },
    isPrimary: { value: init.isPrimary ?? true }, sourceCapabilities: { value: init.sourceCapabilities ?? null },
  }) }
}
const { default: Hammer } = await import("hammerjs")
const { ViewerGestureManager, createViewerHammer } = await import("../src/features/cases/lib/viewer-gesture-manager.ts")
const { connectViewerGestures } = await import("../src/features/cases/hooks/use-viewer-navigation.ts")
const { createViewerCamera } = await import("../src/features/cases/lib/viewer-camera.ts")
const { reduceViewerCamera, getViewerCameraProjection, transformViewerPoint } = await import("../src/features/cases/lib/viewer-camera.ts")
const { ViewerMultitouchController } = await import("../src/features/cases/lib/viewer-multitouch-controller.ts")
const camera = createViewerCamera({ widthPx: 1000, heightPx: 500 }, { width: 600, height: 400 })
const owners = new Set()
afterEach(() => { for (const owner of owners) owner.destroy(); owners.clear(); dom.window.document.body.replaceChildren() })
after(() => dom.window.close())
function surface() {
  const element = document.createElement("div")
  element.getBoundingClientRect = () => ({ left: 50.25, top: 70.5, width: 600, height: 400 })
  document.body.append(element)
  return element
}
function setup(extra = {}) {
  const element = surface(), input = [], recognized = [], interruptions = []
  const runtime = new ViewerGestureManager(element, { getCamera: () => camera, interrupt: () => interruptions.push(true),
    onInput: event => input.push(event), onRecognized: event => recognized.push(event), ...extra })
  owners.add(runtime); runtime.attach(Hammer)
  return { element, input, recognized, interruptions, runtime }
}
function pointer(target, type, values = {}) {
  const event = new dom.window.PointerEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: 100, clientY: 120, ...values })
  target.dispatchEvent(event)
  return event
}

test("the pinned distribution matches the official 2.0.8 artifact, independently of its internal 2.0.7 banner", () => {
  const source = readFileSync(new URL(import.meta.resolve("hammerjs")))
  assert.equal(createHash("sha256").update(source).digest("hex"), "18c777ac5c4c0cd9cce49404a6228b2e5f244ab0ee1b97a0a9c864ef9f33e7d8")
  assert.equal(String(Hammer.VERSION), "2.0.7")
})

test("the real Manager has exactly the seven recognizers, defaults, insertion order and reciprocal relations from R02/R03/H07–H12", () => {
  const manager = createViewerHammer(Hammer, surface())
  try {
    assert.deepEqual(manager.recognizers.map(item => item.options.event), ["swipeleft", "swiperight", "pan", "rotate", "pinch", "doubletap", "tap"])
    const get = name => manager.get(name), pan = get("pan"), rotate = get("rotate"), pinch = get("pinch")
    assert.equal(manager.get("press"), null)
    assert.deepEqual([pan.options.threshold, pan.options.pointers, pan.options.direction], [5, 0, Hammer.DIRECTION_ALL])
    for (const item of [rotate, pinch]) assert.deepEqual([item.options.threshold, item.options.pointers, item.options.enable], [0, 2, true])
    for (const [name, direction] of [["swipeleft", 2], ["swiperight", 4]]) {
      const swipe = get(name)
      assert.deepEqual([swipe.options.pointers, swipe.options.direction, swipe.options.threshold, swipe.options.velocity], [3, direction, 10, 0.3])
      for (const item of [pan, rotate, pinch]) { assert.ok(item.requireFail.includes(swipe)); assert.ok(swipe.requireFail.includes(item)) }
    }
    for (const item of [pan, get("swipeleft"), get("swiperight")]) {
      assert.ok(rotate.canRecognizeWith(item)); assert.ok(item.canRecognizeWith(rotate))
      assert.ok(pinch.canRecognizeWith(item)); assert.ok(item.canRecognizeWith(pinch))
    }
    assert.ok(rotate.canRecognizeWith(pinch)); assert.ok(pinch.canRecognizeWith(rotate))
    for (const [name, taps] of [["doubletap", 2], ["tap", 1]]) {
      const item = get(name)
      assert.deepEqual([item.options.pointers, item.options.taps, item.options.time, item.options.interval, item.options.threshold, item.options.posThreshold], [1, taps, 250, 300, 9, 10])
      assert.equal(item.requireFail.length, 0)
    }
    assert.equal(get("tap").canRecognizeWith(get("doubletap")), false)
    assert.equal(manager.touchAction.actions, "none")
  } finally { manager.destroy() }
})

test("native input creates one normalized session with local rounded navigation center and correct terminal pointer counts", () => {
  const { element, runtime, input } = setup()
  const start = pointer(element, "pointerdown", { clientX: 100.25, clientY: 120.75 })
  assert.equal(runtime.allowsRaw(start), true)
  assert.equal(input[0].phase, "start"); assert.equal(input[0].isFirst, true)
  assert.deepEqual(input[0].center, { x: 49.75, y: 50.5 })
  assert.equal(input[0].initialCamera, camera)
  pointer(element, "pointermove", { clientX: 110.125, clientY: 130.25 })
  pointer(element, "pointerup", { clientX: 110.125, clientY: 130.25 })
  assert.equal(new Set(input.map(event => event.sessionId)).size, 1)
  assert.deepEqual([input.at(-1).phase, input.at(-1).pointers, input.at(-1).activePointers, input.at(-1).changedPointers, input.at(-1).isFinal], ["end", 1, 0, 1, true])
  assert.ok(Object.isFrozen(input[0])); assert.ok(Object.isFrozen(input[0].center))
})

test("recognition preserves >5 pan threshold and raw subpixels without applying a second camera operation", () => {
  const { element, runtime, recognized } = setup()
  const before = JSON.stringify(camera)
  pointer(element, "pointerdown")
  const move = pointer(element, "pointermove", { clientX: 105 })
  assert.equal(recognized.some(event => event.event === "panstart"), false)
  pointer(element, "pointermove", { clientX: 106.125 })
  assert.equal(recognized.filter(event => event.event === "panstart").length, 1)
  assert.equal(move.clientX, 105); assert.equal(runtime.allowsRaw(move), true)
  pointer(element, "pointerup", { clientX: 107.125 })
  assert.equal(recognized.at(-1).event, "panend")
  assert.equal(JSON.stringify(camera), before)
})

test("real two-pointer recognition emits simultaneous pan/rotate/pinch within one session without changing the camera", () => {
  const { element, input, recognized } = setup()
  pointer(element, "pointerdown", { pointerId: 1, clientX: 100, clientY: 100 })
  pointer(element, "pointerdown", { pointerId: 2, clientX: 200, clientY: 100 })
  pointer(element, "pointermove", { pointerId: 2, clientX: 240, clientY: 150 })
  pointer(element, "pointerup", { pointerId: 2, clientX: 240, clientY: 150 })
  pointer(element, "pointerup", { pointerId: 1, clientX: 100, clientY: 100 })
  for (const name of ["panstart", "rotatestart", "pinchstart"]) assert.ok(recognized.some(item => item.event === name), name)
  const pinch = recognized.find(item => item.event === "pinchstart")
  assert.ok(Math.abs(pinch.scale - Math.hypot(140, 50) / 100) < 1e-12)
  assert.ok(pinch.rotation !== 0)
  assert.equal(new Set(input.map(item => item.sessionId)).size, 1)
  assert.equal(input.at(-1).isFinal, true)
  assert.ok(input.every(item => item.initialCamera === camera))
})

test("first tap is immediate and the second may emit doubletap before Tap, without preset failure/delay", () => {
  const { element, recognized } = setup()
  pointer(element, "pointerdown"); pointer(element, "pointerup")
  assert.deepEqual(recognized.map(event => event.event), ["tap"])
  pointer(element, "pointerdown"); pointer(element, "pointerup")
  assert.deepEqual(recognized.map(event => event.event), ["tap", "doubletap"])
})

test("one/two/three/one transitions reserve the precise editor until all pointers lift and coordinate native three-touch blocks", () => {
  const { element, runtime, input, interruptions } = setup()
  pointer(element, "pointerdown", { pointerId: 1 })
  const second = pointer(element, "pointerdown", { pointerId: 2, clientX: 150 })
  assert.equal(runtime.allowsRaw(second), false); assert.equal(interruptions.length, 1)
  pointer(element, "pointerdown", { pointerId: 3, clientX: 200 })
  for (const name of ["pan", "rotate", "pinch"]) assert.equal(runtime.manager.get(name).options.enable, false)
  const thirdEnd = pointer(element, "pointerup", { pointerId: 3 })
  assert.equal(runtime.allowsRaw(thirdEnd), false)
  assert.deepEqual([input.at(-1).pointers, input.at(-1).activePointers, input.at(-1).isFinal], [3, 2, false])
  pointer(element, "pointerup", { pointerId: 2 })
  const remaining = pointer(element, "pointermove", { pointerId: 1, clientX: 115 })
  assert.equal(runtime.allowsRaw(remaining), false)
  assert.equal(runtime.allowsRaw(pointer(element, "pointerup", { pointerId: 1 })), false)
  const next = pointer(element, "pointerdown", { pointerId: 4 })
  assert.equal(runtime.allowsRaw(next), true)
  for (const name of ["pan", "rotate", "pinch"]) assert.equal(runtime.manager.get(name).options.enable, true)
})

test("window movement/end remains in the same gesture and UI controls/outside starts cannot become viewer input", () => {
  const { element, input, runtime } = setup()
  const button = document.createElement("button"); element.append(button)
  assert.equal(runtime.allowsRaw(pointer(button, "pointerdown")), false)
  pointer(button, "pointerup")
  assert.equal(input.length, 0)
  pointer(element, "pointerdown")
  assert.equal(runtime.allowsRaw(pointer(window, "pointermove", { clientX: 200 })), true)
  pointer(window, "pointerup", { clientX: 200 })
  assert.equal(input.at(-1).isFinal, true)
})

test("exactly-three native blocks match the reference; 4+ restores recognizer configuration but the planned adapter blocks actions", () => {
  const { element, runtime, recognized } = setup()
  for (const pointerId of [1, 2, 3]) pointer(element, "pointerdown", { pointerId })
  for (const name of ["pan", "rotate", "pinch"]) assert.equal(runtime.manager.get(name).options.enable, false)
  recognized.length = 0
  assert.equal(runtime.allowsRaw(pointer(element, "pointerdown", { pointerId: 4 })), false)
  for (const name of ["pan", "rotate", "pinch"]) assert.equal(runtime.manager.get(name).options.enable, true)
  pointer(element, "pointermove", { pointerId: 4, clientX: 300 })
  assert.equal(recognized.length, 0)
  pointer(element, "pointerup", { pointerId: 4 })
  for (const name of ["pan", "rotate", "pinch"]) assert.equal(runtime.manager.get(name).options.enable, true)
})

test("cancel/blur clears recognizer timers and old input state; a new pointer can start a fresh session", async () => {
  const { element, runtime, input, recognized } = setup()
  pointer(element, "pointerdown")
  const old = runtime.manager
  window.dispatchEvent(new dom.window.Event("blur"))
  assert.equal(old.element, null); assert.notEqual(runtime.manager, old)
  assert.deepEqual([input.at(-1).phase, input.at(-1).activePointers, input.at(-1).isFinal], ["cancel", 0, true])
  await new Promise(resolve => setTimeout(resolve, 320))
  assert.equal(recognized.length, 0)
  assert.equal(runtime.allowsRaw(pointer(element, "pointerdown", { pointerId: 2 })), true)
  pointer(element, "pointerup", { pointerId: 2 })
  assert.equal(input.at(-1).isFinal, true)
  pointer(element, "pointerdown", { pointerId: 3 })
  pointer(element, "pointercancel", { pointerId: 3 })
  assert.equal(runtime.getSnapshot(), null)
})

test("cancelling one pointer keeps the other pointers reserved until all lift", () => {
  const { element, runtime } = setup()
  pointer(element, "pointerdown", { pointerId: 1 })
  pointer(element, "pointerdown", { pointerId: 2 })
  pointer(element, "pointercancel", { pointerId: 2 })
  assert.equal(runtime.allowsRaw(pointer(element, "pointerdown", { pointerId: 3 })), false)
  pointer(element, "pointerup", { pointerId: 3 })
  assert.equal(runtime.allowsRaw(pointer(element, "pointermove", { pointerId: 1 })), false)
  pointer(element, "pointerup", { pointerId: 1 })
  assert.equal(runtime.allowsRaw(pointer(element, "pointerdown", { pointerId: 4 })), true)
})

test("the real TouchMouseInput suppresses nearby synthetic mouse for H05 and accepts distant mouse", () => {
  const fallback = new JSDOM("<!doctype html><div id='surface'></div>", { runScripts: "outside-only", pretendToBeVisual: true })
  delete fallback.window.PointerEvent
  fallback.window.eval(readFileSync(new URL(import.meta.resolve("hammerjs")), "utf8"))
  const element = fallback.window.document.getElementById("surface"), input = []
  const runtime = new ViewerGestureManager(element, { getCamera: () => camera, interrupt() {}, onInput: value => input.push(value) })
  try {
    runtime.attach(fallback.window.Hammer)
    assert.equal(runtime.manager.input.constructor, fallback.window.Hammer.TouchMouseInput)
    const touch = { identifier: 1, target: element, clientX: 100, clientY: 100 }
    for (const type of ["touchstart", "touchend"]) {
      const event = new fallback.window.Event(type, { bubbles: true, cancelable: true })
      Object.defineProperties(event, { touches: { value: type === "touchstart" ? [touch] : [] },
        targetTouches: { value: type === "touchstart" ? [touch] : [] }, changedTouches: { value: [touch] } })
      element.dispatchEvent(event)
    }
    assert.equal(input.length, 2)
    for (const type of ["mousedown", "mouseup"]) element.dispatchEvent(new fallback.window.MouseEvent(type,
      { bubbles: true, cancelable: true, button: 0, clientX: 125, clientY: 125 }))
    assert.equal(input.length, 2)
    for (const type of ["mousedown", "mouseup"]) element.dispatchEvent(new fallback.window.MouseEvent(type,
      { bubbles: true, cancelable: true, button: 0, clientX: 126, clientY: 126 }))
    assert.equal(input.length, 4)
    assert.equal(input.at(-1).pointerType, "mouse")
  } finally { runtime.destroy(); fallback.window.close() }
})

test("destroy resets timers, removes surface/window listeners, restores owned touch-action and cannot attach late", async () => {
  const element = surface(), recognized = []
  element.style.setProperty("touch-action", "pan-y", "important")
  element.style.userSelect = "text"
  const runtime = new ViewerGestureManager(element, { getCamera: () => camera, interrupt() {}, onRecognized: event => recognized.push(event) })
  runtime.attach(Hammer)
  assert.equal(element.style.touchAction, "none")
  pointer(element, "pointerdown")
  runtime.destroy()
  assert.equal(element.style.getPropertyValue("touch-action"), "pan-y")
  assert.equal(element.style.getPropertyPriority("touch-action"), "important")
  assert.equal(element.style.userSelect, "text")
  assert.equal(runtime.attach(Hammer), false)
  assert.equal(runtime.allowsRaw(pointer(element, "pointerdown", { pointerId: 2 })), false)
  await new Promise(resolve => setTimeout(resolve, 320))
  assert.equal(recognized.length, 0)
})

test("cleanup does not overwrite a touch-action changed by another owner", () => {
  const { element, runtime } = setup()
  element.style.touchAction = "pan-x"
  runtime.destroy()
  assert.equal(element.style.touchAction, "pan-x")
})

test("cleanup preserves touch-action when another owner changes only its CSS priority", () => {
  const element = surface()
  element.style.setProperty("touch-action", "pan-y")
  const runtime = new ViewerGestureManager(element, { getCamera: () => camera, interrupt() {} })
  owners.add(runtime); runtime.attach(Hammer)
  element.style.setProperty("touch-action", "none", "important")
  runtime.destroy()
  assert.equal(element.style.getPropertyValue("touch-action"), "none")
  assert.equal(element.style.getPropertyPriority("touch-action"), "important")
})

test("cleanup restores the original touch-action after three-touch recognition changes its computed value", () => {
  const element = surface()
  element.style.setProperty("touch-action", "pan-x", "important")
  const runtime = new ViewerGestureManager(element, { getCamera: () => camera, interrupt() {} })
  owners.add(runtime); runtime.attach(Hammer)
  for (const pointerId of [1, 2, 3]) pointer(element, "pointerdown", { pointerId })
  assert.equal(element.style.touchAction, "pan-y")
  runtime.destroy()
  assert.equal(element.style.getPropertyValue("touch-action"), "pan-x")
  assert.equal(element.style.getPropertyPriority("touch-action"), "important")
})

test("an external touch-action change remains the restoration target after a recognizer update", () => {
  const { element, runtime } = setup()
  element.style.setProperty("touch-action", "pan-x", "important")
  for (const pointerId of [1, 2, 3]) pointer(element, "pointerdown", { pointerId })
  assert.equal(element.style.touchAction, "pan-y")
  runtime.destroy()
  assert.equal(element.style.getPropertyValue("touch-action"), "pan-x")
  assert.equal(element.style.getPropertyPriority("touch-action"), "important")
})

test("involuntary capture loss ends the session once and stale pointer movement cannot restart it", () => {
  const { element, runtime, input, interruptions } = setup()
  pointer(element, "pointerdown")
  pointer(element, "pointermove", { clientX: 120 })
  pointer(element, "lostpointercapture")
  assert.equal(input.at(-1).phase, "cancel")
  assert.equal(interruptions.length, 1)
  assert.equal(runtime.allowsRaw(pointer(element, "pointermove", { clientX: 140 })), false)
  assert.equal(runtime.allowsRaw(pointer(element, "pointerup", { clientX: 140 })), false)
  assert.equal(runtime.allowsRaw(pointer(element, "pointerdown", { pointerId: 2 })), true)
  assert.equal(input.at(-1).isFirst, true)
})

test("an explicit capture release during a camera transfer ignores only its own loss notification", () => {
  const { element, runtime, interruptions } = setup()
  element.hasPointerCapture = () => true
  element.releasePointerCapture = () => {}
  pointer(element, "pointerdown", { pointerId: 1 })
  const manager = runtime.manager
  runtime.releaseCapture(1)
  pointer(element, "lostpointercapture", { pointerId: 1 })
  assert.equal(runtime.manager, manager); assert.equal(interruptions.length, 0)
  pointer(element, "lostpointercapture", { pointerId: 1 })
  assert.notEqual(runtime.manager, manager); assert.equal(interruptions.length, 1)
})

test("releasing clinical capture during multi-touch transfer preserves the Manager and all-up reservation", () => {
  const { element, runtime, input, interruptions } = setup()
  pointer(element, "pointerdown", { pointerId: 1 })
  pointer(element, "pointerdown", { pointerId: 2 })
  const manager = runtime.manager
  pointer(element, "lostpointercapture", { pointerId: 1 })
  assert.equal(runtime.manager, manager)
  assert.equal(input.some(event => event.phase === "cancel"), false)
  assert.equal(interruptions.length, 1)
  pointer(element, "pointerup", { pointerId: 2 })
  assert.equal(runtime.allowsRaw(pointer(element, "pointermove", { pointerId: 1 })), false)
  assert.equal(runtime.allowsRaw(pointer(element, "pointerup", { pointerId: 1 })), false)
  assert.equal(runtime.allowsRaw(pointer(element, "pointerdown", { pointerId: 3 })), true)
})

test("separate surfaces keep independent pointer sessions and destroying one leaves the other usable", () => {
  const first = setup(), second = setup()
  pointer(first.element, "pointerdown", { pointerId: 1 })
  pointer(second.element, "pointerdown", { pointerId: 2 })
  assert.equal(first.runtime.isReserved(), false); assert.equal(second.runtime.isReserved(), false)
  assert.equal(first.input.length, 1); assert.equal(second.input.length, 1)
  first.runtime.destroy()
  assert.equal(second.runtime.allowsRaw(pointer(window, "pointermove", { pointerId: 2, clientX: 130 })), true)
  pointer(window, "pointerup", { pointerId: 2, clientX: 130 })
  assert.equal(second.input.at(-1).isFinal, true)
  assert.equal(first.runtime.getSnapshot(), null)
})

test("partial Manager configuration failure restores styles and leaves the precise fallback functional", async () => {
  const element = surface()
  element.style.setProperty("touch-action", "pan-y", "important")
  element.style.userSelect = "text"
  let created
  const engine = { ...Hammer, Manager: class extends Hammer.Manager {
    add(recognizer) {
      created = this
      if (this.recognizers.length === 1) throw Error("configuration failed")
      return super.add(recognizer)
    }
  } }
  const connection = connectViewerGestures(element, { getCamera: () => camera, interrupt() {} }, async () => engine)
  owners.add(connection.runtime)
  assert.equal(await connection.ready, "fallback")
  assert.equal(created.element, null)
  assert.equal(element.style.getPropertyValue("touch-action"), "pan-y")
  assert.equal(element.style.getPropertyPriority("touch-action"), "important")
  assert.equal(element.style.userSelect, "text")
  assert.equal(connection.runtime.allowsRaw(pointer(element, "pointerdown")), true)
})

test("pending import, failed import and repeated attach keep one exclusive raw path without reviving an old surface", async () => {
  const element = surface()
  let resolveImport
  const connection = connectViewerGestures(element, { getCamera: () => camera, interrupt() {} },
    () => new Promise(resolve => { resolveImport = resolve }))
  await Promise.resolve()
  assert.equal(connection.runtime.allowsRaw(pointer(element, "pointerdown")), true)
  connection.dispose(); resolveImport(Hammer)
  assert.equal(await connection.ready, "disposed")
  assert.equal(connection.runtime.manager, null)
  const fallback = connectViewerGestures(element, { getCamera: () => camera, interrupt() {} }, () => Promise.reject(Error("load failed")))
  assert.equal(await fallback.ready, "fallback")
  assert.equal(fallback.runtime.allowsRaw(pointer(element, "pointerdown", { pointerId: 2 })), true)
  assert.equal(fallback.runtime.manager, null)
  fallback.dispose()
  const ready = setup(), manager = ready.runtime.manager
  assert.equal(ready.runtime.attach(Hammer), false); assert.equal(ready.runtime.manager, manager)
})

test("an import completed during a pointer sequence cannot publish a false single-pointer session", () => {
  const element = surface(), input = []
  const runtime = new ViewerGestureManager(element, { getCamera: () => camera, interrupt() {}, onInput: value => input.push(value) })
  owners.add(runtime)
  pointer(element, "pointerdown", { pointerId: 1 })
  runtime.attach(Hammer)
  pointer(element, "pointerdown", { pointerId: 2 })
  pointer(element, "pointerup", { pointerId: 2 })
  pointer(element, "pointerup", { pointerId: 1 })
  assert.equal(input.length, 0)
  pointer(element, "pointerdown", { pointerId: 3 })
  pointer(element, "pointerup", { pointerId: 3 })
  assert.equal(input.length, 2)
  assert.equal(input.at(-1).isFinal, true)
})

test("the hook can be imported during SSR without evaluating Hammer or reading window/document", () => {
  const result = spawnSync(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--experimental-strip-types", "--input-type=module", "-e", `
    import {registerHooks, createRequire} from 'node:module';
    registerHooks({resolve(s,c,n){return n(s.startsWith('.')&&!/\\.[cm]?[jt]sx?$/.test(s)?s+'.ts':s,c)}});
    await import('./src/features/cases/hooks/use-viewer-navigation.ts');
    if(typeof window!=='undefined'||typeof document!=='undefined')process.exit(1);
    const req=createRequire(import.meta.url);if(req.cache[req.resolve('hammerjs')])process.exit(2);
  `], { cwd: new URL("..", import.meta.url), encoding: "utf8" })
  assert.equal(result.status, 0, result.stderr)
})

const multiInput = (extra = {}) => ({ sessionId: 1, event: "hammer.input", phase: "move", center: { x: 200, y: 150 },
  delta: { x: 0, y: 0 }, scale: 1, rotation: 360, pointerType: "touch", pointers: 2, activePointers: 2,
  changedPointers: 1, maxPointers: 2, isFirst: false, isFinal: false, initialCamera: camera, ...extra })
function multitouch(gates = { pan: true, pinch: true, rotate: true }, initial = camera) {
  let current = initial, settled = 0
  const commands = [], resolved = []
  const controller = new ViewerMultitouchController({ getCamera: () => current,
    resolve: point => { resolved.push(point); return gates },
    transform: command => { commands.push(command); current = reduceViewerCamera(current, command) }, settle: () => settled++ })
  const input = value => controller.input(multiInput(value))
  const recognized = (event, extra = {}) => controller.recognized(multiInput({ event, ...extra }))
  input({ phase: "start", pointers: 1, activePointers: 1, maxPointers: 1, isFirst: true, center: { x: 100, y: 100 } })
  input({ phase: "start" })
  return { controller, input, recognized, commands, resolved, get camera() { return current }, get settled() { return settled } }
}

test("stage 7: simultaneous two-pointer channels share one anchor and never apply pan twice under rotation and reflection", () => {
  for (const mirrored of [false, true]) {
    const initial = reduceViewerCamera(createViewerCamera(camera.image, camera.viewport, { mirrored }), { type: "rotate", degrees: 37 })
    const state = multitouch(undefined, initial), center = { x: 230, y: 180 }
    const anchor = transformViewerPoint(getViewerCameraProjection(initial).inverse, { x: 200, y: 150 })
    state.recognized("panstart"); state.recognized("rotatestart"); state.recognized("pinchstart")
    state.input({ center, scale: 2, rotation: 450 })
    const projected = transformViewerPoint(getViewerCameraProjection(state.camera).matrix, anchor)
    assert.ok(Math.abs(projected.x - center.x) < 1e-9)
    assert.ok(Math.abs(projected.y - center.y) < 1e-9)
    assert.equal(state.camera.scale, initial.scale * 2)
    assert.equal(state.camera.rotation, 127)
    const before = state.camera
    for (const event of ["panmove", "rotatemove", "pinchmove"]) state.recognized(event, { center, scale: 2, rotation: 450 })
    assert.equal(state.camera, before)
    assert.deepEqual(state.resolved, [{ x: 100, y: 100 }])
    state.controller.dispose()
  }
})

test("stage 7: end counts, one remaining pointer and a new pair preserve the last pose and rebase without a jump", () => {
  const state = multitouch()
  state.recognized("pinchstart"); state.recognized("rotatestart")
  state.input({ scale: 1.5, rotation: 390 })
  const before = state.camera
  state.input({ phase: "end", activePointers: 1, pointers: 2, center: { x: 999, y: 999 }, scale: 4, rotation: 800 })
  state.recognized("pinchend", { phase: "end", activePointers: 1, scale: 4 })
  state.input({ activePointers: 1, pointers: 1, center: { x: 900, y: 900 } })
  assert.equal(state.camera, before)
  assert.equal(state.settled, 1)
  state.input({ phase: "start", scale: 7, rotation: -170, center: { x: 240, y: 160 } })
  assert.equal(state.camera, before)
  state.input({ rotation: 170, scale: 7, center: { x: 240, y: 160 } })
  assert.equal(state.camera, before)
  state.recognized("rotatemove", { rotation: 170, scale: 7, center: { x: 240, y: 160 } })
  assert.equal(state.camera, before)
  state.input({ rotation: 160, scale: 7, center: { x: 240, y: 160 } })
  assert.equal(state.camera.rotation, 20)
  assert.equal(state.camera.scale, before.scale)
  state.controller.dispose()
})

test("stage 7: captured gates independently constrain pan, pinch and rotation, with pinch clamped to camera limits", () => {
  const states = [
    { gates: { pan: false, pinch: true, rotate: true }, zoom: true, rotation: true, pan: false },
    { gates: { pan: false, pinch: false, rotate: true }, zoom: false, rotation: true, pan: false },
    { gates: { pan: false, pinch: false, rotate: false }, zoom: false, rotation: false, pan: false },
    { gates: { pan: true, pinch: false, rotate: false }, zoom: false, rotation: false, pan: true },
  ]
  for (const scenario of states) {
    const state = multitouch(scenario.gates)
    for (const event of ["panstart", "pinchstart", "rotatestart"]) state.recognized(event)
    state.input({ center: { x: 240, y: 180 }, scale: 100000, rotation: 450 })
    const view = getViewerCameraProjection(state.camera), initial = getViewerCameraProjection(camera)
    assert.equal(view.referenceZoom, scenario.zoom ? initial.referenceLimits.max : initial.referenceZoom)
    assert.equal(state.camera.rotation, scenario.rotation ? 90 : 0)
    if (!scenario.zoom && !scenario.rotation) assert.ok(Math.abs(view.pan.x - (scenario.pan ? 40 : 0)) < 1e-9)
    state.input({ scale: 1e-7, rotation: 450 })
    if (scenario.zoom) assert.equal(getViewerCameraProjection(state.camera).referenceZoom, initial.referenceLimits.min)
    state.controller.dispose()
  }
})

test("stage 7: three/four pointers, cancellation and disposal cannot resume a captured transform", () => {
  for (const interrupt of [state => state.input({ pointers: 3, activePointers: 3, maxPointers: 3 }),
    state => state.input({ pointers: 4, activePointers: 4, maxPointers: 4 }), state => state.input({ phase: "cancel" }),
    state => state.controller.cancel(), state => state.controller.dispose()]) {
    const state = multitouch()
    state.recognized("pinchstart"); state.input({ scale: 1.3 })
    const before = state.camera
    interrupt(state)
    state.input({ phase: "start", scale: 2 }); state.recognized("pinchstart"); state.input({ scale: 3 })
    assert.equal(state.camera, before)
    assert.equal(state.settled, 1)
    state.controller.dispose()
  }
})
