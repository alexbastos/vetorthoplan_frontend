"use client"

import { LoaderCircle } from "lucide-react"
import { useEffect, useRef, type ComponentProps, type ReactNode } from "react"

import { cn } from "@/lib/utils"
import type { ViewerCameraPresentation } from "../lib/viewer-camera-presentation"

const VIEWER_TOOLBAR_CLASS_NAME = "flex max-w-full items-center gap-1 rounded-[var(--radius-token-md)] bg-[var(--color-obsidian)] p-1 text-white shadow-sm"
type ViewerContextControls = {
  anchor: { x: number; y: number } | null
  avoidPoints?: readonly { x: number; y: number }[]
  content: ReactNode
}

function ViewerButton({ active, children, disabled, loading, label, className, title, ...props }: ComponentProps<"button"> & {
  active?: boolean; label: string; loading?: boolean
}) {
  return <button aria-label={label} aria-pressed={active} aria-busy={loading || undefined} data-loading={loading || undefined}
    className={cn("flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-token-md)] text-white outline-none transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white/70 disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:size-4", active && "bg-white/20", className)}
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
  presentation: ViewerCameraPresentation; disabled: boolean; label: string; hint: string
  valueText: (degrees: number) => string; onStart: (end: () => void) => void; onRotate: (degrees: number) => void; onEnd: () => void
}) {
  const button = useRef<HTMLButtonElement>(null), indicator = useRef<HTMLSpanElement>(null)
  const latest = useRef(props)
  latest.current = props
  useEffect(() => {
    const element = button.current!, window = element.ownerDocument.defaultView!
    let pointer: number | null = null, key: string | null = null
    const end = () => {
      if (pointer === null && key === null) return
      const id = pointer
      pointer = null; key = null
      if (id !== null && element.hasPointerCapture?.(id)) element.releasePointerCapture(id)
      if (latest.current.presentation === props.presentation) latest.current.onEnd()
    }
    const down = (event: PointerEvent) => {
      if (latest.current.presentation !== props.presentation || latest.current.disabled || event.button !== 0 || event.isPrimary === false) return
      end(); latest.current.onStart(end)
      pointer = event.pointerId
      element.focus({ preventScroll: true })
      element.setPointerCapture?.(event.pointerId)
      event.preventDefault()
    }
    const move = (event: PointerEvent) => {
      if (latest.current.presentation !== props.presentation || pointer === null || event.pointerId !== pointer) return
      const rect = element.getBoundingClientRect()
      const x = event.clientX - rect.left - rect.width / 2, y = event.clientY - rect.top - rect.height / 2
      if (x || y) latest.current.onRotate(Math.atan2(x, -y) * 180 / Math.PI)
      event.preventDefault()
    }
    const up = (event: PointerEvent) => { if (pointer !== null && pointer === event.pointerId) end() }
    const keyDown = (event: KeyboardEvent) => {
      if (latest.current.presentation !== props.presentation || latest.current.disabled || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
      const step = ["ArrowUp", "ArrowRight"].includes(event.key) ? 1 : ["ArrowDown", "ArrowLeft"].includes(event.key) ? -1 : 0
      if (!step || event.repeat && key !== event.key) return
      if (key === null) latest.current.onStart(end)
      key = event.key
      latest.current.onRotate(Math.round((props.presentation.getSnapshot()?.rotation ?? 0) + step))
      event.preventDefault(); event.stopPropagation()
    }
    const keyUp = (event: KeyboardEvent) => { if (event.key === key) end() }
    const visibility = () => { if (element.ownerDocument.hidden) end() }
    const unsubscribe = props.presentation.subscribe(camera => {
      const degrees = camera?.rotation ?? 0
      element.setAttribute("aria-valuenow", String(Math.round(degrees * 100) / 100))
      element.setAttribute("aria-valuetext", latest.current.valueText(degrees))
      if (indicator.current) indicator.current.style.transform = `rotate(${degrees}deg)`
    })
    element.addEventListener("pointerdown", down)
    element.addEventListener("lostpointercapture", end)
    element.addEventListener("keydown", keyDown)
    element.addEventListener("blur", end)
    window.addEventListener("pointermove", move, { passive: false })
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", up)
    window.addEventListener("keyup", keyUp)
    window.addEventListener("blur", end)
    element.ownerDocument.addEventListener("visibilitychange", visibility)
    return () => {
      end(); unsubscribe()
      element.removeEventListener("pointerdown", down)
      element.removeEventListener("lostpointercapture", end)
      element.removeEventListener("keydown", keyDown)
      element.removeEventListener("blur", end)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", up)
      window.removeEventListener("keyup", keyUp)
      window.removeEventListener("blur", end)
      element.ownerDocument.removeEventListener("visibilitychange", visibility)
    }
  }, [props.presentation, props.disabled])
  const rotation = props.presentation.getSnapshot()?.rotation ?? 0
  return <button ref={button} type="button" role="slider" aria-label={props.label} aria-valuemin={-180} aria-valuemax={180}
    aria-valuenow={Math.round(rotation * 100) / 100} aria-valuetext={props.valueText(rotation)} title={props.hint} disabled={props.disabled}
    className="relative flex size-12 shrink-0 cursor-grab touch-none items-center justify-center rounded-full bg-[var(--color-obsidian)] outline-none hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white/70 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40">
    <span ref={indicator} aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ transform: `rotate(${rotation}deg)` }}><span className="absolute top-1 left-1/2 size-3 -translate-x-1/2 rounded-full bg-white" /></span>
  </button>
}

export { VIEWER_TOOLBAR_CLASS_NAME, ViewerButton, ViewerEditorControls, ViewerRotationDial }
export type { ViewerContextControls }
