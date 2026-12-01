import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"

registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(specifier)) return nextResolve(`${specifier}.ts`, context)
  return nextResolve(specifier, context)
} })

const { createViewerCamera: create, getViewerCameraProjection: projection, reduceViewerCamera: command,
  transformViewerPoint: transform, clientPointToImage } = await import("../src/features/cases/lib/viewer-camera.ts")
const { ViewerCameraStore } = await import("../src/features/cases/lib/viewer-camera-store.ts")
const { imagePointToPixels, imagePointToNormalized } = await import("../src/features/cases/lib/image-point-space.ts")

const image = { widthPx: 2000, heightPx: 1000 }, viewport = { width: 1000, height: 800 }
const point = (x, y) => ({ x, y })
const near = (actual, expected, tolerance = 1e-8) => assert.ok(Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)), `${actual} != ${expected}`)
const nearPoint = (actual, expected) => { assert.ok(actual); near(actual.x, expected.x); near(actual.y, expected.y) }
const identity = (overrides = {}) => ({ organizationId: "org", caseId: "case", imageId: "image", matrixId: "original", image, ...overrides })

test("documented raster/fit units and nominal limits are distinct from relative zoom", () => {
  for (const sample of [
    { image, k: 0.5, f: 0.476, r: 0.3, min: 0.135, max: 16.665 },
    { image: { widthPx: 1000, heightPx: 2000 }, k: 0.4, f: 0.376, r: 0.3, min: 0.108, max: 13.332 },
    { image: { widthPx: 5000, heightPx: 2500 }, k: 0.2, f: 0.1904, r: 0.2, min: 0.036, max: 10 },
  ]) {
    const camera = create(sample.image, viewport), view = projection(camera)
    near(camera.referenceScale, sample.k); near(camera.scale, sample.f)
    near(view.zoomRatio, sample.r); near(view.fitScale, sample.f)
    near(view.scaleLimits.min, sample.min); near(view.scaleLimits.max, sample.max)
    near(view.referenceZoom, sample.f / sample.k); near(view.relativeZoom, 1)
    near(view.relativeLimits.min, sample.min / sample.f); near(view.relativeLimits.max, sample.max / sample.f)
  }
})

test("calibration fit centers rotated image bounds without resetting orientation or the original pixel reference scale", () => {
  for (const dimensions of [image, { widthPx: 1000, heightPx: 2000 }]) {
    for (const rotation of [0, 37, 90, -179]) for (const mirrored of [false, true]) {
      let camera = command(create(dimensions, viewport, { mirrored }), { type: "rotate", degrees: rotation })
      camera = command(command(camera, { type: "zoom", referenceZoom: 5 }), { type: "pan", delta: point(73, -31) })
      const fitted = command(camera, { type: "fit" })
      nearPoint(fitted.center, point(dimensions.widthPx / 2, dimensions.heightPx / 2))
      assert.equal(fitted.rotation, rotation)
      assert.equal(fitted.mirrored, mirrored)
      assert.equal(fitted.referenceScale, camera.referenceScale)
      const corners = [point(0, 0), point(dimensions.widthPx, 0), point(0, dimensions.heightPx), point(dimensions.widthPx, dimensions.heightPx)]
      for (const original of corners) {
        const projected = transform(projection(fitted).matrix, original)
        assert.ok(projected.x >= 24 - 1e-9 && projected.x <= viewport.width - 24 + 1e-9)
        assert.ok(projected.y >= 24 - 1e-9 && projected.y <= viewport.height - 24 + 1e-9)
      }
      assert.deepEqual(command(fitted, { type: "fit" }), fitted)
    }
  }
})

test("the documented quarter-turn/reflection example and screen pan preserve their exact meaning", () => {
  let camera = command(create(image, viewport), { type: "zoom", referenceZoom: 1 })
  nearPoint(transform(projection(camera).matrix, point(1200, 600)), point(600, 450))
  camera = command(command(camera, { type: "rotate", degrees: 90 }), { type: "mirror", mirrored: true })
  nearPoint(transform(projection(camera).matrix, point(1200, 600)), point(450, 300))
  camera = command(camera, { type: "pan", delta: point(50, 0) })
  nearPoint(camera.center, point(1000, 600))
  nearPoint(transform(projection(camera).matrix, point(1200, 600)), point(500, 300))
})

test("image corners, subpixels and out-of-image points round-trip across rotated and reflected cameras", () => {
  let checked = 0
  for (const dimensions of [image, { widthPx: 1000, heightPx: 2000 }, { widthPx: 1375, heightPx: 1444 }]) {
    const points = [point(0, 0), point(dimensions.widthPx, 0), point(0, dimensions.heightPx), point(dimensions.widthPx, dimensions.heightPx),
      point(123.125, 871.875), point(-73.5, dimensions.heightPx + 91.25)]
    for (const degrees of [-179, -90, -37, 0, 37, 90, 179]) for (const mirrored of [false, true]) for (const zoom of [0.036, 0.27, 1, 4, 33.33]) {
      let camera = create(dimensions, viewport, { pan: point(73, -31), mirrored })
      camera = command(command(camera, { type: "zoom", referenceZoom: zoom }), { type: "rotate", degrees })
      const view = projection(camera)
      for (const original of points) {
        nearPoint(transform(view.inverse, transform(view.matrix, original)), original)
        checked++
      }
      // Rotation/reflection preserve a length after removing the visual scale.
      const a = transform(view.matrix, points[0]), b = transform(view.matrix, points[4])
      near(Math.hypot(a.x - b.x, a.y - b.y) / camera.scale, Math.hypot(points[4].x, points[4].y))
    }
  }
  assert.equal(checked, 1260)
})

test("legacy pan/relative zoom produces the same matrix as the current Paper view", async () => {
  const { default: paper } = await import("paper/dist/paper-core.js")
  const scope = new paper.PaperScope()
  scope.setup(new scope.Size(viewport.width, viewport.height))
  scope.view.autoUpdate = false
  try {
    for (const mirrored of [false, true]) for (const zoom of [0.5, 1, 1.75, 4]) {
      const camera = create(image, viewport, { relativeZoom: zoom, pan: point(73, -31), mirrored }), view = projection(camera)
      const s = 0.476 * zoom, sx = mirrored ? -s : s
      // This is the existing PaperMarkerScene.update matrix, not a second call to our inverse.
      scope.view.matrix.set(sx, 0, 0, s, viewport.width / 2 + 73 - image.widthPx * sx / 2,
        viewport.height / 2 - 31 - image.heightPx * s / 2)
      near(view.relativeZoom, zoom); nearPoint(view.pan, point(73, -31))
      for (const p of [point(0, 0), point(123.125, 871.875), point(2000, 1000)]) {
        const expected = scope.view.projectToView(new scope.Point(p))
        nearPoint(transform(view.matrix, p), expected)
        nearPoint(transform(view.inverse, expected), scope.view.viewToProject(expected))
      }
    }
  } finally { scope.remove() }
})

test("rotated/reflected coefficients agree with a Paper matrix composed through its own operations", async () => {
  const { default: paper } = await import("paper/dist/paper-core.js")
  for (const degrees of [-143.25, -37, 37, 73.25, 90]) for (const mirrored of [false, true]) {
    let camera = command(create(image, viewport, { pan: point(73.125, -31.875), mirrored }), { type: "rotate", degrees })
    camera = command(camera, { type: "zoom", referenceZoom: 3.123456789 })
    const view = projection(camera), expected = new paper.Matrix()
    expected.translate(viewport.width / 2, viewport.height / 2)
    expected.rotate(degrees)
    expected.scale(camera.scale * (mirrored ? -1 : 1), camera.scale)
    expected.translate(-camera.center.x, -camera.center.y)
    for (const p of [point(0, 0), point(123.125, 871.875), point(2000, 1000)]) {
      const screen = expected.transform(new paper.Point(p))
      nearPoint(transform(view.matrix, p), screen)
      nearPoint(transform(view.inverse, screen), expected.inverseTransform(screen))
    }
  }
})

test("client offsets, page scrolling and a fullscreen-sized resize do not change image coordinates", () => {
  let camera = command(create(image, viewport), { type: "rotate", degrees: 37 })
  camera = command(command(camera, { type: "mirror", mirrored: true }), { type: "pan", delta: point(57, -19) })
  const p = point(1234.125, 567.875)
  for (const origin of [{ left: 241.5, top: 719.25 }, { left: 241.5, top: 239.25 }]) {
    const local = transform(projection(camera).matrix, p)
    nearPoint(clientPointToImage(projection(camera), point(local.x + origin.left, local.y + origin.top), origin), p)
  }
  const resized = command(camera, { type: "resize", viewport: { width: 1920, height: 1080 } })
  assert.deepEqual(resized.center, camera.center)
  assert.equal(resized.scale, camera.scale); assert.equal(resized.referenceScale, camera.referenceScale)
  assert.equal(resized.rotation, camera.rotation); assert.equal(resized.mirrored, camera.mirrored)
  const screen = transform(projection(resized).matrix, p)
  nearPoint(clientPointToImage(projection(resized), screen, { left: 0, top: 0 }), p)
  // Neither operation asks for, or applies, devicePixelRatio/scroll offsets a second time.
  near(projection(resized).relativeZoom, camera.scale / Math.min(1872 / 2000, 1032 / 1000))
})

test("pan follows screen deltas under every rotation/reflection and is not clamped to image bounds", () => {
  for (const degrees of [-90, -37, 0, 37, 90]) for (const mirrored of [false, true]) {
    const camera = command(create(image, viewport, { mirrored }), { type: "rotate", degrees })
    for (const delta of [point(50, -25), point(10000, -20000)]) {
      const moved = command(camera, { type: "pan", delta }), p = point(321.125, 444.875)
      const before = transform(projection(camera).matrix, p), after = transform(projection(moved).matrix, p)
      nearPoint(after, point(before.x + delta.x, before.y + delta.y))
      assert.equal(moved.scale, camera.scale)
    }
  }
})

test("mirror preserves image-centered screen pan; reset recomputes fit but keeps mirror", () => {
  let camera = command(create(image, viewport, { pan: point(73, -31) }), { type: "rotate", degrees: 37 })
  const before = camera, reflected = command(camera, { type: "mirror", mirrored: true })
  nearPoint(projection(reflected).pan, projection(camera).pan)
  nearPoint(reflected.center, point(image.widthPx - camera.center.x, camera.center.y))
  nearPoint(command(reflected, { type: "mirror", mirrored: false }).center, camera.center)
  camera = command(reflected, { type: "resize", viewport: { width: 800, height: 1200 } })
  assert.equal(camera.referenceScale, 0.5)
  const reset = command(camera, { type: "reset" })
  near(reset.scale, 0.376); near(reset.referenceScale, 0.4)
  near(projection(reset).relativeZoom, 1); nearPoint(reset.center, point(1000, 500))
  assert.equal(reset.rotation, 0); assert.equal(reset.mirrored, true)
  assert.equal(before.rotation, 37); assert.equal(before.mirrored, false)
})

test("zoom/rotation retain camera center; nominal limits do not erase reference overshoot or subpixel precision", () => {
  const camera = create(image, viewport, { pan: point(73.125, -31.875) })
  for (const referenceZoom of [0.123456789, 33.32, 39.984]) {
    const next = command(camera, { type: "zoom", referenceZoom })
    assert.deepEqual(next.center, camera.center)
    near(next.scale, referenceZoom * 0.5)
    near(projection(next).referenceZoom, referenceZoom)
  }
  const rotated = command(camera, { type: "rotate", degrees: 541.125 })
  assert.equal(rotated.rotation, -178.875); assert.deepEqual(rotated.center, camera.center)
  const huge = create({ widthPx: 1e7, heightPx: 5e6 }, viewport)
  assert.equal(projection(huge).referenceLimits.min, 0)
  assert.ok(command(huge, { type: "zoom", referenceZoom: 0.00001 }).scale > 0)
})

test("unmeasured or invalid surfaces suspend projection and resume the last valid pose without fitting", () => {
  const camera = command(create(image, viewport), { type: "pan", delta: point(73, -31) })
  for (const invalid of [{ width: 0, height: 800 }, { width: 48, height: 800 }, { width: 20, height: 800 },
    { width: NaN, height: 800 }, { width: Infinity, height: 800 }, { width: 1000, height: -1 }]) {
    assert.equal(create(image, invalid), null)
    const suspended = command(camera, { type: "resize", viewport: invalid })
    assert.equal(projection(suspended), null)
    assert.equal(command(suspended, { type: "zoom", referenceZoom: 2 }), suspended)
    assert.equal(command(suspended, { type: "reset" }), suspended)
    const resumed = command(suspended, { type: "resize", viewport })
    assert.deepEqual(resumed, camera)
  }
  for (const dimensions of [{ widthPx: 0, heightPx: 1000 }, { widthPx: Infinity, heightPx: 1000 }, { widthPx: 2000, heightPx: NaN }]) {
    assert.equal(create(dimensions, viewport), null)
  }
})

test("invalid transforms cannot introduce nonfinite, zero or noninvertible coordinates", () => {
  const camera = create(image, viewport)
  for (const invalid of [
    ...[0, -1, NaN, Infinity, Number.MIN_VALUE].map(referenceZoom => ({ type: "zoom", referenceZoom })),
    { type: "pan", delta: point(Infinity, 1) }, { type: "pan", delta: point(NaN, 1) },
    { type: "rotate", degrees: NaN }, { type: "rotate", degrees: Infinity },
  ]) assert.equal(command(camera, invalid), camera)
  assert.equal(create(image, viewport, { relativeZoom: 0 }), null)
  assert.equal(transform(projection(camera).matrix, point(NaN, 0)), null)
  assert.equal(clientPointToImage(projection(camera), point(0, 0), { left: Infinity, top: 0 }), null)
})

test("projection never changes normalized clinical points, lengths, TPA inputs or official results", async () => {
  const { distanceLengthPreview } = await import("../src/features/cases/lib/distance-preview.ts")
  const { landmarksValuesPreview } = await import("../src/features/cases/lib/landmarks-preview.ts")
  const { distanceCommandFromEditor } = await import("../src/features/cases/lib/distance-editor.ts")
  const { landmarksCommandFromEditor } = await import("../src/features/cases/lib/landmarks-editor.ts")
  const clinical = Object.freeze({ calibration: Object.freeze({ result: Object.freeze({ mm_per_pixel: 0.125 }) }),
    points: Object.freeze([point(0.1, 0.2), point(0.7, 0.6), point(0.2, 0.3), point(0.4, 0.9)].map(Object.freeze)),
    official: Object.freeze({ distance_mm: 158.113883, tpa_degrees: 24.5 }) })
  const distance = { start: clinical.points[0], end: clinical.points[1] }
  const landmarks = { method: "CONVENTIONAL_FULL_MECHANICAL_AXIS_V1", plateau_cranial: clinical.points[0],
    plateau_caudal: clinical.points[1], intercondylar_midpoint: clinical.points[2], talus_center: clinical.points[3] }
  const distanceEditor = { kind: "distance-update", baseRevision: 7, id: "11111111-1111-4111-8111-111111111111", geometry: distance }
  const landmarksEditor = { kind: "landmarks-set", baseRevision: 7, landmarks, activePoint: "talus_center" }
  const distanceSave = distanceCommandFromEditor(distanceEditor), landmarksSave = landmarksCommandFromEditor(landmarksEditor)
  const length = distanceLengthPreview(distance, image, clinical.calibration), tpa = landmarksValuesPreview(landmarks, image, clinical.calibration)
  assert.ok(distanceSave && landmarksSave && length && tpa)
  const serialized = JSON.stringify(clinical)
  let camera = create(image, viewport)
  for (const cmd of [{ type: "pan", delta: point(73, -31) }, { type: "zoom", referenceZoom: 3.123456789 },
    { type: "rotate", degrees: 73.25 }, { type: "mirror", mirrored: true }, { type: "resize", viewport: { width: 1600, height: 900 } }, { type: "reset" }]) {
    camera = command(camera, cmd)
    const view = projection(camera)
    for (const normalized of clinical.points) {
      const original = imagePointToPixels(normalized, image)
      const restored = transform(view.inverse, transform(view.matrix, original))
      nearPoint(imagePointToNormalized(restored, image), normalized)
    }
    assert.equal(JSON.stringify(clinical), serialized)
    assert.equal(distanceLengthPreview(distance, image, clinical.calibration), length)
    assert.deepEqual(landmarksValuesPreview(landmarks, image, clinical.calibration), tpa)
    assert.deepEqual(distanceCommandFromEditor(distanceEditor), distanceSave)
    assert.deepEqual(landmarksCommandFromEditor(landmarksEditor), landmarksSave)
  }
})

test("camera snapshots own their input values and cannot be externally mutated", () => {
  const dimensions = { ...image }, size = { ...viewport }, pan = point(73, -31)
  const camera = create(dimensions, size, { pan })
  dimensions.widthPx = 5; size.width = 5; pan.x = 500
  assert.deepEqual(camera.image, image); assert.deepEqual(camera.viewport, viewport)
  nearPoint(projection(camera).pan, point(73, -31))
  assert.throws(() => { camera.center.x = 0 }, TypeError)
  assert.throws(() => { projection(camera).matrix.tx = 0 }, TypeError)
  const fromRendering = create({ ...image, url: "temporary-preview", mm_per_pixel: 0.125 }, viewport)
  assert.deepEqual(Object.keys(fromRendering.image).sort(), ["heightPx", "widthPx"])
})

test("opening/reopening invalidates captured sessions and keeps snapshots per case/image", () => {
  const store = new ViewerCameraStore(), a = identity(), b = identity({ imageId: "second" })
  const first = store.open(a, viewport)
  const saved = store.dispatch(first, { type: "pan", delta: point(73, -31) })
  const second = store.open(b, viewport)
  assert.equal(store.getSnapshot(first), null)
  assert.equal(store.dispatch(first, { type: "zoom", referenceZoom: 9 }), null)
  nearPoint(store.getSnapshot(second).center, point(1000, 500))
  const reopened = store.open(a, { width: 1600, height: 900 })
  assert.deepEqual(store.getSnapshot(reopened).center, saved.center)
  assert.equal(store.getSnapshot(reopened).scale, saved.scale)
  store.close(first) // stale cleanup must not close the new active session
  assert.ok(store.getSnapshot(reopened))
  const otherCase = store.open(identity({ caseId: "second-case" }), viewport)
  nearPoint(store.getSnapshot(otherCase).center, point(1000, 500))
  const latest = store.open(a, viewport)
  assert.equal(store.dispatch(reopened, { type: "pan", delta: point(1, 1) }), null)
  store.close(latest)
  assert.equal(store.getSnapshot(latest), null)
  assert.deepEqual(store.getSnapshot(store.open(a, viewport)).center, saved.center)
})

test("organization changes, matrix identity and original dimensions invalidate incompatible snapshots", () => {
  const store = new ViewerCameraStore(), a = identity()
  let session = store.open(a, viewport)
  store.dispatch(session, { type: "pan", delta: point(73, -31) })
  store.open(identity({ organizationId: "other-org" }), viewport)
  assert.equal(store.getSnapshot(session), null)
  session = store.open(a, viewport)
  nearPoint(store.getSnapshot(session).center, point(1000, 500))
  store.dispatch(session, { type: "pan", delta: point(73, -31) })
  session = store.open(identity({ matrixId: "replacement" }), viewport)
  nearPoint(store.getSnapshot(session).center, point(1000, 500))
  store.dispatch(session, { type: "pan", delta: point(73, -31) })
  session = store.open(identity({ matrixId: "replacement", image: { widthPx: 1000, heightPx: 2000 } }), viewport)
  nearPoint(store.getSnapshot(session).center, point(500, 1000))
  // Returning to an obsolete matrix/dimension does not resurrect its old framing.
  nearPoint(store.getSnapshot(store.open(a, viewport)).center, point(1000, 500))
})

test("store handles initial layout, invalid contexts, deletion, clear and foreign sessions", () => {
  const store = new ViewerCameraStore(), a = identity()
  const pending = store.open(a, { width: 0, height: 0 })
  assert.ok(pending); assert.equal(store.getSnapshot(pending), null)
  assert.equal(store.dispatch(pending, { type: "zoom", referenceZoom: 2 }), null)
  assert.ok(store.dispatch(pending, { type: "resize", viewport }))
  assert.equal(store.open(identity({ imageId: "" }), viewport), null)
  assert.equal(store.dispatch(pending, { type: "pan", delta: point(1, 1) }), null)
  const fresh = store.open(a, viewport)
  store.dispatch(fresh, { type: "pan", delta: point(73, -31) })
  const foreign = new ViewerCameraStore().open(a, viewport)
  assert.equal(store.dispatch(foreign, { type: "zoom", referenceZoom: 4 }), null)
  store.remove(a)
  assert.equal(store.getSnapshot(fresh), null)
  nearPoint(store.getSnapshot(store.open(a, viewport)).center, point(1000, 500))
  store.clear()
  assert.equal(store.getSnapshot(fresh), null)
  nearPoint(store.getSnapshot(store.open(a, viewport)).center, point(1000, 500))
})

test("a pending store owns original identity/dimensions before the first useful layout", () => {
  const store = new ViewerCameraStore(), input = identity({ image: { ...image } })
  const session = store.open(input, { width: 0, height: 0 })
  input.organizationId = "changed"; input.matrixId = "changed"; input.image.widthPx = 5
  const camera = store.dispatch(session, { type: "resize", viewport })
  assert.deepEqual(camera.image, image)
  store.remove(identity())
  assert.equal(store.getSnapshot(session), null)
})
