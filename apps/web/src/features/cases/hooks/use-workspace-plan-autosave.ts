"use client"

import { useEffect, type RefObject } from "react"

import type { WorkspacePlanSaving } from "../lib/workspace-plan-saving"
import { trackViewportPointer } from "./use-viewer-state-lifecycle"

/** The image's only automatic save triggers. Editing, selecting and switching tools inside the scene never write. */
function useWorkspacePlanAutosave(saving: WorkspacePlanSaving | undefined, surface: RefObject<HTMLElement | null>, interactionActive: boolean) {
  useEffect(() => {
    saving?.setInteractionActive(interactionActive)
    return () => saving?.setInteractionActive(false)
  }, [saving, interactionActive])
  useEffect(() => {
    const element = surface.current
    if (!saving || !element) return
    const window = element.ownerDocument.defaultView!, document = element.ownerDocument
    let inside: boolean | null = null, edits = saving.getSnapshot().edits, timer: number | undefined
    const leave = () => { window.clearTimeout(timer); timer = window.setTimeout(() => saving.requestFlush(), 500) }
    const flush = () => saving.requestFlush()
    const visibility = () => { if (document.visibilityState === "hidden") flush() }
    const untrack = trackViewportPointer(element, value => {
      if (inside === value) return
      inside = value
      if (value) { window.clearTimeout(timer); saving.cancelFlush() } else leave()
    })
    // A change concluded from a panel, or by a drag that ended outside, has no later exit to wait for.
    const unsubscribe = saving.subscribe(() => {
      const next = saving.getSnapshot().edits
      if (next !== edits && inside !== true) leave()
      edits = next
    })
    const interval = window.setInterval(flush, 300_000)
    window.addEventListener("blur", flush)
    window.addEventListener("beforeunload", flush)
    document.addEventListener("visibilitychange", visibility)
    return () => {
      window.clearTimeout(timer); window.clearInterval(interval); untrack(); unsubscribe()
      window.removeEventListener("blur", flush)
      window.removeEventListener("beforeunload", flush)
      document.removeEventListener("visibilitychange", visibility)
    }
  }, [saving, surface])
}

export { useWorkspacePlanAutosave }
