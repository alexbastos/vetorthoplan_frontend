import type { CameraPoint } from "./viewer-camera"
import type { ViewerGestureInput } from "./viewer-gesture-manager"

type ViewerPlatform = "desktop" | "ios" | "android"
type ViewerContextTarget = {
  route: "tool" | "camera" | "blocked"
  canPan: boolean
  selected: boolean
  select?: () => void
  deselect?: () => void
  chrome: boolean
}
type ViewerContextOptions = {
  key: () => string
  resolve: (point: CameraPoint, platform: ViewerPlatform) => ViewerContextTarget
  pan: (delta: CameraPoint) => void
  settle: () => void
  toggleChrome: () => void
}
type ViewerContextClock = { now: () => number; timeout: (callback: () => void, delay: number) => number; clear: (id: number) => void }
type ViewerContextShape = { id: string; visible?: boolean } & (
  { kind: "line"; start: CameraPoint; end: CameraPoint } |
  { kind: "angle"; start: CameraPoint; vertex: CameraPoint; end: CameraPoint } |
  { kind: "circle"; center: CameraPoint; edge: CameraPoint })

function pickContextTarget(point: CameraPoint, shapes: readonly ViewerContextShape[], scale: number, tolerancePx: number, selectedId: string | null) {
  const segment = (a: CameraPoint, b: CameraPoint) => {
    const dx = b.x - a.x, dy = b.y - a.y, length = dx * dx + dy * dy
    const t = length ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length)) : 0
    return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy) * scale
  }
  let best: { id: string; distance: number } | null = null
  for (const shape of shapes) {
    if (shape.visible === false) continue
    const distance = shape.kind === "line" ? segment(shape.start, shape.end) : shape.kind === "angle"
      ? Math.min(segment(shape.start, shape.vertex), segment(shape.vertex, shape.end))
      : Math.max(0, Math.hypot(point.x - shape.center.x, point.y - shape.center.y) - Math.hypot(shape.edge.x - shape.center.x, shape.edge.y - shape.center.y)) * scale
    if (distance <= tolerancePx && (!best || distance < best.distance || distance === best.distance && shape.id === selectedId)) best = { id: shape.id, distance }
  }
  return best
}

function viewerPlatform(navigator: Pick<Navigator, "userAgent" | "platform" | "maxTouchPoints">): ViewerPlatform {
  if (/android/i.test(navigator.userAgent)) return "android"
  return /iPad|iPhone|iPod/i.test(navigator.userAgent) || navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1 ? "ios" : "desktop"
}

class ViewerContextController {
  private session: { key: string; target: ViewerContextTarget; anchor: CameraPoint | null; panned: boolean;
    fallback: boolean; start: CameraPoint; started: number } | null = null
  private timer: number | null = null
  private generation = 0
  private disposed = false
  private readonly options: ViewerContextOptions
  private readonly clock: ViewerContextClock
  private readonly platform: ViewerPlatform

  constructor(options: ViewerContextOptions, clock: ViewerContextClock, platform: ViewerPlatform) {
    this.options = options; this.clock = clock; this.platform = platform
  }

  start(point: CameraPoint, fallback = false) {
    if (this.disposed) return false
    this.session = { key: this.options.key(), target: this.options.resolve(point, this.platform), anchor: null,
      panned: false, fallback, start: point, started: this.clock.now() }
    if (this.session.target.route === "tool" || this.session.target.selected || this.session.target.select) this.clearTimer()
    return this.ownsPointer()
  }

  ownsPointer() { return Boolean(this.session && this.session.target.route !== "tool") }

  input(input: ViewerGestureInput) {
    if (input.isFirst) this.start(input.center)
    if (input.maxPointers > 1 || input.phase === "cancel") this.cancel()
  }

  recognized(input: ViewerGestureInput) {
    if (input.event === "doubletap") { this.clearTimer(); return }
    const session = this.session
    if (!session || this.disposed || session.key !== this.options.key() || input.maxPointers !== 1) return
    if (input.event === "panstart") { session.anchor = input.center; session.panned = true; this.clearTimer() }
    else if (input.event === "panmove") this.move(input.center)
    else if (input.event === "panend" || input.event === "pancancel") {
      if (session.panned && session.target.canPan) this.options.settle()
      session.anchor = null
    } else if (input.event === "tap" && !session.panned) this.tap()
  }

  private move(point: CameraPoint) {
    const session = this.session
    if (!session?.anchor) return
    const previous = session.anchor
    session.anchor = point
    if (session.target.route === "camera" && session.target.canPan) this.options.pan({ x: point.x - previous.x, y: point.y - previous.y })
  }

  rawMove(point: CameraPoint) {
    const session = this.session
    if (!session?.fallback || session.key !== this.options.key()) return
    if (!session.panned && Math.hypot(point.x - session.start.x, point.y - session.start.y) > 5) {
      session.panned = true; session.anchor = point; this.clearTimer()
    } else if (session.panned) this.move(point)
  }

  rawEnd(point: CameraPoint) {
    const session = this.session
    if (!session?.fallback || session.key !== this.options.key()) return
    if (session.panned) { if (session.target.canPan) this.options.settle(); session.anchor = null }
    else if (this.clock.now() - session.started < 250 && Math.hypot(point.x - session.start.x, point.y - session.start.y) <= 5) this.tap()
  }

  private tap() {
    const session = this.session
    if (!session || session.target.route !== "camera") return
    const target = session.target
    if (target.select) { this.clearTimer(); target.select() }
    else if (target.selected) { this.clearTimer(); target.deselect?.() }
    else if (target.chrome && this.platform === "desktop") {
      this.clearTimer()
      const generation = this.generation, key = session.key
      this.timer = this.clock.timeout(() => {
        this.timer = null
        if (!this.disposed && generation === this.generation && key === this.options.key()) this.options.toggleChrome()
      }, 300)
    }
  }

  private clearTimer() { this.generation++; if (this.timer !== null) this.clock.clear(this.timer); this.timer = null }
  cancel() { this.clearTimer(); this.session = null }
  dispose() { this.cancel(); this.disposed = true }
}

export { ViewerContextController, viewerPlatform, pickContextTarget }
export type { ViewerContextTarget, ViewerContextOptions, ViewerPlatform, ViewerContextShape }
