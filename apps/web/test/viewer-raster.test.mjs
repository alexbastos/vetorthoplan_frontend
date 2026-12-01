import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"

registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "paper/dist/paper-core") return nextResolve(`${specifier}.js`, context)
  if (specifier.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(specifier)) return nextResolve(`${specifier}.ts`, context)
  return nextResolve(specifier, context)
} })

const { ViewerRasterAsset, rasterPixelMap, rasterColorTable, applyRasterColors } = await import("../src/features/cases/lib/viewer-raster-asset.ts")
const { PaperMarkerScene } = await import("../src/features/cases/lib/paper-marker-scene.ts")
const { PaperRasterLayer } = await import("../src/features/cases/lib/paper-raster-layer.ts")
const { default: paper } = await import("paper/dist/paper-core.js")
const { ViewerCameraPresentation } = await import("../src/features/cases/lib/viewer-camera-presentation.ts")
const { createViewerCamera, reduceViewerCamera } = await import("../src/features/cases/lib/viewer-camera.ts")

const input = (extra = {}) => ({ owner: "tenant:case:image:matrix", url: "https://storage.invalid/preview-a.png", widthPx: 1000, heightPx: 500,
  brightness: 100, contrast: 100, inverted: false, ...extra })
const tick = async () => { await Promise.resolve(); await Promise.resolve() }
function environment() {
  const images = [], canvases = [], frames = [], states = [], source = new Uint8ClampedArray([0, 100, 200, 255, 255, 128, 64, 100])
  let readError = false, contextError = false, reads = 0
  const dependencies = {
    image() {
      let url = ""
      const image = { naturalWidth: 2, naturalHeight: 1, writes: [], complete: true,
        get src() { return url }, set src(value) { image.writes.push([value, image.crossOrigin, image.referrerPolicy]); url = value },
        decode: async () => {}, onload: null, onerror: null }
      images.push(image); return image
    },
    canvas() {
      const canvas = { width: 0, height: 0, output: null, getContext() { return contextError ? null : context } }
      const context = { drawImage() {}, getImageData() { reads++; if (readError) throw new DOMException("blocked", "SecurityError")
        return { width: 2, height: 1, data: new Uint8ClampedArray(source) } },
      createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
      putImageData(output) { canvas.output = output } }
      canvases.push(canvas); return canvas
    },
  }
  return { images, canvases, frames, states, dependencies, source, setReadError: value => { readError = value },
    setContextError: value => { contextError = value }, reads: () => reads,
    asset: new ViewerRasterAsset(frame => frames.push(frame), state => states.push(state), dependencies) }
}

test("preview pixels map to the original matrix, accepting bounded thumbnail rounding and rejecting unrelated aspect ratios", () => {
  assert.deepEqual(rasterPixelMap(input(), 250, 125), { scaleX: 4, scaleY: 4, centerX: 500, centerY: 250 })
  assert.deepEqual(rasterPixelMap(input(), 251, 125), { scaleX: 1000 / 251, scaleY: 4, centerX: 500, centerY: 250 })
  assert.equal(rasterPixelMap(input(), 250, 100), null)
  assert.equal(rasterPixelMap(input({ previewWidthPx: 250, previewHeightPx: 125 }), 249, 125), null)
  for (const size of [0, -1, NaN, Infinity]) assert.equal(rasterPixelMap(input(), size, 125), null)
})

test("raster filters preserve alpha and input bytes and clamp brightness before contrast and inversion", () => {
  const source = new Uint8ClampedArray([0, 100, 200, 255, 255, 128, 64, 100]), output = new Uint8ClampedArray(8)
  applyRasterColors(source, output, rasterColorTable(100, 100, false))
  assert.deepEqual(output, source)
  applyRasterColors(source, output, rasterColorTable(200, 50, true))
  assert.deepEqual([...output], [191, 91, 64, 255, 64, 64, 127, 100])
  assert.deepEqual([...source], [0, 100, 200, 255, 255, 128, 64, 100])
  assert.equal(rasterColorTable(0, 200, true)[200], 255)
})

test("asset sets anonymous CORS and referrer policy before source and filters only cached raster pixels", async () => {
  const env = environment()
  env.asset.update(input())
  assert.deepEqual(env.images[0].writes[0], [input().url, "anonymous", "no-referrer"])
  env.images[0].onload(); await tick()
  assert.equal(env.asset.getState().status, "ready")
  assert.deepEqual(env.frames.at(-1).canvas.output.data, env.source)
  assert.equal(env.reads(), 1)
  const frame = env.frames.at(-1)
  env.asset.update(input())
  assert.equal(env.frames.at(-1), frame)
  env.asset.update(input({ inverted: true }))
  assert.notEqual(env.frames.at(-1), frame)
  assert.equal(env.images.length, 1)
  assert.equal(env.reads(), 1)
  assert.deepEqual([...env.frames.at(-1).canvas.output.data], [255, 155, 55, 255, 0, 127, 191, 100])
  env.asset.remove()
})

test("renewal keeps the last compatible frame through loading and error, then retry replaces it without changing image identity", async () => {
  const env = environment()
  env.asset.update(input()); env.images[0].onload(); await tick()
  const original = env.frames.at(-1)
  const renewed = input({ url: "https://storage.invalid/preview-renewed.png" })
  env.asset.update(renewed)
  assert.equal(env.asset.getState().status, "loading")
  assert.equal(env.asset.getState().retained, true)
  assert.equal(env.frames.at(-1), original)
  env.images[1].onerror()
  assert.equal(env.asset.getState().error, "load")
  assert.equal(env.frames.at(-1), original)
  env.asset.update({ ...renewed, attempt: 1 }); env.images[2].onload(); await tick()
  assert.equal(env.asset.getState().url, renewed.url)
  assert.equal(env.asset.getState().status, "ready")
  assert.notEqual(env.frames.at(-1), original)
  env.asset.remove()
})

test("late load/decode and detached callbacks cannot revive an old image or a removed scene", async () => {
  const env = environment()
  let complete
  env.asset.update(input())
  env.images[0].decode = () => new Promise(resolve => { complete = resolve })
  const oldLoad = env.images[0].onload, oldError = env.images[0].onerror
  oldLoad()
  env.asset.update(input({ owner: "other-tenant:image", url: "https://storage.invalid/other.png" }))
  assert.equal(env.frames.at(-1), null)
  complete(); oldError(); await tick()
  assert.equal(env.asset.getState().status, "loading")
  const late = env.images[1].onload
  env.asset.remove(); late(); await tick()
  assert.equal(env.frames.filter(Boolean).length, 0)
  assert.equal(env.images.every(image => image.onload === null && image.onerror === null), true)
})

test("unreadable pixels and bad dimensions never enter Paper, and errors distinguish retained frames", async () => {
  const env = environment()
  env.setReadError(true)
  env.asset.update(input()); env.images[0].onload(); await tick()
  assert.deepEqual(env.asset.getState(), { owner: input().owner, url: input().url, status: "error", retained: false, error: "pixels" })
  assert.equal(env.frames.filter(Boolean).length, 0)
  env.setReadError(false)
  env.asset.update(input({ attempt: 1 })); env.images[1].onload(); await tick()
  const valid = env.frames.at(-1)
  env.asset.update(input({ url: "https://storage.invalid/wrong.png" }))
  env.images[2].naturalHeight = 2; env.images[2].onload(); await tick()
  assert.equal(env.asset.getState().error, "dimensions")
  assert.equal(env.asset.getState().retained, true)
  assert.equal(env.frames.at(-1), valid)
  env.asset.remove()
})

test("filter allocation failure retains the last valid frame and recovers without another image request", async () => {
  const env = environment()
  env.asset.update(input()); env.images[0].onload(); await tick()
  const valid = env.frames.at(-1)
  env.setContextError(true)
  env.asset.update(input({ brightness: 125 }))
  assert.equal(env.asset.getState().error, "context")
  assert.equal(env.frames.at(-1), valid)
  env.setContextError(false)
  env.asset.update(input({ brightness: 126 }))
  assert.equal(env.asset.getState().status, "ready")
  assert.equal(env.images.length, 1)
  env.asset.remove()
})

test("the raster layer maps native preview bounds into original pixels behind graphics in its supplied PaperScope", async () => {
  const env = environment(), descriptor = Object.getOwnPropertyDescriptor(globalThis, "document")
  globalThis.document = { createElement: tag => tag === "img" ? env.dependencies.image() : env.dependencies.canvas() }
  const scope = new paper.PaperScope()
  scope.setup(new scope.Size(600, 400))
  const line = new scope.Path.Line({ from: [200, 250], to: [800, 250], strokeColor: "#00ffff" })
  const layer = new PaperRasterLayer(scope, () => {})
  try {
    layer.update(input()); env.images[0].onload(); await tick()
    const raster = layer.root.firstChild
    assert.deepEqual([raster.bounds.left, raster.bounds.top, raster.bounds.right, raster.bounds.bottom], [0, 0, 1000, 500])
    assert.equal(scope.project.activeLayer.firstChild, layer.root)
    assert.equal(layer.root.visible, true)
    assert.equal(scope.project.hitTest(new scope.Point(50, 50), { fill: true }), null)
    layer.update(input({ inverted: true }))
    assert.notEqual(layer.root.firstChild, raster)
    assert.equal(scope.project.activeLayer.lastChild, line)
    assert.equal(line.strokeColor.toCSS(), "rgb(0,255,255)")
    layer.update(null)
    assert.equal(layer.root.visible, false)
    assert.equal(layer.root.children.length, 0)
  } finally {
    layer.remove(); scope.remove()
    if (descriptor) Object.defineProperty(globalThis, "document", descriptor)
    else delete globalThis.document
  }
})

test("one Paper scene retains its measurements and raster mapping through camera-only frames, with background excluded from picking", async () => {
  const env = environment(), descriptor = Object.getOwnPropertyDescriptor(globalThis, "document")
  globalThis.document = { createElement: tag => tag === "img" ? env.dependencies.image() : env.dependencies.canvas() }
  const queue = new Map(); let nextId = 0
  const channel = new ViewerCameraPresentation(callback => { queue.set(++nextId, callback); return nextId }, id => queue.delete(id))
  const flush = () => { const pending = [...queue.values()]; queue.clear(); pending.forEach(callback => callback()) }
  const scene = new PaperMarkerScene({ width: 600, height: 400 })
  try {
    const view = { widthPx: 1000, heightPx: 500, width: 600, height: 400, scale: 0.5, pan: { x: 0, y: 0 }, mirrored: false }
    scene.update({ view, marker: { kind: "line", start: { x: 200, y: 250 }, end: { x: 800, y: 250 } },
      editable: true, activePart: null, color: "#00d9ff", circleColor: "#d6c66b", circleStrokeWidth: 1.25 })
    let camera = createViewerCamera({ widthPx: 1000, heightPx: 500 }, { width: 600, height: 400 })
    channel.set(camera); scene.bindCamera(channel); flush()
    scene.setRaster(input()); env.images[0].onload(); await tick(); flush()
    assert.equal(scene.getRasterState().status, "ready")
    assert.equal(scene.hasNavigationTarget({ x: 50, y: 50 }), false)
    assert.equal(scene.navigationTarget({ x: 50, y: 50 }, 5), null)
    const initialCanvases = env.canvases.length
    for (const command of [{ type: "pan", delta: { x: 25, y: -15 } }, { type: "rotate", degrees: 37 }, { type: "mirror", mirrored: true }]) {
      camera = reduceViewerCamera(camera, command); channel.set(camera); flush()
      assert.equal(scene.getRasterState().status, "ready")
    }
    assert.equal(env.canvases.length, initialCanvases)
    assert.equal(env.reads(), 1)
    assert.equal(scene.hitTest({ x: 200, y: 250 }), "start")
    scene.setRaster(null); flush()
    assert.equal(scene.getRasterState(), null)
    assert.equal(scene.hitTest({ x: 200, y: 250 }), "start")
  } finally {
    scene.remove(); channel.dispose()
    if (descriptor) Object.defineProperty(globalThis, "document", descriptor)
    else delete globalThis.document
  }
})
