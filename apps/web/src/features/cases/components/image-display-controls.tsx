"use client"

import { FlipHorizontal2 } from "lucide-react"
import { useTranslations } from "next-intl"

import { Button } from "@/components/ui/button"
import type { ImageDisplayState } from "../hooks/use-image-display-settings"

function ImageMirrorControl({ display, disabled }: { display: ImageDisplayState; disabled?: boolean }) {
  const t = useTranslations("cases.workspace.image")
  return <Button aria-pressed={display.settings.mirrored}
    className={`h-[1.875rem] w-full justify-between rounded-[var(--radius-token-md)] px-2 text-[12px] font-normal ${display.settings.mirrored ? "bg-[var(--color-surface-selected)]" : ""}`}
    disabled={disabled} onClick={() => display.setMirrored(!display.settings.mirrored)} size="sm" type="button" variant="ghost">
    <span>{t("mirror")}</span><FlipHorizontal2 aria-hidden="true" />
  </Button>
}

function ImageInvertControl({ display, disabled }: { display: ImageDisplayState; disabled?: boolean }) {
  const t = useTranslations("cases.workspace.image")
  const checked = display.settings.inverted
  return <div className="flex items-center justify-between gap-3">
    <span className="text-[12px] text-content-secondary">{t("invert")}</span>
    <button aria-checked={checked} aria-label={t("invert")}
      className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full border outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40 ${checked ? "border-[var(--case-progress-label-active)] bg-[var(--case-progress-label-active)]" : "border-border bg-muted"}`}
      disabled={disabled} onClick={() => display.setInverted(!checked)} role="switch" type="button">
      <span aria-hidden="true" className={`absolute top-1/2 left-0.5 size-3.5 -translate-y-1/2 rounded-full transition-transform motion-reduce:transition-none ${checked ? "translate-x-4 bg-white" : "bg-[var(--color-icon-active-default)]"}`} />
    </button>
  </div>
}

export { ImageMirrorControl, ImageInvertControl }
