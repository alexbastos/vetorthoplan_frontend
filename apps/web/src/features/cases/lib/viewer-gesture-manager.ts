import type Hammer from "hammerjs"

import type { CameraPoint, ViewerCamera } from "./viewer-camera"

type ViewerGestureInput = Readonly<{
  sessionId: number
  event: string
  phase: "start" | "move" | "end" | "cancel"
  center: CameraPoint
  delta: CameraPoint
  scale: number
  rotation: number
  pointerType: string
  pointers: number
  activePointers: number
  changedPointers: number
  maxPointers: number
  isFirst: boolean
  isFinal: boolean
  initialCamera: ViewerCamera | null
}>
type ViewerGestureOptions = {
  getCamera: () => ViewerCamera | null
  interrupt: () => void
  onInput?: (input: ViewerGestureInput) => void
  onRecognized?: (input: ViewerGestureInput) => void
}
type PointerSource = Event & { pointerId?: number; pointerType?: string; button?: number;
  sourceCapabilities?: { firesTouchEvents?: boolean } | null }
const events = "panstart panmove panend pancancel rotatestart rotatemove rotateend rotatecancel pinchstart pinchmove pinchend pinchcancel tap doubletap swipeleft swiperight"

function createViewerHammer(engine: typeof Hammer, surface: HTMLElement) {
  const manager = new engine.Manager(surface)
  try {
    const left = manager.add(new engine.Swipe({ event: "swipeleft", pointers: 3, direction: engine.DIRECTION_LEFT }))
    const right = manager.add(new engine.Swipe({ event: "swiperight", pointers: 3, direction: engine.DIRECTION_RIGHT }))
    const pan = manager.add(new engine.Pan({ threshold: 5, pointers: 0 })).requireFailure([left, right])
    const rotate = manager.add(new engine.Rotate({ threshold: 0, pointers: 2 })).recognizeWith([pan, left, right]).requireFailure([left, right])
    manager.add(new engine.Pinch({ threshold: 0, pointers: 2 })).recognizeWith([pan, left, right, rotate]).requireFailure([left, right])
    manager.add([new engine.Tap({ event: "doubletap", taps: 2 }), new engine.Tap()])
    return manager
  } catch (error) { manager.destroy(); throw error }
}

function gestureTarget(surface: HTMLElement, target: EventTarget | null) {
  const ElementClass = surface.ownerDocument.defaultView?.Element
  if (!ElementClass || !(target instanceof ElementClass) || !surface.contains(target)) return false
  const control = target.closest("button,a,input,textarea,select,[contenteditable]:not([contenteditable=false]),[role=button],[role=menu],[role=dialog],[role=menuitem],[role=listbox],[role=combobox],[role=spinbutton],[role=slider],[role=tablist],[role=tree]")
  return !control || !surface.contains(control)
}

class ViewerGestureManager {
  private readonly surface: HTMLElement
  private readonly options: ViewerGestureOptions
  private readonly window: Window
  private engine: typeof Hammer | null = null
  private manager: HammerManager | null = null
  private touchStyle: { name: string; original: string; priority: string; owned: string; ownedPriority: string } | null = null
  private sessionId = 0
  private snapshot: ViewerGestureInput | null = null
  private initialCamera: ViewerCamera | null = null
  private acceptedSession = false
  private readonly pointers = new Set<number>()
  private readonly releasedCaptures = new Set<number>()
  private readonly allowedEvents = new WeakSet<Event>()
  private readonly processedEvents = new WeakSet<Event>()
  private reserved = false
  private disposed = false

  constructor(surface: HTMLElement, options: ViewerGestureOptions) {
    this.surface = surface; this.options = options
    this.window = surface.ownerDocument.defaultView!
    surface.addEventListener("pointerdown", this.pointerDown, true)
    this.window.addEventListener("pointermove", this.pointerMove, true)
    this.window.addEventListener("pointerup", this.pointerEnd, true)
    this.window.addEventListener("pointercancel", this.pointerCancel, true)
    surface.addEventListener("lostpointercapture", this.lostCapture)
    surface.addEventListener("touchstart", this.touchStart, { passive: true })
    this.window.addEventListener("blur", this.cancel)
    surface.ownerDocument.addEventListener("visibilitychange", this.visibility)
  }

  attach(engine: typeof Hammer) {
    if (this.disposed || this.manager) return false
    this.engine = engine
    try { this.install(); return true } catch (error) { this.engine = null; throw error }
  }

  getSnapshot = () => this.snapshot
  isReserved = () => this.reserved
  allowsRaw = (event: Event) => !this.disposed && this.allowedEvents.has(event)
  usesHammer = (event: Event) => this.processedEvents.has(event)

  releaseCapture(pointerId: number) {
    if (!this.surface.hasPointerCapture(pointerId)) return
    const id = pointerId ?? 1
    if (this.pointers.has(id)) this.releasedCaptures.add(id)
    this.surface.releasePointerCapture(pointerId)
  }

  private pointerDown = (source: Event) => {
    const event = source as PointerSource
    if (this.disposed || !gestureTarget(this.surface, event.target)
      || event.sourceCapabilities?.firesTouchEvents || event.pointerType !== "touch" && event.button !== 0) return
    this.pointers.add(event.pointerId ?? 1)
    if (this.pointers.size > 1) this.reserve()
    this.setNavigation(this.pointers.size !== 3)
    if (!this.reserved) this.allowedEvents.add(event)
  }
  private pointerMove = (source: Event) => {
    const event = source as PointerSource
    if (!this.disposed && !this.reserved && this.pointers.has(event.pointerId ?? 1)) this.allowedEvents.add(event)
  }
  private pointerEnd = (source: Event) => {
    const event = source as PointerSource, id = event.pointerId ?? 1
    this.releasedCaptures.delete(id)
    if (!this.pointers.has(id)) return
    if (!this.reserved) this.allowedEvents.add(event)
    this.pointers.delete(id)
    if (!this.pointers.size) this.reserved = false
  }
  private pointerCancel = (source: Event) => {
    const id = (source as PointerSource).pointerId ?? 1
    if (!this.pointers.delete(id)) return
    this.reset(true)
  }
  private lostCapture = (source: Event) => {
    const id = (source as PointerSource).pointerId ?? 1
    if (this.releasedCaptures.delete(id)) return
    if (!this.reserved && this.pointers.has(id)) this.cancel()
  }
  private touchStart = (event: TouchEvent) => {
    if (!gestureTarget(this.surface, event.target)) return
    if (event.touches.length > 1) this.reserve()
    this.setNavigation(event.touches.length !== 3)
  }
  private visibility = () => { if (this.surface.ownerDocument.hidden) this.cancel() }
  private reserve() {
    if (this.reserved) return
    this.reserved = true
    this.options.interrupt()
  }
  private setNavigation(enable: boolean) {
    if (!this.manager) return
    const style = this.surface.style, touch = this.touchStyle
    if (touch && (style.getPropertyValue(touch.name) !== touch.owned || style.getPropertyPriority(touch.name) !== touch.ownedPriority)) {
      touch.original = style.getPropertyValue(touch.name)
      touch.priority = style.getPropertyPriority(touch.name)
    }
    for (const name of ["pan", "rotate", "pinch"]) this.manager.get(name).set({ enable })
    if (touch) {
      touch.owned = style.getPropertyValue(touch.name)
      touch.ownedPriority = style.getPropertyPriority(touch.name)
    }
  }

  private input = (event: HammerInput) => {
    if (this.disposed || !this.manager) return
    this.processedEvents.add(event.srcEvent)
    if (event.isFirst) {
      this.acceptedSession = gestureTarget(this.surface, event.srcEvent.target)
        && !(event.srcEvent as PointerSource).sourceCapabilities?.firesTouchEvents
        && this.pointers.size <= event.pointers.length
      if (!this.acceptedSession) {
        this.snapshot = null; this.initialCamera = null
        this.manager.stop(true)
        return
      }
      this.setNavigation(true)
      this.sessionId++
      this.initialCamera = this.options.getCamera()
    }
    if (!this.acceptedSession) return
    if (event.pointers.length > 1) this.reserve()
    if (event.eventType & 1) this.setNavigation(event.pointers.length !== 3)
    this.snapshot = this.normalize(event)
    this.options.onInput?.(this.snapshot)
    if (event.isFinal && !this.pointers.size) this.reserved = false
  }
  private recognized = (event: HammerInput) => {
    if (!this.disposed && this.snapshot && event.maxPointers < 4) this.options.onRecognized?.(this.normalize(event))
  }
  private normalize(event: HammerInput): ViewerGestureInput {
    const end = Boolean(event.eventType & 12), rect = this.surface.getBoundingClientRect()
    return Object.freeze({ sessionId: this.sessionId, event: event.type,
      phase: event.eventType & 8 ? "cancel" : event.eventType & 4 ? "end" : event.eventType & 1 ? "start" : "move",
      center: Object.freeze({ x: event.center.x - rect.left, y: event.center.y - rect.top }),
      delta: Object.freeze({ x: event.deltaX, y: event.deltaY }), scale: event.scale, rotation: event.rotation,
      pointerType: event.pointerType || "mouse", pointers: event.pointers.length,
      activePointers: end ? Math.max(0, event.pointers.length - event.changedPointers.length) : event.pointers.length,
      changedPointers: event.changedPointers.length, maxPointers: event.maxPointers,
      isFirst: event.isFirst, isFinal: event.isFinal, initialCamera: this.initialCamera })
  }

  private install() {
    const engine = this.engine
    if (!engine || this.disposed) return
    const property = engine.prefixed(this.surface.style, "touchAction")
    const cssName = property?.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)
    const original = cssName ? this.surface.style.getPropertyValue(cssName) : ""
    const priority = cssName ? this.surface.style.getPropertyPriority(cssName) : ""
    try { this.manager = createViewerHammer(engine, this.surface) } catch (error) {
      if (cssName) {
        if (original) this.surface.style.setProperty(cssName, original, priority)
        else this.surface.style.removeProperty(cssName)
      }
      throw error
    }
    this.touchStyle = cssName ? { name: cssName, original, priority,
      owned: this.surface.style.getPropertyValue(cssName), ownedPriority: this.surface.style.getPropertyPriority(cssName) } : null
    this.manager.on("hammer.input", this.input)
    this.manager.on(events, this.recognized)
    if (this.pointers.size === 3) this.setNavigation(false)
  }
  private destroyManager() {
    const manager = this.manager
    if (!manager) return
    this.manager = null
    manager.off("hammer.input", this.input)
    manager.off(events, this.recognized)
    manager.stop(true)
    for (const name of ["swipeleft", "swiperight", "pan", "rotate", "pinch", "doubletap", "tap"]) manager.get(name).reset()
    manager.destroy()
    const style = this.surface.style, touch = this.touchStyle
    if (touch && style.getPropertyValue(touch.name) === touch.owned && style.getPropertyPriority(touch.name) === touch.ownedPriority) {
      if (touch.original) style.setProperty(touch.name, touch.original, touch.priority)
      else style.removeProperty(touch.name)
    }
    this.touchStyle = null
  }

  cancel = () => this.reset(false)
  private reset(preservePointers: boolean) {
    if (this.disposed) return
    if (this.snapshot && !this.snapshot.isFinal) this.options.onInput?.(Object.freeze({ ...this.snapshot,
      event: "cancel", phase: "cancel", pointers: this.snapshot.activePointers,
      changedPointers: this.snapshot.activePointers, activePointers: 0, isFirst: false, isFinal: true }))
    if (!preservePointers) this.pointers.clear()
    this.releasedCaptures.clear()
    this.reserved = this.pointers.size > 0
    this.acceptedSession = false; this.snapshot = null; this.initialCamera = null
    this.destroyManager()
    this.options.interrupt()
    this.install()
  }
  destroy() {
    if (this.disposed) return
    this.disposed = true
    this.destroyManager()
    this.pointers.clear(); this.snapshot = null; this.initialCamera = null
    this.releasedCaptures.clear()
    this.acceptedSession = false
    this.surface.removeEventListener("pointerdown", this.pointerDown, true)
    this.window.removeEventListener("pointermove", this.pointerMove, true)
    this.window.removeEventListener("pointerup", this.pointerEnd, true)
    this.window.removeEventListener("pointercancel", this.pointerCancel, true)
    this.surface.removeEventListener("lostpointercapture", this.lostCapture)
    this.surface.removeEventListener("touchstart", this.touchStart)
    this.window.removeEventListener("blur", this.cancel)
    this.surface.ownerDocument.removeEventListener("visibilitychange", this.visibility)
  }
}

export { ViewerGestureManager, createViewerHammer, gestureTarget }
export type { ViewerGestureInput, ViewerGestureOptions }
