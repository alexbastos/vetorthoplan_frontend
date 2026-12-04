"use client"

import { useRef, useSyncExternalStore } from "react"
import { useTranslations } from "next-intl"

import type { WorkspaceViewerState } from "../lib/workspace-viewer-state"
import type { WorkspacePlanSaving } from "../lib/workspace-plan-saving"
import type { WorkspaceHistory } from "../lib/workspace-history"
import { useViewerNotification } from "../hooks/use-viewer-notification"

function PlanNotification({ controller }: { controller: WorkspacePlanSaving }) {
  const current = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot).phase
  // A new attempt after a failure is not another notice. Only its outcome changes what is shown.
  const settled = useRef(current)
  if (current !== "saving") settled.current = current
  const phase = settled.current
  const t = useTranslations("cases.workspace.viewer.planSaving")
  // One notice per failed set, whatever tools its changes came from.
  useViewerNotification(controller, phase === "error" || phase === "conflict" || phase === "uncertain" ? {
    kind: "error", title: t("title"), description: t(phase), persistent: false,
  } : null)
  return null
}

function VisualNotification({ controller }: { controller: WorkspaceViewerState }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot)
  const t = useTranslations("cases.workspace.viewer.visualState")
  // Routine dirty/saving/waiting transitions belong to the background writer.
  // Recovery actions remain available in the toolbar after a transient error toast.
  const label = state.incompatible ? "incompatible" : state.phase === "conflict" ? "conflict"
    : state.phase === "error" ? "error" : null
  useViewerNotification(controller, label ? {
    kind: "error", title: t("title"), description: t(label), persistent: false,
  } : null)
  return null
}

function HistoryNotification({ controller }: { controller: WorkspaceHistory }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot)
  const t = useTranslations("cases.workspace.viewer.history")
  const visible = state.canCheck || state.canRetry || state.canDiscard
  useViewerNotification(controller, visible ? {
    kind: "error", title: t("title"), description: t(state.reason === "conflict" ? "conflict" : state.reason === "uncertain" ? "uncertain" : "error"), persistent: false,
  } : null)
  return null
}

function ViewerNotifications({ planSaving, viewerState, history }: {
  planSaving?: WorkspacePlanSaving; viewerState?: WorkspaceViewerState; history?: WorkspaceHistory
}) {
  return <>
    {planSaving ? <PlanNotification controller={planSaving} /> : null}
    {viewerState ? <VisualNotification controller={viewerState} /> : null}
    {history ? <HistoryNotification controller={history} /> : null}
  </>
}

export { ViewerNotifications }
