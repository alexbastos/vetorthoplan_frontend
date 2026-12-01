import { getViewerCameraProjection, type ViewerCamera } from "./viewer-camera"

type ZoomDirection = -1 | 1
type ZoomSource = "wheel" | "button" | "keyboard" | "doubletap"
type ViewerZoomClock = {
  now: () => number
  timeout: (callback: () => void, delay: number) => number
  clear: (id: number) => void
}
type ViewerZoomOptions = {
  getCamera: () => ViewerCamera | null
  zoom: (referenceZoom: number) => void
  animate: (callback: () => boolean) => () => void
  settle: () => void
  consolidate: () => void
  interrupt: () => void
}
const round2 = (value: number) => Math.round(value * 100) / 100

function canViewerZoomButton(camera: ViewerCamera | null, direction: ZoomDirection) {
  const view = camera && getViewerCameraProjection(camera)
  if (!view) return false
  const next = round2(view.referenceZoom * (direction === 1 ? 1.02 : 0.98))
  return next > 0 && (direction === 1 ? next < view.referenceLimits.max : next > view.referenceLimits.min)
}

class ViewerZoomController {
  private source: ZoomSource | null = null
  private direction: ZoomDirection = 1
  private buttonZoom = 1
  private factor = 1
  private lastCall: number | null = null
  private lastInvoke = 0
  private pending: number | null = null
  private wheelTimer: number | null = null
  private idleTimer: number | null = null
  private commitTimer: number | null = null
  private stopFrame: (() => void) | null = null
  private generation = 0
  private disposed = false
  private readonly options: ViewerZoomOptions
  private readonly clock: ViewerZoomClock

  constructor(options: ViewerZoomOptions, clock: ViewerZoomClock) { this.options = options; this.clock = clock }

  private view() {
    const camera = this.options.getCamera()
    return camera && getViewerCameraProjection(camera)
  }

  canButton(direction: ZoomDirection) {
    return !this.disposed && canViewerZoomButton(this.options.getCamera(), direction)
  }

  wheel(deltaY: number) {
    if (this.disposed || !this.view() || !Number.isFinite(deltaY) || deltaY === 0) return false
    if (this.source !== "wheel") this.begin("wheel")
    this.clearTimer("commitTimer")
    const now = this.clock.now(), previous = this.lastCall
    const due = previous === null || now - previous >= 25 || now < previous || now - this.lastInvoke >= 25
    this.lastCall = now; this.pending = deltaY
    if (due) {
      if (this.wheelTimer === null) this.lastInvoke = now
      else {
        this.clearTimer("wheelTimer")
        this.wheelTimer = this.delay(this.expireWheel, 25)
        this.processWheel(now)
        return true
      }
    }
    if (this.wheelTimer === null) this.wheelTimer = this.delay(this.expireWheel, 25)
    return true
  }

  private expireWheel = () => {
    this.wheelTimer = null
    if (this.pending === null || this.lastCall === null) return
    const now = this.clock.now(), sinceCall = now - this.lastCall, sinceInvoke = now - this.lastInvoke
    if (sinceCall >= 25 || sinceCall < 0 || sinceInvoke >= 25) this.processWheel(now)
    else this.wheelTimer = this.delay(this.expireWheel, Math.min(25 - sinceCall, 25 - sinceInvoke))
  }

  private processWheel(now: number) {
    if (this.pending === null || this.source !== null && this.source !== "wheel") return
    this.source = "wheel"
    this.clearTimer("commitTimer")
    this.lastInvoke = now
    this.factor = Math.max(0.8, Math.min(1.2, this.factor - this.pending * 8e-5))
    this.pending = null
    if (!this.stopFrame) this.stopFrame = this.options.animate(this.tick)
    this.clearTimer("idleTimer")
    this.idleTimer = this.delay(() => {
      this.idleTimer = null
      this.stopAnimation()
      this.factor = 1; this.source = null
      this.options.settle()
      this.commitTimer = this.delay(() => { this.commitTimer = null; this.options.consolidate() }, 500)
    }, 100)
  }

  hold(direction: ZoomDirection, source: "button" | "keyboard") {
    if (this.disposed || !this.view() || source === "button" && !this.canButton(direction)) return false
    if (this.source === source && this.direction === direction) return true
    this.begin(source); this.direction = direction; this.buttonZoom = this.view()!.referenceZoom
    this.stopFrame = this.options.animate(this.tick)
    return true
  }

  release(source: "button" | "keyboard") {
    if (this.source !== source) return
    this.cancel()
    this.options.consolidate()
  }

  click(direction: ZoomDirection) {
    if (!this.canButton(direction)) return
    this.begin("button")
    this.direction = direction
    this.buttonZoom = this.view()!.referenceZoom
    this.tick()
    this.cancel()
    this.options.consolidate()
  }

  doubleTap() {
    const view = this.view()
    if (this.disposed || !view) return
    this.begin("doubletap")
    this.options.zoom(Math.max(view.referenceLimits.min, Math.min(view.referenceLimits.max, view.referenceZoom * 1.2)))
    this.cancel()
    this.options.consolidate()
  }

  private tick = () => {
    const view = this.view()
    if (this.disposed || !view) { this.stopFrame = null; return false }
    const current = view.referenceZoom, { min, max } = view.referenceLimits
    let next: number
    if (this.source === "wheel") {
      if (!(this.factor > 1 && current <= max || this.factor < 1 && current >= min)) return true
      next = Math.round(current * this.factor * 1000) / 1000
    } else if (this.source === "keyboard" || this.source === "button") {
      next = round2((this.source === "button" ? this.buttonZoom : current) * (this.direction === 1 ? 1.02 : 0.98))
      if (this.source === "button") this.buttonZoom = next
      const allowed = this.source === "button" ? this.direction === 1 ? next <= max : next >= min
        : this.direction === 1 ? current <= max : current >= min
      if (!allowed) return true
    } else { this.stopFrame = null; return false }
    if (!Number.isFinite(next) || next <= 0) { this.stopFrame = null; return false }
    this.options.zoom(next)
    return true
  }

  private begin(source: ZoomSource) {
    this.cancel()
    this.options.interrupt()
    this.source = source
  }

  private delay(callback: () => void, milliseconds: number) {
    const generation = this.generation
    return this.clock.timeout(() => { if (!this.disposed && generation === this.generation) callback() }, milliseconds)
  }

  private clearTimer(name: "wheelTimer" | "idleTimer" | "commitTimer") {
    const timer = this[name]
    if (timer !== null) this.clock.clear(timer)
    this[name] = null
  }

  private stopAnimation() { this.stopFrame?.(); this.stopFrame = null }

  cancel = () => {
    const active = this.source !== null || this.stopFrame !== null
    this.generation++
    this.clearTimer("wheelTimer"); this.clearTimer("idleTimer"); this.clearTimer("commitTimer")
    this.stopAnimation()
    this.source = null; this.pending = null; this.lastCall = null; this.factor = 1
    if (active) this.options.settle()
  }

  dispose() { this.cancel(); this.disposed = true }
}

export { ViewerZoomController, canViewerZoomButton }
export type { ViewerZoomOptions, ViewerZoomClock, ZoomDirection }
