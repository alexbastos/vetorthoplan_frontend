import paper from "paper/dist/paper-core"

import { circleDiameter, type CircleHit } from "./circle-marker-interaction"
import type { DistanceOverlayLayout } from "./distance-overlay-layout"
import { PaperDistanceLayer, type DistancePaperStyle } from "./paper-distance-layer"
import type { CalibrationMarker, ImagePoint } from "../types/case-workspace"
import type { LocalMarkerScene } from "./local-marker-scene"
import { PaperMeasurementGeometry } from "./paper-measurement-geometry"
import { PaperAngleLayer, type AnglePaperStyle } from "./paper-angle-layer"
import type { AngleEditorDrawing, AngleOverlayLayout } from "./angle-overlay-layout"
import type { AnglePickObject } from "./angle-interaction"
import { calibrationLineHitTolerancePx, measurementMarkerStyle, type ViewerToolPrecision } from "./measurement-marker-style"
import { PaperCircleLayer, type CirclePaperStyle } from "./paper-circle-layer"
import type { CircleEditorDrawing, CircleOverlayLayout } from "./circle-overlay-layout"
import type { CirclePickObject } from "./circle-interaction"
import { PaperLandmarksLayer, type LandmarksPaperStyle } from "./paper-landmarks-layer"
import type { LandmarksEditorDrawing, LandmarksOverlayLayout } from "./landmarks-overlay-layout"
import type { LandmarksPointName } from "./landmarks-editor"
import { getViewerCameraProjection, transformViewerPoint, type ViewerCamera } from "./viewer-camera"
import type { DistancePlacementView } from "./distance-creation-placement"
import type { ViewerPlatform } from "./viewer-context-controller"
import type { ViewerCameraPresentation } from "./viewer-camera-presentation"
import { PaperRasterLayer } from "./paper-raster-layer"
import type { ViewerRasterInput, ViewerRasterState } from "./viewer-raster-asset"
import { PaperTploLayer, type TploPaperStyle } from "./paper-tplo-layer"
import type { TploEditorDrawing, TploOverlayLayout } from "./tplo-overlay-layout"
import type { ViewerTploSimulation } from "./tplo-preview"
import type { ViewerTploTextureState } from "./tplo-raster-composition"
import type { TploAdjustmentTarget, TploPickObject } from "./tplo-interaction"
import { hitTestTplo } from "./tplo-interaction"
import { hitTestAngle } from "./angle-interaction"
import { hitTestCircle } from "./circle-interaction"
import { hitTestLandmarks } from "./landmarks-interaction"
import { hitTestLineMarker } from "./line-marker-interaction"
import { hitTestCircleMarker } from "./circle-marker-interaction"
import { pickDistanceLine, type DistancePickLine } from "./distance-line-interaction"
import type { SceneSelection, SceneTarget } from "./scene-selection"
import { PaperSceneOrder } from "./paper-scene-order"
import { LANDMARK_POINT_NAMES } from "./landmarks-editor"
import type { LandmarksGeometry } from "./landmarks-geometry"
import { tploRotationHandle } from "./tplo-rotation"
import { tploSaw, type TploGeometry } from "./tplo-geometry"
import { updateLineEndCap } from "./paper-line-angle-lock"
import type { LineMarker } from "./line-marker-interaction"

type MarkerEndpoint = "start" | "end"
type PaperMarkerView = {
  widthPx: number; heightPx: number; width: number; height: number
  scale: number; pan: ImagePoint; mirrored: boolean
}
type PaperMarkerState = {
  selection?: SceneSelection
  calibration?: boolean
  lockAngle?: boolean
  view: PaperMarkerView; marker: CalibrationMarker | null; editable: boolean
  activePart: CircleHit; color: string; circleColor: string; circleStrokeWidth: number
  distances?: { layout: DistanceOverlayLayout; style: DistancePaperStyle }
  angles?: { layout?: AngleOverlayLayout; editor?: AngleEditorDrawing; style: AnglePaperStyle }
  circles?: { layout?: CircleOverlayLayout; editor?: CircleEditorDrawing; style: CirclePaperStyle }
  landmarks?: { layout?: LandmarksOverlayLayout; editor?: LandmarksEditorDrawing; style: LandmarksPaperStyle }
  tplo?: { layout?: TploOverlayLayout; editor?: TploEditorDrawing; simulation?: ViewerTploSimulation | null; style: TploPaperStyle }
}

/** One scene per viewer. The scene owns graphics and picking, never clinical scale or persistence. */
class PaperMarkerScene {
  private readonly scope = new paper.PaperScope()
  private readonly line: paper.Path
  private readonly circle: paper.Shape
  private readonly handles: Record<MarkerEndpoint, paper.Shape>
  private readonly endCaps: Record<MarkerEndpoint, paper.Path>
  private readonly markerGroup: paper.Group
  private readonly distances: PaperDistanceLayer
  private readonly angles: PaperAngleLayer
  private readonly circles: PaperCircleLayer
  private readonly landmarks: PaperLandmarksLayer
  private readonly raster: PaperRasterLayer
  private readonly tplo: PaperTploLayer
  private readonly order: PaperSceneOrder
  readonly measurementGeometry: PaperMeasurementGeometry
  private state: PaperMarkerState | null = null
  private expanded: MarkerEndpoint | null = null
  private toolPrecision: ViewerToolPrecision | null = null
  private localScene: LocalMarkerScene | null = null
  private unsubscribeLocal: (() => void) | undefined
  private camera: ViewerCamera | null | undefined
  private unsubscribeCamera: (() => void) | undefined
  private textMatrices = new Map<paper.PointText, paper.Matrix>()
  private textPose: string | null = null
  private presentation: ViewerCameraPresentation | null = null
  private cameraFrame = false
  private disposed = false
  private readonly onError?: () => void

  constructor(surface: HTMLCanvasElement | { width: number; height: number }, onError?: () => void) {
    this.onError = onError
    try {
      this.scope.setup("getContext" in surface ? surface : new this.scope.Size(surface.width, surface.height))
      this.scope.view.autoUpdate = false
      this.raster = new PaperRasterLayer(this.scope, () => { this.applyCamera(); this.draw() })
      this.tplo = new PaperTploLayer(this.scope, () => this.draw())
      this.measurementGeometry = new PaperMeasurementGeometry(this.scope)
      this.distances = new PaperDistanceLayer(this.scope)
      this.angles = new PaperAngleLayer(this.scope)
      this.circles = new PaperCircleLayer(this.scope)
      this.landmarks = new PaperLandmarksLayer(this.scope)
      this.circle = new this.scope.Shape.Circle({ center: [0, 0], radius: 1, name: "calibration-circle" })
      this.line = new this.scope.Path.Line({ from: [0, 0], to: [1, 0], name: "reference-line" })
      const handle = (name: MarkerEndpoint) => new this.scope.Shape.Circle({ center: [0, 0], radius: 1, name })
      this.handles = { start: handle("start"), end: handle("end") }
      this.endCaps = { start: new this.scope.Path({ name: "lineEndSemiCircle:start" }), end: new this.scope.Path({ name: "lineEndSemiCircle:end" }) }
      this.markerGroup = new this.scope.Group({ name: "active-marker", children: [this.circle, this.line,
        this.handles.start, this.handles.end, this.endCaps.start, this.endCaps.end] })
      this.order = new PaperSceneOrder(this.scope, [this.raster.root, this.tplo.root, this.distances.root,
        this.circles.root, this.landmarks.root, this.angles.root, this.distances.crossingRoot, this.markerGroup])
    } catch (error) { this.scope.remove(); throw error }
  }

  update(state: PaperMarkerState) {
    if (this.disposed) return
    // Paper's constructors use the active scope, including retained items first created during updates.
    this.scope.activate()
    this.order.restore()
    for (const [text, matrix] of this.textMatrices) if (text.isInserted()) text.matrix.set(matrix)
    this.textMatrices.clear()
    this.textPose = null
    this.state = state
    const { view, editable, color, circleColor, circleStrokeWidth } = state
    const marker = this.localScene ? this.localScene.getSnapshot().marker : state.marker
    const { scale, pan, mirrored, widthPx, heightPx, width, height } = view
    if (![scale, width, height].every(value => Number.isFinite(value) && value > 0)) {
      this.scope.project.activeLayer.visible = false
      this.draw()
      return
    }
    if (this.camera === undefined) {
      this.scope.view.viewSize = new this.scope.Size(width, height)
      const sx = mirrored ? -scale : scale
      this.scope.view.matrix.set(sx, 0, 0, scale, width / 2 + pan.x - widthPx * sx / 2,
        height / 2 + pan.y - heightPx * scale / 2)
    }
    this.distances.update(state.distances?.layout, scale, mirrored, state.distances?.style)
    this.angles.setPrecision(this.toolPrecision?.family === "angle" ? this.toolPrecision.point : null)
    this.circles.setPrecision(this.toolPrecision?.family === "circle" ? this.toolPrecision.point : null)
    this.landmarks.setPrecision(this.toolPrecision?.family === "landmarks" ? this.toolPrecision.point : null)
    this.angles.update(state.angles?.layout, state.angles?.editor, scale, mirrored,
      state.angles?.style ?? { color, fontFamily: "sans-serif" })
    this.circles.update(state.circles?.layout, state.circles?.editor, scale, mirrored,
      state.circles?.style ?? { color: circleColor, strokeWidth: circleStrokeWidth, fontFamily: "sans-serif" })
    this.landmarks.update(state.landmarks?.layout, state.landmarks?.editor, view,
      state.landmarks?.style ?? { color, fontFamily: "sans-serif" })
    this.tplo.setPrecision(this.toolPrecision?.family === "tplo" ? this.toolPrecision.point : null)
    this.tplo.update(state.tplo?.layout, state.tplo?.editor, state.tplo?.simulation, view,
      state.tplo?.style ?? { blade: color, control: color, cut: color, origin: circleColor, result: color, fontFamily: "sans-serif" })
    this.markerGroup.visible = Boolean(marker)
    if (marker) {
      const { start, end } = marker.kind === "line" ? marker : circleDiameter(marker)
      this.line.firstSegment.point.set(start.x, start.y)
      this.line.lastSegment.point.set(end.x, end.y)
      this.line.strokeColor = new this.scope.Color(color)
      this.line.strokeWidth = measurementMarkerStyle.strokeWidthPx / scale
      this.circle.visible = marker.kind === "circle"
      if (marker.kind === "circle") {
        this.circle.position = new this.scope.Point(marker.center)
        this.circle.radius = marker.radiusPx
        this.circle.strokeColor = new this.scope.Color(circleColor)
        this.circle.strokeWidth = circleStrokeWidth / scale
        // A nearly transparent fill makes the interior available to Paper's hit testing.
        this.circle.fillColor = new this.scope.Color(0, 0, 0, 0.001)
      }
      for (const endpoint of ["start", "end"] as const) {
        const item = this.handles[endpoint]
        item.visible = editable
        item.position = new this.scope.Point(endpoint === "start" ? start : end)
        item.radius = (this.expanded === endpoint ? measurementMarkerStyle.precisionRadiusPx : measurementMarkerStyle.handleRadiusPx) / scale
        item.strokeWidth = measurementMarkerStyle.strokeWidthPx / scale
        const angleLocked = Boolean(state.lockAngle && marker.kind === "line" && !state.calibration)
        item.strokeColor = angleLocked ? null : new this.scope.Color(color)
        if (item.strokeColor) item.strokeColor.alpha = state.activePart === endpoint || this.expanded === endpoint ? 1 : 0.75
        item.fillColor = new this.scope.Color(color)
        item.fillColor.alpha = 0.02
        const cap = this.endCaps[endpoint]
        cap.visible = editable && angleLocked
        if (cap.visible) updateLineEndCap(this.scope, cap, endpoint === "start" ? start : end,
          endpoint === "start" ? end : start, item.radius, color, item.strokeWidth)
      }
    }
    this.scope.project.activeLayer.visible = Boolean(this.raster.root.visible || this.tplo.root.visible || marker || this.distances.root.visible || this.angles.root.visible
      || this.circles.root.visible || this.landmarks.root.visible)
    this.applyCamera()
    this.draw()
  }

  setRaster(input: ViewerRasterInput | null, listener?: (state: ViewerRasterState | null) => void,
    simulation: ViewerTploSimulation | null = null, textureListener?: (state: ViewerTploTextureState | null) => void) {
    if (this.disposed) return
    this.raster.update(input, listener, simulation, textureListener)
  }

  getRasterState() { return this.disposed ? null : this.raster.getState() }

  resetInteraction() { if (this.disposed) return; this.expanded = null; this.toolPrecision = null; if (this.state) this.update(this.state) }

  toggleToolPrecision(target: ViewerToolPrecision) {
    if (this.disposed) return
    this.toolPrecision = this.toolPrecision?.family === target.family && this.toolPrecision.point === target.point ? null : target
    if (this.state) this.update(this.state)
  }

  circlePrecisionTarget(point: ImagePoint) { return this.disposed ? null : this.circles.precisionTarget(point) }

  isPrecisionTarget(point: ImagePoint) {
    if (this.disposed) return false
    if (this.expanded && this.hitTest(point) === this.expanded) return true
    const target = this.toolPrecision
    return Boolean(target && (target.family === "angle" ? this.angles.hitTest(point) === target.point
      : target.family === "circle" ? this.circles.precisionTarget(point) === target.point
      : target.family === "tplo" ? this.tplo.sawPart(point) === target.point
      : this.landmarks.hitTest(point) === target.point))
  }

  hasPlacementControl(point: ImagePoint) {
    if (this.disposed || !this.state) return false
    const scale = this.camera?.scale ?? this.state.view.scale
    if (!(scale > 0)) return false
    const names = [
      ...(this.state.angles?.editor?.placement ? [0, 1, 2].map(index => `angle-placement-point:${index}`) : []),
      ...(this.state.circles?.editor?.placement ? [0, 1].map(index => `circle-placement-point:${index}`) : []),
      ...(this.state.landmarks?.editor?.placement ? LANDMARK_POINT_NAMES.map(name => `active-tpa:${name}`) : []),
      ...(this.state.tplo?.editor?.editable && this.state.tplo.editor.placement?.step === "edge" ? ["active-tplo:center"] : []),
    ]
    const at = new this.scope.Point(point)
    return names.some(name => {
      const item = this.scope.project.getItem({ name })
      const tolerance = name === "active-tplo:center" ? 8 / scale : 0
      return item?.visible && Boolean(item.hitTest(at, { fill: true, stroke: true, tolerance }))
    })
  }

  pickDistance(point: ImagePoint, allowed: readonly DistancePickLine[], selectedId: string | null) {
    const input = this.pickingInput(point)
    return input ? pickDistanceLine(input.point, allowed, selectedId, input.rect, input.view) : null
  }

  pickDistanceCrossing(point: ImagePoint) {
    if (this.disposed) return null
    const crossing = this.distances.pickCrossing(point), selection = this.state?.selection
    if (crossing && selection && selection.family !== "distance" && selection.family !== "crossing"
      && this.hitTestItem(point, 5, (item, type) => item.isDescendant(this.order.foreground)
        && !(type === "fill" && (item.data.interior || (item.fillColor?.alpha ?? 1) < 0.01)))) return null
    return crossing
  }

  projectLineEndpoint(marker: LineMarker, endpoint: MarkerEndpoint, point: ImagePoint) {
    return this.disposed || !this.state ? null
      : this.measurementGeometry.projectLineEndpoint(marker, endpoint, point, this.state.view)
  }

  private pickingInput(point: ImagePoint) {
    const view = this.state?.view, scale = this.camera?.scale ?? view?.scale ?? 0
    if (this.disposed || !view || !(scale > 0)) return null
    return { view, scale, point: { x: point.x * scale, y: point.y * scale },
      rect: { left: 0, top: 0, width: view.widthPx * scale, height: view.heightPx * scale } }
  }

  navigationHits(point: ImagePoint) {
    const input = this.pickingInput(point), state = this.state
    if (!input || !state) return null
    const { point: at, rect, view } = input
    const marker = this.localScene ? this.localScene.getSnapshot().marker : state.marker
    const angle = state.angles?.editor?.geometry, circle = state.circles?.editor?.geometry
    const landmarks = state.landmarks?.editor?.geometry, tplo = state.tplo?.editor
    return {
      marker: this.hitTest(point) ?? (marker?.kind === "line" ? hitTestLineMarker(at, marker, rect, view.widthPx, view.heightPx)
        : marker?.kind === "circle" ? hitTestCircleMarker(at, marker, rect, view.widthPx, view.heightPx, { diameterHandles: true }) : null),
      angle: this.angles.hitTest(point) ?? (angle ? hitTestAngle(at, angle, rect, view, measurementMarkerStyle.handleRadiusPx) : null),
      circle: this.circles.hitTest(point) ?? (circle ? hitTestCircle(at, circle, rect, view, measurementMarkerStyle.handleRadiusPx) : null),
      landmarks: this.landmarks.hitTest(point) ?? (landmarks ? hitTestLandmarks(at, landmarks, rect, view) : null),
      tplo: this.tplo.hitTest(point) ?? (tplo?.geometry && !(tplo.editable && tploSaw(tplo.geometry)) ? hitTestTplo(at, tplo.geometry, rect, view, tplo.focusedPart) : null),
    }
  }

  blocksZoom(point: ImagePoint) {
    const input = this.pickingInput(point), state = this.state
    if (!input || !state) return true
    if (this.pickDistanceCrossing(point) || this.hasNavigationTarget(point)) return true
    const { point: at, rect, view } = input
    const marker = this.localScene ? this.localScene.getSnapshot().marker : state.marker
    if (marker?.kind === "line" && hitTestLineMarker(at, marker, rect, view.widthPx, view.heightPx)) return true
    if (marker?.kind === "circle" && hitTestCircleMarker(at, marker, rect, view.widthPx, view.heightPx, { diameterHandles: true })) return true
    if (state.distances?.layout.lines.some(line => hitTestLineMarker(at, { kind: "line", start: line.start, end: line.end }, rect, view.widthPx, view.heightPx))) return true
    const angle = state.angles?.editor?.geometry
    if (angle && hitTestAngle(at, angle, rect, view, measurementMarkerStyle.handleRadiusPx)) return true
    if (state.angles?.layout?.items.some(item => hitTestAngle(at, item.geometry, rect, view, 12))) return true
    const circle = state.circles?.editor?.geometry
    if (circle && hitTestCircle(at, circle, rect, view, measurementMarkerStyle.handleRadiusPx)) return true
    if (state.circles?.layout?.items.some(item => hitTestCircle(at, item.geometry, rect, view, 12))) return true
    const landmarks = state.landmarks?.editor?.geometry
    if (landmarks && hitTestLandmarks(at, landmarks, rect, view)) return true
    const points = state.landmarks?.layout?.points
    if (points?.length === 4) {
      const geometry = Object.fromEntries(LANDMARK_POINT_NAMES.map(name => [name, points.find(point => point.name === name)?.point])) as LandmarksGeometry
      if (LANDMARK_POINT_NAMES.every(name => geometry[name]) && hitTestLandmarks(at, geometry, rect, view)) return true
    }
    const tplo = state.tplo?.editor
    if (tplo?.geometry && hitTestTplo(at, tplo.geometry, rect, view, tplo.focusedPart)) return true
    if (state.tplo?.layout?.items.some(item => hitTestTplo(at, item.geometry, rect, view))) return true
    const handle = tplo?.geometry && tplo.rotation && tploRotationHandle(tplo.geometry, tplo.rotation.degrees, input.scale)
    return Boolean(handle && Math.hypot(point.x - handle.x, point.y - handle.y) * input.scale <= 12)
  }

  private draw() {
    if (this.disposed) return
    try {
      this.order.update(this.foregroundItems())
      if (this.presentation && !this.cameraFrame) this.presentation.invalidate()
      else this.scope.view.update()
    } catch { this.fail() }
  }

  private foregroundItems(): paper.Item[] {
    const state = this.state, selection = state?.selection
    let items: paper.Item[] = []
    if (selection?.family === "distance") items = this.distances.selectionItems([selection.id])
    else if (selection?.family === "crossing") {
      const ids = state?.distances?.layout.lines.filter(line => line.highlighted).map(line => line.id) ?? []
      items = this.distances.selectionItems(ids, selection.id)
    } else if (selection?.family === "angle") items = this.angles.selectionItems(selection.id)
    else if (selection?.family === "circle") items = this.circles.selectionItems(selection.id)
    else if (selection?.family === "tplo") items = this.tplo.selectionItems(selection.id)
    else if (selection?.family === "landmarks") items = [this.landmarks.root]
    if (state?.calibration || selection?.family === "distance" || selection?.family === "crossing" || state?.selection === undefined) {
      items.push(this.markerGroup)
    }
    return items
  }

  isAvailable() { return !this.disposed }

  private fail() { if (this.disposed) return; this.remove(); this.onError?.() }

  bindCamera(presentation: ViewerCameraPresentation | null) {
    if (this.disposed) return
    this.unsubscribeCamera?.()
    this.presentation = presentation
    this.unsubscribeCamera = presentation?.subscribe(camera => {
      this.camera = camera
      this.cameraFrame = true
      try {
        if (camera && this.state && (this.state.view.scale !== camera.scale || this.state.view.mirrored !== camera.mirrored)) {
          this.update({ ...this.state, view: { ...this.state.view, scale: camera.scale, mirrored: camera.mirrored } })
        } else { this.applyCamera(); this.scope.view.update() }
      } catch { this.fail() } finally {
        this.cameraFrame = false
      }
    })
  }

  /** Read the effective presentation, including a pose awaiting its next RAF.
   * This is Paper's inverse viewport AABB and matrix rotation without flushing
   * animation, changing the camera, or creating another View/canvas. */
  distancePlacementView(platform: ViewerPlatform): DistancePlacementView | null {
    if (this.disposed || !this.presentation) return null
    const camera = this.presentation.getSnapshot()
    const projection = camera && getViewerCameraProjection(camera)
    if (!camera || !projection) return null
    const { width, height } = camera.viewport
    const corners = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: 0, y: height }, { x: width, y: height }]
      .map(point => transformViewerPoint(projection.inverse, point))
    const points = corners.filter(point => point !== null)
    if (points.length !== 4) return null
    const x = Math.min(...points.map(point => point.x)), y = Math.min(...points.map(point => point.y))
    const { a, b, c, d, tx, ty } = projection.matrix
    return { bounds: { x, y, width: Math.max(...points.map(point => point.x)) - x,
      height: Math.max(...points.map(point => point.y)) - y },
      rotation: new this.scope.Matrix(a, b, c, d, tx, ty).rotation,
      image: { ...camera.image }, referenceScale: camera.referenceScale, platform }
  }

  /** Camera-only movement never reconstructs clinical paths or calculates label layout. */
  private applyCamera() {
    if (this.camera === undefined) return
    const view = this.camera && getViewerCameraProjection(this.camera)
    if (!view || !this.camera) { this.scope.project.activeLayer.visible = false; return }
    const { a, b, c, d, tx, ty } = view.matrix
    this.scope.view.viewSize = new this.scope.Size(this.camera.viewport.width, this.camera.viewport.height)
    this.scope.view.matrix.set(a, b, c, d, tx, ty)
    if (this.state) this.scope.project.activeLayer.visible = Boolean(this.raster.root.visible || this.tplo.root.visible || this.markerGroup.visible || this.distances.root.visible
      || this.angles.root.visible || this.circles.root.visible || this.landmarks.root.visible)
    const pose = `${this.camera.rotation}:${this.camera.mirrored}`
    if (this.textPose === pose) return
    this.textPose = pose
    for (const item of this.scope.project.getItems({ class: this.scope.PointText })) {
      const text = item as paper.PointText
      let base = this.textMatrices.get(text)
      if (!base) { base = text.matrix.clone(); this.textMatrices.set(text, base) }
      text.matrix.set(base)
      const anchor = text.data.cameraAnchor
      text.rotate((this.camera.mirrored ? 1 : -1) * this.camera.rotation,
        anchor && Number.isFinite(anchor.x) && Number.isFinite(anchor.y) ? new this.scope.Point(anchor) : text.position)
    }
  }

  hitTestAngle(point: ImagePoint) { return this.disposed ? null : this.angles.hitTest(point) }
  /** Null returns to the geometry of the open editor. */
  previewSaw(geometry: TploGeometry | null, stretchPx?: number) {
    if (this.disposed) return
    this.scope.activate()
    if (this.tplo.previewSaw(geometry, stretchPx)) this.draw()
  }
  sawPart(point: ImagePoint) { return this.disposed ? null : this.tplo.sawPart(point) }
  hitTestTplo(point: ImagePoint, preferred?: TploAdjustmentTarget, candidate?: TploGeometry | null) {
    return this.disposed ? null : this.tplo.hitTest(point, preferred, candidate)
  }
  pickTplo(point: ImagePoint, allowed: readonly TploPickObject[], selectedId: string | null, preferred?: TploAdjustmentTarget) {
    return this.disposed ? null : this.tplo.pick(point, allowed, selectedId, preferred)
  }
  hasNavigationTarget(point: ImagePoint) {
    if (this.disposed) return false
    return Boolean(this.hitTest(point) || this.angles.hitTest(point) || this.circles.hitTest(point) || this.landmarks.hitTest(point) || this.tplo.hitTest(point)
      || this.scope.project?.hitTest(new this.scope.Point(point), { fill: true, stroke: true, segments: true, tolerance: 0 }))
  }
  /** Topmost saved object drawn under the point, in Paper's visual order. Items that only assist another object are skipped.
   * Inside the selected object, the empty interior of another one does not take the pointer. */
  navigationTarget(point: ImagePoint, tolerancePx: number, drawnOnly = false): SceneTarget | null {
    const hit = this.hitTestItem(point, tolerancePx, (item, type) => Boolean(this.ownerOf(item)) && !(drawnOnly && item.data.interior && type === "fill"))
    return hit ? this.ownerOf(hit) : null
  }
  /** Whether the open editor has a stroke, handle or label drawn under the point, rather than only its empty interior. */
  drawsEditorAt(point: ImagePoint, tolerancePx: number) {
    return Boolean(this.hitTestItem(point, tolerancePx, item => {
      for (let current: paper.Item | null = item; current; current = current.parent) if (current.name?.startsWith("active-")) return true
      return false
    }))
  }
  private hitTestItem(point: ImagePoint, tolerancePx: number, accepts: (item: paper.Item, type: string) => boolean): paper.Item | null {
    if (this.disposed) return null
    const scale = this.camera?.scale ?? this.state?.view.scale ?? 0
    if (!(scale > 0)) return null
    return this.scope.project?.hitTest(new this.scope.Point(point), { fill: true, stroke: true, tolerance: tolerancePx / scale,
      match: (hit: paper.HitResult) => accepts(hit.item, hit.type) })?.item ?? null
  }
  private ownerOf(item: paper.Item): SceneTarget | null {
    let target: SceneTarget | null = null
    for (let current: paper.Item | null = item; current; current = current.parent) {
      const match = /^(distance|angle|circle|tplo):(.+)$/.exec(current.name ?? "")
      if (match) target = { family: match[1] as "distance" | "angle" | "circle" | "tplo", id: match[2] }
      else if (current.name === "landmarks") target = { family: "landmarks" }
      else if (current.name === "tplo-simulation-contour" && current.data.id) target = { family: "tplo", id: current.data.id }
    }
    return target
  }
  hitTestCircle(point: ImagePoint) { return this.disposed ? null : this.circles.hitTest(point) }
  hitTestLandmarks(point: ImagePoint, preferred?: LandmarksPointName) { return this.disposed ? null : this.landmarks.hitTest(point, preferred) }

  pickCircle(point: ImagePoint, allowed: readonly CirclePickObject[], selectedId: string | null) {
    return this.disposed ? null : this.circles.pick(point, allowed, selectedId)
  }

  pickAngle(point: ImagePoint, allowed: readonly AnglePickObject[], selectedId: string | null) {
    return this.disposed ? null : this.angles.pick(point, allowed, selectedId)
  }

  hitTest(point: ImagePoint): CircleHit {
    if (this.disposed) return null
    const state = this.state
    const marker = this.localScene ? this.localScene.getSnapshot().marker : state?.marker
    if (!state || !marker || !state.editable || state.view.scale <= 0) return null
    const at = new this.scope.Point(point), tolerance = 1 / state.view.scale
    // Small calibration balls still need an interior target, even when their endpoint rings overlap.
    if (marker.kind === "circle" && at.getDistance(this.circle.position) < marker.radiusPx * 0.4) return "body"
    // Prefer the closest endpoint when precision controls overlap on short references.
    const hits = (["start", "end"] as const).filter(endpoint => this.handles[endpoint].hitTest(at, { fill: true, stroke: true, tolerance: 0 }))
    if (hits.length) return hits.sort((a, b) => this.handles[a].position.getDistance(at) - this.handles[b].position.getDistance(at))[0]
    // Paper includes half the stroke in its hit area; keep the existing CSS-pixel body/edge tolerances.
    if (marker.kind === "line") return this.line.hitTest(at, { stroke: true,
      tolerance: (state.calibration ? calibrationLineHitTolerancePx : 7) * tolerance }) ? "body" : null
    if (this.circle.hitTest(at, { stroke: true, tolerance: Math.max(0, 10 - state.circleStrokeWidth / 2) * tolerance })) return "edge"
    return this.circle.hitTest(at, { fill: true, tolerance: 0 }) ? "body" : null
  }

  togglePrecision(endpoint: MarkerEndpoint) {
    if (this.disposed) return
    this.expanded = this.expanded === endpoint ? null : endpoint
    if (this.state) this.update(this.state)
  }

  bindLocalScene(scene: LocalMarkerScene | null) {
    if (this.disposed) return
    if (this.localScene === scene) return
    this.unsubscribeLocal?.()
    this.localScene = scene
    this.unsubscribeLocal = scene?.subscribe(() => this.updateLocalGeometry())
  }

  private updateLocalGeometry() {
    if (this.disposed) return
    const state = this.state
    if (!state || !this.localScene || state.view.scale <= 0) return
    const marker = this.localScene.getSnapshot().marker
    this.markerGroup.visible = Boolean(marker)
    if (marker) {
      const { start, end } = marker.kind === "line" ? marker : circleDiameter(marker)
      this.line.firstSegment.point.set(start.x, start.y)
      this.line.lastSegment.point.set(end.x, end.y)
      this.handles.start.position = new this.scope.Point(start)
      this.handles.end.position = new this.scope.Point(end)
      if (marker.kind === "line" && state.lockAngle && !state.calibration) {
        for (const endpoint of ["start", "end"] as const) updateLineEndCap(this.scope, this.endCaps[endpoint],
          endpoint === "start" ? start : end, endpoint === "start" ? end : start,
          (this.expanded === endpoint ? measurementMarkerStyle.precisionRadiusPx : measurementMarkerStyle.handleRadiusPx) / state.view.scale,
          state.color, this.handles[endpoint].strokeWidth)
      }
      this.circle.visible = marker.kind === "circle"
      if (marker.kind === "circle") {
        this.circle.position = new this.scope.Point(marker.center)
        this.circle.radius = marker.radiusPx
      }
    }
    this.draw()
  }

  remove() {
    if (this.disposed) return
    this.disposed = true
    this.unsubscribeCamera?.(); this.unsubscribeLocal?.(); this.raster.remove(); this.tplo.stopMotion(); this.presentation = null
    this.textMatrices.clear(); this.measurementGeometry.remove(); this.scope.remove()
    this.state = this.localScene = null; this.camera = null
    this.unsubscribeCamera = this.unsubscribeLocal = undefined
  }
}

export { PaperMarkerScene }
export type { PaperMarkerState, PaperMarkerView }
