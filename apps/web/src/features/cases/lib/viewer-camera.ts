/** Pure camera model. Coordinates are original image pixels or CSS pixels, never clinical units.
 * See docs/viewer-navigation-gestures-implementation-plan.md, section 4.1.
 */
type CameraPoint = Readonly<{ x: number; y: number }>
type CameraImage = Readonly<{ widthPx: number; heightPx: number }>
type CameraViewport = Readonly<{ width: number; height: number }>
type CameraMatrix = Readonly<{ a: number; b: number; c: number; d: number; tx: number; ty: number }>
type CameraLimits = Readonly<{ min: number; max: number }>
type ViewerCamera = Readonly<{
  image: CameraImage
  viewport: CameraViewport
  center: CameraPoint
  scale: number
  rotation: number
  mirrored: boolean
  /** Full, unpadded fit captured at creation/reset. Resize must not change this factor. */
  referenceScale: number
}>
type ViewerCameraInitialView = Readonly<{ relativeZoom?: number; pan?: CameraPoint; mirrored?: boolean }>
type ViewerCameraCommand =
  | { type: "pan"; delta: CameraPoint }
  | { type: "restore"; pose: Pick<ViewerCamera, "center" | "scale" | "referenceScale" | "rotation" | "mirrored"> }
  | { type: "zoom"; referenceZoom: number }
  | { type: "rotate"; degrees: number }
  | { type: "mirror"; mirrored: boolean }
  | { type: "resize"; viewport: CameraViewport }
  | { type: "reset" }
  | { type: "fit" }
  | { type: "gesture"; referenceZoom: number; rotation: number; anchor: CameraPoint; point: CameraPoint }
type ViewerCameraProjection = Readonly<{
  matrix: CameraMatrix
  inverse: CameraMatrix
  pan: CameraPoint
  fitScale: number
  referenceZoom: number
  relativeZoom: number
  zoomRatio: number
  referenceLimits: CameraLimits
  scaleLimits: CameraLimits
  relativeLimits: CameraLimits
}>

const FIT_INSET = 24
const positive = (value: number) => Number.isFinite(value) && value > 0
const invertibleScale = (value: number) => positive(value) && Number.isFinite(1 / value)
const finitePoint = (point: CameraPoint) => Number.isFinite(point.x) && Number.isFinite(point.y)
const validImage = (image: CameraImage) => positive(image.widthPx) && positive(image.heightPx)
const round2 = (value: number) => Math.round(value * 100) / 100
const normalizeRotation = (value: number) => ((value % 360 + 540) % 360) - 180

/** Dial direction, clockwise from the top, using the reference's four quadrants.
 * The camera reducer normalizes this direction to the API's [-180, 180) range. */
function rotationFromDialOffset(x: number, y: number): number | null {
  if (!Number.isFinite(x) || !Number.isFinite(y) || x === 0 && y === 0) return null
  const acute = Math.atan(Math.abs(x) / Math.abs(y)) * 180 / Math.PI
  return x > 0 ? y < 0 ? acute : 180 - acute : y > 0 ? 180 + acute : 360 - acute
}

function fitScales(image: CameraImage, viewport: CameraViewport) {
  if (!validImage(image) || !positive(viewport.width) || !positive(viewport.height)) return null
  const reference = Math.min(viewport.width / image.widthPx, viewport.height / image.heightPx)
  const fit = Math.min((viewport.width - FIT_INSET * 2) / image.widthPx, (viewport.height - FIT_INSET * 2) / image.heightPx)
  return invertibleScale(reference) && invertibleScale(fit) ? { reference, fit } : null
}

function freezeCamera(camera: ViewerCamera): ViewerCamera {
  return Object.freeze({ ...camera, image: Object.freeze({ widthPx: camera.image.widthPx, heightPx: camera.image.heightPx }),
    viewport: Object.freeze({ width: camera.viewport.width, height: camera.viewport.height }),
    center: Object.freeze({ x: camera.center.x, y: camera.center.y }) })
}

/** Invalid/unmeasured surfaces return null. Initial pan/zoom bridges the existing viewer without changing its UX. */
function createViewerCamera(image: CameraImage, viewport: CameraViewport, initial: ViewerCameraInitialView = {}): ViewerCamera | null {
  const scales = fitScales(image, viewport)
  const pan = initial.pan ?? { x: 0, y: 0 }
  const scale = scales && scales.fit * (initial.relativeZoom ?? 1)
  if (!scales || !scale || !invertibleScale(scale) || !finitePoint(pan)) return null
  const mirrored = initial.mirrored ?? false
  const camera = freezeCamera({ image, viewport, scale, referenceScale: scales.reference, rotation: 0, mirrored,
    center: { x: image.widthPx / 2 - (mirrored ? -pan.x : pan.x) / scale, y: image.heightPx / 2 - pan.y / scale } })
  return getViewerCameraProjection(camera) ? camera : null
}

/** Returns null while suspended (including a surface too small for the fit inset).
 * The matrix order matches Paper.Matrix.set(a,b,c,d,tx,ty) and CSS matrix().
 * Limits are nominal metadata, not a universal clamp: R05/R07/R17 have different rounding/overshoot rules.
 */
function getViewerCameraProjection(camera: ViewerCamera): ViewerCameraProjection | null {
  const scales = fitScales(camera.image, camera.viewport)
  if (!scales || !invertibleScale(camera.scale) || !invertibleScale(camera.referenceScale)
    || !finitePoint(camera.center) || !Number.isFinite(camera.rotation)) return null
  const angle = camera.rotation * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle)
  const m = camera.mirrored ? -1 : 1, s = camera.scale
  const vx = camera.viewport.width / 2, vy = camera.viewport.height / 2
  const { x: cx, y: cy } = camera.center
  const a = s * m * cos, b = s * m * sin, c = -s * sin, d = s * cos
  const ia = m * cos / s, ib = -sin / s, ic = m * sin / s, id = cos / s
  const matrix = Object.freeze({ a, b, c, d, tx: vx - a * cx - c * cy, ty: vy - b * cx - d * cy })
  // Analytic inverse avoids squaring s (and underflowing a generic determinant).
  const inverse = Object.freeze({ a: ia, b: ib, c: ic, d: id, tx: cx - ia * vx - ic * vy, ty: cy - ib * vx - id * vy })
  const dx = camera.image.widthPx / 2 - cx, dy = camera.image.heightPx / 2 - cy
  const pan = Object.freeze({ x: a * dx + c * dy, y: b * dx + d * dy })
  // Raster.size is native, not its scaled bounds (R07/YB).
  const zoomRatio = Math.min(Math.max(camera.viewport.width, camera.viewport.height)
    / Math.max(camera.image.widthPx, camera.image.heightPx), 0.3)
  const referenceLimits = Object.freeze({ min: round2(0.9 * zoomRatio), max: round2(10 / zoomRatio) })
  const scaleLimits = Object.freeze({ min: camera.referenceScale * referenceLimits.min, max: camera.referenceScale * referenceLimits.max })
  const relativeLimits = Object.freeze({ min: scaleLimits.min / scales.fit, max: scaleLimits.max / scales.fit })
  const referenceZoom = s / camera.referenceScale, relativeZoom = s / scales.fit
  if (![...Object.values(matrix), ...Object.values(inverse), ...Object.values(pan), zoomRatio, referenceZoom, relativeZoom,
    ...Object.values(referenceLimits), ...Object.values(scaleLimits), ...Object.values(relativeLimits)].every(Number.isFinite)) return null
  return Object.freeze({ matrix, inverse, pan, fitScale: scales.fit, referenceZoom, relativeZoom, zoomRatio,
    referenceLimits, scaleLimits, relativeLimits })
}

/** Does not clamp to image edges or round: handles and clinical adapters retain their own precision/gates. */
function transformViewerPoint(matrix: CameraMatrix, point: CameraPoint): CameraPoint | null {
  const result = { x: matrix.a * point.x + matrix.c * point.y + matrix.tx, y: matrix.b * point.x + matrix.d * point.y + matrix.ty }
  return finitePoint(point) && finitePoint(result) ? result : null
}

/** surfaceOrigin is the client-space origin of the useful surface, excluding border/padding.
 * client coordinates already account for page scrolling; do not add scroll or multiply by DPR.
 */
function clientPointToImage(projection: ViewerCameraProjection, client: CameraPoint, surfaceOrigin: Readonly<{ left: number; top: number }>): CameraPoint | null {
  return transformViewerPoint(projection.inverse, { x: client.x - surfaceOrigin.left, y: client.y - surfaceOrigin.top })
}

/** Immutable commands only. No input recognition, event timers, React, Paper objects or HTTP.
 * Zoom accepts a positive reference-space value, including the one-frame overshoot allowed by wheel.
 * Gesture-specific limits/rounding remain the navigation controller's job in subsequent stages.
 * Invalid commands are ignored; resize can suspend projection while retaining the last valid pose.
 */
function reduceViewerCamera(camera: ViewerCamera, command: ViewerCameraCommand): ViewerCamera {
  if (command.type === "resize") {
    const viewport = { width: positive(command.viewport.width) ? command.viewport.width : 0,
      height: positive(command.viewport.height) ? command.viewport.height : 0 }
    if (viewport.width === camera.viewport.width && viewport.height === camera.viewport.height) return camera
    return freezeCamera({ ...camera, viewport })
  }
  if (command.type === "reset") return createViewerCamera(camera.image, camera.viewport, { mirrored: camera.mirrored }) ?? camera
  const projection = getViewerCameraProjection(camera)
  if (!projection) return camera
  if (command.type === "fit") {
    const angle = camera.rotation * Math.PI / 180, cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle))
    const width = camera.image.widthPx * cos + camera.image.heightPx * sin
    const height = camera.image.widthPx * sin + camera.image.heightPx * cos
    const scale = Math.min((camera.viewport.width - FIT_INSET * 2) / width, (camera.viewport.height - FIT_INSET * 2) / height)
    return invertibleScale(scale) ? freezeCamera({ ...camera, scale,
      center: { x: camera.image.widthPx / 2, y: camera.image.heightPx / 2 } }) : camera
  }
  let next: ViewerCamera
  switch (command.type) {
    case "restore": {
      const pose = command.pose
      if (!finitePoint(pose.center) || !invertibleScale(pose.scale) || !invertibleScale(pose.referenceScale)
        || !Number.isFinite(pose.scale / pose.referenceScale) || !Number.isFinite(pose.rotation)
        || pose.rotation < -180 || pose.rotation >= 180 || typeof pose.mirrored !== "boolean") return camera
      next = { ...camera, ...pose, center: { ...pose.center } }
      break
    }
    case "gesture": {
      const scale = camera.referenceScale * command.referenceZoom
      if (!invertibleScale(scale) || !Number.isFinite(command.rotation) || !finitePoint(command.anchor) || !finitePoint(command.point)) return camera
      const rotation = normalizeRotation(command.rotation), angle = rotation * Math.PI / 180
      const x = command.point.x - camera.viewport.width / 2, y = command.point.y - camera.viewport.height / 2
      const cos = Math.cos(angle), sin = Math.sin(angle), mirror = camera.mirrored ? -1 : 1
      next = { ...camera, scale, rotation, center: {
        x: command.anchor.x - mirror * (cos * x + sin * y) / scale,
        y: command.anchor.y - (-sin * x + cos * y) / scale,
      } }
      if (next.scale === camera.scale && next.rotation === camera.rotation && next.center.x === camera.center.x && next.center.y === camera.center.y) return camera
      break
    }
    case "pan": {
      if (!finitePoint(command.delta) || command.delta.x === 0 && command.delta.y === 0) return camera
      const { a, b, c, d } = projection.inverse
      next = { ...camera, center: { x: camera.center.x - a * command.delta.x - c * command.delta.y,
        y: camera.center.y - b * command.delta.x - d * command.delta.y } }
      break
    }
    case "zoom": {
      const scale = camera.referenceScale * command.referenceZoom
      if (!positive(command.referenceZoom) || !invertibleScale(scale) || scale === camera.scale) return camera
      next = { ...camera, scale }
      break
    }
    case "rotate": {
      if (!Number.isFinite(command.degrees)) return camera
      const rotation = normalizeRotation(command.degrees)
      if (rotation === camera.rotation) return camera
      next = { ...camera, rotation }
      break
    }
    case "mirror":
      if (command.mirrored === camera.mirrored) return camera
      // Reflect about image center, preserving the current screen pan even with a rotated view.
      next = { ...camera, mirrored: command.mirrored, center: { x: camera.image.widthPx - camera.center.x, y: camera.center.y } }
      break
  }
  return getViewerCameraProjection(next) ? freezeCamera(next) : camera
}

export { createViewerCamera, getViewerCameraProjection, reduceViewerCamera, transformViewerPoint, clientPointToImage, rotationFromDialOffset }
export type { CameraPoint, CameraImage, CameraViewport, CameraMatrix, ViewerCamera, ViewerCameraInitialView, ViewerCameraCommand, ViewerCameraProjection }
