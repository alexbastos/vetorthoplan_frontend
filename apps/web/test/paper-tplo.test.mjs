import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test, { after } from "node:test"

registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "paper/dist/paper-core") return nextResolve(`${specifier}.js`, context)
  if (specifier.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(specifier)) return nextResolve(`${specifier}.ts`, context)
  return nextResolve(specifier, context)
} })

const { default: paper } = await import("paper/dist/paper-core.js")
const { PaperRasterLayer } = await import("../src/features/cases/lib/paper-raster-layer.ts")
const { PaperTploLayer } = await import("../src/features/cases/lib/paper-tplo-layer.ts")
const { createTploRasterParts } = await import("../src/features/cases/lib/tplo-raster-composition.ts")
const { layoutTploOverlay } = await import("../src/features/cases/lib/tplo-overlay-layout.ts")
const { tploRotationHandle } = await import("../src/features/cases/lib/tplo-rotation.ts")
const { PaperMarkerScene } = await import("../src/features/cases/lib/paper-marker-scene.ts")
const { ViewerCameraPresentation } = await import("../src/features/cases/lib/viewer-camera-presentation.ts")
const { createViewerCamera, reduceViewerCamera, getViewerCameraProjection } = await import("../src/features/cases/lib/viewer-camera.ts")

const probe = new paper.PaperScope(); probe.setup(new probe.Size(4, 4))
after(() => probe.remove())
const tick = async () => { await Promise.resolve(); await Promise.resolve() }
const points = [{ x: 250, y: 125 }, { x: 750, y: 125 }, { x: 750, y: 375 }, { x: 250, y: 375 }]
const input = (extra = {}) => ({ owner: "tenant:case:image", url: "https://storage.invalid/source.png", widthPx: 1000, heightPx: 500,
  brightness: 100, contrast: 100, inverted: false, attempt: 0, ...extra })
const simulation = (extra = {}) => ({ id: "cut", source: "official", originPointsPx: points, pointsPx: points,
  matrix: [[1, 0, 0], [0, 1, 0]], ...extra })
const view = { widthPx: 1000, heightPx: 500, scale: 1, mirrored: false }
const style = { blade: "#ff1414", control: "#00dbfe", cut: "#ff9500", origin: "#d6c66b", result: "#f59e0b", fontFamily: "sans-serif" }
const geometry = { center: { x: 500, y: 250 }, edge: { x: 750, y: 250 }, fragment: points, fragmentClosed: true }
const editor = (extra = {}) => ({ id: "cut", geometry, editable: true, placement: null, cursor: null, fragmentDrawing: false, hoveredPart: null, ...extra })
const saved = (id, extra = {}) => ({ object: { id, type: "TPLO", visible: true, locked: false },
  origin: { center: { x: 0.5, y: 0.5 }, edge: { x: 0.75, y: 0.5 }, fragment: points.map(point => ({ x: point.x / 1000, y: point.y / 500 })) },
  measurement: { status: "available", radiusMm: 42, rotationDegrees: 17 }, simulation: { status: "unavailable" }, ambiguous: false, revision: 4, ...extra })
const format = { values: (radius, rotation) => `${radius} mm / ${rotation}°`, name: index => `Cut ${index}`, draft: "draft", unavailable: "unavailable" }
function canvasModel() {
  const canvases = [], images = []
  let broken = false
  function canvas() {
    const model = { width: 0, height: 0, pixels: new Uint8ClampedArray(), getContext: () => context }
    let transform = [1, 0, 0, 1, 0, 0], path = []
    const context = { globalCompositeOperation: "source-over",
      drawImage(source) { model.pixels = new Uint8ClampedArray(source.pixels) },
      setTransform(...matrix) { if (broken) throw new Error("context lost"); transform = matrix },
      beginPath() { path = [] }, closePath() {},
      moveTo(x, y) { const [a, b, c, d, tx, ty] = transform; path.push([a * x + c * y + tx, b * x + d * y + ty]) },
      lineTo(x, y) { this.moveTo(x, y) },
      fill(rule) {
        const shape = new probe.Path({ segments: path, closed: true, fillRule: rule, insert: false })
        for (let y = 0; y < model.height; y++) for (let x = 0; x < model.width; x++) {
          const inside = shape.contains(new probe.Point(x + 0.5, y + 0.5))
          if (this.globalCompositeOperation === "destination-out" ? inside : !inside) model.pixels.fill(0, (y * model.width + x) * 4, (y * model.width + x + 1) * 4)
        }
        shape.remove()
      },
      getImageData: () => ({ width: model.width, height: model.height, data: new Uint8ClampedArray(model.pixels) }),
      createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
      putImageData(data) { model.pixels = new Uint8ClampedArray(data.data) },
    }
    canvases.push(model); return model
  }
  function image() {
    const result = { naturalWidth: 4, naturalHeight: 2, src: "", decode: async () => {}, pixels: new Uint8ClampedArray(32) }
    for (let index = 0; index < 8; index++) result.pixels.set([10 + index, 50 + index, 100 + index, 255], index * 4)
    images.push(result); return result
  }
  return { canvas, image, canvases, images, breakMask: value => { broken = value } }
}
const pixel = (canvas, x, y) => [...canvas.pixels.slice((y * canvas.width + x) * 4, (y * canvas.width + x + 1) * 4)]
function withDocument(model, run) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document")
  globalThis.document = { createElement: tag => tag === "img" ? model.image() : model.canvas() }
  return Promise.resolve().then(run).finally(() => { if (previous) Object.defineProperty(globalThis, "document", previous); else delete globalThis.document })
}

test("source removal and fragment clipping partition filtered pixels using original coordinates and nonzero winding", () => {
  const model = canvasModel(), canvas = model.canvas()
  canvas.width = 4; canvas.height = 2; canvas.pixels = new Uint8ClampedArray(model.image().pixels)
  const contour = [{ x: 250, y: 0 }, { x: 750, y: 0 }, { x: 750, y: 500 }, { x: 250, y: 500 }]
  const result = createTploRasterParts({ canvas, widthPx: 1000, heightPx: 500 }, [...contour, ...contour], model.canvas)
  assert.deepEqual(pixel(result.source, 0, 0), pixel(canvas, 0, 0))
  assert.deepEqual(pixel(result.source, 1, 0), [0, 0, 0, 0])
  assert.deepEqual(pixel(result.fragment, 1, 0), pixel(canvas, 1, 0))
  assert.deepEqual(pixel(result.fragment, 0, 0), [0, 0, 0, 0])
  assert.deepEqual(pixel(canvas, 1, 0), [11, 51, 101, 255])
})

test("degenerate and 500-vertex contours keep their supplied topology without silently simplifying or accepting 501 points", () => {
  const model = canvasModel(), canvas = model.canvas(); canvas.width = 4; canvas.height = 2; canvas.pixels = model.image().pixels
  const frame = { canvas, widthPx: 1000, heightPx: 500 }
  const contour = Array.from({ length: 500 }, (_, index) => points[index % 4])
  assert.ok(createTploRasterParts(frame, contour, model.canvas))
  assert.ok(createTploRasterParts(frame, [points[0], points[0], points[0]], model.canvas))
  assert.throws(() => createTploRasterParts(frame, [...contour, points[0]], model.canvas), /CONTOUR_INVALID/)
})

test("one decoded/filter asset supplies both parts; clinical rotation reuses masks and preserves output outside the original image", async () => {
  const model = canvasModel()
  await withDocument(model, async () => {
    const scope = new paper.PaperScope(); scope.setup(new scope.Size(1000, 600))
    const states = [], layer = new PaperRasterLayer(scope, () => {})
    try {
      layer.update(input({ inverted: true }), undefined, simulation(), value => states.push(value))
      model.images[0].onload(); await tick()
      assert.equal(states.at(-1).status, "ready")
      const [base, fragment] = layer.root.children, count = model.canvases.length
      assert.equal(fragment.data.source, "official")
      assert.deepEqual(pixel(fragment.canvas, 1, 0), [244, 204, 154, 255])
      const moved = simulation({ source: "preview", matrix: [[0, -1, 1500], [1, 0, 500]] })
      layer.update(input({ inverted: true }), undefined, moved, value => states.push(value))
      assert.equal(layer.root.children[0], base)
      assert.equal(layer.root.children[1], fragment)
      assert.equal(model.canvases.length, count)
      assert.equal(model.images.length, 1)
      assert.equal(fragment.data.source, "preview")
      const at = fragment.localToGlobal(new scope.Point(-fragment.size.width / 2, -fragment.size.height / 2))
      assert.deepEqual([at.x, at.y], [1500, 500])
      assert.ok(fragment.bounds.right > 1000)
      layer.update(input({ inverted: true }), undefined, null, value => states.push(value))
      assert.equal(layer.root.children.length, 1)
      assert.deepEqual(pixel(layer.root.firstChild.canvas, 1, 0), [244, 204, 154, 255])
      assert.equal(states.at(-1), null)
    } finally { layer.remove(); scope.remove() }
  })
})

test("mask failure keeps the filtered source and reports texture error; retry and a late URL decode belong to the current simulation", async () => {
  const model = canvasModel()
  await withDocument(model, async () => {
    const scope = new paper.PaperScope(); scope.setup(new scope.Size(1000, 600))
    const states = [], layer = new PaperRasterLayer(scope, () => {})
    try {
      model.breakMask(true)
      layer.update(input(), undefined, simulation(), value => states.push(value))
      model.images[0].onload(); await tick()
      assert.equal(layer.getState().status, "ready")
      assert.equal(layer.root.children.length, 1)
      assert.equal(states.at(-1).status, "error")
      model.breakMask(false)
      layer.update(input({ attempt: 1 }), undefined, simulation(), value => states.push(value))
      assert.equal(states.at(-1).status, "loading")
      const load = model.images[1].onload
      layer.update(input({ attempt: 1 }), undefined, simulation({ id: "new-cut", source: "preview" }), value => states.push(value))
      load(); await tick()
      assert.equal(states.at(-1).status, "ready")
      assert.equal(layer.root.lastChild.data.id, "new-cut")
      assert.equal(JSON.parse(states.at(-1).owner)[2], "new-cut")
      layer.update(input({ url: "https://storage.invalid/renewed.png", attempt: 1 }), undefined, simulation(), value => states.push(value))
      const late = model.images[2].onload, count = states.length
      layer.remove(); late(); await tick()
      assert.equal(states.length, count)
    } finally { layer.remove(); scope.remove() }
  })
})

test("saved TPLO layout preserves order, label-only editing and official/draft/unavailable provenance without recalculation", () => {
  const a = saved("A"), b = saved("B", { measurement: { status: "unavailable", reason: "missing" } })
  const layout = layoutTploOverlay({ objects: [a, b], selectedId: "a", labelOnlyId: "a" }, view, format)
  assert.deepEqual(layout.items.map(item => item.id), ["b", "a"])
  assert.equal(layout.items[1].value, "42 mm / 17°")
  assert.equal(layout.items[1].source, "official")
  assert.equal(layout.items[1].editing, true)
  assert.equal(layout.items[0].source, "unavailable")
  const draft = layoutTploOverlay({ objects: [a], selectedId: "a" }, { ...view, activeGesture: true }, format)
  assert.equal(draft.items[0].value, "draft")
  assert.equal(draft.items[0].label, null)
  assert.deepEqual(a.measurement, { status: "available", radiusMm: 42, rotationDegrees: 17 })
})

test("retained TPLO paths preserve partial/closed topology, screen sizes, explicit vertex priority and readonly guards", () => {
  const scope = new paper.PaperScope(); scope.setup(new scope.Size(1000, 600))
  const layer = new PaperTploLayer(scope)
  try {
    const overlap = { ...geometry, fragment: [geometry.center, points[1], points[2]] }
    layer.update(undefined, editor({ geometry: { ...overlap, fragmentClosed: false } }), null, view, style)
    const contour = scope.project.getItem({ name: "active-tplo:contour" }), cut = scope.project.getItem({ name: "active-tplo:cut" })
    assert.equal(contour.closed, false)
    assert.equal(contour.segments.length, 3)
    assert.equal(layer.hitTest(geometry.center), "center")
    assert.deepEqual(layer.hitTest(geometry.center, { vertex: 0 }), { vertex: 0 })
    layer.update(undefined, editor({ geometry: overlap }), null, { ...view, scale: 2, mirrored: true }, style)
    assert.equal(scope.project.getItem({ name: "active-tplo:contour" }), contour)
    assert.equal(scope.project.getItem({ name: "active-tplo:cut" }), cut)
    assert.equal(contour.closed, true)
    assert.equal(contour.segments.length, 3)
    assert.equal(cut.strokeWidth * 2, 1)
    // A cut blade keeps its look.
    assert.equal(scope.project.getItem({ name: "active-tplo:arc" }).visible, true)
    assert.equal(scope.project.getItem({ name: "active-tplo:center" }).radius * 2, 4)
    layer.update(undefined, editor({ editable: false }), null, view, style)
    assert.equal(layer.hitTest(geometry.center), null)
    assert.equal(scope.project.getItem({ name: "active-tplo:center" }).visible, false)
  } finally { scope.remove() }
})

test("placement, fragment cursor and clinical rotation keep existing sizes and do not create geometry or transform source points", () => {
  const scope = new paper.PaperScope(); scope.setup(new scope.Size(1000, 600))
  const layer = new PaperTploLayer(scope), snapshot = structuredClone(geometry)
  try {
    layer.update(undefined, editor({ placement: { step: "edge", center: geometry.center }, cursor: geometry.edge }), null, view, style)
    assert.equal(scope.project.getItem({ name: "active-tplo:cut" }).radius, 250)
    assert.equal(layer.hitTest(geometry.center), null)
    layer.update(undefined, editor({ fragmentDrawing: true, cursor: { x: 200, y: 200 }, rotation: { degrees: 90, preview: true, label: "≈ 90°" } }), null, view, style)
    const ring = scope.project.getItem({ name: "tplo-rotation-handle" }), at = tploRotationHandle(geometry, 90, 1)
    assert.deepEqual([ring.position.x, ring.position.y], [at.x, at.y])
    assert.equal(ring.radius, 7)
    assert.equal(scope.project.getItem({ name: "tplo-rotation-label" }).content, "≈ 90°")
    assert.equal(scope.project.getItem({ name: "tplo-cursor" }).radius, 6)
    assert.deepEqual(geometry, snapshot)
  } finally { scope.remove() }
})

test("scene navigation resolves TPLO label parents, excludes hidden objects and preserves raster/path identity under camera transforms", () => {
  const scene = new PaperMarkerScene({ width: 1000, height: 600 }), scheduled = new Map(); let serial = 0
  const channel = new ViewerCameraPresentation(callback => { scheduled.set(++serial, callback); return serial }, id => scheduled.delete(id))
  const flush = () => { const callbacks = [...scheduled.values()]; scheduled.clear(); callbacks.forEach(callback => callback()) }
  const objects = [saved("cut")], layout = layoutTploOverlay({ objects, selectedId: "cut" }, view, format)
  const state = { view: { ...view, width: 1000, height: 600, pan: { x: 0, y: 0 } }, marker: null, editable: false,
    activePart: null, color: "#00d9ff", circleColor: "#d6c66b", circleStrokeWidth: 1.25, tplo: { layout, style, editor: editor() } }
  try {
    scene.update(state)
    const picks = [{ ...objects[0].origin, id: "cut" }]
    assert.equal(scene.pickTplo(geometry.center, picks, "cut").id, "cut")
    assert.equal(scene.pickTplo(geometry.center, [{ ...picks[0], visible: false }], "cut"), null)
    assert.deepEqual(scene.navigationTarget(layout.items[0].label, 5), { family: "tplo", id: "cut" })
    let camera = createViewerCamera({ widthPx: 1000, heightPx: 500 }, { width: 1000, height: 600 })
    channel.set(camera); scene.bindCamera(channel); flush()
    for (const command of [{ type: "rotate", degrees: 37 }, { type: "mirror", mirrored: true }, { type: "pan", delta: { x: 55, y: -27 } }]) {
      camera = reduceViewerCamera(camera, command); channel.set(camera); flush()
      assert.equal(scene.hitTestTplo(geometry.center), "center")
      assert.ok(getViewerCameraProjection(camera))
    }
  } finally { scene.remove(); channel.dispose() }
})


test("post-commit TPLO picking uses the candidate without mutating the retained scene snapshot", () => {
  const scene = new PaperMarkerScene({ width: 1000, height: 500 })
  try {
    scene.update({ view: { ...view, width: 1000, height: 500, pan: { x: 0, y: 0 } }, marker: null,
      editable: false, activePart: null, color: "cyan", circleColor: "yellow", circleStrokeWidth: 1.25,
      tplo: { editor: editor(), style } })
    const candidate = { center: { x: 50, y: 100 }, edge: { x: 150, y: 100 }, fragment: [] }
    assert.equal(scene.hitTestTplo(candidate.edge, undefined, candidate), "edge")
    assert.equal(scene.hitTestTplo(geometry.center), "center")
    const cut = scene.scope.project.getItem({ name: "active-tplo:cut" })
    assert.equal(cut.position.x, 500)
    assert.equal(cut.position.y, 250)
  } finally { scene.remove() }
})
