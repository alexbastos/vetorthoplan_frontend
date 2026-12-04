"use client"

import { CircleAlert } from "lucide-react"
import { DropdownMenu } from "radix-ui"
import { useEffect, useRef, useSyncExternalStore } from "react"
import { useTranslations } from "next-intl"

import type { WorkspaceViewerState } from "../lib/workspace-viewer-state"
import type { WorkspacePlanSaving } from "../lib/workspace-plan-saving"
import type { WorkspaceHistory } from "../lib/workspace-history"
import { ViewerButton, VIEWER_MENU_ITEM_CLASS_NAME, VIEWER_MENU_SURFACE_CLASS_NAME } from "./viewer-toolbar"

type RecoveryOwners = { planSaving?: WorkspacePlanSaving; viewerState?: WorkspaceViewerState; history?: WorkspaceHistory }
type RecoveryAction = { label: string; run: () => unknown }
const noSubscription = () => () => {}
const noSnapshot = () => undefined

/** Recovery belongs to the editor, never to a toast's lifetime or callbacks. */
function ViewerRecoveryMenu({ portalContainer, ...owners }: RecoveryOwners & { portalContainer?: HTMLElement | null }) {
  const t = useTranslations("cases.workspace.viewer")
  const saving = useSyncExternalStore(owners.planSaving?.subscribe ?? noSubscription, owners.planSaving?.getSnapshot ?? noSnapshot, noSnapshot)
  const visual = useSyncExternalStore(owners.viewerState?.subscribe ?? noSubscription, owners.viewerState?.getSnapshot ?? noSnapshot, noSnapshot)
  const history = useSyncExternalStore(owners.history?.subscribe ?? noSubscription, owners.history?.getSnapshot ?? noSnapshot, noSnapshot)
  const current = useRef(owners), mounted = useRef(false)
  current.current = owners
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const groups: { key: keyof RecoveryOwners; owner: object; title: string; actions: RecoveryAction[] }[] = []
  if (owners.planSaving && saving) {
    const controller = owners.planSaving
    groups.push({ key: "planSaving", owner: controller, title: t("planSaving.title"), actions: [
      ...(saving.phase === "uncertain" ? [{ label: t("planSaving.check"), run: () => controller.check() }] : []),
      ...(saving.phase === "error" ? [{ label: t("planSaving.retry"), run: () => controller.flush() }] : []),
      ...(saving.phase === "error" || saving.phase === "conflict" ? [{ label: t("planSaving.discard"), run: () => controller.discard() }] : []),
    ] })
  }
  if (owners.viewerState && visual) {
    const controller = owners.viewerState
    groups.push({ key: "viewerState", owner: controller, title: t("visualState.title"), actions: [
      ...(visual.canRetry ? [{ label: t("visualState.retry"), run: () => controller.retry() }] : []),
      ...(visual.canDiscard ? [{ label: t("visualState.discard"), run: () => controller.discard() }] : []),
    ] })
  }
  if (owners.history && history) {
    const controller = owners.history
    groups.push({ key: "history", owner: controller, title: t("history.title"), actions: [
      ...(history.canCheck ? [{ label: t("history.check"), run: () => controller.recover(true) }] : []),
      ...(history.canRetry ? [{ label: t("history.retry"), run: () => controller.recover(false) }] : []),
      ...(history.canDiscard ? [{ label: t("history.discard"), run: () => controller.discard() }] : []),
    ] })
  }
  const available = groups.filter(group => group.actions.length)
  if (!available.length) return null
  return <DropdownMenu.Root>
    <DropdownMenu.Trigger asChild>
      <ViewerButton label={t("recoveryMenu")} className="size-8" data-viewer-recovery><CircleAlert aria-hidden="true" /></ViewerButton>
    </DropdownMenu.Trigger>
    <DropdownMenu.Portal container={portalContainer}>
      <DropdownMenu.Content aria-label={t("recoveryMenu")} align="end" sideOffset={8} collisionPadding={8}
        className={`${VIEWER_MENU_SURFACE_CLASS_NAME} z-50 max-h-[min(24rem,80vh)] min-w-56 max-w-[calc(100vw-1rem)] overflow-y-auto p-1`}>
        {available.map(group => <DropdownMenu.Group key={group.key}>
          <DropdownMenu.Label className="px-3 py-2 text-[11px] text-white/60">{group.title}</DropdownMenu.Label>
          {group.actions.map(action => <DropdownMenu.Item key={action.label} className={`${VIEWER_MENU_ITEM_CLASS_NAME} cursor-default data-[highlighted]:bg-white/10`}
            onSelect={() => { if (mounted.current && current.current[group.key] === group.owner) void action.run() }}>{action.label}</DropdownMenu.Item>)}
        </DropdownMenu.Group>)}
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>
}

export { ViewerRecoveryMenu }
