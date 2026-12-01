"use client"

import { DropdownMenu } from "radix-ui"
import { Download, Hand, Maximize2, Minimize2, RotateCw } from "lucide-react"
import type { KeyboardEvent, ReactNode } from "react"

import { cn } from "@/lib/utils"
import { ViewerButton } from "./viewer-toolbar"

type ViewerTopToolbarProps = {
  label: string; tool: "mark" | "pan"; toolActive: boolean; readOnly: boolean; disabled: boolean
  markLabel: string; panLabel: string; panHint: string; toolsLabel: string
  onMark: () => void; onPan: () => void
  downloadLabel: string; downloadHint: string; downloadDisabled: boolean; downloading: boolean; onDownload: () => void
  reloadLabel: string; reloadHint: string; reloadDisabled: boolean; reloading: boolean; onReload: () => void
  fullscreenLabel: string; fullscreen: boolean; onFullscreen: () => void
  portalContainer: HTMLElement | null
}

const actionClass = "size-8 rounded-[var(--radius-token-sm)] text-[var(--color-paper-white)] hover:bg-white/10 focus-visible:ring-[var(--case-progress-label-active)] [&_svg]:size-4"
const menuItemClass = "flex min-h-8 cursor-default items-center gap-2 rounded-[var(--radius-token-sm)] px-3 text-xs outline-none data-[highlighted]:bg-white/10 data-[disabled]:opacity-40 [&_svg]:size-4"

function SelectionIcon() {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none">
    <path fill="currentColor" d="M4.586 4.586a2 2 0 0 1 2.005-.497l.14.05 13 5.107a2 2 0 0 1 1.267 1.779v.159a2 2 0 0 1-1.26 1.782l-.15.053-5.024 1.545-1.545 5.024a2 2 0 0 1-1.677 1.398l-.158.012a2 2 0 0 1-1.938-1.267l-5.107-13a2 2 0 0 1 .447-2.145m1.78.484a1 1 0 0 0-1.073.223l-.097.112a1 1 0 0 0-.127.96l5.108 13a1 1 0 0 0 .811.628l.158.006a1 1 0 0 0 .859-.558l.058-.147 1.7-5.53 5.531-1.701a1 1 0 0 0 .687-.76l.018-.157a1 1 0 0 0-.492-.9l-.142-.069z" />
  </svg>
}

function ToolbarAction({ label, hint, children, ...props }: Parameters<typeof ViewerButton>[0] & { hint?: string; children: ReactNode }) {
  return <ViewerButton {...props} label={label} title={hint ?? label} className={actionClass}>{children}</ViewerButton>
}

function moveToolbarFocus(event: KeyboardEvent<HTMLDivElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return
  const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")]
  const index = buttons.indexOf(event.target as HTMLButtonElement)
  if (index < 0) return
  const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
    : (index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length
  buttons[next]?.focus()
  event.preventDefault(); event.stopPropagation()
}

function ViewerTopToolbar(props: ViewerTopToolbarProps) {
  const mark = props.tool === "mark", toolLabel = mark ? props.markLabel : props.panLabel
  return <div role="toolbar" aria-label={props.label} aria-orientation="horizontal" onKeyDown={moveToolbarFocus}
    className="flex max-w-full shrink-0 items-center gap-0.5 rounded-[var(--radius-token-md)] border border-white/10 bg-[var(--color-midnight)] p-0.5 text-[var(--color-paper-white)] shadow-sm">
    <div role="group" aria-label={props.toolsLabel} className={cn("flex shrink-0 items-center rounded-[var(--radius-token-sm)]", props.toolActive && "bg-[var(--case-progress-label-active)] text-[var(--color-paper-white)]")}>
      <ViewerButton label={toolLabel} title={mark ? toolLabel : props.panHint} disabled={props.disabled} active={props.toolActive}
        onClick={mark ? props.onMark : props.onPan}
        className={cn(actionClass, props.toolActive && "bg-transparent text-inherit hover:bg-black/10")}>
        {mark ? <SelectionIcon /> : <Hand aria-hidden="true" strokeWidth={1.5} />}
      </ViewerButton>
      {!props.readOnly ? <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button type="button" aria-label={props.toolsLabel} title={props.toolsLabel} disabled={props.disabled}
            className="flex h-8 w-5 shrink-0 items-center justify-center rounded-[var(--radius-token-sm)] outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-[var(--case-progress-label-active)] disabled:opacity-40">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M13.647 10.647a.5.5 0 0 1 .707.707l-2.5 2.5a.5.5 0 0 1-.707 0l-2.5-2.5a.5.5 0 0 1 .707-.707l2.146 2.146z" /></svg>
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal container={props.portalContainer}>
          <DropdownMenu.Content align="start" sideOffset={8} collisionPadding={8}
            className="z-50 min-w-52 rounded-[var(--radius-token-md)] border border-white/10 bg-[var(--color-midnight)] p-1 text-[var(--color-paper-white)] shadow-md">
            <DropdownMenu.RadioGroup value={props.tool} onValueChange={value => { if (value === "mark") props.onMark(); else props.onPan() }}>
              <DropdownMenu.RadioItem value="mark" disabled={props.disabled} className={menuItemClass}>
                <SelectionIcon /><span className="flex-1">{props.markLabel}</span><DropdownMenu.ItemIndicator aria-hidden="true">✓</DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
              <DropdownMenu.RadioItem value="pan" disabled={props.disabled} className={menuItemClass}>
                <Hand aria-hidden="true" strokeWidth={1.5} /><span className="flex-1">{props.panLabel}</span><DropdownMenu.ItemIndicator aria-hidden="true">✓</DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            </DropdownMenu.RadioGroup>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root> : null}
    </div>
    <span role="separator" aria-orientation="vertical" className="mx-0.5 h-4 w-px shrink-0 bg-white/10" />
    <ToolbarAction label={props.downloadLabel} hint={props.downloadHint} disabled={props.downloadDisabled} loading={props.downloading} onClick={props.onDownload}>
      <Download aria-hidden="true" strokeWidth={1.5} />
    </ToolbarAction>
    <ToolbarAction label={props.reloadLabel} hint={props.reloadHint} disabled={props.reloadDisabled} loading={props.reloading} onClick={props.onReload}>
      <RotateCw aria-hidden="true" strokeWidth={1.5} />
    </ToolbarAction>
    <ToolbarAction label={props.fullscreenLabel} disabled={props.disabled} onClick={props.onFullscreen}>
      {props.fullscreen ? <Minimize2 aria-hidden="true" strokeWidth={1.5} /> : <Maximize2 aria-hidden="true" strokeWidth={1.5} />}
    </ToolbarAction>
  </div>
}

export { ViewerTopToolbar }
