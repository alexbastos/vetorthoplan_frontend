"use client"

import { ArrowLeft, Eye, EyeOff, Trash2 } from "lucide-react"
import { useEffect, useId, useRef, type ComponentProps, type ReactNode } from "react"

import { TooltipHint } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

import { ViewerButton, VIEWER_MENU_ITEM_CLASS_NAME, VIEWER_MENU_SURFACE_CLASS_NAME } from "./viewer-toolbar"
import { ViewerToolAction, viewerTooltipProps } from "./viewer-tool-action"

type MeasurementDeletion = ({ id: string; kind: "distance" | "angle" | "circle" } | { kind: "landmarks" })
  & { label: string; enabled: boolean; onRequest: () => void }

function ViewerMeasurementCard({ title, name, valueLabel, values, valueLegendAction, headerAction, modeSelector, backAction, boundary, deletion, children, ...attributes }: {
  title: string; name: string; valueLabel: string; values: ReactNode; boundary: HTMLElement | null
  deletion?: MeasurementDeletion | null; children: ReactNode
  valueLegendAction?: ReactNode; headerAction?: ReactNode; modeSelector?: ReactNode
  backAction?: { label: string; onClick: () => void }
  "data-distance-controls"?: boolean; "data-angle-controls"?: boolean; "data-circle-controls"?: boolean
  "data-distance-crossing-controls"?: boolean; "data-landmarks-controls"?: boolean
  "data-tplo-cut-controls"?: boolean; "data-saw-controls"?: boolean; "data-tplo-fragment-drawing"?: boolean
}) {
  const id = useId(), backButton = useRef<HTMLButtonElement>(null)
  const detail = Boolean(backAction)
  useEffect(() => { if (detail) backButton.current?.focus({ preventScroll: true }) }, [detail])
  return <section tabIndex={-1} aria-labelledby={id} data-viewer-menu-page={detail ? "detail" : "main"}
    onKeyDown={event => { if (backAction && event.key === "Escape") { event.preventDefault(); event.stopPropagation(); backAction.onClick() } }}
    className={cn(VIEWER_MENU_SURFACE_CLASS_NAME, "max-h-full w-[220px] max-w-full overflow-y-auto overscroll-contain rounded-[var(--radius-token-sm)] outline-none")} {...attributes}>
    <header className="flex min-h-10 items-center gap-2 border-b border-white/10 px-3 py-1.5">
      {backAction ? <ViewerButton ref={backButton} label={backAction.label} className="text-white/70" onClick={backAction.onClick}><ArrowLeft aria-hidden="true" strokeWidth={1.5} /></ViewerButton> : null}
      <h3 className={cn("min-w-0 flex-1 truncate text-[11px] font-medium", detail ? "font-semibold" : "pl-1")} id={id} title={name}>{title}</h3>
      {deletion ? <ViewerToolAction boundary={boundary} size="compact" tone="cancel" label={deletion.label}
        disabled={!deletion.enabled} onClick={deletion.onRequest}
        data-distance-delete={deletion.kind === "distance" ? deletion.id : undefined}
        data-angle-delete={deletion.kind === "angle" ? deletion.id : undefined}
        data-circle-delete={deletion.kind === "circle" ? deletion.id : undefined}
        data-landmarks-delete={deletion.kind === "landmarks" ? true : undefined}><Trash2 aria-hidden="true" /></ViewerToolAction> : headerAction}
    </header>
    {modeSelector}
    <ViewerMeasurementSection label={valueLabel} legendAction={valueLegendAction}>{values}</ViewerMeasurementSection>
    {children}
  </section>
}

function ViewerMeasurementSection({ label, legendAction, children }: { label?: string; legendAction?: ReactNode; children: ReactNode }) {
  const id = useId()
  return <div role={label ? "group" : undefined} aria-labelledby={label ? id : undefined} className="min-w-0 px-3 py-2.5">
    {label ? <p id={id} className="mb-1 text-[10px] font-medium uppercase leading-3 text-white/50">
      {legendAction ? <span className="inline-flex items-center gap-1.5">{label}{legendAction}</span> : label}
    </p> : null}
    {children}
  </div>
}

function ViewerMeasurementAction({ boundary, label, description, icon, active, className, ...props }: Omit<ComponentProps<typeof ViewerButton>, "children"> & {
  boundary: HTMLElement | null; description?: string; icon?: ReactNode
}) {
  const id = useId()
  return <>
    <TooltipHint {...viewerTooltipProps(boundary)} content={description ?? label}>
      <span className="block min-w-0">
        <ViewerButton {...props} label={label} active={active} aria-describedby={description ? id : undefined}
          data-viewer-adjustment={props.onKeyDown ? true : undefined} title=""
          className={cn(VIEWER_MENU_ITEM_CLASS_NAME, "h-auto min-h-7 justify-start py-1 text-left text-[11px]", className)}>
          {icon}<span>{label}</span>
        </ViewerButton>
      </span>
    </TooltipHint>
    {description ? <span className="sr-only" id={id}>{description}</span> : null}
  </>
}

function ViewerMeasurementVisibility({ boundary, label, actionLabel, visible, disabled, onToggle }: {
  boundary: HTMLElement | null; label: string; actionLabel: string; visible: boolean; disabled?: boolean; onToggle: () => void
}) {
  return <div className="flex min-h-7 items-center justify-between gap-2 pl-3 text-[11px] leading-4">
    <span>{label}</span>
    <TooltipHint {...viewerTooltipProps(boundary)} content={actionLabel}>
      <span className="inline-flex">
        <ViewerButton label={actionLabel} aria-pressed={visible} disabled={disabled} onClick={onToggle} title=""
          className="size-7 [&_svg]:size-3.5">
          {visible ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
        </ViewerButton>
      </span>
    </TooltipHint>
  </div>
}

export { ViewerMeasurementCard, ViewerMeasurementSection, ViewerMeasurementAction, ViewerMeasurementVisibility }
