import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { registerHooks } from "node:module"
import test, { after, afterEach } from "node:test"
import ts from "typescript"
import { JSDOM } from "jsdom"
import { installViewerPaperRuntime } from "./helpers/viewer-paper-runtime.mjs"

registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "paper/dist/paper-core") return nextResolve(`${specifier}.js`, context)
  if (specifier.startsWith("@/")) {
    const path = new URL(`../src/${specifier.slice(2)}`, import.meta.url)
    try { return nextResolve(`${path.href}.ts`, context) } catch { return nextResolve(`${path.href}.tsx`, context) }
  }
  if (!context.parentURL?.includes("/node_modules/") && specifier.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(specifier)) {
    try { return nextResolve(`${specifier}.ts`, context) } catch { return nextResolve(`${specifier}.tsx`, context) }
  }
  return nextResolve(specifier, context)
}, load(url, context, nextLoad) {
  if (url.endsWith(".module.css")) return { format: "module", shortCircuit: true, source: "export default new Proxy({}, { get: (_, name) => name })" }
  if (url.endsWith(".tsx") && !url.includes("/node_modules/")) return { format: "module", shortCircuit: true,
    source: ts.transpileModule(readFileSync(new URL(url), "utf8"), { compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022,
    } }).outputText }
  return nextLoad(url, context)
} })

// Use Paper's real headless geometry engine; pixel rasterization belongs to browser verification.
const { PaperMarkerScene } = await import("../src/features/cases/lib/paper-marker-scene.ts")
const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost", pretendToBeVisual: true })
for (const name of ["window", "document", "navigator", "HTMLElement", "Element", "Node", "DocumentFragment", "NodeFilter", "HTMLInputElement", "CustomEvent", "MutationObserver", "getComputedStyle"])
  Object.defineProperty(globalThis, name, { configurable: true, value: name === "getComputedStyle" ? dom.window[name].bind(dom.window) : dom.window[name] })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window)
globalThis.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window)
const runtime = installViewerPaperRuntime(dom.window, PaperMarkerScene)
dom.window.PointerEvent = dom.window.MouseEvent
dom.window.HTMLElement.prototype.setPointerCapture = function () {}
dom.window.HTMLElement.prototype.hasPointerCapture = () => false
globalThis.ResizeObserver = class {
  constructor(callback) { this.callback = callback }
  observe(element) { this.element = element; observers.add(this); this.callback([{ contentRect: { width: 1048, height: 548 } }]) }
  disconnect() { observers.delete(this) }
}
const observers = new Set()
const React = await import("react")
const { render: renderTree, waitFor, cleanup, fireEvent, act } = await import("@testing-library/react")
const { ViewerPaperMarkerOverlay } = await import("../src/features/cases/components/viewer-paper-marker-overlay.tsx")
const { CaseImageViewer } = await import("../src/features/cases/components/case-image-viewer.tsx")
const { ViewerTopToolbar } = await import("../src/features/cases/components/viewer-top-toolbar.tsx")
const { useViewerCamera } = await import("../src/features/cases/hooks/use-viewer-camera.ts")
const { useViewerNavigation } = await import("../src/features/cases/hooks/use-viewer-navigation.ts")
const { ViewerCameraStore } = await import("../src/features/cases/lib/viewer-camera-store.ts")
const { toast } = await import("sonner")
const { NextIntlClientProvider } = await import("next-intl")
const messages = JSON.parse(readFileSync(new URL("../src/i18n/messages/pt-BR/cases.json", import.meta.url), "utf8"))
const runtimeErrors = []
dom.window.addEventListener("error", event => { runtimeErrors.push(String(event.error?.message ?? event.message)); event.preventDefault() })
afterEach(() => { cleanup(); runtime.setMode("ready"); assert.deepEqual(runtimeErrors.splice(0), []) })
after(() => { runtime.restore(); dom.window.close() })

const h = React.createElement
const dialRotation = dial => String(Number.parseFloat(dial.style.transform.slice("rotate(".length)))
const awaitViewer = view => runtime.ready(view, { waitFor, act, assert })
const cameraImage = view => ({ style: { get transform() { return runtime.matrix(view) } } })
const render = tree => renderTree(tree, { wrapper: ({ children }) => h(NextIntlClientProvider,
  { locale: "pt-BR", messages: { cases: messages } }, children) })
const props = () => ({
  sceneRef: { current: null }, onReady() {}, view: { widthPx: 1000, heightPx: 500,
    width: 600, height: 400, scale: 0.5, pan: { x: 0, y: 0 }, mirrored: false },
  marker: { kind: "line", start: { x: 200, y: 250 }, end: { x: 800, y: 250 } },
  editable: true, activePart: null,
})

test("crossing scene selection retains close pairs and screen-sized hit regions through zoom and removal", async () => {
  const { default: paper } = await import("paper/dist/paper-core.js")
  const { PaperDistanceLayer } = await import("../src/features/cases/lib/paper-distance-layer.ts")
  const { PaperMeasurementGeometry } = await import("../src/features/cases/lib/paper-measurement-geometry.ts")
  const { layoutDistanceOverlay } = await import("../src/features/cases/lib/distance-overlay-layout.ts")
  const scope = new paper.PaperScope()
  scope.setup(new paper.Size(1000, 500))
  try {
    const geometry = new PaperMeasurementGeometry(scope), layer = new PaperDistanceLayer(scope)
    const lines = [{ id: "a", start: { x: .2, y: .5 }, end: { x: .8, y: .5 } },
      { id: "b", start: { x: .5, y: .1 }, end: { x: .5, y: .9 } },
      { id: "c", start: { x: .515, y: .1 }, end: { x: .515, y: .9 } }]
    const dimensions = { widthPx: 2000, heightPx: 1000 }
    const intersections = geometry.intersections(lines, dimensions)
    const data = { distances: lines.map(line => ({ line, result: { status: "available", lengthMm: 30 } })),
      selectedId: "a", selectedCrossingId: "a:b", intersections }
    const labels = { length: value => `${value} mm`, angle: value => `${value}°`, unavailable: "—" }
    const style = { measurement: "#00ddff", anatomy: "#55dd55", comparison: "#ffbb55", interest: "#00ddff", circleStrokeWidth: 1, fontFamily: "Arial" }
    for (const scale of [.25, 1, 2]) {
      const layout = layoutDistanceOverlay(data, { ...dimensions, width: 1000, height: 500, scale, pan: { x: 0, y: 0 }, mirrored: false }, labels)
      assert.equal(layout.intersections.length, 2, "nearby crossings cannot be deduplicated by their screen cell")
      assert.deepEqual(layout.lines.map(item => [item.id, item.reference]).sort(), [["a", false], ["b", false], ["c", true]])
      layer.update(layout, scale, false, style)
      assert.ok(Math.abs(scope.project.getItem({ name: "intersection-region:a:b" }).radius * scale - 60) < 1e-8)
      assert.ok(Math.abs(scope.project.getItem({ name: "intersection-region:a:c" }).radius * scale - 20) < 1e-8)
      assert.equal(layer.pickCrossing({ x: 1000, y: 500 }).id, "a:b")
      assert.equal(layer.pickCrossing({ x: 1030, y: 500 }).id, "a:c", "a nearby unselected centre remains reachable inside the expanded circle")
      assert.equal(layer.pickCrossing({ x: 1000 - 59 / scale, y: 500 }).id, "a:b")
      assert.equal(layer.pickCrossing({ x: 1000 - 80 / scale, y: 500 }), null)
    }
    lines[2].start = { x: .2, y: .2 }; lines[2].end = { x: .8, y: .8 }
    const sameCentre = layoutDistanceOverlay({ ...data, intersections: geometry.intersections(lines, dimensions) },
      { ...dimensions, width: 1000, height: 500, scale: 1, pan: { x: 0, y: 0 }, mirrored: true }, labels)
    assert.equal(sameCentre.intersections.length, 3)
    layer.update(sameCentre, 1, true, style)
    assert.equal(layer.pickCrossing({ x: 1000, y: 500 }).id, "a:b", "coincident targets keep the selected pair on top")
    layer.update(undefined, 1, false, undefined)
    assert.equal(layer.pickCrossing({ x: 1000, y: 500 }), null)
    assert.equal(scope.project.getItem({ name: "intersection-region:a:b" }), null)
    geometry.remove()
  } finally { scope.remove() }
})

test("captured calibration drags use the unbounded pointer before applying geometry constraints at image edges", async () => {
  const circle = { kind: "circle", center: { x: 500, y: 250 }, edge: { x: 600, y: 250 }, radiusPx: 100 }
  const cases = [
    { marker: circle, from: { x: 500, y: 320 }, to: { x: 500, y: 570 },
      expected: { ...circle, center: { x: 500, y: 500 }, edge: { x: 600, y: 500 } } },
    { marker: circle, from: { x: 400, y: 250 }, to: { x: -100, y: 250 },
      expected: { kind: "circle", center: { x: 250, y: 250 }, edge: circle.edge, radiusPx: 350 } },
    { marker: circle, from: { x: 615, y: 250 }, to: { x: 1015, y: 250 },
      expected: { kind: "circle", center: { x: 700, y: 250 }, edge: { x: 1000, y: 250 }, radiusPx: 300 } },
    { marker: props().marker, from: { x: 815, y: 250 }, to: { x: 1015, y: 250 },
      expected: { ...props().marker, end: { x: 1000, y: 250 } } },
  ]
  for (const { marker, from, to, expected } of cases) {
    const changes = []
    const view = render(h(CaseImageViewer, { name: "boundary", coordinateSpace: "image-edges", brightness: 100, contrast: 100, inverted: false,
      rendering: { url: "data:image/png;base64,", widthPx: 1000, heightPx: 500 },
      editor: { kind: "calibration", editable: true, tool: "mark", onToolChange() {}, markerKind: marker.kind, marker,
        onMarkerChange: value => changes.push(value) } }))
    await awaitViewer(view)
    const surface = view.container.querySelector("[data-calibration-viewport]")
    const scope = runtime.getScope(surface.querySelector("canvas")), start = scope.view.projectToView(from), end = scope.view.projectToView(to)
    fireEvent.pointerDown(surface, { button: 0, clientX: start.x, clientY: start.y })
    fireEvent.pointerMove(surface, { clientX: end.x, clientY: end.y }); await frame()
    fireEvent.pointerUp(surface, { clientX: end.x, clientY: end.y })
    assert.equal(changes.length, 1)
    assert.equal(changes[0].kind, expected.kind)
    for (const [key, value] of Object.entries(expected)) {
      if (typeof value === "number") assert.ok(Math.abs(changes[0][key] - value) < 1e-9)
      else if (typeof value === "object") for (const axis of ["x", "y"]) assert.ok(Math.abs(changes[0][key][axis] - value[axis]) < 1e-9)
    }
    view.unmount()
  }
})

test("valid subpixel calibration references remain editable instead of imposing an extra original-pixel minimum", async () => {
  for (const marker of [{ kind: "line", start: { x: 500, y: 250 }, end: { x: 500.5, y: 250 } },
    { kind: "circle", center: { x: 500, y: 250 }, edge: { x: 500.5, y: 250 }, radiusPx: 0.5 }]) {
    const changes = []
    const view = render(h(CaseImageViewer, { name: "subpixel", coordinateSpace: "image-edges", brightness: 100, contrast: 100, inverted: false,
      rendering: { url: "data:image/png;base64,", widthPx: 1000, heightPx: 500 },
      editor: { kind: "calibration", editable: true, tool: "mark", onToolChange() {}, markerKind: marker.kind, marker,
        onMarkerChange: value => changes.push(value) } }))
    await awaitViewer(view)
    const surface = view.container.querySelector("[data-calibration-viewport]")
    fireEvent.pointerDown(surface, { button: 0, clientX: 524, clientY: 274 })
    fireEvent.pointerUp(surface, { clientX: 524.125, clientY: 274 })
    assert.equal(changes.length, 1)
    if (marker.kind === "circle") {
      assert.ok(Math.abs(changes[0].center.x - 500.125) < 1e-9)
      assert.ok(Math.abs(changes[0].edge.x - 500.625) < 1e-9)
      assert.equal(changes[0].center.y, 250)
      assert.equal(changes[0].edge.y, 250)
      assert.equal(changes[0].radiusPx, 0.5)
    } else {
      assert.ok(Math.abs(changes[0].start.x - 500.125) < 1e-9)
      assert.equal(changes[0].start.y, 250)
      assert.deepEqual(changes[0].end, marker.end)
    }
    view.unmount()
  }
})

test("async Paper overlay becomes ready with real geometry and cleans up under StrictMode", async () => {
  const input = props(), ready = []
  input.onReady = value => ready.push(value)
  const view = render(h(React.StrictMode, null, h(ViewerPaperMarkerOverlay, input)))
  await awaitViewer(view)
  await waitFor(() => assert.equal(ready.at(-1), true))
  const scene = input.sceneRef.current
  assert.ok(scene)
  assert.equal(scene.hitTest({ x: 200, y: 250 }), "start")
  assert.equal(view.container.querySelector("canvas").getAttribute("aria-hidden"), "true")
  view.unmount()
  assert.equal(input.sceneRef.current, null)
  assert.equal(scene.scope.projects.length, 0)
  assert.equal(ready.at(-1), false)
})

test("rerender updates Paper geometry, reflection and read-only state without replacing its project", async () => {
  const input = props()
  const view = render(h(ViewerPaperMarkerOverlay, input))
  await awaitViewer(view)
  await waitFor(() => assert.ok(input.sceneRef.current))
  const scene = input.sceneRef.current
  view.rerender(h(ViewerPaperMarkerOverlay, { ...input, view: { ...input.view, mirrored: true },
    marker: { ...input.marker, start: { x: 100, y: 100 } } }))
  await awaitViewer(view)
  assert.equal(input.sceneRef.current, scene)
  assert.equal(scene.hitTest({ x: 100, y: 100 }), "start")
  assert.equal(scene.scope.view.projectToView({ x: 100, y: 100 }).x, 500)
  view.rerender(h(ViewerPaperMarkerOverlay, { ...input, editable: false }))
  await awaitViewer(view)
  assert.equal(scene.hitTest(input.marker.start), null)
})

test("unmount before the async import settles cannot revive an old viewer", async () => {
  const input = props(), ready = []
  input.onReady = value => ready.push(value)
  const view = render(h(ViewerPaperMarkerOverlay, input))
  view.unmount()
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(input.sceneRef.current, null)
  assert.equal(ready.includes(true), false)
})

test("an unavailable 2D context never creates an editing scene", async () => {
  const original = dom.window.HTMLCanvasElement.prototype.getContext
  dom.window.HTMLCanvasElement.prototype.getContext = () => null
  try {
    const input = props(), ready = []
    input.onReady = value => ready.push(value)
    render(h(ViewerPaperMarkerOverlay, input))
    await new Promise(resolve => setTimeout(resolve, 20))
    assert.equal(input.sceneRef.current, null)
    assert.equal(ready.includes(true), false)
  } finally { dom.window.HTMLCanvasElement.prototype.getContext = original }
})

test("viewer hands picking to Paper: a precision click never commits, and an off-center subpixel drag does", async () => {
  const changes = []
  function Harness() {
    const [marker, setMarker] = React.useState(props().marker)
    return h(NextIntlClientProvider, { locale: "pt-BR", messages: { cases: messages } }, h(CaseImageViewer, {
      name: "reference", coordinateSpace: "image-edges", brightness: 100, contrast: 100, inverted: false,
      rendering: { url: "data:image/png;base64,", widthPx: 1000, heightPx: 500 },
      editor: { kind: "calibration", editable: true, tool: "mark", onToolChange() {}, markerKind: "line", marker,
        onMarkerChange(value) { changes.push(value); setMarker(value) } },
    }))
  }
  const view = render(h(Harness))
  await awaitViewer(view)
  await waitFor(() => {
    assert.ok(view.container.querySelector("[data-paper-marker-overlay]"))
    assert.equal(Boolean(view.container.querySelector("[data-calibration-handle]")), false)
  })
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  // Coordinates now come from the surface origin and the camera inverse, not the image's DOM bounds.
  viewport.getBoundingClientRect = () => ({ left: 76, top: 26, width: 1048, height: 548, right: 1124, bottom: 574 })
  fireEvent.pointerDown(viewport, { button: 0, clientX: 300, clientY: 300 })
  fireEvent.pointerUp(viewport, { clientX: 300, clientY: 300 })
  assert.equal(changes.length, 0)
  // The 60px offset is inside the expanded Paper handle, outside the old SVG's 12px hit area.
  fireEvent.pointerDown(viewport, { button: 0, clientX: 360, clientY: 360 })
  fireEvent.pointerMove(viewport, { clientX: 360.2, clientY: 360.1 })
  fireEvent.pointerUp(viewport, { clientX: 360.2, clientY: 360.1 })
  assert.equal(changes.length, 1)
  assert.ok(Math.abs(changes[0].start.x - 200.2) < 1e-9)
  assert.ok(Math.abs(changes[0].start.y - 250.1) < 1e-9)
  assert.deepEqual(changes[0].end, { x: 800, y: 250 })
})

test("viewer pan applies one frame without rerendering overlay geometry, and zoom/resize use the same camera", async () => {
  let viewerRenders = 0
  const input = { name: "reference", coordinateSpace: "image-edges", brightness: 100, contrast: 100, inverted: false,
    interactionKey: "image-a", rendering: { url: "data:image/png;base64,", widthPx: 1000, heightPx: 500 },
    editor: { kind: "none" } }
  const tree = props => h(React.Profiler, { id: "viewer", onRender: () => viewerRenders++ }, h(CaseImageViewer, props))
  const view = render(tree(input))
  await awaitViewer(view)
  const viewport = view.container.querySelector("[data-calibration-viewport]"), image = cameraImage(view)
  await act(async () => { await new Promise(resolve => dom.window.requestAnimationFrame(resolve)) })
  const initialTransform = image.style.transform
  assert.equal(initialTransform, "matrix(1,0,0,1,24,24)")
  fireEvent.pointerDown(viewport, { button: 0, clientX: 400, clientY: 300 })
  const renders = viewerRenders
  for (const x of [410, 420, 430]) fireEvent.pointerMove(viewport, { clientX: x, clientY: 320 })
  assert.equal(viewerRenders, renders)
  await act(async () => { await new Promise(resolve => dom.window.requestAnimationFrame(resolve)) })
  assert.equal(image.style.transform, "matrix(1,0,0,1,44,24)")
  fireEvent.pointerUp(viewport, { clientX: 430, clientY: 320 })
  view.rerender(tree({ ...input, brightness: 120 }))
  await awaitViewer(view)
  assert.equal(image.style.transform, "matrix(1,0,0,1,44,24)")
  fireEvent.click(view.getByRole("button", { name: messages.workspace.viewer.zoomIn }))
  await act(async () => { await new Promise(resolve => dom.window.requestAnimationFrame(resolve)) })
  const buttonScale = Math.round(1 / 1.048 * 1.02 * 100) / 100 * 1.048
  assert.ok(image.style.transform.startsWith(`matrix(${buttonScale},0,0,${buttonScale},`))
  const beforeResize = image.style.transform.split(",").slice(0, 4).join(",")
  await act(async () => {
    for (const observer of observers) if (observer.element === viewport) observer.callback([{ contentRect: { width: 1440, height: 900 } }])
    await new Promise(resolve => dom.window.requestAnimationFrame(resolve))
  })
  assert.equal(image.style.transform.split(",").slice(0, 4).join(","), beforeResize)
  fireEvent.click(view.getByRole("button", { name: messages.workspace.viewer.reload }))
  await awaitViewer(view); await frame()
  assert.equal(image.style.transform, "matrix(1.392,0,0,1.392,24,102)")
})

test("calibration updates retained line and circle items by frame and commits the final release before a pending frame", async () => {
  for (const marker of [props().marker, { kind: "circle", center: { x: 500, y: 250 }, edge: { x: 800, y: 250 }, radiusPx: 300 }]) {
    let renders = 0
    const changes = []
    const view = render(h(React.Profiler, { id: "calibration", onRender: () => renders++ }, h(CaseImageViewer, {
      name: "reference", coordinateSpace: "image-edges", brightness: 100, contrast: 100, inverted: false,
      rendering: { url: "data:image/png;base64,", widthPx: 1000, heightPx: 500 },
      editor: { kind: "calibration", editable: true, tool: "mark", onToolChange() {}, markerKind: marker.kind, marker,
        onMarkerChange(value) { changes.push(value) } },
    })))
    await awaitViewer(view); await frame()
    const surface = view.container.querySelector("[data-calibration-viewport]")
    const scope = runtime.getScope(surface.querySelector("canvas"))
    const line = scope.project.getItem({ name: "reference-line" }), circle = scope.project.getItem({ name: "calibration-circle" })
    const project = scope.project
    surface.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1048, height: 548 })
    fireEvent.pointerDown(surface, { button: 0, clientX: 224, clientY: 274 })
    const atStart = renders
    for (let i = 1; i <= 20; i++) fireEvent.pointerMove(surface, { clientX: 224 + i, clientY: 274 + i / 10 })
    assert.equal(renders, atStart)
    await frame()
    assert.equal(scope.project, project)
    assert.equal(scope.project.getItem({ name: "reference-line" }), line)
    assert.equal(scope.project.getItem({ name: "calibration-circle" }), circle)
    assert.ok(Math.abs(line.firstSegment.point.x - 220) < 1e-9)
    fireEvent.pointerMove(surface, { clientX: 254, clientY: 277 })
    fireEvent.pointerUp(surface, { clientX: 264.125, clientY: 278.375 })
    assert.equal(changes.length, 1)
    const start = marker.kind === "line" ? changes[0].start
      : { x: 2 * changes[0].center.x - changes[0].edge.x, y: 2 * changes[0].center.y - changes[0].edge.y }
    assert.ok(Math.abs(start.x - 240.125) < 1e-9)
    assert.ok(Math.abs(start.y - 254.375) < 1e-9)
    assert.deepEqual(marker.kind === "line" ? changes[0].end : changes[0].edge, { x: 800, y: 250 })
    await frame()
    assert.equal(changes.length, 1)
    view.unmount()
  }
})

test("calibration arc clicks do not toggle endpoint precision and arc drags retain the endpoint grab offset", async () => {
  const marker = { kind: "circle", center: { x: 500, y: 250 }, edge: { x: 650, y: 250 }, radiusPx: 150 }, changes = []
  const view = render(h(CaseImageViewer, { name: "arc", coordinateSpace: "image-edges", brightness: 100, contrast: 100, inverted: false,
    rendering: { url: "data:image/png;base64,", widthPx: 1000, heightPx: 500 },
    editor: { kind: "calibration", editable: true, tool: "mark", onToolChange() {}, markerKind: "circle", marker,
      onMarkerChange: value => changes.push(value) } }))
  await awaitViewer(view)
  const surface = view.container.querySelector("[data-calibration-viewport]")
  fireEvent.pointerDown(surface, { button: 0, clientX: 524, clientY: 424 })
  fireEvent.pointerUp(surface, { clientX: 524, clientY: 424 })
  assert.equal(runtime.item(view, "start").radius, 20)
  assert.equal(runtime.item(view, "end").radius, 20)
  assert.equal(changes.length, 0)
  fireEvent.pointerDown(surface, { button: 0, clientX: 524, clientY: 424 })
  fireEvent.pointerUp(surface, { clientX: 525.25, clientY: 423.5 })
  assert.equal(changes.length, 1)
  const start = { x: 2 * changes[0].center.x - changes[0].edge.x, y: 2 * changes[0].center.y - changes[0].edge.y }
  assert.deepEqual(start, { x: 351.25, y: 249.5 })
  assert.deepEqual(changes[0].edge, marker.edge)
})

test("raster host stays mounted without a selected tool and across URL/tool changes, including TPLO in the same canvas", async () => {
  const input = { name: "raster-host", brightness: 100, contrast: 100, inverted: false, interactionKey: "raster-image",
    rendering: { url: "data:image/png;base64,", widthPx: 1000, heightPx: 500 }, editor: { kind: "none" } }
  const view = render(h(CaseImageViewer, input))
  await awaitViewer(view)
  await waitFor(() => assert.ok(view.container.querySelector("canvas")))
  const canvas = view.container.querySelector("canvas")
  assert.equal(view.container.querySelectorAll("canvas").length, 1)
  assert.equal(view.container.querySelector("img"), null)
  assert.ok(view.getByRole("img", { name: "Radiografia raster-host" }))
  view.rerender(h(CaseImageViewer, { ...input, rendering: { ...input.rendering, url: "https://storage.invalid/renewed.png" },
    editor: { kind: "calibration", editable: true, tool: "mark", onToolChange() {}, markerKind: "line", marker: props().marker, onMarkerChange() {} } }))
  await awaitViewer(view)
  assert.equal(view.container.querySelector("canvas"), canvas)
  assert.equal(view.container.querySelector("img"), null)
  const simulation = { id: "simulation", source: "preview", originPointsPx: [{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 200, y: 200 }],
    pointsPx: [{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 200, y: 200 }], matrix: [[1, 0, 0], [0, 1, 0]] }
  view.rerender(h(CaseImageViewer, { ...input, simulation }))
  await awaitViewer(view)
  assert.equal(view.container.querySelector("canvas"), canvas)
  assert.equal(view.container.querySelectorAll("img").length, 0)
  assert.equal(Boolean(view.container.querySelector("[data-tplo-texture]")), false)
  assert.equal(Boolean(view.container.querySelector("[data-tplo-simulation-contour]")), false)
  view.rerender(h(CaseImageViewer, input))
  await awaitViewer(view)
  assert.equal(view.container.querySelector("canvas"), canvas)
  assert.equal(view.container.querySelector("img"), null)
})

test("renewing an asset URL preserves a precise drag because the original image matrix did not change", async () => {
  const changes = [], editor = { kind: "calibration", editable: true, tool: "mark", onToolChange() {}, markerKind: "line",
    marker: props().marker, onMarkerChange: value => changes.push(value) }
  const input = { name: "renewal", brightness: 100, contrast: 100, inverted: false, interactionKey: "same-matrix",
    coordinateSpace: "image-edges", rendering: { url: "https://storage.invalid/a.png", widthPx: 1000, heightPx: 500 }, editor }
  const view = render(h(CaseImageViewer, input))
  await awaitViewer(view)
  await waitFor(() => assert.equal(Boolean(view.container.querySelector("[data-calibration-handle]")), false))
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  fireEvent.pointerDown(viewport, { button: 0, clientX: 224, clientY: 274 })
  view.rerender(h(CaseImageViewer, { ...input, rendering: { ...input.rendering, url: "https://storage.invalid/b.png" } }))
  await awaitViewer(view)
  fireEvent.pointerMove(viewport, { clientX: 234.25, clientY: 284.5 })
  fireEvent.pointerUp(viewport, { clientX: 234.25, clientY: 284.5 })
  assert.equal(changes.length, 1)
  assert.ok(Math.abs(changes[0].start.x - 210.25) < 1e-9)
  assert.ok(Math.abs(changes[0].start.y - 260.5) < 1e-9)
})

test("Paper TPLO preserves the precise grab offset and clinical source geometry without rendering editable SVG", async () => {
  const changes = [], initial = { center: { x: 0.5, y: 0.5 }, edge: { x: 0.75, y: 0.5 },
    fragment: [{ x: 0.25, y: 0.25 }, { x: 0.75, y: 0.25 }, { x: 0.75, y: 0.75 }], fragmentClosed: true }
  function Harness({ editable = true }) {
    const [geometry, setGeometry] = React.useState(initial)
    return h(CaseImageViewer, { name: "TPLO", brightness: 100, contrast: 100, inverted: false, coordinateSpace: "image-edges",
      rendering: { url: "https://storage.invalid/tplo.png", widthPx: 1000, heightPx: 500 },
      editor: { kind: "tplo", id: "cut", baseRevision: 4, contextGeneration: 1, geometry, editable, tool: "mark", onToolChange() {},
        onGeometryChange(value) { changes.push(value); setGeometry(value) } } })
  }
  const tree = render(h(Harness))
  await awaitViewer(tree)
  await waitFor(() => assert.equal(Boolean(tree.container.querySelector("[data-tplo-draft]")), false))
  assert.equal(tree.container.querySelectorAll("canvas").length, 1)
  assert.equal(tree.container.querySelectorAll("img").length, 0)
  const surface = tree.container.querySelector("[data-calibration-viewport]")
  fireEvent.pointerDown(surface, { button: 0, clientX: 530, clientY: 275 })
  fireEvent.pointerMove(surface, { clientX: 540.25, clientY: 280.5 })
  fireEvent.pointerUp(surface, { clientX: 540.25, clientY: 280.5 })
  assert.equal(changes.length, 1)
  assert.ok(Math.abs(changes[0].center.x - 0.51025) < 1e-9)
  assert.ok(Math.abs(changes[0].center.y - 0.511) < 1e-9)
  assert.deepEqual(changes[0].fragment, initial.fragment)
  tree.rerender(h(Harness, { editable: false }))
  await awaitViewer(tree)
  fireEvent.pointerDown(surface, { button: 0, clientX: 534.25, clientY: 279.5 })
  fireEvent.pointerMove(surface, { clientX: 545, clientY: 289 })
  fireEvent.pointerUp(surface, { clientX: 545, clientY: 289 })
  assert.equal(changes.length, 1)
})

test("typed saved TPLO graphics select through their Paper target while hidden and locked objects keep the existing guards", async () => {
  const selected = [], origin = { center: { x: 0.5, y: 0.5 }, edge: { x: 0.75, y: 0.5 }, fragment: null }
  const object = { object: { id: "cut", type: "TPLO", visible: true, locked: false }, origin,
    measurement: { status: "available", radiusMm: 25, rotationDegrees: 17 }, simulation: { status: "unavailable" }, ambiguous: false, revision: 4 }
  const input = { name: "saved TPLO", brightness: 100, contrast: 100, inverted: false, coordinateSpace: "image-edges",
    rendering: { url: "https://storage.invalid/tplo.png", widthPx: 1000, heightPx: 500 },
    tploOverlay: { objects: [object], selectedId: null },
    editor: { kind: "tplo-select", picking: { objects: [{ ...origin, id: "cut" }], selectedId: null, enabled: true, onSelect: id => selected.push(id) } } }
  const tree = render(h(CaseImageViewer, input))
  await awaitViewer(tree)
  await waitFor(() => assert.equal(Boolean(tree.container.querySelector("[data-tplo-overlay]")), false))
  const surface = tree.container.querySelector("[data-calibration-viewport]")
  fireEvent.pointerDown(surface, { button: 0, clientX: 524, clientY: 274 })
  fireEvent.pointerUp(surface, { clientX: 524, clientY: 274 })
  assert.deepEqual(selected, ["cut"])
  for (const locked of [true, false]) {
    const visible = locked
    tree.rerender(h(CaseImageViewer, { ...input, tploOverlay: { ...input.tploOverlay, objects: [{ ...object, object: { ...object.object, locked, visible } }] },
      editor: { ...input.editor, picking: { ...input.editor.picking, objects: [{ ...origin, id: "cut", locked, visible }] } } }))
  await awaitViewer(tree)
    fireEvent.pointerDown(surface, { button: 0, clientX: 524, clientY: 274 })
    fireEvent.pointerUp(surface, { clientX: 524, clientY: 274 })
  }
  assert.deepEqual(selected, ["cut"])
})

test("raster host keeps its project while updating the asset and disposes a pending decode under StrictMode", async () => {
  const input = props(), states = [], originalCreate = document.createElement.bind(document), images = []
  let complete
  document.createElement = (tag, options) => {
    const element = originalCreate(tag, options)
    if (tag === "img") {
      Object.defineProperties(element, { naturalWidth: { value: 2 }, naturalHeight: { value: 1 } })
      element.decode = () => new Promise(resolve => { complete = resolve })
      images.push(element)
    }
    if (tag === "canvas") element.getContext = () => ({ drawImage() {},
      getImageData: () => ({ width: 2, height: 1, data: new Uint8ClampedArray([0, 100, 200, 255, 255, 128, 64, 255]) }),
      createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }), putImageData() {} })
    return element
  }
  try {
    const raster = { owner: "raster-owner", url: "https://storage.invalid/a.png", widthPx: 1000, heightPx: 500, brightness: 100, contrast: 100, inverted: false }
    const tree = value => h(React.StrictMode, null, h(ViewerPaperMarkerOverlay, { ...input, raster: value, onRasterState: state => states.push(state) }))
    const view = render(tree(raster))
  await awaitViewer(view)
    await waitFor(() => assert.equal(images.length, 1))
    const scene = input.sceneRef.current
    images[0].onload(); await act(async () => { complete(); await Promise.resolve() })
    assert.equal(scene.getRasterState().status, "ready")
    view.rerender(tree({ ...raster, url: "https://storage.invalid/b.png" }))
  await awaitViewer(view)
    assert.equal(input.sceneRef.current, scene)
    assert.equal(scene.getRasterState().retained, true)
    images[1].onload()
    const count = states.length
    view.unmount()
    await act(async () => { complete(); await Promise.resolve() })
    assert.equal(input.sceneRef.current, null)
    assert.equal(states.length, count)
  } finally { document.createElement = originalCreate }
})

test("camera bridge rotates inverse input, isolates context sessions and preserves a shared image snapshot across remounts", async () => {
  let api
  const store = new ViewerCameraStore(), context = {}, oldContext = {}
  function Harness({ imageKey = "a", workspace = context }) {
    const viewportRef = React.useRef(null), imageRef = React.useRef(null)
    api = useViewerCamera({ context: workspace, imageKey, widthPx: 1000, heightPx: 500, mirrored: false,
      viewportRef, cameraStore: workspace === context ? store : undefined })
    return h("div", { ref: viewportRef }, h("div", { ref: imageRef }))
  }
  const view = render(h(React.StrictMode, null, h(Harness)))
  await awaitViewer(view)
  const first = api
  act(() => { api.dispatch({ type: "rotate", degrees: 90 }); api.dispatch({ type: "pan", delta: { x: 50, y: -25 } }) })
  await act(async () => { await new Promise(resolve => dom.window.requestAnimationFrame(resolve)) })
  const expected = api.presentation.getSnapshot()
  const surface = view.container.firstChild
  surface.getBoundingClientRect = () => ({ left: 100, top: 50 })
  const input = api.input({ clientX: 674, clientY: 499 })
  // Current center is (525,300); CSS center=(524,274), plus surface origin.
  assert.ok(Number.isFinite(input.point.x) && Number.isFinite(input.point.y))
  view.rerender(h(React.StrictMode, null, h(Harness, { imageKey: "b" })))
  await awaitViewer(view)
  act(() => first.dispatch({ type: "zoom", referenceZoom: 10 }))
  assert.equal(api.presentation.getSnapshot().rotation, 0)
  view.rerender(h(React.StrictMode, null, h(Harness, { imageKey: "a" })))
  await awaitViewer(view)
  assert.deepEqual(api.presentation.getSnapshot().center, expected.center)
  assert.equal(api.presentation.getSnapshot().rotation, 90)
  view.unmount()
  const remount = render(h(Harness))
  await awaitViewer(remount)
  assert.equal(api.presentation.getSnapshot().rotation, 90)
  remount.rerender(h(Harness, { workspace: oldContext }))
  await awaitViewer(remount)
  assert.equal(api.presentation.getSnapshot().rotation, 0)
})

test("Canvas failure blocks editing without SVG and retry restores the same image and camera", async () => {
  const original = dom.window.HTMLCanvasElement.prototype.getContext, changes = []
  dom.window.HTMLCanvasElement.prototype.getContext = () => null
  try {
    const view = render(h(CaseImageViewer, { name: "unavailable", brightness: 100, contrast: 100, inverted: false, mirrored: true,
      rendering: { url: "data:image/png;base64,", widthPx: 1000, heightPx: 500 },
      editor: { kind: "calibration", editable: true, tool: "mark", onToolChange() {}, markerKind: "line", marker: props().marker, onMarkerChange: value => changes.push(value) } }))
  await awaitViewer(view)
    await waitFor(() => assert.ok(view.getByRole("button", { name: messages.workspace.viewer.retry })))
    const viewport = view.container.querySelector("[data-calibration-viewport]")
    assert.equal(viewport.getAttribute("aria-disabled"), "true")
    assert.equal(viewport.querySelectorAll("svg, img").length, 0)
    fireEvent.pointerDown(viewport, { button: 0, clientX: 824, clientY: 274 })
    fireEvent.pointerMove(viewport, { clientX: 834, clientY: 280 })
    fireEvent.pointerUp(viewport, { clientX: 834, clientY: 280 })
    fireEvent.keyDown(viewport, { key: "ArrowRight" })
    assert.deepEqual(changes, [])
    const retry = view.getByRole("button", { name: messages.workspace.viewer.retry })
    retry.focus(); assert.equal(document.activeElement, retry)
    dom.window.HTMLCanvasElement.prototype.getContext = original
    fireEvent.click(retry)
    await awaitViewer(view)
    assert.equal(viewport.getAttribute("aria-disabled"), "false")
    assert.equal(runtime.matrix(view), "matrix(-1,0,0,1,1024,24)")
    assert.equal(viewport.querySelectorAll("canvas").length, 1)
    assert.equal(viewport.querySelectorAll("svg, img").length, 0)
    assert.deepEqual(changes, [])
    view.unmount()
  } finally { dom.window.HTMLCanvasElement.prototype.getContext = original }
})

test("review: mirror changes made while suspended are applied on resume and cached-image reopen", async () => {
  let api
  const store = new ViewerCameraStore()
  function Harness({ mirrored = true, imageKey = "review-mirror" }) {
    const viewportRef = React.useRef(null), imageRef = React.useRef(null)
    api = useViewerCamera({ imageKey, widthPx: 1000, heightPx: 500, mirrored, viewportRef, cameraStore: store })
    return h("div", { ref: viewportRef }, h("div", { ref: imageRef }))
  }
  const view = render(h(Harness))
  await awaitViewer(view)
  const resize = size => act(() => { for (const observer of observers) observer.callback([{ contentRect: size }]) })
  assert.equal(api.presentation.getSnapshot().mirrored, true)
  resize({ width: 0, height: 0 })
  view.rerender(h(Harness, { mirrored: false }))
  await awaitViewer(view)
  resize({ width: 1048, height: 548 })
  assert.equal(api.presentation.getSnapshot().mirrored, false)
  view.unmount()
  render(h(Harness, { mirrored: true }))
  assert.equal(api.presentation.getSnapshot().mirrored, true)
})

test("review: pan without an editable tool stops on blur or hidden and cannot resume from an old pointer", async () => {
  const view = render(h(CaseImageViewer, { name: "read-only", brightness: 100, contrast: 100, inverted: false,
    rendering: { url: "data:image/png;base64,", widthPx: 1000, heightPx: 500 }, editor: { kind: "none" } }))
  await awaitViewer(view)
  const surface = view.container.querySelector("[data-calibration-viewport]"), image = cameraImage(view)
  for (const trigger of [() => fireEvent(window, new dom.window.Event("blur")), () => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true })
    fireEvent(document, new dom.window.Event("visibilitychange"))
    Object.defineProperty(document, "hidden", { configurable: true, value: false })
  }]) {
    fireEvent.pointerDown(surface, { button: 0, clientX: 400, clientY: 300 })
    fireEvent.pointerMove(surface, { clientX: 430, clientY: 320 })
    trigger()
    await act(async () => { await new Promise(resolve => dom.window.requestAnimationFrame(resolve)) })
    const settled = image.style.transform
    fireEvent.pointerMove(surface, { clientX: 800, clientY: 600 })
    await act(async () => { await new Promise(resolve => dom.window.requestAnimationFrame(resolve)) })
    assert.equal(image.style.transform, settled)
  }
})

test("review: a StrictMode workspace owner and delayed ResizeObserver retain the current camera across viewer remounts", async () => {
  const previousObserver = globalThis.ResizeObserver, pending = []
  globalThis.ResizeObserver = class {
    constructor(callback) { this.callback = callback; this.active = true; pending.push(this) }
    observe() {}
    disconnect() { this.active = false }
  }
  let api
  function Viewer({ store }) {
    const viewportRef = React.useRef(null), imageRef = React.useRef(null)
    api = useViewerCamera({ imageKey: "strict-owner", widthPx: 1000, heightPx: 500, mirrored: true,
      cameraStore: store, viewportRef })
    return h("div", { ref: viewportRef }, h("div", { ref: imageRef }))
  }
  function Workspace({ visible = true }) {
    const store = React.useMemo(() => new ViewerCameraStore(), [])
    React.useEffect(() => () => store.clear(), [store])
    return visible ? h(Viewer, { store }) : null
  }
  const deliverLayout = () => act(() => { for (const observer of pending) if (observer.active)
    observer.callback([{ contentRect: { width: 1048, height: 548 } }]) })
  try {
    const view = render(h(React.StrictMode, null, h(Workspace)))
  await awaitViewer(view)
    assert.equal(api.presentation.getSnapshot(), null)
    deliverLayout()
    act(() => api.dispatch({ type: "pan", delta: { x: 50, y: 25 } }))
    const before = api.presentation.getSnapshot()
    assert.ok(before); assert.equal(before.mirrored, true)
    view.rerender(h(React.StrictMode, null, h(Workspace, { visible: false })))
  await awaitViewer(view)
    view.rerender(h(React.StrictMode, null, h(Workspace)))
  await awaitViewer(view)
    deliverLayout()
    assert.deepEqual(api.presentation.getSnapshot().center, before.center)
    assert.equal(api.presentation.getSnapshot().mirrored, true)
    view.unmount()
  } finally { globalThis.ResizeObserver = previousObserver }
})

test("review: resize invalidates a calibration drag instead of moving its point through a changed camera", async () => {
  const changes = []
  const view = render(h(CaseImageViewer, { name: "resize-edit", coordinateSpace: "image-edges", brightness: 100, contrast: 100, inverted: false,
    rendering: { url: "data:image/png;base64,", widthPx: 1000, heightPx: 500 },
    editor: { kind: "calibration", editable: true, tool: "mark", onToolChange() {}, markerKind: "line", marker: props().marker,
      onMarkerChange: value => changes.push(value) } }))
  await awaitViewer(view)
  await waitFor(() => assert.equal(Boolean(view.container.querySelector("[data-calibration-handle]")), false))
  const surface = view.container.querySelector("[data-calibration-viewport]")
  fireEvent.pointerDown(surface, { button: 0, clientX: 224, clientY: 274 })
  act(() => { for (const observer of observers) if (observer.element === surface)
    observer.callback([{ contentRect: { width: 1440, height: 900 } }]) })
  fireEvent.pointerMove(surface, { clientX: 234, clientY: 284 })
  fireEvent.pointerUp(surface, { clientX: 234, clientY: 284 })
  assert.equal(changes.length, 0)
})

test("navigation cancels a precise clinical drag on the second touch and cannot commit until all fingers lift", async () => {
  const changes = []
  const view = render(h(CaseImageViewer, { name: "multi-touch", coordinateSpace: "image-edges", brightness: 100, contrast: 100, inverted: false,
    rendering: { url: "data:image/png;base64,", widthPx: 1000, heightPx: 500 },
    editor: { kind: "calibration", editable: true, tool: "mark", onToolChange() {}, markerKind: "line", marker: props().marker,
      onMarkerChange: value => changes.push(value) } }))
  await awaitViewer(view)
  await waitFor(() => assert.ok(view.container.querySelector("[data-paper-marker-overlay]")))
  const surface = view.container.querySelector("[data-calibration-viewport]")
  function touch(type, id, x = 224, y = 274) {
    const event = new dom.window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y })
    Object.defineProperties(event, { pointerId: { value: id }, pointerType: { value: "touch" } })
    fireEvent(surface, event)
  }
  touch("pointerdown", 1); touch("pointermove", 1, 230.25, 280.5)
  touch("pointerdown", 2, 500, 300)
  touch("pointerup", 2, 500, 300)
  touch("pointermove", 1, 250, 300); touch("pointerup", 1, 250, 300)
  assert.equal(changes.length, 0)
  touch("pointerdown", 3); touch("pointermove", 3, 224.25, 274.5); touch("pointerup", 3, 224.25, 274.5)
  assert.equal(changes.length, 1)
  assert.deepEqual(changes[0].start, { x: 200.25, y: 250.5 })
})

test("navigation StrictMode and owner replacement leave exactly one live Manager, then none after unmount", async () => {
  const Hammer = (await import("hammerjs")).default, Original = Hammer.Manager, managers = []
  Hammer.Manager = class extends Original { constructor(...args) { super(...args); managers.push(this) } }
  function Harness({ owner }) {
    const surfaceRef = React.useRef(null)
    useViewerNavigation({ surfaceRef, owner, enabled: true, getCamera: () => null, interrupt() {} })
    return h("div", { ref: surfaceRef })
  }
  try {
    const view = render(h(React.StrictMode, null, h(Harness, { owner: {} })))
  await awaitViewer(view)
    await waitFor(() => assert.equal(managers.filter(manager => manager.element).length, 1))
    const first = managers.find(manager => manager.element)
    view.rerender(h(React.StrictMode, null, h(Harness, { owner: {} })))
  await awaitViewer(view)
    await waitFor(() => assert.equal(managers.filter(manager => manager.element).length, 1))
    assert.equal(first.element, null)
    view.unmount()
    assert.equal(managers.filter(manager => manager.element).length, 0)
  } finally { Hammer.Manager = Original }
})

test("multi-touch preserves an unfinished TPA and blocks pointer/keyboard placement until all fingers lift", async () => {
  const placed = [], changes = []
  const placement = { activePoint: "plateau_caudal", landmarks: {
    method: "CONVENTIONAL_FULL_MECHANICAL_AXIS_V1", plateau_cranial: { x: 0.2, y: 0.2 } } }
  const original = structuredClone(placement)
  const view = render(h(CaseImageViewer, { name: "partial-TPA", coordinateSpace: "image-edges", brightness: 100, contrast: 100, inverted: false,
    rendering: { url: "data:image/png;base64,", widthPx: 1000, heightPx: 500 },
    editor: { kind: "landmarks", editable: true, tool: "mark", onToolChange() {}, geometry: null, placement,
      baseRevision: 1, contextGeneration: 1, onPlacePoint: (...args) => placed.push(args), onGeometryChange: value => changes.push(value) } }))
  await awaitViewer(view)
  const surface = view.container.querySelector("[data-calibration-viewport]")
  function touch(type, id) {
    const event = new dom.window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: 424, clientY: 174 })
    Object.defineProperties(event, { pointerId: { value: id }, pointerType: { value: "touch" } })
    fireEvent(surface, event)
  }
  touch("pointerdown", 1); touch("pointerdown", 2); touch("pointerup", 2)
  touch("pointermove", 1)
  fireEvent.keyDown(surface, { key: "ArrowRight" }); fireEvent.keyDown(surface, { key: "Enter" })
  touch("pointerup", 1)
  assert.equal(placed.length, 0); assert.equal(changes.length, 0)
  assert.deepEqual(placement, original)
  touch("pointerdown", 3); touch("pointerup", 3)
  assert.deepEqual(placed, [[{ x: 0.4, y: 0.3 }, "plateau_caudal"]])
})

test("viewer toolbar: interaction menu selects tools, restores focus and keeps keyboard navigation outside the canvas", async () => {
  const calls = [], labels = messages.workspace.viewer
  function Harness() {
    const [tool, setTool] = React.useState("mark")
    return h(ViewerTopToolbar, {
      label: labels.tools, tool, toolActive: true, readOnly: false, disabled: false,
      markLabel: labels.selectAdjust, panLabel: labels.pan, panHint: labels.panHint, toolsLabel: labels.interactionTools,
      onMark: () => { calls.push("mark"); setTool("mark") }, onPan: () => { calls.push("pan"); setTool("pan") },
      downloadLabel: labels.download, downloadHint: labels.downloadHint, downloadDisabled: false, downloading: false, onDownload: () => calls.push("download"),
      reloadLabel: labels.reload, reloadHint: labels.reloadHint, reloadDisabled: true, reloading: false, onReload: () => calls.push("reload"),
      fullscreenLabel: labels.fullscreen, fullscreen: false, onFullscreen: () => calls.push("fullscreen"), portalContainer: document.body,
    })
  }
  const view = render(h(Harness)), trigger = view.getByRole("button", { name: labels.interactionTools })
  fireEvent.keyDown(trigger, { key: "ArrowDown" })
  await waitFor(() => assert.ok(view.getByRole("menuitemradio", { name: labels.pan })))
  assert.equal(view.getByRole("menuitemradio", { name: labels.selectAdjust }).getAttribute("aria-checked"), "true")
  fireEvent.click(view.getByRole("menuitemradio", { name: labels.pan }))
  await waitFor(() => assert.equal(view.queryByRole("menu"), null))
  assert.deepEqual(calls, ["pan"])
  assert.equal(view.getByRole("button", { name: labels.pan }).getAttribute("aria-pressed"), "true")
  const download = view.getByRole("button", { name: labels.download })
  fireEvent.keyDown(download, { key: "ArrowRight" })
  assert.equal(document.activeElement === view.getByRole("button", { name: labels.fullscreen }), true)
  fireEvent.keyDown(document.activeElement, { key: "Home" })
  assert.equal(document.activeElement === view.getByRole("button", { name: labels.pan }), true)
  fireEvent.keyDown(trigger, { key: "ArrowDown" })
  await waitFor(() => assert.ok(view.getByRole("menu")))
  fireEvent.keyDown(view.getByRole("menu"), { key: "Escape" })
  await waitFor(() => assert.equal(view.queryByRole("menu"), null))
  await waitFor(() => assert.equal(document.activeElement === trigger, true))
  assert.deepEqual(calls, ["pan"])
})

test("viewer download: JPG captures the current scene and ignores encoding completed after an image switch", async () => {
  const labels = messages.workspace.viewer, view = render(h(CaseImageViewer, zoomInput({ name: "Joelho.dcm" })))
  await awaitViewer(view)
  const prototype = dom.window.HTMLCanvasElement.prototype, context = prototype.getContext, toBlob = prototype.toBlob
  const createUrl = window.URL.createObjectURL, revokeUrl = window.URL.revokeObjectURL, click = dom.window.HTMLAnchorElement.prototype.click
  const timeout = window.setTimeout, snapshots = [], downloads = [], revoked = [], encodings = []
  const source = view.container.querySelector("canvas[data-paper-marker-overlay]")
  prototype.getContext = function (...args) {
    const result = context.apply(this, args)
    result.fillRect = () => {}
    result.drawImage = canvas => snapshots.push(canvas)
    return result
  }
  prototype.toBlob = function (callback, type, quality) { encodings.push({ callback, type, quality, width: this.width, height: this.height }) }
  window.URL.createObjectURL = blob => { assert.equal(blob.type, "image/jpeg"); return "blob:viewer-jpg" }
  window.URL.revokeObjectURL = url => revoked.push(url)
  dom.window.HTMLAnchorElement.prototype.click = function () { downloads.push({ name: this.download, href: this.href }) }
  window.setTimeout = (callback, delay, ...args) => { if (delay === 1000) { callback(); return 0 }; return timeout.call(window, callback, delay, ...args) }
  try {
    const download = view.getByRole("button", { name: labels.download })
    fireEvent.click(download)
    assert.equal(download.disabled, true)
    assert.equal(snapshots.at(-1) === source, true)
    assert.deepEqual({ ...encodings[0], callback: null }, { callback: null, type: "image/jpeg", quality: 0.95, width: source.width, height: source.height })
    await act(async () => encodings[0].callback(new Blob(["jpg"], { type: "image/jpeg" })))
    assert.deepEqual(downloads, [{ name: "Joelho.jpg", href: "blob:viewer-jpg" }])
    assert.deepEqual(revoked, ["blob:viewer-jpg"])
    assert.equal(download.disabled, false)
    fireEvent.click(download)
    view.rerender(h(CaseImageViewer, zoomInput({ interactionKey: "other-jpg-image", name: "Outra.png" })))
    await awaitViewer(view)
    await act(async () => encodings[1].callback(new Blob(["jpg"], { type: "image/jpeg" })))
    assert.equal(downloads.length, 1)
    fireEvent.click(view.getByRole("button", { name: labels.download }))
    await act(async () => encodings[2].callback(null))
    await waitFor(() => assert.ok(toast.getToasts().some(item => item.title === labels.downloadErrorTitle && item.description === labels.downloadError)))
    assert.equal(view.queryByRole("alert") === null, true, "download errors belong to Sonner, not the canvas")
    assert.equal(view.getByRole("button", { name: labels.download }).disabled, false)
  } finally {
    prototype.getContext = context; prototype.toBlob = toBlob
    window.URL.createObjectURL = createUrl; window.URL.revokeObjectURL = revokeUrl
    dom.window.HTMLAnchorElement.prototype.click = click; window.setTimeout = timeout
  }
})

const zoomInput = (extra = {}) => ({ name: "zoom", coordinateSpace: "image-edges", brightness: 100, contrast: 100, inverted: false,
  interactionKey: "zoom-a", rendering: { url: "data:image/png;base64,", widthPx: 1000, heightPx: 500 }, editor: { kind: "none" }, ...extra })
const frame = () => act(async () => { await new Promise(resolve => dom.window.requestAnimationFrame(resolve)) })
const coefficients = image => image.style.transform.slice(7, -1).split(",").map(Number)

test("wheel cancels page scrolling synchronously only on its surface and keeps camera center without clinical writes", async () => {
  const view = render(h(CaseImageViewer, zoomInput()))
  await awaitViewer(view)
  const surface = view.container.querySelector("[data-calibration-viewport]"), image = cameraImage(view)
  const button = document.createElement("button"); surface.append(button)
  const blocked = new dom.window.WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100, clientX: 900, clientY: 500 })
  fireEvent(button, blocked); assert.equal(blocked.defaultPrevented, false)
  const outside = new dom.window.WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100 })
  fireEvent(view.container.querySelector("[role=toolbar]"), outside); assert.equal(outside.defaultPrevented, false)
  const horizontal = new dom.window.WheelEvent("wheel", { bubbles: true, cancelable: true, deltaX: 100 })
  fireEvent(surface, horizontal); assert.equal(horizontal.defaultPrevented, false)
  const event = new dom.window.WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100, clientX: 900, clientY: 500, ctrlKey: true, deltaMode: 1 })
  fireEvent(surface, event); assert.equal(event.defaultPrevented, true)
  await waitFor(() => assert.ok(coefficients(image)[0] > 1))
  const [scale, , , , x, y] = coefficients(image)
  assert.ok(Math.abs(x - (524 - scale * 500)) < 1e-8)
  assert.ok(Math.abs(y - (274 - scale * 250)) < 1e-8)
  view.unmount(); await frame()
})

test("zoom buttons hold continuously, release/leave stop them and the pointer click does not apply an extra step", async () => {
  const view = render(h(CaseImageViewer, zoomInput()))
  await awaitViewer(view)
  const image = cameraImage(view), button = view.getByRole("button", { name: messages.workspace.viewer.zoomIn })
  assert.equal(button.disabled, false)
  fireEvent.pointerDown(button, { button: 0 })
  await frame(); await frame()
  assert.ok(coefficients(image)[0] > 1)
  fireEvent.pointerUp(button)
  const stopped = image.style.transform
  fireEvent.click(button, { detail: 1 })
  await frame(); await frame()
  assert.equal(image.style.transform, stopped)
  fireEvent.pointerDown(button, { button: 0 }); await frame()
  fireEvent.pointerLeave(button)
  const left = image.style.transform
  await frame(); await frame(); assert.equal(image.style.transform, left)
  fireEvent.keyDown(button, { key: " " }); await frame()
  fireEvent.keyUp(window, { key: " " })
  const spaceStopped = image.style.transform
  fireEvent.click(button, { detail: 0 }); await frame()
  assert.equal(image.style.transform, spaceStopped)
  fireEvent.pointerDown(button, { button: 0 }); await frame()
  fireEvent.pointerUp(window)
  const windowStopped = image.style.transform
  await frame(); assert.equal(image.style.transform, windowStopped)
})

test("viewer +/- keyboard holds end on window keyup/blur and protect forms and menus", async () => {
  const view = render(h(CaseImageViewer, zoomInput({ editorControls: h("input", { "aria-label": "protected-field" }) })))
  await awaitViewer(view)
  const surface = view.container.querySelector("[data-calibration-viewport]"), image = cameraImage(view)
  const protectedEvent = new dom.window.KeyboardEvent("keydown", { key: "+", bubbles: true, cancelable: true })
  fireEvent(view.getByRole("textbox"), protectedEvent); assert.equal(protectedEvent.defaultPrevented, false)
  const start = new dom.window.KeyboardEvent("keydown", { key: "=", bubbles: true, cancelable: true })
  fireEvent(surface, start); assert.equal(start.defaultPrevented, true)
  fireEvent.keyDown(surface, { key: "=", repeat: true }); await frame(); await frame()
  fireEvent.keyUp(window, { key: "=" })
  const stopped = image.style.transform
  await frame(); assert.equal(image.style.transform, stopped)
  fireEvent.keyDown(surface, { key: "_" }); await frame()
  fireEvent(window, new dom.window.Event("blur"))
  const blurred = image.style.transform
  await frame(); assert.equal(image.style.transform, blurred)
  fireEvent.keyDown(surface, { key: "+" }); await frame(); fireEvent.keyDown(surface, { key: "Escape" })
  const escaped = image.style.transform
  await frame(); assert.equal(image.style.transform, escaped)
})

test("background doubletap uses Hammer once, while a clinical handle and partial creation never zoom", async () => {
  const view = render(h(CaseImageViewer, zoomInput()))
  await awaitViewer(view)
  await frame()
  const surface = view.container.querySelector("[data-calibration-viewport]"), image = cameraImage(view)
  for (let i = 0; i < 2; i++) {
    fireEvent.pointerDown(surface, { button: 0, clientX: 900, clientY: 400 })
    fireEvent.pointerUp(surface, { clientX: 900, clientY: 400 })
  }
  await frame()
  assert.ok(Math.abs(coefficients(image)[0] - 1.2) < 1e-8)
  view.unmount()
  const changes = []
  const edit = render(h(CaseImageViewer, zoomInput({ editor: { kind: "distance", id: "doubletap-target", intent: "update", editable: true, tool: "mark", onToolChange() {},
    geometry: { start: { x: 0.2, y: 0.5 }, end: { x: 0.8, y: 0.5 } }, onGeometryChange: value => changes.push(value) } })))
  await awaitViewer(edit)
  await waitFor(() => {
    assert.ok(edit.container.querySelector("[data-paper-marker-overlay]"))
    assert.equal(Boolean(edit.container.querySelector("[data-calibration-handle]")), false)
  })
  const target = edit.container.querySelector("[data-calibration-viewport]"), editedImage = cameraImage(edit)
  for (let i = 0; i < 2; i++) {
    fireEvent.pointerDown(target, { button: 0, clientX: 224, clientY: 274 })
    fireEvent.pointerUp(target, { clientX: 224, clientY: 274 })
  }
  await frame(); assert.equal(coefficients(editedImage)[0], 1); assert.equal(changes.length, 0)
  edit.unmount()
  const placed = []
  const partial = render(h(CaseImageViewer, zoomInput({ editor: { kind: "landmarks", editable: true, tool: "mark", onToolChange() {},
    geometry: null, baseRevision: 1, contextGeneration: 1, placement: { activePoint: "plateau_caudal", landmarks: {
      method: "CONVENTIONAL_FULL_MECHANICAL_AXIS_V1", plateau_cranial: { x: 0.2, y: 0.2 } } },
    onPlacePoint: value => placed.push(value), onGeometryChange() {} } })))
  await awaitViewer(partial)
  await frame()
  const partialSurface = partial.container.querySelector("[data-calibration-viewport]")
  for (let i = 0; i < 2; i++) {
    fireEvent.pointerDown(partialSurface, { button: 0, clientX: 800, clientY: 400 })
    fireEvent.pointerUp(partialSurface, { clientX: 800, clientY: 400 })
  }
  await frame(); assert.equal(coefficients(cameraImage(partial))[0], 1)
  assert.equal(placed.length, 2)
})

test("wheel interrupts a clinical drag before changing its inverse and cannot commit the discarded preview", async () => {
  const changes = []
  const view = render(h(CaseImageViewer, zoomInput({ editor: { kind: "calibration", editable: true, tool: "mark", onToolChange() {},
    markerKind: "line", marker: props().marker, onMarkerChange: value => changes.push(value) } })))
  await awaitViewer(view)
  await waitFor(() => assert.ok(view.container.querySelector("[data-paper-marker-overlay]")))
  const surface = view.container.querySelector("[data-calibration-viewport]")
  let released = false
  surface.hasPointerCapture = () => true
  surface.releasePointerCapture = () => { released = true }
  fireEvent.pointerDown(surface, { button: 0, clientX: 224, clientY: 274 })
  fireEvent.pointerMove(surface, { clientX: 230, clientY: 280 })
  fireEvent.wheel(surface, { deltaY: -100 })
  assert.equal(released, true)
  fireEvent.lostPointerCapture(surface)
  await waitFor(() => assert.ok(coefficients(cameraImage(view))[0] > 1))
  fireEvent.pointerMove(surface, { clientX: 260, clientY: 310 }); fireEvent.pointerUp(surface, { clientX: 260, clientY: 310 })
  assert.equal(changes.length, 0)
})

test("context replacement and unmount invalidate pending wheel work and previous shortcut listeners", async () => {
  const input = zoomInput()
  const view = render(h(React.StrictMode, null, h(CaseImageViewer, input)))
  await awaitViewer(view)
  const old = view.container.querySelector("[data-calibration-viewport]")
  fireEvent.wheel(old, { deltaY: -100 })
  view.rerender(h(React.StrictMode, null, h(CaseImageViewer, { ...input, interactionKey: "zoom-b" })))
  await awaitViewer(view)
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 160)) })
  assert.equal(coefficients(cameraImage(view))[0], 1)
  const surface = view.container.querySelector("[data-calibration-viewport]")
  fireEvent.keyDown(surface, { key: "+" }); await frame()
  view.unmount()
  fireEvent.keyUp(window, { key: "+" }); await frame()
  assert.equal(view.container.children.length, 0)
})

test("Hammer loading failure leaves wheel and accessible zoom buttons functional without duplicate owners", async () => {
  const Hammer = (await import("hammerjs")).default, Original = Hammer.Manager
  Hammer.Manager = class { constructor() { throw Error("recognizer unavailable") } }
  try {
    const view = render(h(CaseImageViewer, zoomInput()))
  await awaitViewer(view)
    await frame()
    const surface = view.container.querySelector("[data-calibration-viewport]"), image = cameraImage(view)
    fireEvent.wheel(surface, { deltaY: -100 })
    await waitFor(() => assert.ok(coefficients(image)[0] > 1))
    fireEvent(window, new dom.window.Event("blur"))
    const before = coefficients(image)[0]
    fireEvent.click(view.getByRole("button", { name: messages.workspace.viewer.zoomIn }))
    await frame(); assert.ok(coefficients(image)[0] > before)
    view.unmount()
  } finally { Hammer.Manager = Original }
})

function contextTap(surface, x, y) {
  fireEvent.pointerDown(surface, { button: 0, clientX: x, clientY: y })
  fireEvent.pointerUp(surface, { clientX: x, clientY: y })
}
function contextDrag(surface, x, y) {
  fireEvent.pointerDown(surface, { button: 0, clientX: x, clientY: y })
  fireEvent.pointerMove(surface, { clientX: x + 6, clientY: y })
  fireEvent.pointerMove(surface, { clientX: x + 26, clientY: y + 10 })
  fireEvent.pointerUp(surface, { clientX: x + 60, clientY: y + 20 })
}

test("selected distance keeps precise handles while background pans in Mark mode without changing clinical geometry", async () => {
  const changes = [], geometry = { start: { x: 0.2, y: 0.5 }, end: { x: 0.8, y: 0.5 } }
  const view = render(h(CaseImageViewer, zoomInput({ editor: { kind: "distance", id: "active", intent: "update", geometry,
    editable: true, tool: "mark", onToolChange() {}, onGeometryChange: value => changes.push(value) } })))
  await awaitViewer(view)
  await frame()
  const surface = view.container.querySelector("[data-calibration-viewport]"), image = cameraImage(view)
  contextDrag(surface, 900, 430); await frame()
  assert.equal(image.style.transform, "matrix(1,0,0,1,44,34)")
  assert.equal(changes.length, 0)
})

test("an unselected body selects immediately on Tap, pans on drag, and a long press does neither selection nor clinical editing", async () => {
  const selected = [], line = { id: "candidate", start: { x: 0.2, y: 0.5 }, end: { x: 0.8, y: 0.5 } }
  const view = render(h(CaseImageViewer, zoomInput({ editor: { kind: "distance-select", picking: {
    lines: [line], selectedId: null, enabled: true, onSelect: id => selected.push(id) } } })))
  await awaitViewer(view)
  await frame()
  const surface = view.container.querySelector("[data-calibration-viewport]"), image = cameraImage(view)
  contextTap(surface, 500, 274); assert.deepEqual(selected, ["candidate"])
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 310)) })
  contextDrag(surface, 500, 274); await frame()
  assert.deepEqual(selected, ["candidate"]); assert.equal(image.style.transform, "matrix(1,0,0,1,44,34)")
  fireEvent.pointerDown(surface, { button: 0, clientX: 500, clientY: 284 })
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 260)) })
  fireEvent.pointerUp(surface, { clientX: 500, clientY: 284 })
  assert.deepEqual(selected, ["candidate"])
})

test("background tap deselects through its guard while a disabled selected body cannot become camera editing", async () => {
  const deselected = [], selected = [], line = { id: "selected", start: { x: 0.2, y: 0.5 }, end: { x: 0.8, y: 0.5 } }
  const view = render(h(CaseImageViewer, zoomInput({ editor: { kind: "distance-select", picking: {
    lines: [line], selectedId: line.id, enabled: false, onSelect: id => selected.push(id), onDeselect: () => deselected.push(true) } } })))
  await awaitViewer(view)
  await frame()
  const surface = view.container.querySelector("[data-calibration-viewport]"), image = cameraImage(view)
  contextDrag(surface, 500, 274); await frame()
  assert.equal(image.style.transform, "matrix(1,0,0,1,24,24)"); assert.equal(selected.length, 0)
  contextTap(surface, 500, 274); assert.equal(deselected.length, 0)
  contextTap(surface, 900, 430); assert.equal(deselected.length, 1)
})

test("Android selection blocks contextual background pan, while an explicit hand remains an override", async () => {
  const original = Object.getOwnPropertyDescriptor(navigator, "userAgent"), changes = []
  Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Mozilla Android" })
  try {
    const editor = { kind: "distance", id: "android-selected", intent: "update", geometry: { start: { x: 0.2, y: 0.5 }, end: { x: 0.8, y: 0.5 } },
      editable: true, tool: "mark", onToolChange() {}, onGeometryChange: value => changes.push(value) }
    const view = render(h(CaseImageViewer, zoomInput({ editor })))
  await awaitViewer(view)
    await frame()
    const surface = view.container.querySelector("[data-calibration-viewport]"), image = cameraImage(view)
    contextDrag(surface, 900, 430); await frame()
    assert.equal(image.style.transform, "matrix(1,0,0,1,24,24)")
    view.rerender(h(CaseImageViewer, zoomInput({ editor: { ...editor, tool: "pan" } })))
  await awaitViewer(view)
    contextDrag(surface, 900, 430); await frame()
    assert.equal(image.style.transform, "matrix(1,0,0,1,44,34)"); assert.equal(changes.length, 0)
  } finally { if (original) Object.defineProperty(navigator, "userAgent", original); else delete navigator.userAgent }
})

test("desktop background Tap hides only secondary chrome after 300 ms; Doubletap cancels that timer and Esc reveals controls", async () => {
  const view = render(h(CaseImageViewer, zoomInput()))
  await awaitViewer(view)
  await frame()
  const surface = view.container.querySelector("[data-calibration-viewport]"), chrome = view.container.querySelector("[data-viewer-chrome]")
  contextTap(surface, 900, 430); assert.equal(chrome.hidden, false)
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 330)) })
  assert.equal(chrome.hidden, true)
  assert.equal(view.getByRole("button", { name: messages.workspace.viewer.reload }).disabled, false)
  fireEvent.keyDown(surface, { key: "Escape" }); assert.equal(chrome.hidden, false)
  contextTap(surface, 900, 430); contextTap(surface, 900, 430)
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 330)) })
  assert.equal(chrome.hidden, false)
  assert.ok(coefficients(cameraImage(view))[0] > 1)
})

test("context pan fallback remains exclusive after a Hammer failure and cancellation cannot select or toggle chrome late", async () => {
  const Hammer = (await import("hammerjs")).default, Original = Hammer.Manager
  Hammer.Manager = class { constructor() { throw Error("unavailable") } }
  try {
    const view = render(h(CaseImageViewer, zoomInput()))
  await awaitViewer(view)
    await frame()
    const surface = view.container.querySelector("[data-calibration-viewport]"), image = cameraImage(view)
    contextDrag(surface, 900, 430); await frame()
    assert.equal(image.style.transform, "matrix(1,0,0,1,44,34)")
    contextTap(surface, 900, 430)
    fireEvent(window, new dom.window.Event("blur"))
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 330)) })
    assert.equal(view.container.querySelector("[data-viewer-chrome]").hidden, false)
  } finally { Hammer.Manager = Original }
})

test("completed calibration pans on background, while its existing endpoint retains precise editing", async () => {
  const changes = []
  const view = render(h(CaseImageViewer, zoomInput({ editor: { kind: "calibration", editable: true, tool: "mark", onToolChange() {},
    markerKind: "line", marker: props().marker, onMarkerChange: value => changes.push(value) } })))
  await awaitViewer(view)
  await waitFor(() => assert.equal(Boolean(view.container.querySelector("[data-calibration-handle]")), false))
  const surface = view.container.querySelector("[data-calibration-viewport]"), image = cameraImage(view)
  contextDrag(surface, 900, 430); await frame()
  assert.equal(image.style.transform, "matrix(1,0,0,1,44,34)"); assert.equal(changes.length, 0)
  fireEvent.pointerDown(surface, { button: 0, clientX: 244, clientY: 284 })
  fireEvent.pointerMove(surface, { clientX: 244.2, clientY: 284.1 }); fireEvent.pointerUp(surface, { clientX: 244.2, clientY: 284.1 })
  assert.equal(changes.length, 1)
})

test("Android read-only selection navigates only after explicit Hand and never gains a clinical writer", async () => {
  const original = Object.getOwnPropertyDescriptor(navigator, "userAgent")
  Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Android" })
  try {
    const view = render(h(CaseImageViewer, zoomInput({ editor: { kind: "distance-select", picking: {
      lines: [{ id: "read-only", start: { x: 0.2, y: 0.5 }, end: { x: 0.8, y: 0.5 } }], selectedId: "read-only", enabled: true, onSelect() {} } } })))
  await awaitViewer(view)
    await frame()
    const surface = view.container.querySelector("[data-calibration-viewport]"), image = cameraImage(view)
    contextDrag(surface, 900, 430); await frame()
    assert.equal(image.style.transform, "matrix(1,0,0,1,24,24)")
    fireEvent.click(view.getByRole("button", { name: messages.workspace.viewer.pan }))
    contextDrag(surface, 900, 430); await frame()
    assert.equal(image.style.transform, "matrix(1,0,0,1,44,34)")
  } finally { if (original) Object.defineProperty(navigator, "userAgent", original); else delete navigator.userAgent }
})

test("angle and circle selection use their own visible targets without routing into distance editing", async () => {
  const selections = []
  const cases = [
    { kind: "angle-select", at: [524, 174], picking: { angles: [{ id: "angle-target", start: { x: 0.2, y: 0.5 }, vertex: { x: 0.5, y: 0.3 }, end: { x: 0.8, y: 0.5 } }], selectedId: null, enabled: true, onSelect: id => selections.push(id) } },
    { kind: "circle-select", at: [524, 274], picking: { circles: [{ id: "circle-target", center: { x: 0.5, y: 0.5 }, edge: { x: 0.65, y: 0.5 } }], selectedId: null, enabled: true, onSelect: id => selections.push(id) } },
  ]
  for (const item of cases) {
    const view = render(h(CaseImageViewer, zoomInput({ editor: { kind: item.kind, picking: item.picking } })))
  await awaitViewer(view)
    await frame()
    contextTap(view.container.querySelector("[data-calibration-viewport]"), ...item.at)
    assert.equal(selections.length, item.kind === "angle-select" ? 1 : 2)
    view.unmount()
  }
  assert.deepEqual(selections, ["angle-target", "circle-target"])
})

test("a pending chrome timer and captured target cannot cross an image replacement", async () => {
  const selected = []
  const input = zoomInput({ editor: { kind: "distance-select", picking: { lines: [{ id: "old-image", start: { x: 0.2, y: 0.5 }, end: { x: 0.8, y: 0.5 } }], selectedId: null, enabled: true, onSelect: id => selected.push(id) } } })
  const view = render(h(CaseImageViewer, input))
  await awaitViewer(view)
  await frame()
  const surface = view.container.querySelector("[data-calibration-viewport]")
  contextTap(surface, 900, 430)
  fireEvent.pointerDown(surface, { button: 0, clientX: 500, clientY: 274 })
  view.rerender(h(CaseImageViewer, zoomInput({ interactionKey: "new-image" })))
  await awaitViewer(view)
  fireEvent.pointerUp(surface, { clientX: 500, clientY: 274 })
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 330)) })
  assert.equal(selected.length, 0)
  assert.equal(view.container.querySelector("[data-viewer-chrome]").hidden, false)
})


test("context loss cancels a precise gesture, preserves the camera and draft, and retries with one scene", async () => {
  const changes = [], input = zoomInput({ mirrored: true, editor: { kind: "calibration", editable: true, tool: "mark",
    markerKind: "line", marker: props().marker, onToolChange() {}, onMarkerChange: value => changes.push(value) } })
  const view = render(h(React.StrictMode, null, h(CaseImageViewer, input)))
  await awaitViewer(view)
  fireEvent.click(view.getByRole("button", { name: messages.workspace.viewer.zoomIn }))
  await frame()
  const before = runtime.matrix(view), surface = view.container.querySelector("[data-calibration-viewport]")
  const canvas = surface.querySelector("canvas"), scope = runtime.getScope(canvas)
  const point = scope.view.projectToView({ x: 500, y: 250 })
  fireEvent.pointerDown(surface, { button: 0, clientX: point.x, clientY: point.y })
  fireEvent.pointerMove(surface, { clientX: point.x + 15, clientY: point.y + 10 })
  fireEvent(canvas, new dom.window.Event("contextlost"))
  await waitFor(() => assert.ok(view.queryByRole("button", { name: messages.workspace.viewer.retry })))
  fireEvent.pointerUp(surface, { clientX: point.x + 15, clientY: point.y + 10 })
  fireEvent.keyDown(surface, { key: "ArrowRight" }); fireEvent.keyUp(surface, { key: "ArrowRight" })
  assert.deepEqual(changes, [])
  assert.equal(scope.projects.length, 0)
  assert.equal(runtime.activeScopes.size, 0)
  assert.equal(surface.getAttribute("aria-disabled"), "true")
  fireEvent.click(view.getByRole("button", { name: messages.workspace.viewer.retry }))
  await awaitViewer(view)
  assert.equal(runtime.matrix(view), before)
  const line = runtime.item(view, "reference-line")
  assert.deepEqual([line.firstSegment.point.x, line.firstSegment.point.y, line.lastSegment.point.x, line.lastSegment.point.y], [200, 250, 800, 250])
  assert.equal(runtime.activeScopes.size, 1)
  assert.equal(surface.querySelectorAll("canvas").length, 1)
  assert.equal(surface.querySelectorAll("img, svg").length, 0)
  assert.deepEqual(changes, [])
  view.unmount()
  assert.equal(runtime.activeScopes.size, 0)
})

test("a frame failure disposes subscriptions and resources and the engine retry preserves settled camera", async () => {
  const view = render(h(CaseImageViewer, zoomInput()))
  await awaitViewer(view)
  const before = runtime.matrix(view), scope = runtime.getScope(view.container.querySelector("canvas"))
  scope.view.update = () => { throw Error("Renderer failed") }
  fireEvent.wheel(view.container.querySelector("[data-calibration-viewport]"), { deltaY: -100 })
  await waitFor(() => assert.ok(view.queryByRole("button", { name: messages.workspace.viewer.retry })))
  assert.equal(runtime.activeScopes.size, 0)
  assert.equal(scope.projects.length, 0)
  fireEvent.click(view.getByRole("button", { name: messages.workspace.viewer.retry }))
  await awaitViewer(view)
  assert.equal(runtime.matrix(view), before)
  assert.equal(runtime.activeScopes.size, 1)
  view.unmount()
  assert.equal(runtime.activeScopes.size, 0)
})

test("a missing first raster blocks edits and image retry enables the same draft without a second renderer", async () => {
  runtime.setMode("error")
  const changes = [], errors = [], retries = [], input = zoomInput({ onImageError: value => errors.push(value), onImageRetry: () => retries.push(true),
    editor: { kind: "calibration", editable: true, tool: "mark", markerKind: "line", marker: props().marker,
      onToolChange() {}, onMarkerChange: value => changes.push(value) } })
  const view = render(h(CaseImageViewer, input))
  const retry = await view.findByRole("button", { name: messages.workspace.preview.refresh })
  const surface = view.container.querySelector("[data-calibration-viewport]")
  assert.equal(surface.getAttribute("aria-disabled"), "true")
  fireEvent.keyDown(surface, { key: "ArrowRight" }); fireEvent.keyUp(surface, { key: "ArrowRight" })
  contextDrag(surface, 500, 274)
  assert.equal(changes.length, 0)
  assert.equal(errors.length, 1)
  runtime.setMode("ready")
  fireEvent.click(retry)
  await awaitViewer(view)
  assert.equal(surface.getAttribute("aria-disabled"), "false")
  assert.equal(retries.length, 1)
  assert.equal(runtime.activeScopes.size, 1)
  assert.equal(surface.querySelectorAll("img, svg").length, 0)
  assert.equal(runtime.item(view, "reference-line").firstSegment.point.x, 200)
  assert.deepEqual(changes, [])
})

test("mount, image replacement and unmount cycles keep one scope and never retain an old raster owner", async () => {
  for (let cycle = 0; cycle < 6; cycle++) {
    const input = zoomInput({ interactionKey: `cycle-${cycle}` })
    const view = render(h(React.StrictMode, null, h(CaseImageViewer, input)))
    await awaitViewer(view)
    const first = runtime.getScope(view.container.querySelector("canvas"))
    view.rerender(h(React.StrictMode, null, h(CaseImageViewer, { ...input, interactionKey: `next-${cycle}` })))
    await awaitViewer(view)
    assert.equal(first.projects.length, 0)
    assert.equal(runtime.activeScopes.size, 1)
    assert.equal(view.container.querySelectorAll("canvas").length, 1)
    view.unmount()
    assert.equal(runtime.activeScopes.size, 0)
  }
})


test("Paper setup failure releases the partial scope and allows an accessible retry", async () => {
  const paper = (await import("paper/dist/paper-core.js")).default
  const setup = paper.PaperScope.prototype.setup
  paper.PaperScope.prototype.setup = function (...args) { setup.apply(this, args); throw Error("Setup failed") }
  try {
    const view = render(h(CaseImageViewer, zoomInput()))
    const retry = await view.findByRole("button", { name: messages.workspace.viewer.retry })
    assert.equal(runtime.activeScopes.size, 0)
    assert.equal(view.container.querySelectorAll("canvas").length, 1)
    paper.PaperScope.prototype.setup = setup
    fireEvent.click(retry)
    await awaitViewer(view)
    assert.equal(runtime.activeScopes.size, 1)
    assert.equal(runtime.matrix(view), "matrix(1,0,0,1,24,24)")
  } finally { paper.PaperScope.prototype.setup = setup }
})

const toolFixtures = {
  calibration: { geometry: { kind: "line", start: { x: 200, y: 100 }, end: { x: 800, y: 100 } }, point: "start", item: "start" },
  distance: { geometry: { start: { x: 0.2, y: 0.2 }, end: { x: 0.8, y: 0.2 } }, point: "start", item: "start" },
  angle: { geometry: { start: { x: 0.2, y: 0.2 }, vertex: { x: 0.5, y: 0.6 }, end: { x: 0.8, y: 0.2 } }, point: "start", item: "active-angle:start" },
  circle: { geometry: { center: { x: 0.5, y: 0.5 }, edge: { x: 0.7, y: 0.5 } }, point: "edge", item: "active-circle:edge" },
  landmarks: { geometry: { plateau_cranial: { x: 0.2, y: 0.2 },
    plateau_caudal: { x: 0.5, y: 0.3 }, intercondylar_midpoint: { x: 0.5, y: 0.5 }, talus_center: { x: 0.6, y: 0.9 } },
    point: "plateau_cranial", item: "active-tpa:plateau_cranial" },
}

function toolEditor(family, fixture, changes, activity = []) {
  const common = { kind: family, id: "selected", baseRevision: 4, contextGeneration: 1, sessionKey: "editing-session",
    editable: true, tool: "mark", onToolChange() {}, geometry: fixture.geometry,
    onGeometryChange: geometry => changes.push(geometry), onPointerActivity: value => activity.push(value) }
  return family === "calibration" ? { ...common, markerKind: "line", marker: fixture.geometry, onMarkerChange: common.onGeometryChange }
    : family === "distance" ? { ...common, intent: "update" } : common
}

test("Paper angle lock constrains endpoint dragging and keeps semicircles and precision in the same retained scene", async () => {
  for (const mirrored of [false, true]) {
    const changes = [], fixture = { geometry: { start: { x: .2, y: .2 }, end: { x: .8, y: .8 } } }
    const editor = { ...toolEditor("distance", fixture, changes), lockAngle: true }
    const input = zoomInput({ mirrored, editor }), view = render(h(CaseImageViewer, input))
    await awaitViewer(view)
    const surface = view.container.querySelector("[data-calibration-viewport]"), scope = runtime.getScope(surface.querySelector("canvas"))
    const at = point => scope.view.projectToView(point)
    const beforeCamera = runtime.matrix(view), handle = runtime.item(view, "start"), cap = runtime.item(view, "lineEndSemiCircle:start")
    assert.ok(cap.visible); assert.equal(handle.strokeColor, null)
    const body = at({ x: 500, y: 250 })
    contextDrag(surface, body.x, body.y)
    assert.deepEqual(changes, []); assert.equal(runtime.matrix(view), beforeCamera, "a locked body neither edits nor pans")
    const start = at({ x: 200, y: 100 })
    contextTap(surface, start.x, start.y)
    assert.ok(Math.abs(handle.radius * scope.view.zoom - 100) < 1e-8)
    assert.ok(Math.abs(cap.firstSegment.point.getDistance(handle.position) * scope.view.zoom - 100) < 1e-8)
    contextTap(surface, start.x, start.y)
    const from = at({ x: 805, y: 407 }), to = at({ x: 905, y: 307 })
    fireEvent.pointerDown(surface, { button: 0, clientX: from.x, clientY: from.y })
    fireEvent.pointerMove(surface, { clientX: to.x, clientY: to.y }); await frame()
    assert.deepEqual(changes, [], "preview cannot become an official edit before release")
    const endCap = runtime.item(view, "lineEndSemiCircle:end"), endHandle = runtime.item(view, "end")
    const midpoint = endCap.firstSegment.point.add(endCap.lastSegment.point).divide(2)
    assert.ok(midpoint.getDistance(endHandle.position) < 1e-8, "semicircle follows the local frame without waiting for React acknowledgement")
    fireEvent.pointerUp(surface, { clientX: to.x, clientY: to.y })
    assert.equal(changes.length, 1)
    assert.deepEqual(changes[0].start, fixture.geometry.start)
    assert.ok(Math.abs(changes[0].end.x - changes[0].end.y) < .002, "original-pixel diagonal is preserved through reflected inverse input")
    assert.ok(changes[0].end.x > .8)
    assert.equal(runtime.matrix(view), beforeCamera)
    view.rerender(h(CaseImageViewer, { ...input, editor: { ...editor, lockAngle: false } }))
    await frame()
    assert.equal(runtime.getScope(surface.querySelector("canvas")), scope)
    assert.equal(cap.visible, false); assert.ok(handle.strokeColor)
    view.unmount()
  }
})

for (const [family, fixture] of Object.entries(toolFixtures)) test(`stage 6: ${family} shares precise handle and body editing without moving the camera`, async () => {
  for (const mirrored of [false, true]) {
    const changes = [], activity = [], editor = toolEditor(family, fixture, changes, activity)
    const input = zoomInput({ mirrored, editor })
    const view = render(h(CaseImageViewer, input))
    await awaitViewer(view)
    if (mirrored) { fireEvent.click(view.getByRole("button", { name: messages.workspace.viewer.zoomIn })); await frame() }
    const surface = view.container.querySelector("[data-calibration-viewport]"), scope = runtime.getScope(surface.querySelector("canvas"))
    const handle = runtime.item(view, fixture.item), initial = runtime.matrix(view), scale = Math.abs(scope.view.matrix.a)
    const at = scope.view.projectToView(handle.position)
    const click = () => contextTap(surface, at.x + 6, at.y + 3)
    const radius = expected => assert.ok(Math.abs(handle.radius * scale - expected) < 1e-10)
    radius(20)
    click(); radius(100)
    click(); radius(20)
    click(); radius(100)
    assert.equal(changes.length, 0)
    fireEvent.pointerDown(surface, { button: 0, clientX: at.x + 60, clientY: at.y + 30 })
    fireEvent.pointerMove(surface, { clientX: at.x + 60.15, clientY: at.y + 30.05 })
    assert.equal(changes.length, 0)
    fireEvent.pointerUp(surface, { clientX: at.x + 60.3, clientY: at.y + 30.15 })
    assert.equal(changes.length, 1)
    const result = changes[0], point = result[fixture.point], original = fixture.geometry[fixture.point]
    const divisorX = family === "calibration" ? 1 : 1000, divisorY = family === "calibration" ? 1 : 500
    assert.ok(Math.abs(point.x - original.x - (mirrored ? -0.3 : 0.3) / scale / divisorX) < 1e-10)
    assert.ok(Math.abs(point.y - original.y - 0.15 / scale / divisorY) < 1e-10)
    for (const key of Object.keys(fixture.geometry).filter(key => key !== fixture.point)) assert.deepEqual(result[key], fixture.geometry[key])
    assert.equal(runtime.matrix(view), initial)
    if (family !== "calibration") { assert.ok(activity.includes(true)); assert.equal(activity.at(-1), false) }
    const body = { calibration: [500, 100], distance: [500, 100], angle: [350, 200], circle: [550, 300], landmarks: [350, 125] }[family]
    const bodyAt = scope.view.projectToView({ x: body[0], y: body[1] })
    contextTap(surface, bodyAt.x, bodyAt.y)
    assert.equal(changes.length, 1)
    fireEvent.pointerDown(surface, { button: 0, clientX: bodyAt.x, clientY: bodyAt.y })
    fireEvent.pointerMove(surface, { clientX: bodyAt.x + 0.1, clientY: bodyAt.y + 0.05 })
    fireEvent.pointerUp(surface, { clientX: bodyAt.x + 0.25, clientY: bodyAt.y + 0.15 })
    assert.equal(changes.length, 2)
    const moved = family === "landmarks" ? ["plateau_cranial", "plateau_caudal"]
      : Object.keys(fixture.geometry).filter(key => typeof fixture.geometry[key] === "object")
    const bodyBase = family === "distance" || family === "calibration" ? changes[0] : fixture.geometry
    for (const key of Object.keys(fixture.geometry)) {
      if (!moved.includes(key)) { assert.deepEqual(changes[1][key], fixture.geometry[key]); continue }
      assert.ok(Math.abs(changes[1][key].x - bodyBase[key].x - (mirrored ? -0.25 : 0.25) / scale / divisorX) < 1e-10)
      assert.ok(Math.abs(changes[1][key].y - bodyBase[key].y - 0.15 / scale / divisorY) < 1e-10)
    }
    assert.equal(runtime.matrix(view), initial)
    view.rerender(h(CaseImageViewer, { ...input, editor: { ...editor, editable: false } }))
    await frame()
    fireEvent.pointerDown(surface, { button: 0, clientX: at.x, clientY: at.y })
    fireEvent.pointerMove(surface, { clientX: at.x + 10, clientY: at.y + 5 })
    fireEvent.pointerUp(surface, { clientX: at.x + 10, clientY: at.y + 5 })
    assert.equal(changes.length, 2)
    view.rerender(h(CaseImageViewer, input))
    await frame()
    assert.ok(Math.abs(handle.radius * scale - 20) < 1e-10)
    view.unmount()
  }
})

test("stage 6: circle rim clicks do not toggle point precision and its center remains a distinct precision control", async () => {
  const fixture = toolFixtures.circle, changes = [], editor = toolEditor("circle", fixture, changes)
  const view = render(h(CaseImageViewer, zoomInput({ editor })))
  await awaitViewer(view)
  const surface = view.container.querySelector("[data-calibration-viewport]")
  contextTap(surface, 524, 474)
  assert.equal(runtime.item(view, "active-circle:center").radius, 20)
  assert.equal(runtime.item(view, "active-circle:edge").radius, 20)
  assert.equal(changes.length, 0)
  contextTap(surface, 524, 274)
  assert.equal(runtime.item(view, "active-circle:center").radius, 100)
  assert.equal(runtime.item(view, "active-circle:edge").radius, 20)
  assert.equal(changes.length, 0)
})

test("stage 6: a previous own-save acknowledgement cannot replace a captured angle or its camera, but a new target cancels it", async () => {
  const fixture = toolFixtures.angle, changes = [], editor = toolEditor("angle", fixture, changes)
  const input = zoomInput({ editor }), view = render(h(CaseImageViewer, input))
  await awaitViewer(view)
  const surface = view.container.querySelector("[data-calibration-viewport]"), camera = runtime.matrix(view)
  fireEvent.pointerDown(surface, { button: 0, clientX: 230, clientY: 130 })
  fireEvent.pointerMove(surface, { clientX: 230.1, clientY: 130.1 })
  view.rerender(h(CaseImageViewer, { ...input, editor: { ...editor, baseRevision: 5 } }))
  await frame()
  fireEvent.pointerUp(surface, { clientX: 230.3, clientY: 130.2 })
  assert.equal(changes.length, 1)
  assert.ok(Math.abs(changes[0].start.x - 0.2003) < 1e-10)
  assert.deepEqual(changes[0].vertex, fixture.geometry.vertex)
  assert.equal(runtime.matrix(view), camera)
  fireEvent.pointerDown(surface, { button: 0, clientX: 230, clientY: 130 })
  fireEvent.pointerMove(surface, { clientX: 230.5, clientY: 130.5 })
  view.rerender(h(CaseImageViewer, { ...input, editor: { ...editor, id: "another", sessionKey: "another-session" } }))
  await frame()
  fireEvent.pointerUp(surface, { clientX: 231, clientY: 131 })
  assert.equal(changes.length, 1)
  assert.equal(runtime.matrix(view), camera)
  assert.equal(runtime.item(view, "active-angle:start").radius, 20)
})

test("stage 6: overlapping precision rings retain the nearest point and cannot transfer precision to a replacement session", async () => {
  const cases = [
    { family: "angle", geometry: { start: { x: 0.2, y: 0.2 }, vertex: { x: 0.25, y: 0.2 }, end: { x: 0.7, y: 0.8 } },
      first: "active-angle:start", second: "active-angle:vertex", hit: "vertex" },
    { family: "circle", geometry: { center: { x: 0.5, y: 0.5 }, edge: { x: 0.55, y: 0.5 } },
      first: "active-circle:center", second: "active-circle:edge", hit: "edge" },
    { family: "landmarks", geometry: { ...toolFixtures.landmarks.geometry, plateau_caudal: { x: 0.25, y: 0.2 } },
      first: "active-tpa:plateau_cranial", second: "active-tpa:plateau_caudal", hit: "plateau_caudal" },
  ]
  for (const scenario of cases) {
    const changes = [], targets = [], editor = { ...toolEditor(scenario.family, scenario, changes), onKeyboardTargetChange: target => targets.push(target) }
    const input = zoomInput({ editor })
    const view = render(h(CaseImageViewer, input))
    await awaitViewer(view)
    const surface = view.container.querySelector("[data-calibration-viewport]"), scope = runtime.getScope(surface.querySelector("canvas"))
    const first = runtime.item(view, scenario.first), second = runtime.item(view, scenario.second)
    const at = scope.view.projectToView(first.position)
    contextTap(surface, at.x, at.y)
    assert.equal(first.radius, 100)
    const target = scope.view.projectToView(second.position)
    contextTap(surface, target.x, target.y)
    assert.equal(targets.at(-1), scenario.hit)
    assert.equal(first.radius, 20)
    assert.equal(second.radius, 100)
    assert.equal(changes.length, 0)
    view.rerender(h(CaseImageViewer, { ...input, editor: { ...editor, sessionKey: "replacement-session" } }))
    await frame()
    assert.ok(first.radius <= 20)
    assert.ok(second.radius <= 20)
    view.unmount()
  }
})

function twoPointerEvent(surface, type, id, x, y, pointerType = "touch") {
  const event = new dom.window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y })
  Object.defineProperties(event, { pointerId: { value: id }, pointerType: { value: pointerType }, isPrimary: { value: id === 1 } })
  fireEvent(surface, event)
}

test("stage 7: real Hammer combines two-finger camera motion and reload returns the camera to its initial pose", async () => {
  const view = render(h(CaseImageViewer, zoomInput({ contextControls: { anchor: { x: 0.5, y: 0.5 }, content: h("button", null, "Context action") } })))
  await awaitViewer(view)
  const surface = view.container.querySelector("[data-calibration-viewport]"), initial = runtime.matrix(view)
  const scope = runtime.getScope(surface.querySelector("canvas"))
  twoPointerEvent(surface, "pointerdown", 1, 224, 174)
  twoPointerEvent(surface, "pointerdown", 2, 424, 174)
  assert.equal(Boolean(view.queryByRole("button", { name: "Context action" })), false)
  assert.equal(runtime.matrix(view), initial)
  twoPointerEvent(surface, "pointermove", 2, 524, 274)
  twoPointerEvent(surface, "pointermove", 1, 234, 184)
  await frame()
  const matrix = scope.view.matrix
  assert.ok(Math.hypot(matrix.a, matrix.b) > 1)
  assert.ok(Math.abs(matrix.b) > 0.01)
  assert.equal(view.container.querySelectorAll("canvas").length, 1)
  const moved = runtime.matrix(view)
  twoPointerEvent(surface, "pointerup", 2, 900, 400)
  twoPointerEvent(surface, "pointermove", 1, 500, 400)
  await frame()
  assert.equal(runtime.matrix(view), moved)
  fireEvent.click(view.getByRole("button", { name: messages.workspace.viewer.reload }))
  await awaitViewer(view); await frame()
  assert.equal(runtime.matrix(view), initial)
  assert.equal(scope.projects.length, 0)
  twoPointerEvent(surface, "pointerdown", 2, 600, 400)
  twoPointerEvent(surface, "pointermove", 2, 800, 500)
  twoPointerEvent(surface, "pointerup", 2, 800, 500)
  twoPointerEvent(surface, "pointerup", 1, 500, 400)
  await frame()
  assert.equal(runtime.matrix(view), initial)
  assert.ok(view.getByRole("button", { name: "Context action" }))
})

test("stage 7: navigation preserves a partial TPA and the remaining finger cannot place a point", async () => {
  const placed = [], changed = [], placement = { activePoint: "plateau_caudal", landmarks: {
    method: "CONVENTIONAL_FULL_MECHANICAL_AXIS_V1", plateau_cranial: { x: 0.2, y: 0.2 } } }
  const view = render(h(CaseImageViewer, zoomInput({ editor: { kind: "landmarks", geometry: null, placement,
    baseRevision: 4, contextGeneration: 1, editable: true, tool: "mark", onToolChange() {},
    onPlacePoint: (...args) => placed.push(args), onGeometryChange: value => changed.push(value) } })))
  await awaitViewer(view)
  const surface = view.container.querySelector("[data-calibration-viewport]"), initial = runtime.matrix(view)
  twoPointerEvent(surface, "pointerdown", 1, 800, 400)
  twoPointerEvent(surface, "pointerdown", 2, 600, 400)
  twoPointerEvent(surface, "pointermove", 2, 550, 350)
  twoPointerEvent(surface, "pointermove", 2, 540, 340)
  await frame()
  assert.notEqual(runtime.matrix(view), initial)
  twoPointerEvent(surface, "pointerup", 2, 550, 350)
  twoPointerEvent(surface, "pointermove", 1, 810, 410)
  twoPointerEvent(surface, "pointerup", 1, 810, 410)
  assert.deepEqual(placed, [])
  assert.deepEqual(changed, [])
  assert.deepEqual(placement.landmarks, { method: "CONVENTIONAL_FULL_MECHANICAL_AXIS_V1", plateau_cranial: { x: 0.2, y: 0.2 } })
  assert.equal(runtime.item(view, "active-tpa:plateau_cranial").position.x, 200)
  const scope = runtime.getScope(surface.querySelector("canvas")), at = scope.view.projectToView({ x: 200, y: 100 })
  const before = runtime.matrix(view)
  twoPointerEvent(surface, "pointerdown", 1, at.x, at.y)
  twoPointerEvent(surface, "pointerdown", 2, at.x + 100, at.y)
  twoPointerEvent(surface, "pointermove", 2, at.x + 150, at.y + 30)
  await frame()
  assert.equal(runtime.matrix(view), before)
  twoPointerEvent(surface, "pointerup", 2, at.x + 150, at.y + 30)
  twoPointerEvent(surface, "pointerup", 1, at.x, at.y)
  assert.deepEqual(placed, [])
})

test("stage 7: first-target gates distinguish selected bodies, normal handles and precision on desktop and Android", async () => {
  const platform = Object.getOwnPropertyDescriptor(dom.window.navigator, "userAgent")
  try {
    for (const android of [false, true]) for (const target of ["background", "body", "handle", "precision"]) {
      Object.defineProperty(dom.window.navigator, "userAgent", { configurable: true, value: android ? "Android" : "Desktop" })
      const changes = [], editor = { kind: "calibration", markerKind: "line", marker: props().marker,
        editable: true, tool: "mark", onToolChange() {}, onMarkerChange: value => changes.push(value) }
      const view = render(h(CaseImageViewer, zoomInput({ editor })))
      await awaitViewer(view)
      const surface = view.container.querySelector("[data-calibration-viewport]")
      if (target === "precision") contextTap(surface, 224, 274)
      const first = target === "background" ? [900, 430] : target === "body" ? [524, 274] : [224, 274]
      const scope = runtime.getScope(surface.querySelector("canvas")), scale = Math.hypot(scope.view.matrix.a, scope.view.matrix.b)
      const before = runtime.matrix(view)
      twoPointerEvent(surface, "pointerdown", 1, ...first)
      twoPointerEvent(surface, "pointerdown", 2, first[0] - 150, first[1] - 50)
      twoPointerEvent(surface, "pointermove", 2, first[0] - 210, first[1] - 100)
      twoPointerEvent(surface, "pointermove", 1, first[0] + 10, first[1] + 5)
      await frame()
      const after = runtime.matrix(view), nextScale = Math.hypot(scope.view.matrix.a, scope.view.matrix.b)
      if (target === "precision" || target === "handle" && !android) assert.equal(after, before)
      else {
        assert.notEqual(after, before)
        if (target === "body") assert.ok(Math.abs(nextScale - scale) < 1e-10)
        else assert.ok(nextScale > scale)
      }
      twoPointerEvent(surface, "pointerup", 2, first[0] - 210, first[1] - 100)
      twoPointerEvent(surface, "pointerup", 1, first[0] + 10, first[1] + 5)
      assert.deepEqual(changes, [])
      view.unmount()
    }
  } finally {
    if (platform) Object.defineProperty(dom.window.navigator, "userAgent", platform)
    else delete dom.window.navigator.userAgent
  }
})

test("stage 7: additional touch/pen pointers and lifecycle interruptions freeze the last camera until a fresh sequence", async () => {
  for (const pointerType of ["touch", "pen"]) for (const interruption of ["third", "fourth", "blur", "resize", "zoom"]) {
    const view = render(h(CaseImageViewer, zoomInput()))
    await awaitViewer(view)
    const surface = view.container.querySelector("[data-calibration-viewport]"), initial = runtime.matrix(view)
    const pointer = (type, id, x, y) => twoPointerEvent(surface, type, id, x, y, pointerType)
    pointer("pointerdown", 1, 224, 174); pointer("pointerdown", 2, 424, 174)
    pointer("pointermove", 2, 524, 274)
    await frame()
    assert.notEqual(runtime.matrix(view), initial)
    if (interruption === "third" || interruption === "fourth") {
      pointer("pointerdown", 3, 800, 400)
      if (interruption === "fourth") { pointer("pointerdown", 4, 900, 400); pointer("pointerup", 4, 900, 400) }
      pointer("pointerup", 3, 800, 400)
    } else if (interruption === "blur") fireEvent(window, new dom.window.Event("blur"))
    else if (interruption === "zoom") fireEvent.click(view.getByRole("button", { name: messages.workspace.viewer.zoomIn }))
    else act(() => { for (const observer of observers) if (observer.element === surface) observer.callback([{ contentRect: { width: 1200, height: 700 } }]) })
    await frame()
    const before = runtime.matrix(view)
    pointer("pointermove", 2, 700, 350)
    pointer("pointermove", 1, 300, 250)
    pointer("pointerup", 2, 700, 350); pointer("pointerup", 1, 300, 250)
    await frame()
    assert.equal(runtime.matrix(view), before)
    view.unmount()
    assert.equal(runtime.activeScopes.size, 0)
  }
})

async function tploCameraGesture(view, { angle = 37, scale = 1.4, origin = { x: 80, y: 420 }, cancel = false } = {}) {
  const surface = view.container.querySelector("[data-calibration-viewport]")
  const event = (type, id, point) => {
    const rect = surface.getBoundingClientRect()
    twoPointerEvent(surface, type, id, rect.left + point.x, rect.top + point.y)
  }
  const at = (degrees, factor) => ({ x: origin.x + 120 * factor * Math.cos(degrees * Math.PI / 180),
    y: origin.y + 120 * factor * Math.sin(degrees * Math.PI / 180) })
  event("pointerdown", 1, origin); event("pointerdown", 2, at(0, 1))
  for (const [degrees, factor] of [[10, 1], [25, 1.2], [angle, scale]]) event("pointermove", 2, at(degrees, factor))
  await frame()
  event(cancel ? "pointercancel" : "pointerup", 2, at(angle, scale))
  event("pointermove", 1, { x: origin.x + 5, y: origin.y + 5 })
  event("pointerup", 1, { x: origin.x + 5, y: origin.y + 5 })
  await frame()
}

function tploSourceEvent(view, type, point) {
  const surface = view.container.querySelector("[data-calibration-viewport]"), rect = surface.getBoundingClientRect()
  const scope = runtime.getScope(surface.querySelector("canvas")), at = scope.view.projectToView(point)
  twoPointerEvent(surface, type, 1, rect.left + at.x, rect.top + at.y, "mouse")
}

const tploNavigationGeometry = { center: { x: 0.5, y: 0.5 }, edge: { x: 0.6, y: 0.5 },
  fragment: [{ x: 0.15, y: 0.1 }, { x: 0.35, y: 0.1 }, { x: 0.25, y: 0.4 }], fragmentClosed: true }
const tploNavigationEditor = changes => ({ kind: "tplo", id: "cut", baseRevision: 4, contextGeneration: 1,
  geometry: tploNavigationGeometry, editable: true, tool: "mark", onToolChange() {}, onGeometryChange: (...args) => changes.push(args) })

test("stage 8: TPLO placement and partial contour survive camera navigation and cancellation without adding points", async () => {
  for (const mode of ["center", "edge", "fragment"]) for (const mirrored of [false, true]) {
    const points = [], changes = [], editor = { ...tploNavigationEditor(changes),
      geometry: mode === "fragment" ? { ...tploNavigationGeometry, fragmentClosed: false } : null,
      placement: mode === "center" ? { step: "center" } : mode === "edge" ? { step: "edge", center: { x: 0.5, y: 0.5 } } : undefined,
      fragmentDrawing: mode === "fragment", onPlacePoint: (...args) => points.push(args), onFragmentPoint: (...args) => points.push(args) }
    const view = render(h(CaseImageViewer, zoomInput({ mirrored, editor })))
    await awaitViewer(view)
    const initial = runtime.matrix(view), snapshot = structuredClone(editor.geometry)
    await tploCameraGesture(view, { cancel: mirrored })
    assert.notEqual(runtime.matrix(view), initial)
    assert.deepEqual(points, []); assert.deepEqual(changes, [])
    if (mode === "fragment") {
      const contour = runtime.item(view, "active-tplo:contour")
      assert.equal(contour.closed, false)
      assert.equal(contour.segments.length, 3)
      assert.deepEqual(editor.geometry.fragment, snapshot.fragment)
    }
    const source = { x: 430.25, y: 220.5 }
    tploSourceEvent(view, "pointerdown", source); tploSourceEvent(view, "pointerup", source)
    assert.equal(points.length, 1)
    assert.ok(Math.abs(points[0][0].x - source.x / 1000) < 1e-10)
    assert.ok(Math.abs(points[0][0].y - source.y / 500) < 1e-10)
    assert.deepEqual(changes, [])
    view.unmount()
  }
})

test("stage 8: the placed TPLO center blocks a camera gesture started on its handle", async () => {
  const changes = [], editor = { ...tploNavigationEditor(changes), geometry: null,
    placement: { step: "edge", center: { x: 0.5, y: 0.5 } }, onPlacePoint: (...args) => changes.push(args) }
  const view = render(h(CaseImageViewer, zoomInput({ editor })))
  await awaitViewer(view)
  const before = runtime.matrix(view), scope = runtime.getScope(view.container.querySelector("canvas"))
  const origin = scope.view.projectToView({ x: 500, y: 250 })
  await tploCameraGesture(view, { origin })
  assert.equal(runtime.matrix(view), before)
  assert.deepEqual(changes, [])
})

test("stage 8: fragment interiors and noneditable origin handles retain selected-body camera gates", async () => {
  for (const scenario of [{ originEditable: true, enabled: true }, { originEditable: false, enabled: true }, { originEditable: false, enabled: false }]) {
    const { originEditable, enabled } = scenario
    const changes = [], rotations = [], editor = { ...tploNavigationEditor(changes), originEditable,
      rotation: { degrees: 0, active: !originEditable, enabled, onPreview() {}, onChange: value => rotations.push(value) } }
    const view = render(h(CaseImageViewer, zoomInput({ editor })))
    await awaitViewer(view)
    const scope = runtime.getScope(view.container.querySelector("canvas")), before = runtime.matrix(view)
    const source = !enabled ? { x: 624, y: 250 } : originEditable ? { x: 250, y: 90 } : { x: 500, y: 250 }
    await tploCameraGesture(view, { origin: scope.view.projectToView(source) })
    assert.notEqual(runtime.matrix(view), before)
    assert.ok(Math.abs(Math.hypot(scope.view.matrix.a, scope.view.matrix.b) - (enabled ? 1 : 1.4)) < 1e-10)
    if (!enabled) assert.equal(runtime.item(view, "tplo-rotation-handle").visible, false)
    assert.deepEqual(changes, []); assert.deepEqual(rotations, [])
    view.unmount()
  }
})

test("stage 8: TPLO cut, fragment and explicit vertex preserve source-space grab offsets after visual rotation and reflection", async () => {
  for (const mirrored of [false, true]) for (const target of ["center", "edge", "vertex", "fragment", "body"]) {
    const changes = [], editor = { ...tploNavigationEditor(changes), keyboardTarget: target === "vertex" ? { vertex: 0 } : target }
    const view = render(h(CaseImageViewer, zoomInput({ mirrored, editor })))
    await awaitViewer(view)
    await tploCameraGesture(view)
    const before = runtime.matrix(view), fixed = target === "vertex" || target === "fragment" ? tploNavigationGeometry.fragment[0]
      : target === "body" ? tploNavigationGeometry.center : tploNavigationGeometry[target]
    const start = target === "fragment" ? { x: 250, y: 90 } : target === "body" ? { x: 500, y: 300 }
      : { x: fixed.x * 1000 + 3, y: fixed.y * 500 + 2 }
    const delta = { x: 20.25, y: -15.5 }
    tploSourceEvent(view, "pointerdown", start)
    tploSourceEvent(view, "pointermove", { x: start.x + delta.x, y: start.y + delta.y })
    assert.equal(changes.length, 0)
    tploSourceEvent(view, "pointerup", { x: start.x + delta.x, y: start.y + delta.y })
    assert.equal(changes.length, 1)
    const [geometry, picked] = changes[0]
    assert.deepEqual(picked, target === "vertex" ? { vertex: 0 } : target)
    const actual = target === "vertex" || target === "fragment" ? geometry.fragment[0] : target === "body" ? geometry.center : geometry[target]
    assert.ok(Math.abs(actual.x - fixed.x - delta.x / 1000) < 1e-10)
    assert.ok(Math.abs(actual.y - fixed.y - delta.y / 500) < 1e-10)
    if (target === "vertex" || target === "fragment") { assert.deepEqual(geometry.center, editor.geometry.center); assert.deepEqual(geometry.edge, editor.geometry.edge) }
    if (target === "vertex") assert.deepEqual(geometry.fragment.slice(1), editor.geometry.fragment.slice(1))
    if (target === "center" || target === "edge") assert.deepEqual(geometry.fragment, editor.geometry.fragment)
    if (target === "body" || target === "fragment") for (const [index, point] of geometry.fragment.entries()) {
      assert.ok(Math.abs(point.x - editor.geometry.fragment[index].x - delta.x / 1000) < 1e-10)
      assert.ok(Math.abs(point.y - editor.geometry.fragment[index].y - delta.y / 500) < 1e-10)
    }
    assert.equal(runtime.matrix(view), before)
    view.unmount()
  }
})

test("stage 8: clinical rotation keeps its original sign and outside-image handle under a rotated mirrored camera", async () => {
  for (const mirrored of [false, true]) {
    const changes = [], rotations = [], editor = { ...tploNavigationEditor(changes), originEditable: false,
      geometry: { center: { x: 0.95, y: 0.5 }, edge: { x: 1, y: 0.5 }, fragment: [] },
      rotation: { degrees: 0, active: true, enabled: true, onPreview() {}, onChange: value => rotations.push(value) } }
    const view = render(h(CaseImageViewer, zoomInput({ mirrored, editor })))
    await awaitViewer(view)
    await tploCameraGesture(view, { angle: 30, scale: 0.8, origin: { x: 524, y: 274 } })
    const before = runtime.matrix(view), handle = runtime.item(view, "tplo-rotation-handle").position
    assert.ok(handle.x > 1000)
    const scope = runtime.getScope(view.container.querySelector("canvas")), screen = scope.view.projectToView(handle)
    assert.ok(screen.x >= 0 && screen.x <= 1048 && screen.y >= 0 && screen.y <= 548, `${screen.x},${screen.y}; mirrored=${mirrored}`)
    const radius = handle.x - 950
    const end = { x: 950 + radius * Math.cos(Math.PI / 4), y: 250 + radius * Math.sin(Math.PI / 4) }
    tploSourceEvent(view, "pointerdown", { x: handle.x, y: handle.y })
    tploSourceEvent(view, "pointermove", end); tploSourceEvent(view, "pointerup", end)
    assert.equal(rotations.length, 1)
    assert.ok(Math.abs(rotations[0] - 45) < 1e-9)
    assert.deepEqual(changes, [])
    assert.equal(runtime.matrix(view), before)
    const surface = view.container.querySelector("[data-calibration-viewport]"), at = scope.view.projectToView(runtime.item(view, "tplo-rotation-handle").position)
    const moved = scope.view.projectToView(end)
    twoPointerEvent(surface, "pointerdown", 1, at.x, at.y)
    twoPointerEvent(surface, "pointermove", 1, moved.x, moved.y)
    twoPointerEvent(surface, "pointerdown", 2, 200, 200)
    twoPointerEvent(surface, "pointerup", 2, 200, 200)
    twoPointerEvent(surface, "pointerup", 1, moved.x, moved.y)
    assert.equal(rotations.length, 1)
    assert.equal(runtime.matrix(view), before)
    view.unmount()
  }
})

test("stage 8: camera navigation retains TPLO texture matrices, out-of-bounds contours, provenance and projected HTML actions", async () => {
  for (const source of ["official", "preview"]) {
    const changes = [], origin = [{ x: 450, y: 200 }, { x: 600, y: 250 }, { x: 500, y: 350 }]
    const simulation = { id: "cut", source, matrix: [[1, 0, 600], [0, 1, -500]], originPointsPx: origin,
      pointsPx: origin.map(point => ({ x: point.x + 600, y: point.y - 500 })) }
    const geometry = { ...tploNavigationGeometry, fragment: origin.map(point => ({ x: point.x / 1000, y: point.y / 500 })) }
    const editor = { ...tploNavigationEditor(changes), geometry, originEditable: false }
    const view = render(h(CaseImageViewer, zoomInput({ editor, simulation, brightness: 120, contrast: 80, inverted: true,
      contextControls: { anchor: geometry.fragment[1], avoidPoints: geometry.fragment, content: h("button", null, "Confirm fragment") } })))
    await awaitViewer(view)
    const snapshot = structuredClone({ geometry, simulation })
    const raster = runtime.item(view, "radiograph"), texture = runtime.item(view, "tplo-fragment-texture")
    const scope = runtime.getScope(view.container.querySelector("canvas"))
    assert.deepEqual(texture.matrix.values, [1, 0, 0, 1, 1100, -250])
    await tploCameraGesture(view)
    assert.ok(runtime.item(view, "radiograph") === raster)
    assert.ok(runtime.item(view, "tplo-fragment-texture") === texture)
    assert.deepEqual(texture.matrix.values, [1, 0, 0, 1, 1100, -250])
    assert.deepEqual(texture.data, { id: "cut", source })
    const contour = runtime.item(view, "tplo-simulation-contour")
    assert.deepEqual(contour.segments.map(({ point }) => [point.x, point.y]), simulation.pointsPx.map(point => [point.x, point.y]))
    assert.equal(contour.data.source, source)
    const projected = origin.map(point => scope.view.projectToView(point))
    const button = view.getByRole("button", { name: "Confirm fragment" }), placement = button.parentElement
    const left = Number.parseFloat(placement.style.left), top = Number.parseFloat(placement.style.top)
    assert.ok(left >= 12 && left + 80 <= 1048 - 12)
    assert.ok(top >= 12 && top + 40 <= 548 - 12)
    assert.ok(left >= Math.max(...projected.map(point => point.x)) + 48 - 1e-8
      || left + 80 <= Math.min(...projected.map(point => point.x)) - 48 + 1e-8
      || top >= Math.max(...projected.map(point => point.y)) + 48 - 1e-8
      || top + 40 <= Math.min(...projected.map(point => point.y)) - 48 + 1e-8)
    assert.equal(button.style.transform, "")
    assert.equal(view.container.querySelector("canvas").style.filter, "")
    assert.equal(view.container.querySelectorAll("canvas").length, 1)
    assert.deepEqual({ geometry, simulation }, snapshot)
    assert.deepEqual(changes, [])
    view.unmount()
    assert.equal(runtime.activeScopes.size, 0)
  }
})


test("stage 9: camera shortcuts move the view by five screen pixels and rotate one degree through the existing Paper view", async () => {
  const view = render(h(CaseImageViewer, zoomInput({ mirrored: true })))
  await awaitViewer(view)
  const surface = view.container.querySelector("[data-calibration-viewport]"), scope = runtime.getScope(surface.querySelector("canvas"))
  const project = scope.project, matrix = () => coefficients(cameraImage(view))
  const press = key => { fireEvent.keyDown(surface, { key }); fireEvent.keyUp(window, { key }) }
  press("."); await frame()
  assert.equal(dialRotation(view.getByRole("button", { name: messages.workspace.viewer.rotate })), "1")
  const before = matrix()
  fireEvent.keyDown(surface, { key: "ArrowRight" })
  fireEvent.keyDown(surface, { key: "ArrowRight", repeat: true, shiftKey: true })
  fireEvent.keyUp(window, { key: "ArrowRight" }); await frame()
  const after = matrix()
  assert.ok(Math.abs(after[4] - before[4] - 10) < 1e-8)
  assert.ok(Math.abs(after[5] - before[5]) < 1e-8)
  press("ArrowUp"); await frame()
  assert.ok(Math.abs(matrix()[5] - after[5] + 5) < 1e-8)
  press("<"); await frame()
  assert.equal(dialRotation(view.getByRole("button", { name: messages.workspace.viewer.rotate })), "0")
  assert.equal(scope.project, project)
  assert.equal(view.container.querySelectorAll("canvas").length, 1)
  fireEvent.click(view.getByRole("button", { name: messages.workspace.viewer.reload })); await awaitViewer(view); await frame()
  assert.deepEqual(matrix(), [-1, 0, 0, 1, 1024, 24])
  assert.equal(scope.projects.length, 0)
})

test("stage 9: rotation dial follows mouse quadrants and settles outside, on blur, and before reload", async () => {
  const view = render(h(CaseImageViewer, zoomInput()))
  await awaitViewer(view)
  const dial = view.getByRole("button", { name: messages.workspace.viewer.rotate })
  dial.getBoundingClientRect = () => ({ left: 20, top: 20, width: 32, height: 32 })
  const move = (x, y) => fireEvent.mouseMove(window, { clientX: x, clientY: y })
  fireEvent.mouseDown(dial, { button: 0, clientX: 36, clientY: 20 })
  move(52, 36); await frame()
  assert.equal(dialRotation(dial), "90")
  move(36, 52); await frame()
  assert.equal(dialRotation(dial), "-180")
  move(20, 36); await frame()
  assert.equal(dialRotation(dial), "-90")
  fireEvent.mouseUp(window, { button: 0, clientX: 20, clientY: 36 })
  const stopped = runtime.matrix(view)
  move(36, 20); await frame(); assert.equal(runtime.matrix(view), stopped)
  fireEvent.mouseDown(dial, { button: 0, clientX: 20, clientY: 36 })
  move(52, 36); await frame()
  fireEvent(window, new dom.window.Event("blur"))
  move(36, 20); await frame(); assert.equal(dialRotation(dial), "90")
  fireEvent.keyDown(dial, { key: "." }); fireEvent.keyUp(window, { key: "." }); await frame()
  assert.equal(dialRotation(dial), "91")
  fireEvent.mouseDown(dial, { button: 0, clientX: 36, clientY: 20 })
  move(20, 36); await frame()
  fireEvent.click(view.getByRole("button", { name: messages.workspace.viewer.reload })); await frame()
  move(52, 36); await frame()
  await awaitViewer(view)
  assert.equal(dialRotation(dial), "0")
  fireEvent.mouseDown(dial, { button: 0, clientX: 36, clientY: 20 })
  move(52, 36); await frame()
  view.rerender(h(CaseImageViewer, zoomInput({ interactionKey: "dial-new-image" })))
  await awaitViewer(view)
  const replacement = runtime.matrix(view)
  move(20, 36); await frame()
  assert.equal(runtime.matrix(view), replacement)
  assert.equal(dialRotation(view.getByRole("button", { name: messages.workspace.viewer.rotate })), "0")
  view.unmount()
  move(20, 36); fireEvent.mouseUp(window, { button: 0, clientX: 20, clientY: 36 })
  assert.equal(runtime.activeScopes.size, 0)
})

for (const [family, fixture] of Object.entries(toolFixtures)) test(`stage 9: ${family} keyboard uses the inverse camera and commits once at the final outside keyup`, async () => {
  for (const mirrored of [false, true]) {
    const changes = [], editor = toolEditor(family, fixture, changes)
    if (family !== "calibration") editor.keyboardTarget = fixture.point
    const view = render(h(CaseImageViewer, zoomInput({ editor, mirrored })))
    await awaitViewer(view)
    const dial = view.getByRole("button", { name: messages.workspace.viewer.rotate })
    for (let i = 0; i < 30; i++) fireEvent.keyDown(dial, { key: ".", repeat: i > 0 })
    fireEvent.keyUp(window, { key: "." }); await frame()
    fireEvent.click(view.getByRole("button", { name: messages.workspace.viewer.zoomIn })); await frame()
    const surface = view.container.querySelector("[data-calibration-viewport]"), scope = runtime.getScope(surface.querySelector("canvas"))
    const matrix = runtime.matrix(view), marker = runtime.item(view, fixture.item), original = scope.view.projectToView(marker.position)
    fireEvent.keyDown(surface, { key: "ArrowRight" })
    fireEvent.keyDown(surface, { key: "ArrowRight", repeat: true, shiftKey: true })
    fireEvent.keyDown(surface, { key: "ArrowUp" }); await frame()
    assert.equal(changes.length, 0)
    const moved = scope.view.projectToView(marker.position)
    assert.ok(Math.abs(moved.x - original.x - 10) < 1e-7, `${family}: horizontal screen delta`)
    assert.ok(Math.abs(moved.y - original.y + 5) < 1e-7, `${family}: vertical screen delta`)
    fireEvent.keyUp(window, { key: "ArrowRight" }); assert.equal(changes.length, 0)
    fireEvent.keyUp(window, { key: "ArrowUp" }); await frame()
    assert.equal(changes.length, 1)
    assert.equal(runtime.matrix(view), matrix)
    assert.equal(dialRotation(view.getByRole("button", { name: messages.workspace.viewer.rotate })), "30")
    view.unmount()
  }
})

test("stage 9: TPLO punctuation targets enabled clinical rotation while the dial always targets the camera", async () => {
  const changes = [], rotations = [], previews = []
  const editor = { ...tploNavigationEditor(changes), rotation: { active: true, enabled: true, degrees: 17,
    onPreview: value => previews.push(value), onChange: value => rotations.push(value) } }
  const view = render(h(CaseImageViewer, zoomInput({ editor, mirrored: true })))
  await awaitViewer(view)
  const surface = view.container.querySelector("[data-calibration-viewport]"), matrix = runtime.matrix(view)
  fireEvent.keyDown(surface, { key: ".", shiftKey: true })
  fireEvent.keyDown(surface, { key: ".", repeat: true, shiftKey: true })
  assert.equal(previews.at(-1), 19)
  assert.deepEqual(rotations, [])
  fireEvent.keyUp(window, { key: ">" }); assert.deepEqual(rotations, [19])
  assert.equal(runtime.matrix(view), matrix)
  fireEvent.keyDown(view.getByRole("button", { name: messages.workspace.viewer.rotate }), { key: "." })
  fireEvent.keyUp(window, { key: "." }); await frame()
  assert.equal(dialRotation(view.getByRole("button", { name: messages.workspace.viewer.rotate })), "1")
  assert.deepEqual(rotations, [19]); assert.deepEqual(changes, [])
  view.unmount()
  const locked = render(h(CaseImageViewer, zoomInput({ editor: { ...editor, editable: false, locked: true } })))
  await awaitViewer(locked)
  const lockedSurface = locked.container.querySelector("[data-calibration-viewport]"), initial = runtime.matrix(locked)
  fireEvent.keyDown(lockedSurface, { key: "ArrowRight" }); fireEvent.keyUp(window, { key: "ArrowRight" }); await frame()
  assert.equal(runtime.matrix(locked), initial)
  fireEvent.click(locked.getByRole("button", { name: messages.workspace.viewer.pan }))
  fireEvent.keyDown(lockedSurface, { key: "ArrowRight" }); fireEvent.keyUp(window, { key: "ArrowRight" }); await frame()
  assert.notEqual(runtime.matrix(locked), initial)
  fireEvent.click(locked.getByRole("button", { name: messages.workspace.viewer.pan }))
  const overridden = runtime.matrix(locked)
  fireEvent.keyDown(lockedSurface, { key: "ArrowRight" }); fireEvent.keyUp(window, { key: "ArrowRight" }); await frame()
  assert.equal(runtime.matrix(locked), overridden)
  assert.deepEqual(rotations, [19]); assert.deepEqual(changes, [])
})

test("stage 9: text, numbers, menus, composition, modifiers and focus traversal keep their keyboard events", async () => {
  const view = render(h(CaseImageViewer, zoomInput()))
  await awaitViewer(view)
  const surface = view.container.querySelector("[data-calibration-viewport]"), initial = runtime.matrix(view)
  for (const tag of ["input", "textarea", "select", "div"]) {
    const control = document.createElement(tag)
    if (tag === "input") control.type = "number"
    if (tag === "div") control.contentEditable = "true"
    if (tag === "div") control.setAttribute("contenteditable", "true")
    surface.appendChild(control)
    for (const key of ["ArrowRight", ".", "+", "Escape", "Tab"]) {
      const event = new dom.window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })
      fireEvent(control, event); assert.equal(event.defaultPrevented, false)
    }
    control.remove()
  }
  for (const role of ["menu", "dialog", "menuitem", "listbox", "combobox", "spinbutton", "slider"]) {
    const control = document.createElement("div"); control.setAttribute("role", role); surface.appendChild(control)
    const event = new dom.window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true })
    fireEvent(control, event); assert.equal(event.defaultPrevented, false); control.remove()
  }
  for (const extra of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }]) {
    for (const key of ["ArrowRight", ".", "+"]) {
      const event = new dom.window.KeyboardEvent("keydown", { key, ...extra, bubbles: true, cancelable: true })
      fireEvent(surface, event); assert.equal(event.defaultPrevented, false)
    }
  }
  const tab = new dom.window.KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true })
  fireEvent(surface, tab); assert.equal(tab.defaultPrevented, false)
  await frame(); assert.equal(runtime.matrix(view), initial)
})

test("stage 9: clinical keyboard previews cancel on escape, focus loss and image replacement without reviving from repeat", async () => {
  for (const [family, fixture] of Object.entries(toolFixtures)) {
    const changes = [], editor = toolEditor(family, fixture, changes)
    const input = zoomInput({ editor })
    const view = render(h(CaseImageViewer, input))
    await awaitViewer(view)
    const surface = view.container.querySelector("[data-calibration-viewport]")
    for (const cancel of [() => fireEvent.keyDown(surface, { key: "Escape" }), () => fireEvent.blur(surface),
      () => fireEvent(window, new dom.window.Event("blur")), () => fireEvent.click(view.getByRole("button", { name: messages.workspace.viewer.zoomIn })), () => view.rerender(h(CaseImageViewer, { ...input, interactionKey: "other-image" }))]) {
      fireEvent.keyDown(surface, { key: "ArrowRight" }); await frame()
      cancel(); await frame()
      fireEvent.keyDown(surface, { key: "ArrowRight", repeat: true }); fireEvent.keyUp(window, { key: "ArrowRight" }); await frame()
      assert.equal(changes.length, 0, family)
    }
    view.unmount()
  }
})


test("stage 9: TPLO origin, fragment and vertex keyboard targets share the inverse step and final keyup", async () => {
  for (const mirrored of [false, true]) for (const target of ["body", "center", "edge", "fragment", "vertex"]) {
    const changes = [], editor = { ...tploNavigationEditor(changes), keyboardTarget: target === "vertex" ? { vertex: 0 } : target }
    const view = render(h(CaseImageViewer, zoomInput({ editor, mirrored })))
    await awaitViewer(view); await tploCameraGesture(view)
    const surface = view.container.querySelector("[data-calibration-viewport]"), scope = runtime.getScope(surface.querySelector("canvas"))
    const fixed = target === "fragment" || target === "vertex" ? editor.geometry.fragment[0]
      : target === "body" ? editor.geometry.center : editor.geometry[target]
    const before = scope.view.projectToView({ x: fixed.x * 1000, y: fixed.y * 500 }), camera = runtime.matrix(view)
    fireEvent.keyDown(surface, { key: "ArrowRight", shiftKey: true }); assert.equal(changes.length, 0)
    fireEvent.keyUp(window, { key: "ArrowRight" }); await frame(); assert.equal(changes.length, 1)
    const geometry = changes[0][0], next = target === "fragment" || target === "vertex" ? geometry.fragment[0]
      : target === "body" ? geometry.center : geometry[target]
    const after = scope.view.projectToView({ x: next.x * 1000, y: next.y * 500 })
    assert.ok(Math.abs(after.x - before.x - 5) < 1e-7)
    assert.ok(Math.abs(after.y - before.y) < 1e-7)
    assert.equal(runtime.matrix(view), camera)
    if (target === "fragment" || target === "vertex") assert.deepEqual(geometry.center, editor.geometry.center)
    if (target === "vertex") assert.deepEqual(geometry.fragment.slice(1), editor.geometry.fragment.slice(1))
    view.unmount()
  }
})

test("stage 9: partial TPA and TPLO placement move a five-screen-pixel preview without committing before Enter", async () => {
  for (const family of ["landmarks", "tplo", "fragment"]) {
    const placed = [], base = tploNavigationEditor([]), editor = family === "landmarks"
      ? { ...toolEditor("landmarks", toolFixtures.landmarks, []), geometry: null,
        placement: { activePoint: "plateau_cranial", landmarks: {} }, onPlacePoint: point => placed.push(point) }
      : family === "tplo" ? { ...base, geometry: null, placement: { step: "center" }, onPlacePoint: point => placed.push(point) }
        : { ...base, geometry: { ...base.geometry, fragmentClosed: false }, fragmentDrawing: true, onFragmentPoint: point => placed.push(point) }
    const view = render(h(CaseImageViewer, zoomInput({ editor, mirrored: true })))
    await awaitViewer(view); await tploCameraGesture(view)
    const surface = view.container.querySelector("[data-calibration-viewport]"), scope = runtime.getScope(surface.querySelector("canvas"))
    const origin = family === "fragment" ? base.geometry.fragment.at(-1) : { x: 0.5, y: 0.5 }
    const before = scope.view.projectToView({ x: origin.x * 1000, y: origin.y * 500 }), camera = runtime.matrix(view)
    fireEvent.keyDown(surface, { key: "ArrowRight", shiftKey: true }); fireEvent.keyUp(window, { key: "ArrowRight" })
    assert.deepEqual(placed, [])
    fireEvent.keyDown(surface, { key: "Enter" }); assert.equal(placed.length, 1)
    const next = scope.view.projectToView({ x: placed[0].x * 1000, y: placed[0].y * 500 })
    assert.ok(Math.abs(next.x - before.x - 5) < 1e-7)
    assert.ok(Math.abs(next.y - before.y) < 1e-7)
    assert.equal(runtime.matrix(view), camera)
    view.unmount()
  }
})


test("stage 10: a reused camera store cannot carry pose or callbacks into another workspace context", async () => {
  const shared = new ViewerCameraStore(), organizationA = {}, organizationB = {}
  let api
  function Harness({ context = organizationA }) {
    const viewportRef = React.useRef(null)
    api = useViewerCamera({ cameraStore: shared, context, imageKey: "same-case-image", widthPx: 1000, heightPx: 500,
      mirrored: false, viewportRef })
    return h("div", { ref: viewportRef })
  }
  const view = render(h(Harness))
  await awaitViewer(view)
  act(() => { api.dispatch({ type: "rotate", degrees: 63 }); api.dispatch({ type: "pan", delta: { x: 71, y: 29 } }) })
  const previous = api, previousObserver = [...observers].find(observer => observer.element === view.container.firstChild)
  view.rerender(h(Harness, { context: organizationB })); await awaitViewer(view)
  assert.equal(api.presentation.getSnapshot().rotation, 0)
  assert.deepEqual(api.presentation.getSnapshot().center, { x: 500, y: 250 })
  const current = api.presentation.getSnapshot()
  act(() => { previous.dispatch({ type: "rotate", degrees: -72 }); previous.settle(); previous.consolidate(); previousObserver.callback([{ contentRect: { width: 1600, height: 900 } }]) })
  await frame()
  assert.equal(api.presentation.getSnapshot(), current)
  view.rerender(h(Harness)); await awaitViewer(view)
  assert.equal(api.presentation.getSnapshot().rotation, 0)
})

test("stage 10: clinical keyboard previews hold the existing autosave activity gate until final keyup or cancellation", async () => {
  for (const family of ["distance", "angle", "circle", "landmarks"]) {
    const changes = [], activity = [], editor = toolEditor(family, toolFixtures[family], changes, activity)
    const view = render(h(CaseImageViewer, zoomInput({ editor })))
    await awaitViewer(view)
    const surface = view.container.querySelector("[data-calibration-viewport]")
    fireEvent.keyDown(surface, { key: "ArrowRight" })
    fireEvent.keyDown(surface, { key: "ArrowUp" })
    assert.equal(activity.at(-1), true, family)
    fireEvent.keyUp(window, { key: "ArrowRight" }); assert.equal(activity.at(-1), true, family)
    fireEvent.keyUp(window, { key: "ArrowUp" }); assert.equal(activity.at(-1), false, family)
    assert.equal(changes.length, 1)
    fireEvent.keyDown(surface, { key: "ArrowLeft" }); assert.equal(activity.at(-1), true, family)
    fireEvent.keyDown(surface, { key: "Escape" }); assert.equal(activity.at(-1), false, family)
    assert.equal(changes.length, 1)
    view.unmount()
  }
})


test("stage 11: global undo and redo remain unbound while native form editing keeps its keyboard events", async () => {
  const changes = [], editor = toolEditor("distance", toolFixtures.distance, changes)
  const view = render(h(CaseImageViewer, zoomInput({ editor, editorControls: h("input", { "aria-label": "native-history-field", defaultValue: "typed value" }) })))
  await awaitViewer(view)
  const surface = view.container.querySelector("[data-calibration-viewport]"), original = runtime.matrix(view)
  const handle = runtime.item(view, "start"), initial = { x: handle.position.x, y: handle.position.y }
  for (const target of [surface, view.getByRole("textbox", { name: "native-history-field" })]) {
    for (const modifier of [{ ctrlKey: true }, { metaKey: true }]) for (const [key, shiftKey] of [["z", false], ["Z", true], ["y", false]]) {
      const event = new dom.window.KeyboardEvent("keydown", { key, shiftKey, ...modifier, bubbles: true, cancelable: true })
      fireEvent(target, event)
      assert.equal(event.defaultPrevented, false)
      fireEvent.keyUp(window, { key, shiftKey, ...modifier })
    }
  }
  await frame()
  assert.deepEqual(changes, [])
  assert.deepEqual({ x: handle.position.x, y: handle.position.y }, initial)
  assert.equal(runtime.matrix(view), original)
})

test("stage 11: real three-finger swipes stay reserved without partial camera history or clinical side effects", async () => {
  const Hammer = (await import("hammerjs")).default, originalEmit = Hammer.Manager.prototype.emit, recognized = []
  Hammer.Manager.prototype.emit = function (event, input) {
    if (["swipeleft", "swiperight"].includes(event)) recognized.push({ event, count: input.pointers.length })
    return originalEmit.call(this, event, input)
  }
  try {
    const changes = [], view = render(h(CaseImageViewer, zoomInput({ editor: toolEditor("distance", toolFixtures.distance, changes) })))
    await awaitViewer(view); await frame()
    const surface = view.container.querySelector("[data-calibration-viewport]"), camera = runtime.matrix(view)
    const handle = runtime.item(view, "start"), position = { x: handle.position.x, y: handle.position.y }
    for (const direction of [-1, 1]) {
      for (const id of [1, 2, 3]) twoPointerEvent(surface, "pointerdown", id, 500 + id * 20, 400)
      for (const id of [1, 2, 3]) twoPointerEvent(window, "pointermove", id, 500 + id * 20 + direction * 180, 400)
      for (const id of [1, 2, 3]) twoPointerEvent(window, "pointerup", id, 500 + id * 20 + direction * 180, 400)
      await frame()
      assert.equal(runtime.matrix(view), camera)
      assert.deepEqual({ x: handle.position.x, y: handle.position.y }, position)
      assert.deepEqual(changes, [])
    }
    assert.ok(recognized.some(input => input.event === "swipeleft" && input.count === 3))
    assert.ok(recognized.some(input => input.event === "swiperight" && input.count === 3))
    view.unmount()
  } finally { Hammer.Manager.prototype.emit = originalEmit }
})

test("stage 11: a last drag delta above seventy source pixels moves supported geometry without removing its Paper scene", async () => {
  for (const family of ["distance", "angle", "circle", "landmarks", "tplo"]) {
    const changes = [], editor = family === "tplo" ? tploNavigationEditor(changes) : toolEditor(family, toolFixtures[family], changes)
    const view = render(h(CaseImageViewer, zoomInput({ editor })))
    await awaitViewer(view)
    const surface = view.container.querySelector("[data-calibration-viewport]"), scope = runtime.getScope(surface.querySelector("canvas"))
    const source = family === "tplo" ? { x: 500, y: 300 } : family === "circle" ? { x: 600, y: 250 }
      : family === "landmarks" ? { x: 350, y: 125 } : family === "angle" ? { x: 350, y: 200 } : { x: 500, y: 100 }
    const start = scope.view.projectToView(source), rect = surface.getBoundingClientRect(), project = scope.project
    fireEvent.pointerDown(surface, { button: 0, clientX: rect.left + start.x, clientY: rect.top + start.y })
    fireEvent.pointerMove(surface, { clientX: rect.left + start.x + 90, clientY: rect.top + start.y }); await frame()
    fireEvent.pointerUp(surface, { clientX: rect.left + start.x + 90, clientY: rect.top + start.y }); await frame()
    assert.equal(changes.length, 1, family)
    assert.equal(scope.project, project)
    assert.equal(view.container.querySelectorAll("canvas").length, 1)
    assert.equal(surface.getAttribute("aria-disabled"), "false")
    view.unmount()
  }
})


test("global history: camera keyboard shortcuts, native text guards and three-finger swipes use one cursor", async () => {
  const { QueryClient } = await import("@tanstack/react-query")
  const { workspaceHistory, clearWorkspaceHistory } = await import("../src/features/cases/lib/workspace-history.ts")
  const { imagePlanFixture } = await import("./fixtures/image-plan.mjs")
  const { casesQueryKeys: keys } = await import("../src/features/cases/hooks/cases-query-keys.ts")
  const fixture = imagePlanFixture(), identity = { caseId: fixture.caseId, imageId: fixture.identity.imageId }
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })
  client.setQueryData(keys.imagePlan(identity.caseId, identity.imageId), fixture.publicPlan(fixture.initial))
  const history = workspaceHistory(client, identity, "1000x500")
  history.setEnabled(true)
  try {
    const view = render(h(CaseImageViewer, zoomInput({ history, interactionContext: client,
      editorControls: h("input", { "aria-label": "native-history-field", defaultValue: "text" }) })))
    await awaitViewer(view); await frame()
    const surface = view.container.querySelector("[data-calibration-viewport]"), original = runtime.matrix(view)
    assert.equal(view.container.querySelectorAll("[data-viewer-history]").length, 0)
    assert.equal(history.getSnapshot().canUndo, false)
    for (const key of ["ArrowRight", "ArrowUp"]) fireEvent.keyDown(surface, { key })
    fireEvent.keyUp(window, { key: "ArrowRight" }); fireEvent.keyUp(window, { key: "ArrowUp" }); await frame()
    const moved = runtime.matrix(view); assert.notEqual(moved, original); assert.equal(history.getSnapshot().canUndo, true)
    const input = view.getByRole("textbox", { name: "native-history-field" })
    const native = new dom.window.KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true })
    fireEvent(input, native); assert.equal(native.defaultPrevented, false); await frame(); assert.equal(runtime.matrix(view), moved)
    fireEvent.keyDown(surface, { key: "z", ctrlKey: true }); await frame()
    assert.equal(runtime.matrix(view), original); assert.equal(history.getSnapshot().canUndo, false); assert.equal(history.getSnapshot().canRedo, true)
    fireEvent.keyDown(surface, { key: "y", ctrlKey: true }); await frame(); assert.equal(runtime.matrix(view), moved)
    for (const direction of [-1, 1]) {
      for (const id of [1, 2, 3]) twoPointerEvent(surface, "pointerdown", id, 500 + id * 20, 400)
      for (const id of [1, 2, 3]) twoPointerEvent(window, "pointermove", id, 500 + id * 20 + direction * 180, 400)
      for (const id of [1, 2]) twoPointerEvent(window, "pointerup", id, 500 + id * 20 + direction * 180, 400)
      await frame(); assert.equal(runtime.matrix(view), direction === -1 ? moved : original)
      twoPointerEvent(window, "pointerup", 3, 560 + direction * 180, 400)
      await frame(); assert.equal(runtime.matrix(view), direction === -1 ? original : moved)
    }
    fireEvent.keyDown(surface, { key: "z", metaKey: true }); await frame()
    fireEvent.keyDown(surface, { key: "Z", metaKey: true, shiftKey: true }); await frame(); assert.equal(runtime.matrix(view), moved)
    fireEvent.keyDown(surface, { key: "z", ctrlKey: true }); await frame()
    fireEvent.keyDown(surface, { key: "y", ctrlKey: true }); await frame(); assert.equal(runtime.matrix(view), moved)
    view.unmount()
  } finally { clearWorkspaceHistory(client, identity.caseId); client.clear() }
})


test("viewer controls: rotation and zoom sit outside the drawing surface and reload replaces one scene at its initial pose", async () => {
  const changes = [], editor = tploNavigationEditor(changes), input = zoomInput({ editor,
    brightness: 130, contrast: 80, inverted: true, mirrored: true })
  const snapshot = structuredClone(editor.geometry)
  const view = render(h(CaseImageViewer, input)); await awaitViewer(view)
  const initial = runtime.matrix(view)
  const surface = view.container.querySelector("[data-calibration-viewport]")
  const controls = view.container.querySelector("[data-viewer-camera-controls]"), toolbar = view.getByRole("toolbar")
  const dial = view.getByRole("button", { name: messages.workspace.viewer.rotate })
  const zoomIn = view.getByRole("button", { name: messages.workspace.viewer.zoomIn }), zoomOut = view.getByRole("button", { name: messages.workspace.viewer.zoomOut })
  assert.equal(controls.contains(dial), true); assert.equal(controls.contains(zoomIn), true); assert.equal(controls.contains(zoomOut), true)
  assert.equal(surface.contains(controls), false); assert.equal(toolbar.contains(dial), false); assert.equal(toolbar.contains(zoomIn), false)
  assert.equal(view.queryByRole("button", { name: messages.workspace.viewer.fit }), null)
  assert.equal(view.queryByRole("button", { name: messages.workspace.viewer.history.undo }), null)
  assert.equal(view.queryByRole("button", { name: messages.workspace.viewer.history.redo }), null)
  assert.equal(dial.querySelector("svg"), null)
  fireEvent.keyDown(dial, { key: "." }); fireEvent.keyUp(window, { key: "." }); await frame()
  assert.equal(dialRotation(dial), "1")
  const rotated = runtime.matrix(view)
  fireEvent.click(zoomIn); await frame()
  assert.notEqual(runtime.matrix(view), rotated)
  assert.deepEqual(changes, []); assert.deepEqual(editor.geometry, snapshot)
  const canvas = view.container.querySelector("canvas"), scope = runtime.getScope(canvas), setupCount = runtime.setupCount()
  const reload = view.getByRole("button", { name: messages.workspace.viewer.reload })
  fireEvent.click(reload)
  await awaitViewer(view); await frame()
  assert.equal(view.container.querySelectorAll("canvas").length, 1)
  assert.equal(view.container.querySelector("canvas") === canvas, false)
  assert.equal(scope.projects.length, 0); assert.equal(runtime.setupCount(), setupCount + 1)
  assert.equal(runtime.matrix(view), initial)
  assert.deepEqual(changes, []); assert.deepEqual(editor.geometry, snapshot)
  const restored = runtime.item(view, "active-tplo:contour")
  assert.equal(restored.segments.length, snapshot.fragment.length)
  assert.equal(runtime.activeScopes.size, 1)
  view.unmount(); assert.equal(runtime.activeScopes.size, 0)
})
