import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"

registerHooks({ resolve(specifier, context, next) {
  if (specifier === "paper/dist/paper-core") return next(`${specifier}.js`, context)
  return next(specifier.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(specifier) ? `${specifier}.ts` : specifier, context)
} })
const { isSceneTarget, sceneFocusExit, sceneSelection } = await import("../src/features/cases/lib/scene-selection.ts")
const { layoutLandmarksOverlay } = await import("../src/features/cases/lib/landmarks-overlay-layout.ts")
const { PaperMarkerScene } = await import("../src/features/cases/lib/paper-marker-scene.ts")

test("only the focused family answers for the selection, whatever the others remember", () => {
  const remembered = { distance: "line", angle: "angle", circle: null, tplo: "cut" }
  assert.equal(sceneSelection(null, remembered, true, null), null)
  assert.deepEqual(sceneSelection("angle", remembered, true, "a:b"), { family: "angle", id: "angle" })
  assert.deepEqual(sceneSelection("distance", remembered, true, "a:b"), { family: "crossing", id: "a:b" })
  assert.deepEqual(sceneSelection("landmarks", remembered, true, null), { family: "landmarks" })
  // A removed object leaves no focus behind.
  assert.equal(sceneSelection("circle", remembered, true, null), null)
  assert.equal(sceneSelection("landmarks", remembered, false, null), null)
  assert.equal(isSceneTarget({ family: "tplo", id: "CUT" }, { family: "tplo", id: "cut" }), true)
  assert.equal(isSceneTarget({ family: "crossing", id: "a:b" }, { family: "distance", id: "a" }), false)
})

test("a finished edit is concluded before the focus moves and an unfinished one keeps it", () => {
  const edit = (changed, complete) => [{ family: "distance", changed: false, complete: false }, { family: "tplo", changed, complete }]
  assert.deepEqual(sceneFocusExit(edit(false, false)), { action: "free" })
  assert.deepEqual(sceneFocusExit(edit(true, true)), { action: "conclude", family: "tplo" })
  assert.deepEqual(sceneFocusExit(edit(true, false)), { action: "hold", family: "tplo" })
})

test("the scene resolves landmarks and lines together, skipping hidden objects", () => {
  const scene = new PaperMarkerScene({ width: 1000, height: 500 })
  const view = { widthPx: 1000, heightPx: 500, width: 1000, height: 500, scale: 1, pan: { x: 0, y: 0 }, mirrored: false }
  const label = value => String(value)
  const landmarks = layoutLandmarksOverlay({ valueVisible: false, saved: { revision: 1, result: {}, landmarks: {
    plateau_cranial: { x: 0.2, y: 0.2 }, plateau_caudal: { x: 0.4, y: 0.2 }, intercondylar_midpoint: { x: 0.3, y: 0.2 }, talus_center: { x: 0.3, y: 0.9 } } } },
  view, { degrees: label, official: label, preview: label, pending: "", unavailable: "" })
  try {
    scene.update({ view, marker: null, editable: false, activePart: null, color: "cyan", circleColor: "yellow", circleStrokeWidth: 1.25,
      landmarks: { layout: landmarks, style: { color: "green", fontFamily: "sans-serif" } },
      distances: { layout: { lines: [{ id: "line", start: { x: 600, y: 250 }, end: { x: 900, y: 250 }, value: "",
        reference: false, selected: false, drawLine: true, circle: null, label: null }], intersections: [] },
      style: { measurement: "cyan", interest: "yellow", anatomy: "green", comparison: "orange", circleStrokeWidth: 1.25, fontFamily: "sans-serif" } } })
    assert.deepEqual(scene.navigationTarget({ x: 350, y: 103 }, 5), { family: "landmarks" })
    assert.deepEqual(scene.navigationTarget({ x: 750, y: 253 }, 5), { family: "distance", id: "line" })
    assert.equal(scene.navigationTarget({ x: 750, y: 300 }, 5), null)
    scene.scope.project.getItem({ name: "distance:line" }).visible = false
    assert.equal(scene.navigationTarget({ x: 750, y: 253 }, 5), null)
  } finally { scene.remove() }
})
