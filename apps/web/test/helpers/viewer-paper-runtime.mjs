import paper from "paper/dist/paper-core.js"

function installViewerPaperRuntime(window, Scene) {
  const scopes = new WeakMap(), active = new Set(), dimensions = new Map()
  const setup = paper.PaperScope.prototype.setup, remove = paper.PaperScope.prototype.remove
  const setRaster = Scene.prototype.setRaster, create = window.document.createElement.bind(window.document)
  let mode = "ready", setups = 0
  paper.PaperScope.prototype.setup = function (surface) {
    const value = setup.call(this, surface)
    if (surface?.tagName === "CANVAS") { scopes.set(surface, this); active.add(this); setups++ }
    return value
  }
  paper.PaperScope.prototype.remove = function () { active.delete(this); return remove.call(this) }
  Scene.prototype.setRaster = function (input, ...args) {
    if (input) dimensions.set(input.url, { width: input.previewWidthPx ?? input.widthPx, height: input.previewHeightPx ?? input.heightPx })
    return setRaster.call(this, input, ...args)
  }
  window.document.createElement = (tag, options) => {
    const element = create(tag, options)
    if (tag === "img") {
      let source = ""
      Object.defineProperties(element, {
        naturalWidth: { configurable: true, get: () => dimensions.get(source)?.width ?? 1 },
        naturalHeight: { configurable: true, get: () => dimensions.get(source)?.height ?? 1 },
        src: { configurable: true, get: () => source, set: value => {
          source = value; element.setAttribute("src", value)
          if (value && mode !== "pending") queueMicrotask(() => {
            if (source !== value) return
            element.dispatchEvent(new window.Event(mode === "error" ? "error" : "load"))
          })
        } },
      })
      element.decode = async () => {}
    }
    return element
  }
  const context = () => ({ drawImage() {}, setTransform() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {},
    getImageData: (x, y, width, height) => ({ width, height, data: new Uint8ClampedArray([100, 100, 100, 255]) }),
    createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(4) }), putImageData() {} })
  const originalContext = window.HTMLCanvasElement.prototype.getContext
  window.HTMLCanvasElement.prototype.getContext = context
  return {
    getScope: canvas => scopes.get(canvas), activeScopes: active, setupCount: () => setups,
    setMode: value => { mode = value },
    matrix(view) {
      const scope = scopes.get(view.container.querySelector("canvas"))
      const matrix = scope?.view.matrix
      return matrix ? `matrix(${matrix.a},${matrix.b},${matrix.c},${matrix.d},${matrix.tx},${matrix.ty})` : ""
    },
    item(view, name) { return scopes.get(view.container.querySelector("canvas"))?.project.getItem({ name }) },
    async ready(view, { waitFor, act, assert }) {
      if (!view.container?.querySelector("[data-calibration-viewport]")) return
      await waitFor(() => assert.ok(view.container.querySelector("[data-calibration-viewport]")?.getAttribute("aria-disabled") === "false"
        || view.container.querySelector('[data-viewer-renderer-state="error"]')), { timeout: 5000, onTimeout: error => error })
      await act(async () => { await new Promise(resolve => window.requestAnimationFrame(resolve)) })
    },
    projectFixturePoint(surface, x, y, rect) {
      const scope = scopes.get(surface.querySelector("canvas")), raster = scope?.project.getItem({ name: "radiograph" })
      if (!scope || !raster) return { x, y }
      const matrix = scope.view.matrix, mirrored = matrix.a * matrix.d - matrix.b * matrix.c < 0
      const fraction = (x - rect.left) / rect.width, origin = surface.getBoundingClientRect()
      const point = scope.view.projectToView({ x: (mirrored ? 1 - fraction : fraction) * raster.bounds.width,
        y: (y - rect.top) / rect.height * raster.bounds.height })
      return { x: origin.left + point.x, y: origin.top + point.y }
    },
    restore() {
      paper.PaperScope.prototype.setup = setup; paper.PaperScope.prototype.remove = remove
      Scene.prototype.setRaster = setRaster; window.document.createElement = create
      window.HTMLCanvasElement.prototype.getContext = originalContext
    },
  }
}

export { installViewerPaperRuntime }
