import type paper from "paper/dist/paper-core"

import { ViewerRasterAsset, rasterPixelMap, type ViewerRasterInput, type ViewerRasterState, type ViewerRasterFrame } from "./viewer-raster-asset"
import { createTploRasterParts, type ViewerTploTextureState } from "./tplo-raster-composition"
import type { ViewerTploSimulation } from "./tplo-preview"

class PaperRasterLayer {
  readonly root: paper.Group
  private raster: paper.Raster | null = null
  private fragment: paper.Raster | null = null
  private frame: ViewerRasterFrame | null = null
  private input: ViewerRasterInput | null = null
  private simulation: ViewerTploSimulation | null = null
  private parts: { frame: ViewerRasterFrame; key: string; source: HTMLCanvasElement; fragment: HTMLCanvasElement } | null = null
  private compositionFailed = false
  private textureState: ViewerTploTextureState | null = null
  private textureListener: ((state: ViewerTploTextureState | null) => void) | undefined
  private listener: ((state: ViewerRasterState | null) => void) | undefined
  private readonly asset: ViewerRasterAsset
  private readonly scope: paper.PaperScope
  private readonly invalidate: () => void

  constructor(scope: paper.PaperScope, invalidate: () => void) {
    this.scope = scope
    this.invalidate = invalidate
    this.root = new scope.Group({ name: "viewer-raster", locked: true, visible: false })
    this.root.sendToBack()
    this.asset = new ViewerRasterAsset(frame => { this.present(frame); invalidate() }, state => {
      this.listener?.(state); this.emitTexture()
    })
  }

  update(input: ViewerRasterInput | null, listener?: (state: ViewerRasterState | null) => void,
    simulation: ViewerTploSimulation | null = null, textureListener?: (state: ViewerTploTextureState | null) => void) {
    this.listener = listener
    this.textureListener = textureListener
    const changed = JSON.stringify(simulation) !== JSON.stringify(this.simulation)
    this.simulation = simulation; this.input = input
    this.asset.update(input)
    if (changed && this.frame) { this.present(this.frame); this.invalidate() }
    this.emitTexture()
  }

  private present(frame: ViewerRasterFrame | null) {
    this.scope.activate()
    if (!frame) {
      this.raster?.remove(); this.fragment?.remove(); this.raster = this.fragment = null
      this.frame = this.parts = null; this.root.visible = false; this.compositionFailed = false
      return
    }
    this.compositionFailed = false
    if (this.simulation) {
      try {
        const key = JSON.stringify(this.simulation.originPointsPx)
        if (!this.parts || this.parts.frame !== frame || this.parts.key !== key) {
          const parts = createTploRasterParts(frame, this.simulation.originPointsPx)
          const raster = this.createRaster(parts.source, frame, "radiograph")
          let fragment: paper.Raster
          try { fragment = this.createRaster(parts.fragment, frame, "tplo-fragment-texture") }
          catch (error) { raster.remove(); throw error }
          this.raster?.remove(); this.fragment?.remove()
          this.raster = raster; this.fragment = fragment
          this.root.addChildren([raster, fragment])
          this.parts = { ...parts, key, frame }
        }
        const matrix = this.simulation.matrix
        if (matrix.length !== 2 || matrix.some(row => row.length !== 3 || row.some(value => !Number.isFinite(value)))) {
          throw new Error("TPLO_TEXTURE_MATRIX_INVALID")
        }
        const [[a, c, tx], [b, d, ty]] = matrix
        const map = rasterPixelMap(frame, this.parts.fragment.width, this.parts.fragment.height)!
        this.fragment!.matrix.set(a * map.scaleX, b * map.scaleX, c * map.scaleY, d * map.scaleY,
          a * map.centerX + c * map.centerY + tx, b * map.centerX + d * map.centerY + ty)
        this.fragment!.data = { id: this.simulation.id, source: this.simulation.source }
        this.frame = frame; this.root.visible = true; return
      } catch { this.compositionFailed = true }
    }
    if (this.frame !== frame || this.fragment || !this.raster) {
      const raster = this.createRaster(frame.canvas, frame, "radiograph")
      this.raster?.remove(); this.fragment?.remove()
      this.raster = raster; this.fragment = null; this.root.addChild(raster)
    }
    this.frame = frame; this.parts = null; this.root.visible = true
  }

  private createRaster(canvas: HTMLCanvasElement, frame: ViewerRasterFrame, name: string) {
    const { widthPx, heightPx } = frame
    const map = rasterPixelMap({ widthPx, heightPx }, canvas.width, canvas.height)
    if (!map) throw new Error("RASTER_DIMENSIONS_INVALID")
    const raster = new this.scope.Raster({ insert: false, name })
    try {
      raster.image = canvas
      raster.matrix.set(map.scaleX, 0, 0, map.scaleY, map.centerX, map.centerY)
    } catch (error) { raster.remove(); throw error }
    return raster
  }

  private emitTexture() {
    const state = this.asset.getState(), input = this.input
    const next: ViewerTploTextureState | null = input && this.simulation ? {
      owner: JSON.stringify([input.owner, input.url, this.simulation.id, input.attempt ?? 0]),
      status: state?.status === "loading" ? "loading" : state?.status === "error" || this.compositionFailed
        ? "error" : state?.status === "ready" && this.frame ? "ready" : "loading",
    } : null
    if (JSON.stringify(next) === JSON.stringify(this.textureState)) return
    this.textureState = next; this.textureListener?.(next)
  }

  getState() { return this.asset.getState() }
  remove() {
    this.asset.remove(); this.listener = this.textureListener = undefined
    this.raster?.remove(); this.fragment?.remove(); this.raster = this.fragment = null
    this.frame = this.parts = this.input = this.simulation = null; this.root.remove()
  }
}

export { PaperRasterLayer }
