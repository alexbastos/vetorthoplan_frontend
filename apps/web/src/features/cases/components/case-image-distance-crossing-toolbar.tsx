"use client"

import { useTranslations } from "next-intl"

import type { DistanceIntersection, DistanceQuadrant } from "../lib/distance-measurement-geometry"
import { DistanceQuadrantOptions } from "./distance-quadrant-options"
import { useViewerBoundary } from "./viewer-tool-action"
import { ViewerMeasurementCard } from "./viewer-measurement-card"

function CaseImageDistanceCrossingToolbar({ intersection, first, second, disabled, onChange, onBack }: {
  intersection: DistanceIntersection; first: number; second: number; disabled: boolean
  onChange: (quadrant: DistanceQuadrant) => void; onBack: () => void
}) {
  const t = useTranslations("cases.workspace.distance"), { boundary, ref } = useViewerBoundary()
  return <div ref={ref} className="max-h-full max-w-full">
    <ViewerMeasurementCard title={t("quadrants.title")} name={t("comparisonPairName", { first, second })} boundary={boundary}
      data-distance-crossing-controls valueLabel="" backAction={{ label: t("quadrants.back"), onClick: onBack }}
      values={<DistanceQuadrantOptions id="selected-distance-crossing" intersection={intersection} first={first} second={second}
        disabled={disabled} onChange={onChange} />}>{null}</ViewerMeasurementCard>
  </div>
}

export { CaseImageDistanceCrossingToolbar }
