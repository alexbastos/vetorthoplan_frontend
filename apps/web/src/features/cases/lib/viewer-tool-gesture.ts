import type { ImagePoint } from "../types/case-workspace"

type ToolPointer = { clientX: number; clientY: number }
type ViewerToolAdapter<Geometry> = {
  update: (point: ImagePoint) => Geometry | null
  valid?: (geometry: Geometry) => boolean
  precision?: () => void
  minimumTravel?: number
}

class ViewerToolGesture<Geometry> {
  private readonly origin: ImagePoint
  private readonly adapter: ViewerToolAdapter<Geometry>
  private moved = false
  private finished = false

  constructor(pointer: ToolPointer, adapter: ViewerToolAdapter<Geometry>) {
    this.origin = { x: pointer.clientX, y: pointer.clientY }
    this.adapter = adapter
  }

  track(pointer: ToolPointer) {
    if (this.finished) return false
    this.moved ||= pointer.clientX !== this.origin.x || pointer.clientY !== this.origin.y
    return this.moved
  }

  preview(pointer: ToolPointer, point: ImagePoint) {
    return this.track(pointer) ? this.adapter.update(point) : null
  }

  finish(pointer: ToolPointer, point: ImagePoint | null) {
    if (this.finished) return null
    const next = point ? this.preview(pointer, point) : null
    this.finished = true
    if (!this.moved) { if (point) this.adapter.precision?.(); return null }
    const travel = Math.hypot(pointer.clientX - this.origin.x, pointer.clientY - this.origin.y)
    return next && travel >= (this.adapter.minimumTravel ?? 0) && (!this.adapter.valid || this.adapter.valid(next)) ? next : null
  }
}

export { ViewerToolGesture }
