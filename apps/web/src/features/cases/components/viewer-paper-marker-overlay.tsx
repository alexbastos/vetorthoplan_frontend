"use client"

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react"
import { useFormatter, useTranslations } from "next-intl"

import type { PaperMarkerScene, PaperMarkerState } from "../lib/paper-marker-scene"
import { layoutDistanceOverlay, type DistanceOverlayData } from "../lib/distance-overlay-layout"
import { formatDistanceLength, formatMeasuringLength } from "../lib/distance-format"
import { formatCrossingAngle } from "../lib/distance-crossing-format"
import type { LocalMarkerScene } from "../lib/local-marker-scene"
import type { ViewerCameraPresentation } from "../lib/viewer-camera-presentation"
import type { DistanceMeasurementGeometry } from "../lib/distance-measurement-geometry"
import { layoutAngleOverlay, type AngleEditorDrawing, type AngleOverlayData } from "../lib/angle-overlay-layout"
import { formatAngleDegrees } from "../lib/angle-format"
import { layoutCircleOverlay, type CircleEditorDrawing, type CircleOverlayData } from "../lib/circle-overlay-layout"
import { layoutLandmarksOverlay, type LandmarksEditorDrawing, type LandmarksOverlayData } from "../lib/landmarks-overlay-layout"
import type { ViewerRasterInput, ViewerRasterState } from "../lib/viewer-raster-asset"
import { layoutTploOverlay, type TploEditorDrawing, type TploOverlayData } from "../lib/tplo-overlay-layout"
import type { ViewerTploSimulation } from "../lib/tplo-preview"
import type { ViewerTploTextureState } from "../lib/tplo-raster-composition"

type Props = Omit<PaperMarkerState, "color" | "circleColor" | "circleStrokeWidth" | "distances" | "angles" | "circles" | "landmarks" | "tplo"> & {
  sceneRef: RefObject<PaperMarkerScene | null>; onReady: (ready: boolean) => void
  distanceOverlay?: DistanceOverlayData; activeGesture?: boolean
  angleOverlay?: AngleOverlayData; angleEditor?: AngleEditorDrawing
  circleOverlay?: CircleOverlayData; circleEditor?: CircleEditorDrawing
  landmarksOverlay?: LandmarksOverlayData; landmarksEditor?: LandmarksEditorDrawing
  tploOverlay?: TploOverlayData; tploEditor?: TploEditorDrawing; simulation?: ViewerTploSimulation | null
  onTextureState?: (state: ViewerTploTextureState | null) => void
  localScene?: LocalMarkerScene | null
  cameraPresentation?: ViewerCameraPresentation
  interactionKey?: string
  raster?: ViewerRasterInput | null
  onRasterState?: (state: ViewerRasterState | null) => void
  onUnavailable?: () => void
  onMeasurementGeometryReady?: (geometry: DistanceMeasurementGeometry | null) => void
}

/** Every family stays drawn while another is edited. Only a change in its own data rebuilds its labels. */
function useOverlayData<Overlay extends object>(next: Overlay | undefined): Overlay | undefined {
  const current = useRef(next)
  const previous = current.current
  if (!previous || !next || Object.keys({ ...previous, ...next }).some(name => {
    const key = name as keyof Overlay
    return previous[key] !== next[key] && typeof next[key] !== "function"
  })) current.current = next
  return current.current
}

function ViewerPaperMarkerOverlay({ sceneRef, onReady, distanceOverlay: distanceData, angleOverlay: angleData, angleEditor, circleOverlay: circleData, circleEditor, landmarksOverlay: landmarksData, landmarksEditor, tploOverlay: tploData, tploEditor, simulation, onTextureState, activeGesture, localScene, onMeasurementGeometryReady, cameraPresentation, interactionKey, raster, onRasterState, onUnavailable, ...state }: Props) {
  const distanceOverlay = useOverlayData(distanceData), angleOverlay = useOverlayData(angleData), circleOverlay = useOverlayData(circleData)
  const landmarksOverlay = useOverlayData(landmarksData), tploOverlay = useOverlayData(tploData)
  const format = useFormatter()
  const t = useTranslations("cases.workspace.distance")
  const tAngle = useTranslations("cases.workspace.angle")
  const tCircle = useTranslations("cases.workspace.circle")
  const tLandmarks = useTranslations("cases.workspace.landmarks")
  const tTplo = useTranslations("cases.workspace.tplo")
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [scene, setScene] = useState<PaperMarkerScene | null>(null)
  const [fontRevision, setFontRevision] = useState(0)
  const latestReady = useRef(onReady)
  latestReady.current = onReady
  const latestGeometryReady = useRef(onMeasurementGeometryReady)
  latestGeometryReady.current = onMeasurementGeometryReady
  const latestRasterState = useRef(onRasterState)
  latestRasterState.current = onRasterState
  const latestTextureState = useRef(onTextureState)
  latestTextureState.current = onTextureState
  const latestUnavailable = useRef(onUnavailable)
  latestUnavailable.current = onUnavailable
  const failScene = useRef<() => void>(() => {})
  const { widthPx, heightPx, scale, mirrored } = state.view
  const styles = useMemo(() => canvasRef.current ? getComputedStyle(canvasRef.current) : null, [scene, fontRevision])
  const layout = useMemo(() => distanceOverlay ? layoutDistanceOverlay(distanceOverlay, { widthPx, heightPx, scale, mirrored, activeGesture }, {
    length: mm => formatMeasuringLength(mm, format.number), angle: degrees => formatCrossingAngle(degrees, format.number), unavailable: t("unavailable"),
  }) : undefined, [distanceOverlay, widthPx, heightPx, scale, mirrored, activeGesture, format, t, fontRevision])
  const angleLayout = useMemo(() => angleOverlay ? layoutAngleOverlay(angleOverlay, { widthPx, heightPx, scale, mirrored, activeGesture }, {
    degrees: degrees => formatAngleDegrees(degrees, format.number), preview: value => tAngle("previewDegrees", { value }),
    pending: tAngle("previewPending"), unavailable: tAngle("unavailable"),
  }) : undefined, [angleOverlay, widthPx, heightPx, scale, mirrored, activeGesture, format, tAngle, fontRevision])
  const circleLayout = useMemo(() => circleOverlay ? layoutCircleOverlay(circleOverlay, { widthPx, heightPx, scale, mirrored, activeGesture }, {
    length: mm => formatMeasuringLength(mm, format.number), symbol: measure => tCircle(`symbols.${measure}`),
    preview: value => tCircle("previewLength", { value }), pending: tCircle("previewPending"), unavailable: tCircle("unavailable"),
  }) : undefined, [circleOverlay, widthPx, heightPx, scale, mirrored, activeGesture, format, tCircle, fontRevision])
  const landmarksLayout = useMemo(() => landmarksOverlay ? layoutLandmarksOverlay(landmarksOverlay, { widthPx, heightPx, scale, mirrored, activeGesture }, {
    degrees: degrees => formatAngleDegrees(degrees, format.number), official: value => tLandmarks("tpaValue", { value }),
    preview: value => tLandmarks("previewTpa", { value }), pending: tLandmarks("previewPendingLabel"), unavailable: tLandmarks("unavailable"),
  }) : undefined, [landmarksOverlay, widthPx, heightPx, scale, mirrored, activeGesture, format, tLandmarks, fontRevision])
  const tploLayout = useMemo(() => tploOverlay ? layoutTploOverlay(tploOverlay, { widthPx, heightPx, scale, mirrored, activeGesture }, {
    values: (radius, rotation) => tTplo("read.values", { radius: formatDistanceLength(radius, format.number), rotation: formatAngleDegrees(rotation, format.number) }),
    name: index => tTplo("read.defaultName", { index }),
    draft: tTplo("read.draft"), unavailable: tTplo("read.unavailable"),
  }) : undefined, [tploOverlay, widthPx, heightPx, scale, mirrored, activeGesture, format, tTplo, fontRevision])

  useEffect(() => {
    let cancelled = false
    let unavailable = false
    let owned: PaperMarkerScene | null = null
    const canvas = canvasRef.current
    if (!canvas) return
    const fail = () => {
      if (cancelled || unavailable) return
      unavailable = true
      owned?.remove()
      if (sceneRef.current === owned) sceneRef.current = null
      setScene(null)
      latestGeometryReady.current?.(null); latestReady.current(false); latestUnavailable.current?.()
    }
    failScene.current = fail
    canvas.addEventListener("contextlost", fail)
    try { if (!canvas.getContext("2d")) fail() } catch { fail() }
    if (!unavailable) {
      void import("../lib/paper-marker-scene").then(({ PaperMarkerScene }) => {
        if (cancelled || unavailable) return
        owned = new PaperMarkerScene(canvas, fail)
        sceneRef.current = owned
        setScene(owned)
        latestGeometryReady.current?.(owned.measurementGeometry)
      }).catch(fail)
    }
    return () => {
      cancelled = true
      canvas.removeEventListener("contextlost", fail)
      if (sceneRef.current === owned) sceneRef.current = null
      owned?.remove()
      latestGeometryReady.current?.(null)
      latestReady.current(false)
    }
  }, [sceneRef])

  useEffect(() => {
    // Canvas text must be measured again when the application's web font finishes loading.
    let cancelled = false
    const fonts = document.fonts
    if (!fonts) return
    const refresh = () => { if (!cancelled) setFontRevision(value => value + 1) }
    void fonts.ready.then(refresh)
    fonts.addEventListener("loadingdone", refresh)
    return () => { cancelled = true; fonts.removeEventListener("loadingdone", refresh) }
  }, [])

  useLayoutEffect(() => {
    if (!scene || !cameraPresentation) return
    scene.bindCamera(cameraPresentation)
    return () => scene.bindCamera(null)
  }, [scene, cameraPresentation])

  useLayoutEffect(() => { scene?.resetInteraction() }, [scene, interactionKey])

  useLayoutEffect(() => {
    try { scene?.setRaster(raster ?? null, value => latestRasterState.current?.(value), simulation ?? null, value => latestTextureState.current?.(value)) }
    catch { failScene.current() }
  }, [scene, raster, simulation])

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !scene) return
    scene.bindLocalScene(localScene ?? null)
    if (!styles) return
    const color = styles.getPropertyValue("--radiograph-mark-measurement").trim() || "#00d9ff"
    const lineSelectedColor = styles.getPropertyValue("--radiograph-mark-line-selected").trim() || "#00dbfe"
    const lineUnselectedColor = styles.getPropertyValue("--radiograph-mark-line-unselected").trim() || "#86ff7a"
    const circleColor = styles.getPropertyValue("--radiograph-mark-interest").trim() || "#d6c66b"
    const circleStrokeWidth = Number.parseFloat(styles.getPropertyValue("--radiograph-circle-stroke-width")) || 1.25
    try { scene.update({ ...state, color: state.calibration ? color : lineSelectedColor, circleColor, circleStrokeWidth,
      tplo: tploOverlay || tploEditor || simulation ? { layout: tploLayout, editor: tploEditor, simulation, style: {
        blade: styles.getPropertyValue("--radiograph-saw-blade").trim() || "#ff1414",
        control: styles.getPropertyValue("--radiograph-saw-control").trim() || "#00dbfe",
        cut: styles.getPropertyValue("--radiograph-tplo-cut").trim() || "#ff9500",
        origin: styles.getPropertyValue("--radiograph-tplo-origin").trim() || circleColor,
        result: styles.getPropertyValue("--radiograph-tplo-result").trim() || "#f59e0b", fontFamily: styles.fontFamily,
      } } : undefined,
      angles: angleOverlay || angleEditor ? { layout: angleLayout, editor: angleEditor, style: { color, fontFamily: styles.fontFamily } } : undefined,
      circles: circleOverlay || circleEditor ? { layout: circleLayout, editor: circleEditor,
        style: { color: circleColor, strokeWidth: circleStrokeWidth, fontFamily: styles.fontFamily } } : undefined,
      landmarks: landmarksOverlay || landmarksEditor ? { layout: landmarksLayout, editor: landmarksEditor,
        style: { color: styles.getPropertyValue("--radiograph-mark-anatomy").trim() || "#00e676", fontFamily: styles.fontFamily } } : undefined,
      distances: layout ? { layout, style: { measurement: lineSelectedColor, interest: circleColor, circleStrokeWidth,
        anatomy: lineUnselectedColor,
        comparison: styles.getPropertyValue("--radiograph-mark-comparison").trim() || "#f59e0b", fontFamily: styles.fontFamily } } : undefined }) }
    catch { failScene.current(); return }
    if (scene.isAvailable()) latestReady.current(true)
  }, [scene, state, layout, localScene, angleLayout, angleEditor, angleOverlay, circleLayout, circleEditor, circleOverlay, landmarksLayout, landmarksOverlay, landmarksEditor, tploOverlay, tploLayout, tploEditor, simulation, styles])

  return <canvas aria-hidden="true" className="font-data pointer-events-none absolute inset-0" data-paper-marker-overlay=""
    ref={canvasRef} />
}

export { ViewerPaperMarkerOverlay }
