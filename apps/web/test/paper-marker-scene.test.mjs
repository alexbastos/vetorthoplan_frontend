import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"

registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "paper/dist/paper-core") return nextResolve(`${specifier}.js`, context)
  if (specifier.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(specifier)) return nextResolve(`${specifier}.ts`, context)
  return nextResolve(specifier, context)
} })

const { PaperMarkerScene } = await import("../src/features/cases/lib/paper-marker-scene.ts")
const { beginMarkerDrag, markerFromDrag } = await import("../src/features/cases/lib/viewer-marker-interaction.ts")
const { distanceLengthPreview } = await import("../src/features/cases/lib/distance-preview.ts")
const { LocalMarkerScene } = await import("../src/features/cases/lib/local-marker-scene.ts")
const { geometryToMarker, markerToGeometry } = await import("../src/features/cases/lib/calibration-editor.ts")

const dimensions = { widthPx: 1000, heightPx: 500 }
const marker = { kind: "line", start: { x: 200, y: 250 }, end: { x: 800, y: 250 } }
const state = (overrides = {}) => ({
  view: { ...dimensions, width: 600, height: 400, scale: 0.5, pan: { x: 0, y: 0 }, mirrored: false },
  marker, editable: true, activePart: null, color: "#00d9ff", circleColor: "#d6c66b", circleStrokeWidth: 1.25, ...overrides,
})

test("scene ordering raises only the selection and preserves world geometry when restoring it", async () => {
  const { default: paper } = await import("paper/dist/paper-core.js")
  const { PaperSceneOrder } = await import("../src/features/cases/lib/paper-scene-order.ts")
  const scope = new paper.PaperScope()
  scope.setup(new paper.Size(600, 400))
  try {
    const raster = new scope.Group({ name: "raster" })
    const cuts = new scope.Group({ name: "cuts", applyMatrix: false })
    const measures = new scope.Group({ name: "measures" })
    const first = new scope.Path.Line({ from: [20, 30], to: [80, 30], strokeColor: "red", insert: false })
    const second = first.clone({ insert: false })
    cuts.addChildren([first, second])
    cuts.rotate(23, new scope.Point(0, 0)); cuts.translate(15, 40)
    const order = new PaperSceneOrder(scope, [raster, cuts, measures])
    const start = first.localToGlobal(first.firstSegment.point)
    const finish = first.localToGlobal(first.lastSegment.point)
    const unchanged = () => {
      assert.ok(first.localToGlobal(first.firstSegment.point).getDistance(start) < 1e-8)
      assert.ok(first.localToGlobal(first.lastSegment.point).getDistance(finish) < 1e-8)
    }
    order.update([first])
    assert.equal(first.parent, order.foreground)
    assert.equal(second.parent, cuts)
    assert.ok(first.isAbove(measures))
    unchanged()
    order.update([first]); unchanged()
    order.update([])
    assert.deepEqual(cuts.children, [first, second])
    assert.ok(cuts.isBelow(measures)); unchanged()
    cuts.visible = false
    order.update([first])
    assert.equal(first.parent, cuts, "a hidden family must not become visible through selection")
    cuts.visible = true
    order.update([first])
    cuts.remove()
    order.update([])
    assert.equal(first.isInserted(), false, "removing a family must not leave its focused object behind")
  } finally { scope.project.remove() }
})

test("selected saw, measurement and crossing share visual priority without raising their siblings or raster", async () => {
  const { layoutDistanceOverlay } = await import("../src/features/cases/lib/distance-overlay-layout.ts")
  const scene = new PaperMarkerScene({ width: 600, height: 400 })
  try {
    const lines = [
      { id: "a", start: { x: .2, y: .5 }, end: { x: .8, y: .5 } },
      { id: "b", start: { x: .5, y: .1 }, end: { x: .5, y: .9 } },
      { id: "c", start: { x: .7, y: .1 }, end: { x: .7, y: .9 } },
    ]
    const style = { measurement: "#00dbfe", anatomy: "#86ff7a", interest: "#d6c66b", comparison: "#f59e0b", circleStrokeWidth: 1.25, fontFamily: "Arial" }
    const saw = id => ({ key: id, id, geometry: { center: { x: 500, y: 250 }, edge: { x: 650, y: 250 }, fragment: null, arcDegrees: 180 },
      selected: false, editing: false, locked: false, ambiguous: false, source: "official", value: "18 mm", title: id, label: null, result: null })
    const cuts = { layout: { items: [saw("saw-a"), saw("saw-b")] } }
    const render = (selection, editor) => {
      const layout = layoutDistanceOverlay({ distances: lines.map(line => ({ line, result: { status: "available", lengthMm: 30 } })),
        selectedId: selection?.family === "distance" ? selection.id : null,
        selectedCrossingId: selection?.family === "crossing" ? selection.id : null,
        intersections: scene.measurementGeometry.intersections(lines, dimensions) }, { ...dimensions, scale: .5, mirrored: false },
      { length: value => `${value} mm`, angle: value => `${value}°`, unavailable: "—" })
      scene.update(state({ marker: null, selection, distances: { layout, style }, tplo: { ...cuts, editor } }))
      assert.equal(scene.isAvailable(), true)
    }
    const item = name => scene.scope.project.getItem({ name })
    render(null)
    const line = item("distance:a"), sawA = item("tplo:saw-a"), sawB = item("tplo:saw-b")
    assert.ok(line.isAbove(sawA))
    assert.deepEqual(scene.navigationTarget({ x: 500, y: 250 }, 2), { family: "distance", id: "b" })
    assert.equal(scene.pickDistanceCrossing({ x: 500, y: 250 }).id, "a:b")
    render({ family: "tplo", id: "saw-a" })
    assert.equal(sawA.parent.name, "selected-tools")
    assert.equal(sawB.parent.name, "saved-tplo")
    assert.ok(sawA.isAbove(line))
    assert.deepEqual(scene.navigationTarget({ x: 500, y: 250 }, 2), { family: "tplo", id: "saw-a" })
    assert.equal(scene.pickDistanceCrossing({ x: 500, y: 250 }), null, "a crossing behind the selected saw control must not steal its click")
    render({ family: "tplo", id: "saw-a" }, { id: "saw-a", geometry: cuts.layout.items[0].geometry,
      editable: true, placement: null, cursor: null, fragmentDrawing: false, hoveredPart: null })
    assert.equal(item("active-saw").parent.name, "selected-tools")
    assert.equal(item("active-tplo").parent.name, "selected-tools")
    assert.equal(item("viewer-raster").parent.name, null)
    assert.ok(item("viewer-raster").isBelow(item("tplo-graphics")))
    render({ family: "distance", id: "a" })
    assert.equal(sawA.parent.name, "saved-tplo")
    assert.equal(line.parent.name, "selected-tools")
    assert.deepEqual(scene.navigationTarget({ x: 500, y: 250 }, 2), { family: "distance", id: "a" })
    render({ family: "crossing", id: "a:b" })
    for (const name of ["distance:a", "distance:b", "intersection:a:b"]) assert.equal(item(name).parent.name, "selected-tools")
    assert.equal(item("distance:c").parent.name, "saved-distances")
    render(null)
    assert.equal(item("distance:a"), line, "selection must retain the same Paper object")
    assert.equal(line.parent.name, "saved-distances")
    assert.equal(item("intersection:a:b").parent.name, "distance-crossings")
    assert.equal(item("selected-tools").children.length, 0)
    assert.ok(line.isAbove(sawA))
    scene.update(state({ marker: null, selection: null }))
    assert.equal(item("distance:a"), null)
    assert.equal(item("tplo:saw-a"), null)
    assert.equal(item("selected-tools").children.length, 0)
  } finally { scene.remove() }
})

test("measurement line highlight follows selection and crossing rather than pending changes", async () => {
  const { default: paper } = await import("paper/dist/paper-core.js")
  const { PaperDistanceLayer } = await import("../src/features/cases/lib/paper-distance-layer.ts")
  const { PaperMeasurementGeometry } = await import("../src/features/cases/lib/paper-measurement-geometry.ts")
  const { layoutDistanceOverlay } = await import("../src/features/cases/lib/distance-overlay-layout.ts")
  const scope = new paper.PaperScope()
  scope.setup(new paper.Size(1000, 500))
  try {
    const layer = new PaperDistanceLayer(scope), geometry = new PaperMeasurementGeometry(scope)
    const lines = [
      { id: "a", start: { x: .2, y: .5 }, end: { x: .8, y: .5 } },
      { id: "b", start: { x: .5, y: .1 }, end: { x: .5, y: .9 } },
      { id: "c", start: { x: .7, y: .1 }, end: { x: .7, y: .9 } },
    ]
    const view = { ...dimensions, scale: .5, mirrored: false }
    const labels = { length: value => `${value} mm`, angle: value => `${value}°`, unavailable: "—" }
    const style = { measurement: "#00dbfe", anatomy: "#86ff7a", interest: "#d6c66b", comparison: "#f59e0b", circleStrokeWidth: 1.25, fontFamily: "Arial" }
    const render = (items, selectedId, extra = {}) => {
      const layout = layoutDistanceOverlay({ distances: items.map(line => ({ line, result: { status: "available", lengthMm: 30 } })),
        selectedId, intersections: geometry.intersections(items, dimensions), ...extra }, view, labels)
      layer.update(layout, view.scale, false, style)
      return layout
    }
    const expectColors = expected => {
      for (const [id, color] of Object.entries(expected)) {
        const group = scope.project.getItem({ name: `distance:${id}` })
        const line = group.children.find(child => child.className === "Path" && child.segments.length === 2)
        assert.equal(line.strokeColor.toCSS(true), color)
        assert.equal(line.strokeWidth * view.scale, 2)
        const label = group.children.find(child => child.className === "PointText")
        if (label.visible) assert.equal(label.fillColor.toCSS(true), color)
      }
    }
    render(lines.slice(0, 1), null)
    expectColors({ a: style.anatomy })
    const retained = scope.project.getItem({ name: "distance:a" })
    render(lines.slice(0, 1), "a")
    expectColors({ a: style.measurement })
    render(lines, "b")
    expectColors({ a: style.anatomy, b: style.measurement, c: style.anatomy })
    render(lines, "c", { selectedCrossingId: "a:b" })
    expectColors({ a: style.measurement, b: style.measurement, c: style.anatomy })
    render(lines, null, { preview: { id: "a", geometry: { start: lines[0].start, end: lines[0].end }, lengthMm: 31 } })
    expectColors({ a: style.anatomy, b: style.anatomy, c: style.anatomy })
    assert.equal(scope.project.getItem({ name: "distance:a" }), retained)
  } finally { scope.project.remove() }
})

test("large-image calibration acknowledgement clears local pending after normalization and accepts a history restore", () => {
  const original = { widthPx: 50001, heightPx: 27003 }
  const center = { x: 25015.897897726278, y: 12007.604144473957 }, edge = { x: 43001.723974678396, y: 18004.30043629412 }
  const marker = { kind: "circle", center, edge, radiusPx: Math.hypot(edge.x - center.x, edge.y - center.y) }
  const previous = { ...marker, center: { x: center.x - 10, y: center.y - 5 }, edge: { x: edge.x - 10, y: edge.y - 5 } }
  const local = new LocalMarkerScene(previous)
  local.begin(); local.move(marker); local.finish(marker)
  const acknowledged = geometryToMarker(markerToGeometry(marker, original), original)
  assert.notEqual(acknowledged.center.x, marker.center.x)
  local.accept(acknowledged, 0)
  assert.equal(local.getSnapshot().pending, false)
  assert.deepEqual(local.getSnapshot().marker, acknowledged)
  local.accept(previous, 0)
  assert.deepEqual(local.getSnapshot().marker, previous)
})

test("real Paper paths use source geometry and project it through fit, zoom, pan and reflection", () => {
  const scene = new PaperMarkerScene({ width: 600, height: 400 })
  try {
    for (const scale of [0.25, 0.5, 2, 4]) for (const mirrored of [false, true]) {
      const view = { ...state().view, scale, mirrored, pan: { x: 35, y: -18 } }
      scene.update(state({ view }))
      const line = scene.scope.project.getItem({ name: "reference-line" })
      assert.equal(line.firstSegment.point.x, 200)
      assert.equal(line.lastSegment.point.x, 800)
      assert.equal(line.strokeWidth * scale, 2)
      const at = scene.scope.view.projectToView(line.firstSegment.point)
      assert.equal(at.x, 335 + (mirrored ? 300 : -300) * scale)
      assert.equal(at.y, 182)
      assert.equal(scene.hitTest({ x: 200, y: 250 }), "start")
      assert.equal(scene.hitTest({ x: 500, y: 250 + 7 / scale }), "body")
      assert.equal(scene.hitTest({ x: 500, y: 250 + 12 / scale }), null)
      const handle = scene.scope.project.getItem({ name: "start" })
      assert.equal(handle.radius * scale, 20)
      assert.equal(handle.fillColor.alpha, 0.02)
    }
  } finally { scene.remove() }
})

test("precision enlarges the control without changing endpoints or snapping an off-center drag", () => {
  const scene = new PaperMarkerScene({ width: 600, height: 400 })
  try {
    scene.update(state())
    const offCenter = { x: 200, y: 410 }
    assert.equal(scene.hitTest(offCenter), null)
    scene.togglePrecision("start")
    assert.equal(scene.hitTest(offCenter), "start")
    assert.equal(scene.scope.project.getItem({ name: "start" }).radius, 200)
    const drag = beginMarkerDrag(marker, "line", "start", offCenter, true)
    const moved = markerFromDrag(drag, { x: 240, y: 430 }, dimensions, 0)
    assert.deepEqual(moved, { kind: "line", start: { x: 240, y: 270 }, end: marker.end })
    assert.deepEqual(marker, state().marker)
    scene.togglePrecision("start")
    assert.equal(scene.hitTest(offCenter), null)
  } finally { scene.remove() }
})

test("calibration line hit tolerance follows the standalone reference independently of handle radius and zoom", () => {
  const scene = new PaperMarkerScene({ width: 600, height: 400 })
  try {
    for (const scale of [0.25, 0.5, 2]) {
      scene.update(state({ calibration: true, view: { ...state().view, scale } }))
      assert.equal(scene.hitTest({ x: 500, y: 250 + 20 / scale }), "body")
      assert.equal(scene.hitTest({ x: 500, y: 250 + 22 / scale }), null)
      assert.equal(scene.scope.project.getItem({ name: "start" }).radius * scale, 20)
      scene.togglePrecision("start")
      assert.equal(scene.scope.project.getItem({ name: "start" }).radius * scale, 100)
      scene.togglePrecision("start")
    }
  } finally { scene.remove() }
})

test("circle picking distinguishes diameter controls, contour and interior and preserves the opposite endpoint", () => {
  const scene = new PaperMarkerScene({ width: 600, height: 400 })
  try {
    const circle = { kind: "circle", center: { x: 500, y: 250 }, edge: { x: 700, y: 250 }, radiusPx: 200 }
    scene.update(state({ marker: circle }))
    assert.equal(scene.hitTest({ x: 300, y: 250 }), "start")
    assert.equal(scene.hitTest({ x: 700, y: 250 }), "end")
    assert.equal(scene.hitTest({ x: 500, y: 450 }), "edge")
    assert.equal(scene.hitTest({ x: 500, y: 250 }), "body")
    assert.equal(scene.hitTest({ x: 500, y: 490 }), null)
    const drag = beginMarkerDrag(circle, "circle", "end", { x: 720, y: 260 }, true)
    const moved = markerFromDrag(drag, { x: 820, y: 310 }, dimensions, 0)
    assert.deepEqual(moved.center, { x: 550, y: 275 })
    assert.deepEqual(moved.edge, { x: 800, y: 300 })
    scene.update(state({ marker: { kind: "circle", center: { x: 500, y: 250 }, radiusPx: 20 } }))
    assert.equal(scene.hitTest({ x: 500, y: 250 }), "body", "overlapping endpoint rings cannot take the small circle's center")
  } finally { scene.remove() }
})

test("overlapping controls select the nearest endpoint, and read-only scenes cannot pick", () => {
  const scene = new PaperMarkerScene({ width: 600, height: 400 })
  try {
    const short = { kind: "line", start: { x: 200, y: 250 }, end: { x: 220, y: 250 } }
    scene.update(state({ marker: short }))
    assert.equal(scene.hitTest({ x: 218, y: 250 }), "end")
    assert.equal(scene.hitTest({ x: 202, y: 250 }), "start")
    scene.update(state({ editable: false }))
    assert.equal(scene.hitTest(marker.start), null)
    assert.equal(scene.scope.project.getItem({ name: "start" }).visible, false)
    scene.update(state({ marker: null }))
    assert.equal(scene.scope.project.activeLayer.visible, false)
  } finally { scene.remove() }
})

test("a circle body remains movable when its opposite diameter handle is outside the image", () => {
  const scene = new PaperMarkerScene({ width: 600, height: 400 })
  try {
    const circle = { kind: "circle", center: { x: 50, y: 250 }, edge: { x: 950, y: 250 }, radiusPx: 900 }
    scene.update(state({ calibration: true, marker: circle }))
    assert.equal(scene.scope.project.getItem({ name: "start" }).position.x, -850)
    assert.equal(scene.hitTest({ x: 150, y: 300 }), "body")
    const drag = beginMarkerDrag(circle, "circle", scene.hitTest({ x: 150, y: 300 }), { x: 150, y: 300 }, true)
    const moved = markerFromDrag(drag, { x: 151.125, y: 299.5 }, dimensions, 0)
    assert.deepEqual(moved.center, { x: 51.125, y: 249.5 })
    assert.deepEqual(moved.edge, { x: 951.125, y: 249.5 })
    assert.equal(moved.radiusPx, 900)
  } finally { scene.remove() }
})

test("25.5 mm over an original 100 px diameter yields 102 mm over 400 px regardless of Paper scale or handle precision", () => {
  const scene = new PaperMarkerScene({ width: 600, height: 400 }), original = { widthPx: 2000, heightPx: 1000 }
  const calibration = { kind: "REFERENCE_CIRCLE", center: { x: 0.5, y: 0.5 }, edge: { x: 0.525, y: 0.5 }, known_diameter_mm: 25.5,
    result: { calibration_id: "a".repeat(64), reference_length_px: 100, mm_per_pixel: 0.255 } }
  const geometry = { start: { x: 0, y: 0.5 }, end: { x: 0.2, y: 0.5 } }
  try {
    for (const scale of [0.2, 0.8, 2]) {
      scene.update(state({ calibration: true, marker: { kind: "circle", center: { x: 1000, y: 500 }, edge: { x: 1050, y: 500 }, radiusPx: 50 },
        view: { ...state().view, ...original, scale } }))
      for (const precision of [false, true]) {
        if (precision) scene.togglePrecision("end")
        assert.equal(scene.measurementGeometry.lengthPx(geometry, original), 400)
        assert.equal(distanceLengthPreview(geometry, original, calibration, scene.measurementGeometry), 102)
        assert.equal(distanceLengthPreview(geometry, original, calibration), 102)
        assert.equal(scene.scope.project.getItem({ name: "calibration-circle" }).radius, 50)
        if (precision) scene.togglePrecision("end")
      }
    }
  } finally { scene.remove() }
})

test("separate viewers retain their own projects and removing one leaves the other usable", () => {
  const first = new PaperMarkerScene({ width: 600, height: 400 })
  const second = new PaperMarkerScene({ width: 600, height: 400 })
  first.update(state())
  second.update(state({ marker: { ...marker, start: { x: 100, y: 100 } } }))
  assert.equal(first.scope.project.getItem({ name: "reference-line" }).firstSegment.point.x, 200)
  first.remove()
  assert.equal(first.scope.projects.length, 0)
  assert.equal(second.hitTest({ x: 100, y: 100 }), "start")
  second.remove()
})

test("precision endpoint offsets retain subpixel adjustments and clamp at source boundaries", () => {
  const drag = beginMarkerDrag(marker, "line", "start", { x: 220, y: 280 }, true)
  const moved = markerFromDrag(drag, { x: 220.2, y: 280.1 }, dimensions, 0)
  assert.ok(Math.abs(moved.start.x - 200.2) < 1e-10)
  assert.ok(Math.abs(moved.start.y - 250.1) < 1e-10)
  assert.deepEqual(markerFromDrag(drag, { x: 0, y: 0 }, dimensions, 0).start, { x: 0, y: 0 })
})


test("scene distance picking keeps its screen tolerance across zoom", () => {
  const scene = new PaperMarkerScene({ width: 600, height: 400 })
  try {
    for (const scale of [0.1, 1, 4]) {
      scene.update(state({ marker: null, view: { ...state().view, scale } }))
      const lines = [{ id: "distance", start: { x: 0.1, y: 0.2 }, end: { x: 0.5, y: 0.2 } }]
      assert.equal(scene.pickDistance({ x: 300, y: 100 }, lines, null)?.id, "distance")
      assert.equal(scene.pickDistance({ x: 300, y: 100 + 30 / scale }, lines, null), null)
    }
  } finally { scene.remove() }
})

test("a disposed scene cannot resolve targets, resubscribe or revive graphics", async () => {
  const scene = new PaperMarkerScene({ width: 600, height: 400 }), point = { x: 200, y: 250 }
  scene.update(state())
  scene.remove(); scene.remove()
  assert.equal(scene.isAvailable(), false)
  assert.equal(scene.hitTest(point), null)
  assert.equal(scene.hitTestAngle(point), null)
  assert.equal(scene.hitTestCircle(point), null)
  assert.equal(scene.hitTestLandmarks(point), null)
  assert.equal(scene.hitTestTplo(point), null)
  assert.equal(scene.pickDistance(point, [], null), null)
  assert.equal(scene.pickAngle(point, [], null), null)
  assert.equal(scene.pickCircle(point, [], null), null)
  assert.equal(scene.pickTplo(point, [], null), null)
  assert.equal(scene.navigationHits(point), null)
  assert.equal(scene.navigationTarget(point, 5), null)
  assert.equal(scene.hasNavigationTarget(point), false)
  assert.equal(scene.blocksZoom(point), true)
  const { LocalMarkerScene } = await import("../src/features/cases/lib/local-marker-scene.ts")
  const local = new LocalMarkerScene(marker)
  let subscriptions = 0
  const subscribe = local.subscribe.bind(local)
  local.subscribe = callback => { subscriptions++; return subscribe(callback) }
  scene.bindLocalScene(local)
  scene.update(state()); scene.togglePrecision("start"); scene.resetInteraction()
  assert.equal(subscriptions, 0)
  assert.equal(scene.scope.projects.length, 0)
})
