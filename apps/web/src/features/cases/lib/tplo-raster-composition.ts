import type { ImagePoint } from "../types/case-workspace"
import type { ViewerRasterFrame } from "./viewer-raster-asset"

function createTploRasterParts(frame: ViewerRasterFrame, points: readonly ImagePoint[],
  createCanvas: () => HTMLCanvasElement = () => document.createElement("canvas")) {
  if (points.length < 3 || points.length > 500 || points.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
    throw new Error("TPLO_TEXTURE_CONTOUR_INVALID")
  }
  const mask = (operation: "destination-out" | "destination-in") => {
    const canvas = createCanvas()
    canvas.width = frame.canvas.width; canvas.height = frame.canvas.height
    const context = canvas.getContext("2d")
    if (!context) throw new Error("TPLO_TEXTURE_CONTEXT_UNAVAILABLE")
    context.drawImage(frame.canvas, 0, 0)
    context.setTransform(canvas.width / frame.widthPx, 0, 0, canvas.height / frame.heightPx, 0, 0)
    context.globalCompositeOperation = operation
    context.fillStyle = "#000000"
    context.beginPath()
    points.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y))
    context.closePath(); context.fill("nonzero")
    return canvas
  }
  return { source: mask("destination-out"), fragment: mask("destination-in") }
}

type ViewerTploTextureState = { owner: string; status: "loading" | "ready" | "error" }

export { createTploRasterParts }
export type { ViewerTploTextureState }
