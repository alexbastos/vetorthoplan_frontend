import { getViewerCameraProjection, type CameraPoint, type ViewerCamera } from "./viewer-camera"

/** One visual camera application per frame. The scheduler is supplied by the browser adapter.
 * This owns no input recognizers or clinical state; dispose invalidates already queued callbacks.
 */
class ViewerCameraPresentation {
  private camera: ViewerCamera | null = null
  private frame: number | null = null
  private generation = 0
  private animation: (() => boolean) | null = null
  private readonly listeners = new Set<(camera: ViewerCamera | null) => void>()
  private readonly request: (callback: () => void) => number
  private readonly cancel: (frame: number) => void

  constructor(request: (callback: () => void) => number, cancel: (frame: number) => void) {
    this.request = request; this.cancel = cancel
  }

  getSnapshot = () => this.camera
  subscribe = (listener: (camera: ViewerCamera | null) => void) => {
    this.listeners.add(listener)
    listener(this.camera)
    return () => { this.listeners.delete(listener) }
  }

  set(camera: ViewerCamera | null) {
    this.camera = camera
    this.schedule()
  }

  invalidate() { this.schedule() }

  animate(callback: () => boolean) {
    this.animation = callback
    this.schedule()
    return () => { if (this.animation === callback) this.animation = null }
  }

  private schedule() {
    if (this.frame !== null) return
    const generation = this.generation
    this.frame = this.request(() => {
      if (generation !== this.generation) return
      const animation = this.animation
      if (animation && !animation() && this.animation === animation) this.animation = null
      if (generation !== this.generation) return
      this.frame = null
      this.listeners.forEach(listener => listener(this.camera))
      if (this.animation) this.schedule()
    })
  }

  dispose() {
    this.generation++
    if (this.frame !== null) this.cancel(this.frame)
    this.frame = null; this.camera = null; this.animation = null
  }

  /** Finish a lifecycle interruption synchronously, keeping DOM and Paper aligned with no late frame. */
  settle() {
    this.generation++
    if (this.frame !== null) this.cancel(this.frame)
    this.frame = null
    this.animation = null
    this.listeners.forEach(listener => listener(this.camera))
  }
}

/** A virtual, unrotated CSS rectangle for existing tool hit tests. Its coordinates come from
 * the camera inverse, never from the bounding box of a rotated image. CSS-pixel tolerances survive.
 */
function viewerCameraInput(camera: ViewerCamera, imagePoint: CameraPoint) {
  const width = camera.image.widthPx * camera.scale, height = camera.image.heightPx * camera.scale
  return { point: { x: imagePoint.x * camera.scale, y: imagePoint.y * camera.scale },
    rect: { left: 0, top: 0, right: width, bottom: height, width, height } }
}

/** Inclusive image edges tolerate floating-point error from projection/inversion only.
 * Points stay unrounded; this is an input gate, not a geometry clamp or a hit-test radius.
 */
function viewerInputContains(point: CameraPoint, rect: Readonly<{ left: number; top: number; right: number; bottom: number; width: number; height: number }>) {
  if (![point.x, point.y, rect.left, rect.top, rect.right, rect.bottom, rect.width, rect.height].every(Number.isFinite)) return false
  const epsilon = Number.EPSILON * 32 * Math.max(1, rect.width, rect.height, Math.abs(point.x), Math.abs(point.y))
  return point.x >= rect.left - epsilon && point.x <= rect.right + epsilon
    && point.y >= rect.top - epsilon && point.y <= rect.bottom + epsilon
}

function viewerCameraCss(camera: ViewerCamera): string | null {
  const matrix = getViewerCameraProjection(camera)?.matrix
  return matrix ? `matrix(${matrix.a},${matrix.b},${matrix.c},${matrix.d},${matrix.tx},${matrix.ty})` : null
}

/** Local text transform that cancels camera rotation/reflection, keeping an optional screen angle. */
function viewerLabelTransform(point: CameraPoint, mirrored: boolean, rotation = 0, angle = 0) {
  return `translate(${point.x} ${point.y}) scale(${mirrored ? -1 : 1} 1) rotate(${-rotation + angle})`
}

export { ViewerCameraPresentation, viewerCameraInput, viewerInputContains, viewerCameraCss, viewerLabelTransform }
