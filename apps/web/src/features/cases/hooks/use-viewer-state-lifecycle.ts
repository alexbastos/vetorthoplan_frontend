"use client"

import { useEffect, useLayoutEffect } from "react"
import type { WorkspaceViewerState } from "../lib/workspace-viewer-state"

function useViewerStateLifecycle(controller: WorkspaceViewerState, enabled: boolean) {
  useLayoutEffect(() => {
    controller.activate(enabled)
    return () => controller.deactivate()
  }, [controller, enabled])
  useEffect(() => {
    if (!enabled) return
    // Losing focus ends an unfinished camera or filter gesture, so the save that follows includes it.
    const leave = () => controller.finishInteraction()
    const visibility = () => { if (document.hidden) leave() }
    window.addEventListener("blur", leave, true)
    window.addEventListener("beforeunload", leave, true)
    document.addEventListener("visibilitychange", visibility, true)
    return () => {
      window.removeEventListener("blur", leave, true)
      window.removeEventListener("beforeunload", leave, true)
      document.removeEventListener("visibilitychange", visibility, true)
    }
  }, [controller, enabled])
}

/** Geometric tracking also detects exits while a dial or drag owns pointer capture. */
function trackViewportPointer(element: HTMLElement, onChange: (inside: boolean) => void) {
  const window = element.ownerDocument.defaultView!
  const enter = () => onChange(true)
  const leave = () => onChange(false)
  const move = (event: PointerEvent) => {
    if (event.pointerType === "touch" || event.isPrimary === false) return
    const rect = element.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    onChange(event.clientX >= rect.left && event.clientX <= rect.right
      && event.clientY >= rect.top && event.clientY <= rect.bottom)
  }
  element.addEventListener("pointerenter", enter)
  element.addEventListener("pointerleave", leave)
  window.addEventListener("pointermove", move, { passive: true })
  return () => {
    element.removeEventListener("pointerenter", enter)
    element.removeEventListener("pointerleave", leave)
    window.removeEventListener("pointermove", move)
  }
}

export { trackViewportPointer, useViewerStateLifecycle }
