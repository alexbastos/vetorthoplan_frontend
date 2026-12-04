"use client"

import { LoaderCircle } from "lucide-react"
import { useEffect, useRef, type ComponentProps, type ReactNode } from "react"

import { cn } from "@/lib/utils"
import type { ViewerCameraPresentation } from "../lib/viewer-camera-presentation"
import { rotationFromDialOffset } from "../lib/viewer-camera"
import rotationDialStyles from "./viewer-rotation-dial.module.css"

const VIEWER_MENU_SURFACE_CLASS_NAME = "rounded-[var(--radius-token-md)] border border-white/10 bg-[var(--color-midnight)] text-[var(--color-paper-white)] shadow-sm"
const VIEWER_MENU_CONTROL_CLASS_NAME = "rounded-[var(--radius-token-sm)] text-[var(--color-paper-white)] outline-none transition-colors hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-[var(--case-progress-label-active)] disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:stroke-[1.5]"
const VIEWER_MENU_ACTIVE_CLASS_NAME = "bg-[var(--case-progress-label-active)] text-[var(--color-paper-white)] hover:bg-[var(--case-progress-label-active)]"
const VIEWER_MENU_ITEM_CLASS_NAME = `flex min-h-8 w-full items-center gap-2 px-3 text-xs leading-4 ${VIEWER_MENU_CONTROL_CLASS_NAME}`
const VIEWER_TOOLBAR_CLASS_NAME = `flex max-w-full items-center gap-0.5 p-0.5 ${VIEWER_MENU_SURFACE_CLASS_NAME}`
const DIAL_ZERO_SNAP_DEGREES = 2

function ViewerMenuChevron({ className }: { className?: string }) {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" className={cn("size-4 shrink-0", className)}>
    <path fill="currentColor" d="M13.647 10.647a.5.5 0 0 1 .707.707l-2.5 2.5a.5.5 0 0 1-.707 0l-2.5-2.5a.5.5 0 0 1 .707-.707l2.146 2.146z" />
  </svg>
}
type ViewerContextControls = {
  anchor: { x: number; y: number } | null
  avoidPoints?: readonly { x: number; y: number }[]
  content: ReactNode
}

function ViewerButton({ active, children, disabled, loading, label, className, title, ...props }: ComponentProps<"button"> & {
  active?: boolean; label: string; loading?: boolean
}) {
  return <button aria-label={label} aria-pressed={active} aria-busy={loading || undefined} data-loading={loading || undefined}
    className={cn("flex size-8 shrink-0 items-center justify-center", VIEWER_MENU_CONTROL_CLASS_NAME, active && VIEWER_MENU_ACTIVE_CLASS_NAME, className)}
    disabled={disabled || loading} title={title ?? label} type="button" {...props}>
    {loading ? <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : children}
  </button>
}

function ViewerEditorControls({ children }: { children: ReactNode }) {
  return <div className="pointer-events-none absolute inset-y-3 right-3 left-3 z-20 flex items-center">
    <div className="pointer-events-auto max-h-full max-w-full overflow-y-auto overscroll-contain">{children}</div>
  </div>
}

function ViewerRotationDial(props: {
  presentation: ViewerCameraPresentation; disabled: boolean; label: string
  onStart: (end: () => void) => void; onRotate: (degrees: number) => void; onEnd: () => void
}) {
  const button = useRef<HTMLButtonElement>(null)
  const latest = useRef(props)
  latest.current = props
  useEffect(() => {
    const element = button.current!, window = element.ownerDocument.defaultView!
    let dragging = false, moved = false
    const end = () => {
      if (!dragging) return
      dragging = false; moved = false
      window.removeEventListener("mousemove", move)
      window.removeEventListener("mouseup", up)
      if (latest.current.presentation === props.presentation) latest.current.onEnd()
    }
    const down = (event: MouseEvent) => {
      if (latest.current.presentation !== props.presentation || latest.current.disabled || event.button !== 0) return
      end(); latest.current.onStart(end)
      dragging = true; moved = false
      element.focus({ preventScroll: true })
      window.addEventListener("mousemove", move, { passive: false })
      window.addEventListener("mouseup", up)
      event.preventDefault()
    }
    const move = (event: MouseEvent) => {
      if (latest.current.presentation !== props.presentation || !dragging) return
      const rect = element.getBoundingClientRect()
      const x = event.clientX - rect.left - rect.width / 2, y = event.clientY - rect.top - rect.height / 2
      const degrees = rotationFromDialOffset(x, y)
      if (degrees !== null) { moved = true; latest.current.onRotate(degrees) }
      event.preventDefault()
    }
    const up = (event: MouseEvent) => {
      if (event.button !== 0 || !dragging) return
      if (moved && latest.current.presentation === props.presentation && !latest.current.disabled) {
        const degrees = props.presentation.getSnapshot()?.rotation
        // Deliberate UX adaptation: finish an almost-upright mouse drag at zero.
        // Other angles, keyboard rotation and lifecycle interruptions stay exact.
        if (degrees !== undefined && degrees !== 0 && Math.abs(degrees) <= DIAL_ZERO_SNAP_DEGREES) latest.current.onRotate(0)
      }
      end()
    }
    const visibility = () => { if (element.ownerDocument.hidden) end() }
    const unsubscribe = props.presentation.subscribe(camera => {
      const degrees = camera?.rotation ?? 0
      element.style.transform = `rotate(${degrees}deg)`
    })
    element.addEventListener("mousedown", down)
    element.addEventListener("blur", end)
    window.addEventListener("blur", end)
    element.ownerDocument.addEventListener("visibilitychange", visibility)
    return () => {
      end(); unsubscribe()
      element.removeEventListener("mousedown", down)
      element.removeEventListener("blur", end)
      window.removeEventListener("mousemove", move)
      window.removeEventListener("mouseup", up)
      window.removeEventListener("blur", end)
      element.ownerDocument.removeEventListener("visibilitychange", visibility)
    }
  }, [props.presentation, props.disabled])
  const rotation = props.presentation.getSnapshot()?.rotation ?? 0
  return <button ref={button} type="button" aria-label={props.label} data-viewer-rotation-dial=""
    disabled={props.disabled} className={rotationDialStyles.dial} style={{ transform: `rotate(${rotation}deg)` }}>
    <div aria-hidden="true" className={rotationDialStyles.handle} />
  </button>
}

export { VIEWER_TOOLBAR_CLASS_NAME, VIEWER_MENU_SURFACE_CLASS_NAME, VIEWER_MENU_CONTROL_CLASS_NAME, VIEWER_MENU_ACTIVE_CLASS_NAME,
  VIEWER_MENU_ITEM_CLASS_NAME, ViewerMenuChevron, ViewerButton, ViewerEditorControls, ViewerRotationDial }
export type { ViewerContextControls }
