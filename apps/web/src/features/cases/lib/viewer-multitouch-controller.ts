import { getViewerCameraProjection, transformViewerPoint, type CameraPoint, type ViewerCamera, type ViewerCameraCommand } from "./viewer-camera"
import type { ViewerGestureInput } from "./viewer-gesture-manager"

type ViewerMultitouchGates = { pan: boolean; pinch: boolean; rotate: boolean }
type ViewerMultitouchOptions = {
  getCamera: () => ViewerCamera | null
  resolve: (point: CameraPoint) => ViewerMultitouchGates
  transform: (command: Extract<ViewerCameraCommand, { type: "gesture" }>) => void
  settle: () => void
}
type Segment = {
  camera: ViewerCamera; anchor: CameraPoint; center: CameraPoint; scale: number; rotation: number; angle: number
  panOrigin: CameraPoint | null; pinch: boolean; rotationOrigin: number | null
}
const angleDelta = (value: number) => ((value % 360 + 540) % 360) - 180

class ViewerMultitouchController {
  private readonly options: ViewerMultitouchOptions
  private sessionId: number | null = null
  private gates: ViewerMultitouchGates | null = null
  private segment: Segment | null = null
  private blocked = false
  private disposed = false

  constructor(options: ViewerMultitouchOptions) { this.options = options }

  input(input: ViewerGestureInput) {
    if (this.disposed) return
    if (input.isFirst) {
      this.finish()
      this.sessionId = input.sessionId
      this.gates = this.options.resolve(input.center)
      this.blocked = false
    }
    if (input.sessionId !== this.sessionId) return
    if (input.maxPointers >= 3 || input.phase === "cancel") { this.cancel(); return }
    if (input.isFinal || input.activePointers !== 2 || input.pointers !== 2) { this.finish(); return }
    if (this.blocked || !this.gates) return
    if (!this.segment) {
      const camera = this.options.getCamera(), projection = camera && getViewerCameraProjection(camera)
      const anchor = projection && transformViewerPoint(projection.inverse, input.center)
      if (!camera || !anchor || !(input.scale > 0) || !Number.isFinite(input.scale) || !Number.isFinite(input.rotation)) { this.cancel(); return }
      this.segment = { camera, anchor, center: input.center, scale: input.scale, rotation: input.rotation, angle: 0,
        panOrigin: null, pinch: false, rotationOrigin: null }
    } else {
      const segment = this.segment
      if (!Number.isFinite(input.rotation) || !(input.scale > 0) || !Number.isFinite(input.scale)) return
      segment.angle += angleDelta(input.rotation - segment.rotation)
      segment.rotation = input.rotation
      this.apply(input)
    }
  }

  recognized(input: ViewerGestureInput) {
    const segment = this.segment, gates = this.gates
    if (this.disposed || this.blocked || !segment || !gates || input.sessionId !== this.sessionId
      || input.maxPointers !== 2 || input.activePointers !== 2 || input.phase === "end" || input.phase === "cancel") return
    if ((input.event === "panstart" || input.event === "panmove") && gates.pan && !segment.panOrigin) segment.panOrigin = input.center
    if ((input.event === "pinchstart" || input.event === "pinchmove") && gates.pinch && !segment.pinch) segment.pinch = true
    if ((input.event === "rotatestart" || input.event === "rotatemove") && gates.rotate && segment.rotationOrigin === null) segment.rotationOrigin = segment.angle
  }

  private apply(input: ViewerGestureInput) {
    const segment = this.segment, gates = this.gates
    if (!segment || !gates || !segment.panOrigin && !segment.pinch && segment.rotationOrigin === null) return
    const projection = getViewerCameraProjection(segment.camera)
    if (!projection || !Number.isFinite(input.scale) || input.scale <= 0) return
    const requested = projection.referenceZoom * (segment.pinch ? input.scale / segment.scale : 1)
    const referenceZoom = segment.pinch ? Math.min(projection.referenceLimits.max, Math.max(projection.referenceLimits.min, requested)) : requested
    const point = segment.panOrigin ? { x: segment.center.x + input.center.x - segment.panOrigin.x,
      y: segment.center.y + input.center.y - segment.panOrigin.y } : segment.center
    this.options.transform({ type: "gesture", referenceZoom, rotation: segment.camera.rotation + (segment.rotationOrigin === null ? 0 : segment.angle - segment.rotationOrigin),
      anchor: segment.anchor, point })
  }

  private finish() {
    if (!this.segment) return
    this.segment = null
    this.options.settle()
  }

  cancel() { this.finish(); this.blocked = true }
  dispose() { this.cancel(); this.disposed = true; this.gates = null; this.sessionId = null }
}

export { ViewerMultitouchController }
export type { ViewerMultitouchGates, ViewerMultitouchOptions }
