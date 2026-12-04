import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"

registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "paper/dist/paper-core") return nextResolve(`${specifier}.js`, context)
  if (specifier.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(specifier)) return nextResolve(`${specifier}.ts`, context)
  return nextResolve(specifier, context)
} })

const { createViewerCamera: create, reduceViewerCamera: reduce, getViewerCameraProjection: projection, transformViewerPoint: transform } = await import("../src/features/cases/lib/viewer-camera.ts")
const { ViewerCameraPresentation, viewerCameraCss, viewerCameraInput, viewerInputContains, viewerLabelTransform } = await import("../src/features/cases/lib/viewer-camera-presentation.ts")
const { PaperMarkerScene } = await import("../src/features/cases/lib/paper-marker-scene.ts")
const image = { widthPx: 1000, heightPx: 500 }, viewport = { width: 600, height: 400 }
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`)
const nearPoint = (a, b) => { near(a.x, b.x); near(a.y, b.y) }
function scheduler() {
  let serial = 0
  const queued = new Map(), cancelled = []
  return { queued, cancelled, request: cb => { queued.set(++serial, cb); return serial },
    cancel: id => { cancelled.push(id); queued.delete(id) },
    flush: () => { const pending = [...queued.values()]; queued.clear(); pending.forEach(cb => cb()) } }
}
const state = () => ({ view: { ...image, ...viewport, scale: 0.552, pan: { x: 0, y: 0 }, mirrored: false },
  marker: { kind: "line", start: { x: 200, y: 250 }, end: { x: 800, y: 250 } }, editable: true, activePart: null,
  color: "cyan", circleColor: "yellow", circleStrokeWidth: 1.25 })

test("presentation coalesces raw camera changes and invalidates cancelled callbacks", () => {
  const frames = scheduler(), channel = new ViewerCameraPresentation(frames.request, frames.cancel), received = []
  const unsubscribe = channel.subscribe(camera => received.push(camera))
  let camera = create(image, viewport)
  for (let x = 0; x < 50; x++) { camera = reduce(camera, { type: "pan", delta: { x: 1, y: -1 } }); channel.set(camera) }
  assert.equal(frames.queued.size, 1); assert.equal(received.length, 1)
  assert.equal(channel.getSnapshot(), camera)
  frames.flush(); assert.deepEqual(received, [null, camera])
  channel.set(create(image, viewport))
  const lateCallback = [...frames.queued.values()][0]
  channel.dispose(); lateCallback()
  assert.deepEqual(received, [null, camera])
  channel.set(camera); frames.flush() // remount/StrictMode can reuse a disposed channel safely
  assert.equal(received.at(-1), camera)
  unsubscribe(); channel.set(null); frames.flush(); assert.equal(received.at(-1), camera)
})

test("raster invalidation coalesces with camera animation and disposal cancels queued drawing", () => {
  const frames = scheduler(), channel = new ViewerCameraPresentation(frames.request, frames.cancel), received = []
  const camera = create(image, viewport)
  channel.set(camera)
  channel.subscribe(value => received.push(value))
  let animated = 0
  channel.animate(() => { animated++; return animated < 2 })
  for (let index = 0; index < 10; index++) channel.invalidate()
  assert.equal(frames.queued.size, 1)
  frames.flush()
  assert.equal(animated, 1)
  assert.equal(frames.queued.size, 1)
  frames.flush()
  assert.equal(animated, 2)
  assert.equal(frames.queued.size, 0)
  assert.deepEqual(received, [camera, camera, camera])
  channel.invalidate()
  const late = [...frames.queued.values()][0], count = received.length
  channel.dispose(); late()
  assert.equal(received.length, count)
})

test("DOM coefficients, Paper view and inverse-based input agree under zoom/rotation/mirror", () => {
  const frames = scheduler(), channel = new ViewerCameraPresentation(frames.request, frames.cancel)
  const scene = new PaperMarkerScene(viewport)
  scene.update(state()); scene.bindCamera(channel)
  try {
    for (const degrees of [-137, -37, 0, 37, 90]) for (const mirrored of [false, true]) for (const zoom of [0.5, 1, 4]) {
      let camera = create(image, viewport, { mirrored, relativeZoom: zoom })
      camera = reduce(reduce(camera, { type: "rotate", degrees }), { type: "pan", delta: { x: 73, y: -31 } })
      channel.set(camera); frames.flush()
      const view = projection(camera)
      assert.equal(viewerCameraCss(camera), `matrix(${view.matrix.a},${view.matrix.b},${view.matrix.c},${view.matrix.d},${view.matrix.tx},${view.matrix.ty})`)
      for (const point of [{ x: 0, y: 0 }, { x: 1000, y: 500 }, { x: 123.125, y: 321.875 }]) {
        nearPoint(scene.scope.view.projectToView(point), transform(view.matrix, point))
        const input = viewerCameraInput(camera, point)
        near(input.point.x / input.rect.width * image.widthPx, point.x)
        near(input.point.y / input.rect.height * image.heightPx, point.y)
      }
      near(scene.scope.project.getItem({ name: "start" }).radius * camera.scale, 20)
      near(scene.scope.project.getItem({ name: "reference-line" }).strokeWidth * camera.scale, 2)
      assert.equal(scene.hitTest({ x: 200, y: 250 }), "start")
    }
  } finally { scene.remove(); channel.dispose() }
})

test("pan retains paths/segments and geometry without running layer updates or clinical calculations", () => {
  const frames = scheduler(), channel = new ViewerCameraPresentation(frames.request, frames.cancel)
  const scene = new PaperMarkerScene(viewport)
  scene.update(state()); scene.bindCamera(channel)
  let camera = create(image, viewport)
  channel.set(camera); frames.flush()
  const path = scene.scope.project.getItem({ name: "reference-line" }), segment = path.firstSegment
  const ids = scene.scope.project.getItems({}).map(item => item.id)
  for (const layer of [scene.distances, scene.angles, scene.circles, scene.landmarks]) layer.update = () => assert.fail("pan must not redraw layer geometry")
  try {
    for (let x = 0; x < 10; x++) { camera = reduce(camera, { type: "pan", delta: { x: 13.25, y: -7.125 } }); channel.set(camera); frames.flush() }
    assert.equal(scene.scope.project.getItem({ name: "reference-line" }), path)
    assert.equal(path.firstSegment, segment)
    nearPoint(segment.point, { x: 200, y: 250 })
    assert.deepEqual(scene.scope.project.getItems({}).map(item => item.id), ids)
  } finally { scene.remove(); channel.dispose() }
})

test("Paper text cancels view rotation/reflection without cumulative drift", () => {
  const frames = scheduler(), channel = new ViewerCameraPresentation(frames.request, frames.cancel)
  const scene = new PaperMarkerScene(viewport), model = state()
  model.distances = { layout: { lines: [{ id: "label", start: { x: 200, y: 250 }, end: { x: 800, y: 250 }, value: "123.4 mm",
    reference: false, selected: true, drawLine: true, circle: null, label: { point: { x: 500, y: 220 }, angle: 0 } }], intersections: [] },
    style: { measurement: "cyan", interest: "yellow", anatomy: "green", comparison: "orange", circleStrokeWidth: 1.25, fontFamily: "sans-serif" } }
  scene.update(model); scene.bindCamera(channel)
  try {
    for (const mirrored of [false, true]) for (const degrees of [37, -137, 90, 0, 37]) {
      let camera = reduce(create(image, viewport, { mirrored }), { type: "rotate", degrees })
      channel.set(camera); frames.flush()
      const label = scene.scope.project.getItem({ name: "distance:label" }).children.at(-1)
      const combined = scene.scope.view.matrix.clone().append(label.globalMatrix)
      near(combined.b, 0); near(combined.c, 0)
      assert.ok(combined.a > 0 && combined.d > 0)
      near(label.fontSize * camera.scale, 11)
      nearPoint(label.position, { x: 500, y: 220 })
      nearPoint(scene.scope.view.projectToView(label.position), transform(projection(camera).matrix, { x: 500, y: 220 }))
      assert.equal(label.content, "123.4 mm")
      // The SVG helper composes the same local cancellation order: T F R(-theta).
      assert.equal(viewerLabelTransform({ x: 500, y: 220 }, mirrored, degrees),
        `translate(500 220) scale(${mirrored ? -1 : 1} 1) rotate(${-degrees})`)
      camera = reduce(camera, { type: "pan", delta: { x: 15, y: 5 } }); channel.set(camera); frames.flush()
      near(scene.scope.view.matrix.clone().append(label.globalMatrix).b, 0)
    }
  } finally { scene.remove(); channel.dispose() }
})

test("TPLO rotation text keeps its baseline anchor under camera rotation and reflection", () => {
  const frames = scheduler(), channel = new ViewerCameraPresentation(frames.request, frames.cancel)
  const scene = new PaperMarkerScene(viewport)
  scene.update({ ...state(), tplo: { style: { blade: "#ff1414", control: "#00dbfe", cut: "#ff9500", origin: "#d6c66b", result: "#f59e0b", fontFamily: "sans-serif" },
    editor: { geometry: { center: { x: 500, y: 250 }, edge: { x: 750, y: 250 }, fragment: null }, editable: true,
      placement: null, cursor: null, fragmentDrawing: false, hoveredPart: null, rotation: { degrees: 90, preview: true, label: "≈ 90°" } } } })
  scene.bindCamera(channel)
  try {
    let camera = create(image, viewport)
    for (const mirrored of [false, true]) for (const angle of [0, 37, -90, 137]) {
      camera = reduce(reduce(camera, { type: "mirror", mirrored }), { type: "rotate", degrees: angle })
      channel.set(camera); frames.flush()
      const text = scene.scope.project.getItem({ name: "tplo-rotation-label" })
      const actual = scene.scope.view.projectToView(text.localToGlobal(new scene.scope.Point(0, 0)))
      const expected = transform(projection(camera).matrix, text.data.cameraAnchor)
      nearPoint(actual, expected)
    }
  } finally { scene.remove(); channel.dispose() }
})

test("suspending, resuming and removing a scene cannot consume late camera frames", () => {
  const frames = scheduler(), channel = new ViewerCameraPresentation(frames.request, frames.cancel)
  const scene = new PaperMarkerScene(viewport)
  scene.update(state()); scene.bindCamera(channel)
  const camera = create(image, viewport)
  channel.set(camera); frames.flush()
  channel.set(reduce(camera, { type: "resize", viewport: { width: 0, height: 0 } })); frames.flush()
  assert.equal(scene.scope.project.activeLayer.visible, false)
  channel.set(camera); frames.flush(); assert.equal(scene.scope.project.activeLayer.visible, true)
  scene.remove(); channel.set(camera); assert.doesNotThrow(frames.flush)
  channel.dispose()
})

test("review: inverse-projected image corners remain inclusive without rounding subpixel input", () => {
  const dimensions = { widthPx: 1375, heightPx: 1444 }, size = { width: 1000, height: 700 }
  for (const angle of [0, 37, 90, -137]) for (const mirrored of [false, true]) {
    const camera = reduce(create(dimensions, size, { mirrored }), { type: "rotate", degrees: angle })
    const view = projection(camera)
    for (const point of [{ x: 0, y: 0 }, { x: 1375, y: 0 }, { x: 0, y: 1444 }, { x: 1375, y: 1444 }]) {
      const restored = transform(view.inverse, transform(view.matrix, point)), input = viewerCameraInput(camera, restored)
      assert.equal(viewerInputContains(input.point, input.rect), true)
      assert.equal(input.point.x, restored.x * camera.scale) // the gate never snaps or rounds geometry
    }
    const subpixel = viewerCameraInput(camera, { x: 123.123456789, y: 321.987654321 })
    assert.equal(viewerInputContains(subpixel.point, subpixel.rect), true)
    for (const point of [{ x: -1e-5, y: 20 }, { x: 1375 + 1e-5, y: 20 }, { x: 20, y: -1e-5 }, { x: 20, y: 1444 + 1e-5 }]) {
      const outside = viewerCameraInput(camera, point)
      assert.equal(viewerInputContains(outside.point, outside.rect), false)
    }
  }
})

test("review: settling cancels queued and already-extracted frame callbacks without losing the last camera", () => {
  const frames = scheduler(), channel = new ViewerCameraPresentation(frames.request, frames.cancel), received = []
  channel.subscribe(camera => received.push(camera))
  const camera = create(image, viewport)
  channel.set(camera)
  const lateFrame = [...frames.queued.values()][0]
  channel.settle()
  assert.deepEqual(received, [null, camera]); assert.equal(frames.queued.size, 0)
  lateFrame(); assert.deepEqual(received, [null, camera])
  const next = reduce(camera, { type: "pan", delta: { x: 10, y: 20 } })
  channel.set(next); frames.flush(); assert.equal(received.at(-1), next)
  channel.dispose()
})
