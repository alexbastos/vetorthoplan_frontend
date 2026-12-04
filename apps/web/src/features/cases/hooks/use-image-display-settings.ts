"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useRef } from "react"

import { isPlanImageDeleted } from "../lib/calibration-save-state"
import { isCircleMeasure, type CircleMeasure } from "../lib/circle-result"
import { isSegmentMeasure, type SegmentMeasure } from "../lib/segment-measure"
import { casesQueryKeys as keys } from "./cases-query-keys"
import { useWorkspaceCacheValue } from "./use-workspace-draft"

type ImageDisplaySettings = { brightness: number; contrast: number; inverted: boolean; mirrored: boolean; hiddenDistanceValues?: string[]; hiddenAngleValues?: string[]
  hiddenCircleValues?: string[]; hiddenLandmarksValue?: boolean; circleMeasures?: Record<string, CircleMeasure>; segmentMeasures?: Record<string, SegmentMeasure>
  lockedLineAngles?: string[]; sawArcDegrees?: Record<string, number> }
const DEFAULT_IMAGE_DISPLAY: ImageDisplaySettings = { brightness: 100, contrast: 100, inverted: false, mirrored: false }

function useImageDisplaySettings(caseId: string, imageId: string, visual?: { commit: () => void; interaction: (active: boolean) => void }) {
  const client = useQueryClient()
  const stored = useWorkspaceCacheValue<ImageDisplaySettings>("image-display-settings", caseId, imageId)
  const scope = useRef({ client, caseId, imageId })
  scope.current = { client, caseId, imageId }
  function update(change: Partial<ImageDisplaySettings>, commit = false) {
    if (scope.current.client !== client || scope.current.caseId !== caseId || scope.current.imageId !== imageId
      || !client.getQueryState(keys.imageDisplaySettings(caseId, imageId)) || isPlanImageDeleted(client, { caseId, imageId })) return
    client.setQueryData<ImageDisplaySettings>(keys.imageDisplaySettings(caseId, imageId), current => ({ ...DEFAULT_IMAGE_DISPLAY, ...current, ...change }))
    if (commit) visual?.commit()
  }
  function setLevel(field: "brightness" | "contrast", value: number) {
    if (Number.isFinite(value)) update({ [field]: Math.max(0, Math.min(200, value)) })
  }
  return { settings: { ...DEFAULT_IMAGE_DISPLAY, ...stored }, setLevel,
    beginInteraction: () => visual?.interaction(true),
    commit: () => { visual?.interaction(false); visual?.commit() },
    setInverted: (value: boolean) => update({ inverted: value }, true),
    setMirrored: (value: boolean) => update({ mirrored: value }),
    setLandmarksValueVisible: (visible: boolean) => update({ hiddenLandmarksValue: !visible }),
    setDistanceValueVisible: (id: string, visible: boolean) => {
      const hidden = client.getQueryData<ImageDisplaySettings>(keys.imageDisplaySettings(caseId, imageId))?.hiddenDistanceValues ?? []
      update({ hiddenDistanceValues: visible ? hidden.filter(value => value !== id) : [...new Set([...hidden, id])] })
    },
    setSegmentMeasure: (id: string, measure: SegmentMeasure) => {
      if (!isSegmentMeasure(measure)) return
      const measures = client.getQueryData<ImageDisplaySettings>(keys.imageDisplaySettings(caseId, imageId))?.segmentMeasures ?? {}
      update({ segmentMeasures: { ...measures, [id.toLowerCase()]: measure } })
    },
    setLineAngleLocked: (id: string, locked: boolean) => {
      const values = client.getQueryData<ImageDisplaySettings>(keys.imageDisplaySettings(caseId, imageId))?.lockedLineAngles ?? []
      const key = id.toLowerCase(), others = values.filter(value => value.toLowerCase() !== key)
      update({ lockedLineAngles: locked ? [...others, key] : others })
    },
    /** The plan has no field for the arc opening yet, so it lasts until the page reloads. */
    setSawArc: (id: string, degrees: number) => {
      const values = client.getQueryData<ImageDisplaySettings>(keys.imageDisplaySettings(caseId, imageId))?.sawArcDegrees ?? {}
      update({ sawArcDegrees: { ...values, [id.toLowerCase()]: degrees } })
    },
    setAngleValueVisible: (id: string, visible: boolean) => {
      const hidden = client.getQueryData<ImageDisplaySettings>(keys.imageDisplaySettings(caseId, imageId))?.hiddenAngleValues ?? []
      const key = id.toLowerCase(), others = hidden.filter(value => value.toLowerCase() !== key)
      update({ hiddenAngleValues: visible ? others : [...others, key] })
    },
    setCircleValueVisible: (id: string, visible: boolean) => {
      const hidden = client.getQueryData<ImageDisplaySettings>(keys.imageDisplaySettings(caseId, imageId))?.hiddenCircleValues ?? []
      const key = id.toLowerCase(), others = hidden.filter(value => value.toLowerCase() !== key)
      update({ hiddenCircleValues: visible ? others : [...others, key] })
    },
    setCircleMeasure: (id: string, measure: CircleMeasure) => {
      if (!isCircleMeasure(measure)) return
      const measures = client.getQueryData<ImageDisplaySettings>(keys.imageDisplaySettings(caseId, imageId))?.circleMeasures ?? {}
      update({ circleMeasures: { ...measures, [id.toLowerCase()]: measure } })
    },
    reset: () => update(DEFAULT_IMAGE_DISPLAY, true),
  }
}

export { DEFAULT_IMAGE_DISPLAY, useImageDisplaySettings }
export type { ImageDisplaySettings }
export type ImageDisplayState = ReturnType<typeof useImageDisplaySettings>
