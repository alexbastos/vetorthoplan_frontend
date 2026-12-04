"use client"

import { useFormatter, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { formatCrossingAngle } from "../lib/distance-crossing-format"
import type { DistanceIntersection, DistanceQuadrant } from "../lib/distance-measurement-geometry"
import { VIEWER_MENU_ACTIVE_CLASS_NAME, VIEWER_MENU_ITEM_CLASS_NAME } from "./viewer-toolbar"

function DistanceQuadrantOptions({ id, intersection, first, second, disabled, onChange }: {
  id: string; intersection: DistanceIntersection; first: number; second: number; disabled: boolean
  onChange: (quadrant: DistanceQuadrant) => void
}) {
  const t = useTranslations("cases.workspace.distance"), angleTitle = useTranslations("cases.workspace.angle"), format = useFormatter()
  const selectedAngle = formatCrossingAngle(intersection.sectors[intersection.quadrant - 1].sweep * 180 / Math.PI, format.number)
  return <div id={id} className="min-w-0" data-distance-quadrants>
    <p className="mb-1 text-[10px] font-medium uppercase leading-3 text-white/50">{angleTitle("title")}</p>
    <div role="group" aria-label={t("quadrants.group", { first, second })} className="grid grid-cols-4 overflow-hidden rounded-[var(--radius-token-sm)]">
      {([1, 2, 3, 4] as const).map(value => {
        const angle = formatCrossingAngle(intersection.sectors[value - 1].sweep * 180 / Math.PI, format.number)
        return <button key={value} type="button" aria-pressed={intersection.quadrant === value} disabled={disabled}
          aria-label={t("quadrants.option", { quadrant: value, angle })}
          title={t("quadrants.label", { quadrant: value })}
          className={cn(VIEWER_MENU_ITEM_CLASS_NAME, "h-7 min-h-7 min-w-0 justify-center rounded-none px-1 text-[11px] focus-visible:ring-inset",
            intersection.quadrant === value ? VIEWER_MENU_ACTIVE_CLASS_NAME : "bg-white/5")}
          onClick={() => onChange(value)}>
          <span aria-hidden="true">{value}</span>
        </button>
      })}
    </div>
    <output aria-label={angleTitle("title")} className="mt-2 flex h-7 items-center justify-center rounded-[var(--radius-token-sm)] bg-white/5 font-data text-[11px] font-semibold tabular-nums">{selectedAngle}</output>
    <p className="mt-1 px-1 text-left font-data text-[10px] leading-3.5 text-white/50">{t("comparisonPairName", { first, second })}</p>
  </div>
}

export { DistanceQuadrantOptions }
