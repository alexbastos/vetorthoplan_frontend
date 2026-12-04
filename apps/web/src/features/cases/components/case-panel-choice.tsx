"use client"

import type { ComponentProps, ReactNode } from "react"

import { cn } from "@/lib/utils"

function CasePanelChoice({ active = false, layout = "tile", label, children, className, ...props }: Omit<ComponentProps<"button">, "children"> & {
  active?: boolean; layout?: "tile" | "row"; label: string; children?: ReactNode
}) {
  if (layout === "row") return <button aria-pressed={active} type="button"
    className={cn("flex min-h-8 w-full min-w-0 items-center justify-between gap-3 rounded-[var(--radius-token-sm)] px-2 py-1 text-xs font-normal text-content-secondary outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0",
      active ? "bg-[var(--case-progress-label-active)] font-medium text-[var(--color-paper-white)]" : "enabled:hover:bg-muted enabled:hover:text-foreground", className)} {...props}>
    <span className="min-w-0 text-left leading-4">{label}</span>{children}
  </button>
  return <button aria-pressed={active} type="button"
    className={cn("flex h-10 min-w-0 items-center justify-center gap-2 rounded-[var(--radius-token-md)] border px-2 py-1 text-[12px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:size-3.5 [&_svg]:shrink-0",
      active ? "border-[var(--case-progress-label-active)] bg-[var(--color-surface-selected)] text-foreground" : "border-border bg-background text-content-secondary hover:bg-muted",
      className)} {...props}>
    {children}<span className="min-w-0 text-center leading-4">{label}</span>
  </button>
}

export { CasePanelChoice }
