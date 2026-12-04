"use client"

import { Plus, RefreshCw, Scissors } from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import { useId, useState, type ReactNode } from "react"

import { SAW_RADII_MM } from "../lib/crescentic-saw"
import { formatDistanceLength } from "../lib/distance-format"
import type { TploRadiusResult } from "../lib/tplo-geometry"
import { RulerSlider } from "./ruler-slider"
import { ViewerMeasurementAction, ViewerMeasurementCard } from "./viewer-measurement-card"
import { useViewerBoundary } from "./viewer-tool-action"

// Evenly spaced along the catalog, so each label sits under its own size.
const RULER_SIZES = [0, 3, 6, 9, 12].map(index => SAW_RADII_MM[index])
const RULER_THEME = "mt-1 [--background:var(--color-midnight)] [--border:rgb(255_255_255/0.2)] [--case-progress-label-active:var(--color-sage-500)] [--color-content-secondary:rgb(255_255_255/0.6)]"

function CaseImageSawControls({ name, radiusMm, canEdit, stale, deletion, readFailure, onInteraction, onRadiusChange, onCut, newAction }: {
  name: string; radiusMm: number | null; canEdit: boolean; stale: boolean; deletion: ReactNode
  readFailure?: { canRetry: boolean; onRetry: () => void }
  /** One drag of the ruler is one step to undo. */
  onInteraction: (active: boolean) => void
  onRadiusChange: (radiusMm: number) => TploRadiusResult["status"]
  onCut: () => void; newAction: { enabled: boolean; onCreate: () => void }
}) {
  const t = useTranslations("cases.workspace.tplo"), format = useFormatter(), id = useId(), { boundary, ref } = useViewerBoundary()
  const [outside, setOutside] = useState(false)
  // A size outside the catalog stays as saved until the ruler moves.
  const index = radiusMm === null ? 0 : SAW_RADII_MM.reduce((best, value, at) => Math.abs(value - radiusMm) < Math.abs(SAW_RADII_MM[best] - radiusMm) ? at : best, 0)
  const value = radiusMm === null ? "—" : formatDistanceLength(radiusMm, format.number)
  return <div ref={ref} className="max-h-full max-w-full">
    <ViewerMeasurementCard title={t("title")} name={name} boundary={boundary} headerAction={deletion} valueLabel={t("geometry.radius")} data-saw-controls
      values={<>
        <output className="block font-data text-xs font-medium tabular-nums text-white">{value}</output>
        <RulerSlider rulerClassName={RULER_THEME} progress={index / (SAW_RADII_MM.length - 1) * 100} labels={RULER_SIZES.map(size => format.number(size))}
          min={0} max={SAW_RADII_MM.length - 1} step={1} value={index} disabled={!canEdit || radiusMm === null} unset={radiusMm === null}
          aria-label={t("saw.radius")} aria-valuetext={value} aria-describedby={outside ? `${id}-error` : undefined}
          className="disabled:cursor-default disabled:opacity-40"
          onPointerDown={() => onInteraction(true)} onPointerUp={() => onInteraction(false)} onPointerCancel={() => onInteraction(false)} onBlur={() => onInteraction(false)}
          onChange={event => setOutside(onRadiusChange(SAW_RADII_MM[Number(event.target.value)]) === "out-of-bounds")} />
        {outside ? <p role="alert" className="mt-2 text-[11px] leading-4 text-[var(--color-coral-500)]" id={`${id}-error`}>{t("saw.outside")}</p> : null}
      </>}>
      {stale ? <p role="status" className="px-3 py-2 text-[11px] leading-4 text-white/70">{t("recovery.conflict")}</p> : null}
      <div className="space-y-1 border-t border-white/10 p-1">
        <ViewerMeasurementAction boundary={boundary} label={t("saw.cut")} description={t("saw.cutTip")} disabled={!canEdit} onClick={onCut} icon={<Scissors aria-hidden="true" />} />
        <ViewerMeasurementAction boundary={boundary} label={t("saw.new")} disabled={!newAction.enabled} onClick={newAction.onCreate} icon={<Plus aria-hidden="true" />} />
        {readFailure ? <ViewerMeasurementAction boundary={boundary} label={t("read.retry")} description={t("read.retryTip")}
          disabled={!readFailure.canRetry} onClick={readFailure.onRetry} icon={<RefreshCw aria-hidden="true" />} /> : null}
      </div>
    </ViewerMeasurementCard>
  </div>
}

export { CaseImageSawControls }
