"use client"

import { useFormatter, useTranslations } from "next-intl"
import { useId } from "react"

import { formatMeasuringLength } from "../lib/distance-format"
import type { SavedDistance } from "../lib/distance-result"
import type { DistancePreview } from "../lib/distance-preview"
import { segmentMeasureFor, type SegmentMeasure } from "../lib/segment-measure"

function CaseImageDistanceValues({ distances, selectedId, dirtyId, preview, measures, showLineNames }: {
  distances: readonly SavedDistance[]; selectedId: string | null
  dirtyId?: string | null; preview?: DistancePreview | null
  measures?: Readonly<Record<string, SegmentMeasure>>; showLineNames: boolean
}) {
  const t = useTranslations("cases.workspace.distance"), format = useFormatter(), id = useId()
  const selected = distances.find(({ line }) => line.id === selectedId)
  const currentPreview = preview?.id === selectedId || preview && !distances.some(({ line }) => line.id === preview.id) ? preview : null
  const entryId = currentPreview?.id ?? selected?.line.id
  const index = distances.findIndex(({ line }) => line.id === entryId)
  const number = index < 0 ? distances.length + 1 : index + 1
  const dirty = selected?.line.id === dirtyId
  const value = currentPreview ? formatMeasuringLength(currentPreview.lengthMm, format.number)
    : selected && !dirty && selected.result.status === "available" ? formatMeasuringLength(selected.result.lengthMm, format.number) : "—"
  const description = currentPreview || !dirty && selected?.result.status === "available" && selected.result.preview ? t("previewValue") : dirty ? t("unsavedChanges")
    : selected?.result.status === "unavailable" ? t("unavailable") + ". " + t(`unavailableReasons.${selected.result.reason}`) : null
  const name = selected?.line.label?.trim() || t("defaultName", { index: number })
  const measure = segmentMeasureFor(entryId ?? "", measures)
  const showName = showLineNames || distances.length > 1
  return <ul aria-label={t("list")} className="min-w-0 text-white">
    <li className="min-w-0">
      <output tabIndex={-1} aria-labelledby={entryId ? id + "-name " + id + "-value" : undefined}
        aria-describedby={description ? id + "-reason" : undefined} data-distance-row={selected?.line.id}
        data-distance-preview={currentPreview ? true : undefined} title={entryId ? name + ": " + value : undefined}
        className="flex h-7 w-full min-w-0 items-center justify-center rounded-[var(--radius-token-sm)] bg-white/10 px-3 text-center font-data text-[11px] font-semibold tabular-nums">
        <span id={id + "-value"}>{measure !== "length" ? <span className="sr-only">{t(`measureModes.${measure}`)} </span> : null}{value}</span>
      </output>
      {entryId ? <p id={id + "-name"} title={name} className={showName ? "mt-1 truncate px-1 text-left font-data text-[10px] leading-3.5 text-white/50" : "sr-only"}>
        {showName ? t("lineLabel", { index: number }) : name}
        {showName ? <span className="sr-only"> ({name})</span> : null}
      </p> : null}
      {description ? <span className="sr-only" id={id + "-reason"}>{description}</span> : null}
    </li>
  </ul>
}

export { CaseImageDistanceValues }
