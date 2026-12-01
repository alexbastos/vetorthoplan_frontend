"use client"

import { useEffect, useLayoutEffect } from "react"
import type { WorkspaceViewerState } from "../lib/workspace-viewer-state"

function useViewerStateLifecycle(controller: WorkspaceViewerState, enabled: boolean) {
  useLayoutEffect(() => {
    controller.activate(enabled)
    return () => controller.deactivate()
  }, [controller, enabled])
  useEffect(() => {
    const flush = () => { void controller.flush() }
    const leave = () => { controller.finishInteraction(); flush() }
    const interval = window.setInterval(flush, 300_000)
    window.addEventListener("blur", leave)
    window.addEventListener("beforeunload", leave)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener("blur", leave)
      window.removeEventListener("beforeunload", leave)
    }
  }, [controller])
}

export { useViewerStateLifecycle }
