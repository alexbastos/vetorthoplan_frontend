"use client"

import { Crosshair, Lock, LockOpen, Plus } from "lucide-react"
import { useTranslations } from "next-intl"
import type { KeyboardEvent, ReactNode } from "react"

import { TooltipHint } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

import type { DistanceAdjustmentTarget } from "../lib/distance-line-interaction"
import type { SegmentMeasure } from "../lib/segment-measure"
import { useViewerBoundary, viewerTooltipProps } from "./viewer-tool-action"
import { ViewerButton } from "./viewer-toolbar"
import { ViewerMeasurementAction, ViewerMeasurementCard, ViewerMeasurementSection, ViewerMeasurementVisibility } from "./viewer-measurement-card"

type DistanceToolbarProps = {
  name: string; hasGeometry: boolean; editable: boolean; editing: boolean; dirty: boolean
  target: DistanceAdjustmentTarget; children: ReactNode
  onPlace: () => void; onTargetChange: (target: DistanceAdjustmentTarget) => void
  onNudge: (event: KeyboardEvent<HTMLButtonElement>, target: DistanceAdjustmentTarget) => void
  measure: SegmentMeasure; canChangeMeasure: boolean; onMeasureChange: (measure: SegmentMeasure) => void
  creating: boolean; canStartNew: boolean; onNew: () => void
  angleLock?: { locked: boolean; disabled: boolean; onToggle: () => void }
  selection: { id: string; locked: boolean; valueVisible: boolean; canEdit: boolean; canDelete: boolean
    onEdit: () => void; onToggleValue: () => void; onDelete: () => void } | null
}

function CaseImageDistanceToolbar({ name, hasGeometry, editable, editing, dirty, target, children, onPlace, onTargetChange, onNudge, selection,
  measure, canChangeMeasure, onMeasureChange, creating, canStartNew, onNew, angleLock }: DistanceToolbarProps) {
  const t = useTranslations("cases.workspace.distance"), menu = useTranslations("cases.workspace.measurementMenu")
  const { boundary, ref } = useViewerBoundary()
  const canAdjust = editing ? editable : Boolean(selection?.canEdit && !selection.locked)
  const pickTarget = (part: DistanceAdjustmentTarget) => {
    if (!editing) selection?.onEdit()
    onTargetChange(part)
  }

  return <div ref={ref} className="max-h-full max-w-full">
    <ViewerMeasurementCard title={menu("measurement")} name={name} boundary={boundary}
      data-distance-controls valueLabel={t(`measureModes.${measure}`)} values={children}
      modeSelector={<ViewerMeasurementSection label={menu("mode")}>
        <div className="grid grid-cols-[1.4fr_1fr_1fr] overflow-hidden rounded-[var(--radius-token-sm)]" role="group" aria-label={t("measureMode")}>
          {(["length", "radius", "diameter"] as const).map(part => <TooltipHint key={part} {...viewerTooltipProps(boundary)} content={t(`measureModeTips.${part}`)}>
            <ViewerButton active={measure === part} disabled={!canChangeMeasure || !hasGeometry} label={t(`measureModes.${part}`)}
              aria-description={t(`measureModeTips.${part}`)} onClick={() => onMeasureChange(part)} title=""
              className={cn("h-7 w-full min-w-0 rounded-none px-1 text-center text-[11px] font-medium leading-none focus-visible:ring-inset",
                measure !== part && "bg-[var(--color-midnight)] hover:bg-white/10")}>
              {t(`measureModes.${part}`)}
            </ViewerButton>
          </TooltipHint>)}
        </div>
      </ViewerMeasurementSection>}
      deletion={selection ? { kind: "distance", id: selection.id, label: t("deleteAction"), enabled: selection.canDelete, onRequest: selection.onDelete } : null}>
      <div className="sr-only">
        {editing && (!creating || dirty) ? <p role="status">{t(dirty ? "unsavedChanges" : "editingSaved")}</p> : null}
        {selection?.locked ? <p role="status">{t("locked")}</p> : null}
        <p>{t(editing ? hasGeometry ? "adjustHint" : "drawHint" : "pickHint")}</p>
      </div>
      <ViewerMeasurementSection label={menu("adjust")}>
        <div className="space-y-1">
          {editing && !hasGeometry ? <ViewerMeasurementAction boundary={boundary} disabled={!editable} label={t("place")}
            description={t("controlTips.place")} onClick={onPlace} icon={<Crosshair aria-hidden="true" />} /> : null}
          <div className="grid grid-cols-2 gap-1">
            {(["start", "end"] as const).map(part => <ViewerMeasurementAction key={part} boundary={boundary} active={editing && target === part}
              disabled={!canAdjust || !hasGeometry} label={t(`targets.${part}`)} description={t(`controlTips.${part}`)}
              onClick={() => pickTarget(part)} onKeyDown={event => onNudge(event, part)} className="justify-center" />)}
          </div>
        </div>
      </ViewerMeasurementSection>
      {angleLock ? <ViewerMeasurementSection label={t("angleLock.title")}>
        <div className="flex min-h-7 items-center justify-between gap-2 pl-3 text-[11px] leading-4">
          <span>{t("angleLock.label")}</span>
          <TooltipHint {...viewerTooltipProps(boundary)} content={t("angleLock.hint")}>
            <span className="inline-flex">
              <ViewerButton label={t(angleLock.locked ? "angleLock.unlock" : "angleLock.lock")}
                aria-pressed={angleLock.locked} disabled={angleLock.disabled} onClick={angleLock.onToggle} title=""
                className="size-7 [&_svg]:size-3.5">
                {angleLock.locked ? <Lock aria-hidden="true" /> : <LockOpen aria-hidden="true" />}
              </ViewerButton>
            </span>
          </TooltipHint>
        </div>
      </ViewerMeasurementSection> : null}
      {selection ? <ViewerMeasurementSection label={menu("display")}>
        <ViewerMeasurementVisibility boundary={boundary} label={menu("value")} actionLabel={t(selection.valueVisible ? "hideValue" : "showValue")}
          visible={selection.valueVisible} onToggle={selection.onToggleValue} />
      </ViewerMeasurementSection> : null}
      <div className="border-t border-white/10 px-3 py-2">
        <ViewerMeasurementAction boundary={boundary} disabled={!canStartNew} label={t("new")} description={t("newTip")}
          onClick={onNew} icon={<Plus aria-hidden="true" />} />
      </div>
    </ViewerMeasurementCard>
  </div>
}

export { CaseImageDistanceToolbar }
