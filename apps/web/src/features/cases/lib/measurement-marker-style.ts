/** Screen pixels, independent of image resolution and camera zoom. */
const measurementMarkerStyle = { handleRadiusPx: 20, precisionRadiusPx: 100, strokeWidthPx: 2 } as const
const calibrationLineHitTolerancePx = 20
const angularMarkerStyle = { radiusPx: 20, fillOpacity: 0.1, strokeWidthPx: 2 } as const
type ViewerToolPrecision =
  | { family: "angle"; point: "start" | "vertex" | "end" }
  | { family: "circle"; point: "center" | "edge" }
  | { family: "landmarks"; point: LandmarksPointName }

export { measurementMarkerStyle, angularMarkerStyle, calibrationLineHitTolerancePx }
export type { ViewerToolPrecision }
import type { LandmarksPointName } from "./landmarks-editor"
