"use client"

import { useSyncExternalStore } from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import type { WorkspaceViewerState } from "../lib/workspace-viewer-state"

function ViewerVisualStateControls({ controller, className }: { controller: WorkspaceViewerState; className?: string }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot)
  const t = useTranslations("cases.workspace.viewer.visualState")
  if (!state.dirty && !state.saving && !state.incompatible && !state.canCheck && !state.canRetry && !state.canDiscard) return null
  const label = state.incompatible ? "incompatible" : state.saving ? "saving" : state.phase === "conflict" ? "conflict"
    : state.phase === "uncertain" ? "uncertain" : state.phase === "error" ? "error" : state.waiting ? "waiting" : "unsaved"
  const actionClass = "rounded-[var(--radius-token-sm)] px-2 py-1 text-white underline outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:no-underline disabled:opacity-40"
  return <div role="status" className={cn("flex flex-wrap items-center justify-center gap-2 px-3 pb-1 text-center text-xs text-white/80", className)}>
    <span>{t(label)}</span>
    {state.canSave ? <button type="button" className={actionClass} onClick={() => void controller.flush()}>{t("save")}</button> : null}
    {state.canCheck ? <button type="button" className={actionClass} onClick={() => void controller.recover(true)}>{t("check")}</button> : null}
    {state.canRetry ? <button type="button" className={actionClass} onClick={() => void controller.recover(false)}>{t("retry")}</button> : null}
    {state.canDiscard ? <button type="button" className={actionClass} onClick={() => controller.discard()}>{t("discard")}</button> : null}
  </div>
}

export { ViewerVisualStateControls }
