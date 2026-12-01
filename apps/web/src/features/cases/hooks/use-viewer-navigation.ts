"use client"

import { useLayoutEffect, useRef, type RefObject, type ComponentProps } from "react"
import type Hammer from "hammerjs"

import { ViewerGestureManager, gestureTarget, type ViewerGestureOptions, type ViewerGestureInput } from "../lib/viewer-gesture-manager"
import { ViewerZoomController, canViewerZoomButton, type ViewerZoomOptions, type ZoomDirection } from "../lib/viewer-zoom-controller"
import { ViewerContextController, viewerPlatform, type ViewerContextOptions } from "../lib/viewer-context-controller"
import { ViewerMultitouchController, type ViewerMultitouchOptions } from "../lib/viewer-multitouch-controller"
import type { HistoryDirection } from "../lib/viewer-history"

type NavigationZoom = Pick<ViewerZoomOptions, "zoom" | "animate" | "settle" | "consolidate"> & {
  canDoubleTap: (input: ViewerGestureInput) => boolean
}
const zoomDirection = (key: string): ZoomDirection | null => ["+", "="].includes(key) ? 1 : ["-", "_"].includes(key) ? -1 : null

async function loadViewerHammer(): Promise<typeof Hammer> {
  return (await import("hammerjs")).default
}

function connectViewerGestures(surface: HTMLElement, options: ViewerGestureOptions, load = loadViewerHammer) {
  const runtime = new ViewerGestureManager(surface, options)
  const ready = Promise.resolve().then(load).then(engine => {
    return runtime.attach(engine) ? "ready" as const : "disposed" as const
  }).catch(() => "fallback" as const)
  return { runtime, ready, dispose: () => runtime.destroy() }
}

function useViewerNavigation({ surfaceRef, controlsRef, owner, enabled, ...options }: ViewerGestureOptions & {
  surfaceRef: RefObject<HTMLDivElement | null>; controlsRef?: RefObject<HTMLElement | null>; owner: object; enabled: boolean
  zoom?: NavigationZoom
  context?: Omit<ViewerContextOptions, "key"> & { key: string }
  multitouch?: Omit<ViewerMultitouchOptions, "getCamera"> & { key: string }
  keyboard?: { release: (key: string) => void }
  history?: { run: (direction: HistoryDirection) => void }
}) {
  const latest = useRef(options)
  latest.current = options
  const runtime = useRef<ViewerGestureManager | null>(null)
  const zoom = useRef<ViewerZoomController | null>(null)
  const context = useRef<ViewerContextController | null>(null)
  const multitouch = useRef<ViewerMultitouchController | null>(null)
  const control = useRef<(() => void) | null>(null)
  const heldPointer = useRef<number | null>(null)
  const pointerClicks = useRef(new Set<ZoomDirection>())
  const keyClicks = useRef(new Set<ZoomDirection>())
  const hasZoom = Boolean(options.zoom)
  const hasMultitouch = Boolean(options.multitouch)

  function cancelZoom() {
    heldPointer.current = null; pointerClicks.current.clear(); keyClicks.current.clear()
    zoom.current?.cancel()
  }

  function cancelControl() { const end = control.current; control.current = null; end?.() }

  useLayoutEffect(() => {
    const surface = surfaceRef.current
    if (!surface || !enabled) return
    const root = controlsRef?.current ?? surface, window = surface.ownerDocument.defaultView!
    const commands = latest.current.zoom
    const controller = commands ? new ViewerZoomController({
      getCamera: latest.current.getCamera,
      zoom: commands.zoom,
      animate: commands.animate,
      settle: commands.settle,
      consolidate: commands.consolidate,
      interrupt: () => { cancelControl(); context.current?.cancel(); multitouch.current?.cancel(); latest.current.interrupt() },
    }, { now: Date.now, timeout: (callback, delay) => window.setTimeout(callback, delay), clear: id => window.clearTimeout(id) }) : null
    zoom.current = controller
    const contextual = latest.current.context ? new ViewerContextController({
      key: () => latest.current.context?.key ?? "",
      resolve: (point, platform) => latest.current.context!.resolve(point, platform),
      pan: delta => latest.current.context!.pan(delta), settle: () => latest.current.context!.settle(),
      toggleChrome: () => latest.current.context!.toggleChrome(),
    }, { now: Date.now, timeout: (callback, delay) => window.setTimeout(callback, delay), clear: id => window.clearTimeout(id) },
    viewerPlatform(window.navigator)) : null
    context.current = contextual
    const multiple = latest.current.multitouch ? new ViewerMultitouchController({
      getCamera: () => latest.current.getCamera(),
      resolve: point => latest.current.multitouch!.resolve(point),
      transform: command => latest.current.multitouch!.transform(command),
      settle: () => latest.current.multitouch!.settle(),
    }) : null
    multitouch.current = multiple
    let doubleTapAllowed = false, historySwipe: HistoryDirection | null = null
    const connection = connectViewerGestures(surface, {
      getCamera: () => latest.current.getCamera(),
      interrupt: () => { historySwipe = null; cancelControl(); cancelZoom(); contextual?.cancel(); latest.current.interrupt() },
      onInput: input => {
        if (input.isFirst) {
          historySwipe = null
          cancelControl()
          cancelZoom()
          doubleTapAllowed = Boolean(latest.current.zoom?.canDoubleTap(input))
        }
        multiple?.input(input)
        contextual?.input(input)
        latest.current.onInput?.(input)
        if (input.phase === "cancel" || input.maxPointers > 3) historySwipe = null
        if (input.isFinal && historySwipe) { const direction = historySwipe; historySwipe = null; latest.current.history?.run(direction) }
      },
      onRecognized: input => {
        multiple?.recognized(input)
        contextual?.recognized(input)
        if (input.event === "doubletap" && input.maxPointers === 1 && doubleTapAllowed) controller?.doubleTap()
        if (input.maxPointers === 3 && input.pointers === 3 && ["swipeleft", "swiperight"].includes(input.event)) {
          const direction = input.event === "swipeleft" ? "undo" : "redo"
          if (input.isFinal) latest.current.history?.run(direction)
          else historySwipe = direction
        }
        latest.current.onRecognized?.(input)
      },
    })
    runtime.current = connection.runtime
    const wheel = (event: WheelEvent) => {
      if (event.defaultPrevented || connection.runtime.isReserved() || !gestureTarget(surface, event.target)) return
      if (controller?.wheel(event.deltaY)) { contextual?.cancel(); if (event.cancelable) event.preventDefault(); event.stopPropagation() }
    }
    const keyDown = (event: KeyboardEvent) => {
      const direction = zoomDirection(event.key), target = event.target as Element | null
      if (latest.current.history && (event.ctrlKey || event.metaKey) && !event.altKey && !event.isComposing && !event.defaultPrevented
        && ["z", "y"].includes(event.key.toLowerCase()) && !connection.runtime.isReserved()
        && (gestureTarget(surface, target) || target?.closest?.("[data-viewer-history]") && root.contains(target))) {
        cancelControl(); cancelZoom(); contextual?.cancel()
        latest.current.history.run(event.key.toLowerCase() === "y" || event.shiftKey ? "redo" : "undo")
        event.preventDefault(); event.stopPropagation(); return
      }
      if (!direction && ["Escape", "Enter", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", ",", ".", "<", ">"].includes(event.key)
        && gestureTarget(surface, target)) { cancelControl(); cancelZoom(); contextual?.cancel() }
      if (!direction || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || connection.runtime.isReserved()) return
      if (!gestureTarget(surface, target) && !(target?.closest?.("[data-viewer-zoom]") && root.contains(target))) return
      if (controller?.hold(direction, "keyboard")) { event.preventDefault(); event.stopPropagation() }
    }
    const keyUp = (event: KeyboardEvent) => {
      latest.current.keyboard?.release(event.key)
      if (zoomDirection(event.key)) controller?.release("keyboard")
      else if (["Enter", " "].includes(event.key) && keyClicks.current.size) controller?.release("button")
    }
    const pointerEnd = (event: PointerEvent) => {
      if (event.pointerId === heldPointer.current) { heldPointer.current = null; controller?.release("button") }
    }
    const focusOut = (event: FocusEvent) => {
      cancelZoom(); keyClicks.current.clear()
      if (event.relatedTarget !== surface) contextual?.cancel()
    }
    surface.addEventListener("wheel", wheel, { passive: false })
    root.addEventListener("keydown", keyDown, true)
    root.addEventListener("focusout", focusOut)
    window.addEventListener("keyup", keyUp, true)
    window.addEventListener("pointerup", pointerEnd)
    window.addEventListener("pointercancel", pointerEnd)
    return () => {
      cancelControl()
      controller?.dispose()
      multiple?.dispose()
      if (multitouch.current === multiple) multitouch.current = null
      contextual?.dispose()
      if (context.current === contextual) context.current = null
      if (zoom.current === controller) zoom.current = null
      heldPointer.current = null; pointerClicks.current.clear(); keyClicks.current.clear()
      if (runtime.current === connection.runtime) runtime.current = null
      connection.dispose()
      surface.removeEventListener("wheel", wheel)
      root.removeEventListener("keydown", keyDown, true)
      root.removeEventListener("focusout", focusOut)
      window.removeEventListener("keyup", keyUp, true)
      window.removeEventListener("pointerup", pointerEnd)
      window.removeEventListener("pointercancel", pointerEnd)
    }
  }, [surfaceRef, controlsRef, owner, enabled, hasZoom, hasMultitouch])

  useLayoutEffect(() => { context.current?.cancel() }, [options.context?.key])
  useLayoutEffect(() => { multitouch.current?.cancel() }, [options.multitouch?.key])

  function localPointer(event: { clientX: number; clientY: number }) {
    const rect = surfaceRef.current!.getBoundingClientRect()
    return { x: Math.round(event.clientX) - rect.left, y: Math.round(event.clientY) - rect.top }
  }

  function zoomButton(direction: ZoomDirection): ComponentProps<"button"> & { "data-viewer-zoom": number } {
    return {
      "data-viewer-zoom": direction,
      disabled: !enabled || !canViewerZoomButton(options.getCamera(), direction),
      onPointerDown: event => {
        if (event.button !== 0 || event.isPrimary === false) return
        event.currentTarget.focus({ preventScroll: true })
        if (zoom.current?.hold(direction, "button")) { heldPointer.current = event.pointerId; pointerClicks.current.add(direction) }
      },
      onPointerUp: event => { if (event.pointerId === heldPointer.current) { heldPointer.current = null; zoom.current?.release("button") } },
      onPointerLeave: () => { heldPointer.current = null; zoom.current?.release("button") },
      onPointerCancel: () => { heldPointer.current = null; zoom.current?.release("button") },
      onLostPointerCapture: () => { heldPointer.current = null; zoom.current?.release("button") },
      onBlur: () => { zoom.current?.release("button"); keyClicks.current.delete(direction) },
      onKeyDown: event => {
        if (["Enter", " "].includes(event.key) && zoom.current?.hold(direction, "button")) keyClicks.current.add(direction)
      },
      onKeyUp: event => { if (["Enter", " "].includes(event.key)) zoom.current?.release("button") },
      onClick: event => {
        if (event.detail > 0 && pointerClicks.current.delete(direction) || event.detail === 0 && keyClicks.current.delete(direction)) return
        zoom.current?.click(direction)
      },
    }
  }

  return { allowsRaw: (event: Event) => runtime.current?.allowsRaw(event) ?? true,
    isReserved: () => runtime.current?.isReserved() ?? false,
    getSnapshot: () => runtime.current?.getSnapshot() ?? null, cancelZoom, zoomButton, cancelControl,
    registerControl: (end: () => void) => { cancelControl(); control.current = end },
    cancelMultitouch: () => multitouch.current?.cancel(),
    contextPointerDown: (event: Event & { clientX: number; clientY: number }) => {
      if (!runtime.current?.usesHammer(event)) context.current?.start(localPointer(event), true)
      return context.current?.ownsPointer() ?? false
    },
    contextPointerMove: (event: { clientX: number; clientY: number }) => context.current?.rawMove(localPointer(event)),
    contextPointerUp: (event: { clientX: number; clientY: number }) => context.current?.rawEnd(localPointer(event)),
    releaseCapture: (pointerId: number) => runtime.current?.releaseCapture(pointerId) }
}

export { useViewerNavigation, connectViewerGestures }
