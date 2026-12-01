type ViewerRasterInput = {
  owner: string; url: string; widthPx: number; heightPx: number
  previewWidthPx?: number; previewHeightPx?: number; attempt?: number
  brightness: number; contrast: number; inverted: boolean
}
type ViewerRasterState = {
  owner: string; url: string; status: "loading" | "ready" | "error"; retained: boolean
  error?: "load" | "pixels" | "dimensions" | "context"
}
type ViewerRasterFrame = { canvas: HTMLCanvasElement; widthPx: number; heightPx: number }
type RasterDependencies = { image: () => HTMLImageElement; canvas: () => HTMLCanvasElement }

function rasterPixelMap(input: Pick<ViewerRasterInput, "widthPx" | "heightPx" | "previewWidthPx" | "previewHeightPx">, width: number, height: number) {
  const { widthPx, heightPx, previewWidthPx, previewHeightPx } = input
  if (![widthPx, heightPx, width, height].every(value => Number.isFinite(value) && value > 0)
    || previewWidthPx !== undefined && previewWidthPx !== width || previewHeightPx !== undefined && previewHeightPx !== height) return null
  const shorter = widthPx >= heightPx ? width * heightPx / widthPx : height * widthPx / heightPx
  const actual = widthPx >= heightPx ? height : width
  const rounded = Math.abs(shorter - Math.round(shorter)) < 1e-10 ? Math.round(shorter) : shorter
  if (actual !== Math.floor(rounded) && actual !== Math.ceil(rounded)) return null
  return { scaleX: widthPx / width, scaleY: heightPx / height, centerX: widthPx / 2, centerY: heightPx / 2 }
}

function rasterColorTable(brightness: number, contrast: number, inverted: boolean) {
  const level = (value: number) => Number.isFinite(value) ? Math.max(0, Math.min(200, value)) / 100 : 1
  const b = level(brightness), c = level(contrast), clamp = (value: number) => Math.max(0, Math.min(1, value))
  const table = new Uint8ClampedArray(256)
  for (let value = 0; value < 256; value++) {
    const bright = clamp(value / 255 * b), contrasted = clamp((bright - 0.5) * c + 0.5)
    table[value] = (inverted ? 1 - contrasted : contrasted) * 255
  }
  return table
}

function applyRasterColors(source: Uint8ClampedArray, output: Uint8ClampedArray, table: Uint8ClampedArray) {
  for (let index = 0; index < source.length; index += 4) {
    output[index] = table[source[index]]
    output[index + 1] = table[source[index + 1]]
    output[index + 2] = table[source[index + 2]]
    output[index + 3] = source[index + 3]
  }
}

class ViewerRasterAsset {
  private input: ViewerRasterInput | null = null
  private source: { url: string; pixels: ImageData } | null = null
  private frame: ViewerRasterFrame | null = null
  private pending: HTMLImageElement | null = null
  private generation = 0
  private disposed = false
  private settings = ""
  private state: ViewerRasterState | null = null
  private readonly onFrame: (frame: ViewerRasterFrame | null) => void
  private readonly onState: (state: ViewerRasterState | null) => void
  private readonly dependencies: RasterDependencies

  constructor(onFrame: (frame: ViewerRasterFrame | null) => void, onState: (state: ViewerRasterState | null) => void,
    dependencies: RasterDependencies = { image: () => document.createElement("img"), canvas: () => document.createElement("canvas") }) {
    this.onFrame = onFrame; this.onState = onState; this.dependencies = dependencies
  }

  getState() { return this.state }

  update(input: ViewerRasterInput | null) {
    if (this.disposed || JSON.stringify(input) === JSON.stringify(this.input)) return
    const previous = this.input
    this.input = input && { ...input }
    const sameImage = input && previous && input.owner === previous.owner
      && input.widthPx === previous.widthPx && input.heightPx === previous.heightPx
    if (!sameImage) {
      this.cancel(); this.source = null; this.settings = ""; this.frame = null; this.onFrame(null)
    }
    if (!input) { this.emit(null); return }
    const requestChanged = !sameImage || input.url !== previous?.url || input.attempt !== previous?.attempt
      || input.previewWidthPx !== previous?.previewWidthPx || input.previewHeightPx !== previous?.previewHeightPx
    if (requestChanged) {
      this.cancel()
      this.emit({ owner: input.owner, url: input.url, status: "loading", retained: Boolean(this.frame) })
    }
    if (this.source) {
      try { this.present() } catch { this.fail("context"); return }
    }
    if (!requestChanged) {
      if (this.source?.url === input.url && !this.pending) this.emit({ owner: input.owner, url: input.url, status: "ready", retained: true })
      return
    }
    const generation = this.generation
    let image: HTMLImageElement
    try { image = this.dependencies.image() } catch { this.fail("context"); return }
    this.pending = image
    image.crossOrigin = "anonymous"
    image.referrerPolicy = "no-referrer"
    image.decoding = "async"
    const current = () => !this.disposed && generation === this.generation && this.pending === image
    image.onerror = () => { if (current()) { this.cancel(); this.fail("load") } }
    image.onload = () => {
      const finish = () => {
        if (!current() || !this.input) return
        const latest = this.input, width = image.naturalWidth, height = image.naturalHeight
        if (!rasterPixelMap(latest, width, height)) { this.cancel(); this.fail("dimensions"); return }
        let pixels: ImageData
        try {
          const canvas = this.dependencies.canvas()
          canvas.width = width; canvas.height = height
          const context = canvas.getContext("2d", { willReadFrequently: true })
          if (!context) { this.cancel(); this.fail("context"); return }
          context.drawImage(image, 0, 0)
          pixels = context.getImageData(0, 0, width, height)
          canvas.width = 0; canvas.height = 0
        } catch { this.cancel(); this.fail("pixels"); return }
        this.cancel()
        const previousSource = this.source
        this.source = { url: latest.url, pixels }; this.settings = ""
        try { this.present() }
        catch { this.source = previousSource; this.fail("context"); return }
        this.emit({ owner: latest.owner, url: latest.url, status: "ready", retained: true })
      }
      if (typeof image.decode === "function") void image.decode().then(finish, () => {
        if (current()) { this.cancel(); this.fail("load") }
      })
      else finish()
    }
    try { image.src = input.url } catch { this.cancel(); this.fail("load") }
  }

  private present() {
    if (!this.source || !this.input) return
    const { brightness, contrast, inverted, widthPx, heightPx } = this.input
    const settings = JSON.stringify([brightness, contrast, inverted])
    if (this.settings === settings && this.frame) return
    const { pixels } = this.source, canvas = this.dependencies.canvas()
    canvas.width = pixels.width; canvas.height = pixels.height
    const context = canvas.getContext("2d")
    if (!context) throw new Error("RASTER_CONTEXT_UNAVAILABLE")
    const output = context.createImageData(pixels.width, pixels.height)
    applyRasterColors(pixels.data, output.data, rasterColorTable(brightness, contrast, inverted))
    context.putImageData(output, 0, 0)
    const frame = { canvas, widthPx, heightPx }
    this.onFrame(frame)
    this.settings = settings
    this.frame = frame
  }

  private fail(error: NonNullable<ViewerRasterState["error"]>) {
    if (this.input) this.emit({ owner: this.input.owner, url: this.input.url, status: "error", retained: Boolean(this.frame), error })
  }

  private emit(state: ViewerRasterState | null) {
    if (JSON.stringify(state) === JSON.stringify(this.state)) return
    this.state = state; this.onState(state)
  }

  private cancel() {
    this.generation++
    if (this.pending) { this.pending.onload = null; this.pending.onerror = null; this.pending.src = ""; this.pending = null }
  }

  remove() {
    this.disposed = true; this.cancel(); this.input = null; this.source = null; this.frame = null; this.settings = ""
  }
}

export { ViewerRasterAsset, rasterPixelMap, rasterColorTable, applyRasterColors }
export type { ViewerRasterInput, ViewerRasterState, ViewerRasterFrame }
