"use client"

import { Plus, Minus } from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import { useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type ReactNode } from "react"

import type { WorkspaceHistory } from "../lib/workspace-history"
import type { WorkspaceViewerState } from "../lib/workspace-viewer-state"
import { useViewerNotification } from "../hooks/use-viewer-notification"
import { ViewerRecoveryMenu } from "./viewer-recovery-menu"
import type { WorkspacePlanSaving } from "../lib/workspace-plan-saving"
import { useWorkspacePlanAutosave } from "../hooks/use-workspace-plan-autosave"
import type { HistoryDirection } from "../lib/viewer-history"
import { ViewerToolGesture } from "../lib/viewer-tool-gesture"
import { useViewerNavigation } from "../hooks/use-viewer-navigation"
import { useViewerCamera } from "../hooks/use-viewer-camera"
import { getViewerCameraProjection, transformViewerPoint } from "../lib/viewer-camera"
import type { ViewerGestureInput } from "../lib/viewer-gesture-manager"
import { viewerPlatform, type ViewerContextTarget, type ViewerPlatform } from "../lib/viewer-context-controller"
import type { ViewerMultitouchGates } from "../lib/viewer-multitouch-controller"
import { viewerInputContains } from "../lib/viewer-camera-presentation"
import type { DistancePlacementReader } from "../lib/distance-creation-placement"
import type { ViewerCameraStore } from "../lib/viewer-camera-store"
import { useMarkerToolController } from "../hooks/use-marker-tool-controller"
import { mapClientPointToImage } from "../lib/image-coordinate-map"
import { crossingMarkerStyle, measurementMarkerStyle } from "../lib/measurement-marker-style"
import { viewerContextPlacement } from "../lib/viewer-context-placement"
import { angleFromDrag, angleFromKeyboard, angleInNormalized, beginAngleDrag, type AngleHit } from "../lib/angle-interaction"
import type { AngleGeometry } from "../lib/angle-geometry"
import { beginCircleDrag, circleFromDrag, circleFromKeyboard, circleInNormalized,
  type CircleHit as MeasurementCircleHit } from "../lib/circle-interaction"
import type { CircleGeometry } from "../lib/circle-geometry"
import { landmarksInNormalized, landmarksInPixels, type LandmarksGeometry } from "../lib/landmarks-geometry"
import { beginLandmarksDrag, landmarksFromDrag, landmarksFromKeyboard,
  type LandmarksHit } from "../lib/landmarks-interaction"
import { landmarksPlacementFromKeyboard } from "../lib/landmarks-placement"
import type { LandmarksPointName } from "../lib/landmarks-editor"
import type { CirclePlacementStep } from "../lib/circle-editor"
import type { AnglePlacementStep } from "../lib/angle-placement"
import type { ImagePoint, ImageRendering } from "../types/case-workspace"
import { editorScenePicking, viewerEditorInPixels, type ViewerEditor, type ViewerTool, type ViewerOverlayView } from "../lib/viewer-editor"
import { isSceneTarget, type ViewerScenePicking } from "../lib/scene-selection"
import { ViewerPaperMarkerOverlay } from "./viewer-paper-marker-overlay"
import type { CircleOverlayData } from "../lib/circle-overlay-layout"
import type { AngleOverlayData } from "../lib/angle-overlay-layout"
import type { DistanceOverlayData } from "../lib/distance-overlay-layout"
import { distancePairKey, quadrantAtPoint, type DistanceMeasurementGeometry, type DistanceIntersection } from "../lib/distance-measurement-geometry"
import type { PaperMarkerScene } from "../lib/paper-marker-scene"
import type { LandmarksOverlayData } from "../lib/landmarks-overlay-layout"
import { LANDMARK_POINT_NAMES } from "../lib/landmarks-editor"
import { imagePointToNormalized, imagePointToPixels } from "../lib/image-point-space"
import { beginSawDrag, updateSawDrag, type SawDrag } from "../lib/crescentic-saw"
import { tploPointerInPixels, tploInNormalized, tploSaw, type TploGeometry } from "../lib/tplo-geometry"
import { beginTploDrag, tploFromDrag, tploFromKeyboard, type TploDrag, type TploHit } from "../lib/tplo-interaction"
import type { TploOverlayData } from "../lib/tplo-overlay-layout"
import { formatAngleDegrees } from "../lib/angle-format"
import { beginTploRotation, tploRotationFromPointer, tploRotationFromKeyboard, tploRotationHandle, type TploRotationDrag } from "../lib/tplo-rotation"
import type { ViewerTploSimulation } from "../lib/tplo-preview"
import type { ViewerRasterState } from "../lib/viewer-raster-asset"
import type { ViewerTploTextureState } from "../lib/tplo-raster-composition"
import { tploPlacementFromKeyboard } from "../lib/tplo-placement"
import type { TploPlacementStep } from "../lib/tplo-editor"
import { ViewerButton, ViewerEditorControls, ViewerRotationDial, type ViewerContextControls } from "./viewer-toolbar"
import { ViewerTopToolbar } from "./viewer-top-toolbar"
import { createViewerJpeg, saveViewerJpeg } from "../lib/viewer-image-download"

import { gestureTarget } from "../lib/viewer-gesture-manager"
import { viewerArrowDelta, viewerRotationStep, viewerKeyboardKey, viewerKeyboardDelta, viewerKeyboardCameraCommand } from "../lib/viewer-keyboard"

type ReadyRendering = Pick<Extract<ImageRendering, { status: "ready" }>, "url" | "widthPx" | "heightPx"> & {
  previewWidthPx?: number; previewHeightPx?: number
}
const noHistorySubscription = () => () => {}
const noHistorySnapshot = () => null
const MIN_DISTANCE_DRAG_PX = 4
type ViewerDrag = ({ kind: "marker-tool" } | { kind: "angle-tool"; session: ViewerToolGesture<AngleGeometry> }
  | { kind: "circle-tool"; session: ViewerToolGesture<CircleGeometry> }
  | { kind: "landmarks-tool"; session: ViewerToolGesture<LandmarksGeometry> } | TploDrag | (SawDrag & { moved?: boolean }) | TploRotationDrag | { kind: "place-angle"; step: AnglePlacementStep }
  | { kind: "place-circle"; step: CirclePlacementStep }
  | { kind: "place-tplo"; step: TploPlacementStep | "fragment"; count?: number; moved: boolean }
  | { kind: "place-landmarks"; point: LandmarksPointName; moved: boolean }
  | { kind: "context" }
  | { kind: "comparison"; comparison: DistanceIntersection })
  & { owner: string; startClient: ImagePoint }

type CaseImageViewerProps = {
  panelMenu?: ReactNode
  calibrationFitRequest?: { consume: () => boolean; onApplied?: () => void }
  onDistancePlacementReady?: (read: DistancePlacementReader | null) => void
  viewerState?: WorkspaceViewerState
  /** Bring the saved plan back. False keeps the board as it is. */
  onReload?: () => Promise<boolean>
  planSaving?: WorkspacePlanSaving
  history?: WorkspaceHistory
  brightness: number
  contrast: number
  inverted: boolean
  mirrored?: boolean
  interactionNotice?: ReactNode
  editorControls?: ReactNode
  contextControls?: ViewerContextControls
  editor: ViewerEditor
  /** Selection shared by every object on the radiograph, independent of the active editor. */
  scenePicking?: ViewerScenePicking
  interactionKey?: string
  interactionContext?: object
  cameraStore?: ViewerCameraStore
  /** Saved distances, image labels and crossing markers share the active Paper scene. */
  distanceOverlay?: DistanceOverlayData
  circleOverlay?: CircleOverlayData
  landmarksOverlay?: LandmarksOverlayData
  angleOverlay?: AngleOverlayData
  tploOverlay?: TploOverlayData
  onMeasurementGeometryReady?: (geometry: DistanceMeasurementGeometry | null) => void
  simulation?: ViewerTploSimulation | null
  onTextureError?: () => void
  onTextureRetry?: () => void
  name: string
  onImageError?: (options?: { preserveDisplay?: boolean }) => void
  onImageLoad?: () => void
  onImageRetry?: () => void
  /** Remote plans use inclusive image edges, rather than legacy pixel centres. */
  coordinateSpace?: "legacy" | "image-edges"
  rendering: ReadyRendering
}

function CaseImageViewer({ panelMenu, calibrationFitRequest, onDistancePlacementReady, viewerState, planSaving, onReload, history, brightness, contrast, inverted, mirrored = false, interactionNotice, editorControls, contextControls, editor, scenePicking, interactionKey, interactionContext, cameraStore, distanceOverlay, angleOverlay, circleOverlay, landmarksOverlay, tploOverlay, onMeasurementGeometryReady, simulation, onTextureError, onTextureRetry, name, onImageError, onImageLoad, onImageRetry, coordinateSpace = "legacy", rendering }: CaseImageViewerProps) {
  const format = useFormatter()
  const t = useTranslations("cases.workspace.viewer")
  const tPreview = useTranslations("cases.workspace.preview")
  const tDistance = useTranslations("cases.workspace.distance")
  const tAngle = useTranslations("cases.workspace.angle")
  const tCircle = useTranslations("cases.workspace.circle")
  const tLandmarks = useTranslations("cases.workspace.landmarks")
  const tTplo = useTranslations("cases.workspace.tplo")
  const [reloading, setReloading] = useState(false)
  const visualState = useSyncExternalStore(viewerState?.subscribe ?? noHistorySubscription,
    viewerState?.getSnapshot ?? noHistorySnapshot, noHistorySnapshot)

  const { marker, markerKind, angleGeometry, anglePlacement, circleGeometry, circlePlacement, landmarksGeometry, landmarksPlacement, tploGeometry, tploPlacement, readOnly, tool,
    onAngleGeometryChange, onCircleGeometryChange, onLandmarksGeometryChange, onTploGeometryChange, onToolChange } = viewerEditorInPixels(editor, rendering)
  const activeTool = readOnly ? "pan" : tool
  const picking = editor.kind === "distance-select" || editor.kind === "distance" ? editor.picking : undefined
  const anglePicking = editor.kind === "angle-select" || editor.kind === "angle" ? editor.picking : undefined
  const circlePicking = editor.kind === "circle-select" || editor.kind === "circle" ? editor.picking : undefined
  const tploPicking = editor.kind === "tplo-select" || editor.kind === "tplo" ? editor.picking : undefined
  const scenePicks = scenePicking ?? editorScenePicking(editor)
  const tploFragmentDrawing = editor.kind === "tplo" && Boolean(editor.fragmentDrawing && tploGeometry && !tploPlacement)
  // Before the cut, the object is a saw blade with its own gestures.
  const saw = tploGeometry && tploSaw(tploGeometry)
  const tploFragmentCount = tploGeometry?.fragment?.length ?? 0
  const rotation = editor.kind === "tplo" ? editor.rotation : undefined
  const originEditable = editor.kind !== "tplo" || editor.originEditable !== false
  const scope = useRef({ context: interactionContext, key: interactionKey, generation: 0 })
  if (scope.current.context !== interactionContext || scope.current.key !== interactionKey) {
    scope.current = { context: interactionContext, key: interactionKey, generation: scope.current.generation + 1 }
  }
  const edgeInset = coordinateSpace === "image-edges" ? 0 : 1
  const viewportRef = useRef<HTMLDivElement>(null)
  const sectionRef = useRef<HTMLElement>(null)
  const dragRef = useRef<ViewerDrag | null>(null)
  const paperSceneRef = useRef<PaperMarkerScene | null>(null)
  const [paperReadyOwner, setPaperReadyOwner] = useState<string | null>(null)
  const [paperUnavailableOwner, setPaperUnavailableOwner] = useState<string | null>(null)
  const [sceneAttempt, setSceneAttempt] = useState(0)
  const [rasterState, setRasterState] = useState<ViewerRasterState | null>(null)
  const [rasterAttempt, setRasterAttempt] = useState(0)
  const [downloadState, setDownloadState] = useState<{ owner: string; status: "saving" | "error" } | null>(null)
  const downloadRequest = useRef<object | null>(null)
  const downloadContext = useRef<string | null>(null)
  const activePointerRef = useRef<number | null>(null)
  const adjustmentKeys = useRef(new Set<string>())
  const cameraKeys = useRef(new Set<string>())
  const clinicalKeys = useRef(new Set<string>())
  const keyboardDraft = useRef<({ owner: string } & (
    { kind: "angle"; geometry: AngleGeometry } | { kind: "circle"; geometry: CircleGeometry }
    | { kind: "landmarks"; geometry: LandmarksGeometry })) | null>(null)
  const [pointerActive, setPointerActive] = useState(false)
  const [keyboardAdjusting, setKeyboardAdjusting] = useState(false)
  const interactionActive = pointerActive || keyboardAdjusting
  const onDistancePointerActivity = editor.kind === "calibration" || editor.kind === "distance" || editor.kind === "angle" || editor.kind === "circle" || editor.kind === "landmarks" ? editor.onPointerActivity : undefined
  useEffect(() => {
    onDistancePointerActivity?.(interactionActive)
    return () => onDistancePointerActivity?.(false)
  }, [onDistancePointerActivity, interactionActive])
  useEffect(() => {
    history?.setInteractionActive(interactionActive)
    return () => history?.setInteractionActive(false)
  }, [history, interactionActive])
  useWorkspacePlanAutosave(planSaving, viewportRef, interactionActive)
  const cameraController = useViewerCamera({ context: interactionContext, imageKey: interactionKey ?? "local-image",
    widthPx: rendering.widthPx, heightPx: rendering.heightPx, mirrored, viewportRef, cameraStore, history, viewerState })
  const { camera, viewport: viewportSize } = cameraController
  const cameraView = camera && getViewerCameraProjection(camera)
  const zoom = cameraView?.relativeZoom ?? 1
  const pan = cameraView?.pan ?? { x: 0, y: 0 }
  const cameraScale = camera?.scale ?? 0
  const cameraRotation = camera?.rotation ?? 0
  const [anglePreview, setAnglePreview] = useState<{ owner: string; geometry: AngleGeometry } | null>(null)
  const anglePreviewFrame = useRef<number | null>(null)
  const pendingAnglePreview = useRef<{ owner: string; geometry: AngleGeometry } | null>(null)
  const [circlePreview, setCirclePreview] = useState<{ owner: string; geometry: CircleGeometry } | null>(null)
  const circlePreviewFrame = useRef<number | null>(null)
  const pendingCirclePreview = useRef<{ owner: string; geometry: CircleGeometry } | null>(null)
  const [landmarksPreview, setLandmarksPreview] = useState<{ owner: string; geometry: LandmarksGeometry } | null>(null)
  const landmarksPreviewFrame = useRef<number | null>(null)
  const pendingLandmarksPreview = useRef<{ owner: string; geometry: LandmarksGeometry } | null>(null)
  const [tploPreview, setTploPreview] = useState<{ owner: string; geometry: TploGeometry } | null>(null)
  const tploPreviewRef = useRef<{ owner: string; geometry: TploGeometry } | null>(null)
  const tploKeyboardRef = useRef<string | null>(null)
  const tploKeysRef = useRef({ owner: "", keys: new Set<string>() })
  const [hoveredTploPart, setHoveredTploPart] = useState<TploHit>(null)
  const tploPreviewCallback = useRef(editor.kind === "tplo" ? editor.onGeometryPreview : undefined)
  tploPreviewCallback.current = editor.kind === "tplo" ? editor.onGeometryPreview : undefined
  const [placementCursor, setPlacementCursor] = useState<{ owner: string; point: ImagePoint } | null>(null)
  const [hoveredAnglePart, setHoveredAnglePart] = useState<AngleHit>(null)
  const [hoveredCirclePart, setHoveredCirclePart] = useState<MeasurementCircleHit>(null)
  const [hoveredLandmarksPart, setHoveredLandmarksPart] = useState<LandmarksHit>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [chromeVisible, setChromeVisible] = useState(true)
  const [readOnlyHandOwner, setReadOnlyHandOwner] = useState<string | null>(null)
  const [rotationPreview, setRotationPreview] = useState<{ owner: string; degrees: number } | null>(null)
  const rotationPreviewRef = useRef<{ owner: string; degrees: number } | null>(null)
  const rotationKeyboardRef = useRef<string | null>(null)
  const rotationCallback = useRef(rotation?.onPreview)
  rotationCallback.current = rotation?.onPreview
  const [textureState, setTextureState] = useState<ViewerTploTextureState | null>(null)
  const [textureAttempt, setTextureAttempt] = useState(0)
  const onAngleGeometryPreview = editor.kind === "angle" ? editor.onGeometryPreview : undefined
  const onCircleGeometryPreview = editor.kind === "circle" ? editor.onGeometryPreview : undefined
  const onLandmarksGeometryPreview = editor.kind === "landmarks" ? editor.onGeometryPreview : undefined
  const imageKey = JSON.stringify([scope.current.generation, interactionKey])
  const paperOwner = JSON.stringify([imageKey, rendering.widthPx, rendering.heightPx])
  const sceneOwner = JSON.stringify([paperOwner, sceneAttempt])
  const downloadOwner = JSON.stringify([sceneOwner, rendering.url])
  downloadContext.current = downloadOwner
  useEffect(() => () => { downloadContext.current = null }, [])
  const markerSceneKey = JSON.stringify([paperOwner, editor.kind, editor.kind === "distance" || editor.kind === "angle" || editor.kind === "circle" ? [editor.id, editor.sessionKey]
    : editor.kind === "landmarks" ? editor.sessionKey ?? editor.baseRevision : null, markerKind, readOnly, tool])
  const paperReady = paperReadyOwner === sceneOwner && paperUnavailableOwner !== sceneOwner
  const compatibleRaster = rasterState?.owner === paperOwner ? rasterState : null
  const currentRaster = compatibleRaster?.url === rendering.url ? compatibleRaster : null
  const sceneUsable = paperReady && Boolean(compatibleRaster?.retained)
  const interactionsBlocked = Boolean(interactionNotice) || !sceneUsable || reloading || Boolean(viewerState && !visualState?.ready)
  const placementState = useRef({ sceneOwner, ready: false })
  placementState.current = { sceneOwner, ready: sceneUsable && !interactionsBlocked && !interactionActive }
  useEffect(() => {
    if (!onDistancePlacementReady || !sceneUsable) return
    const generation = scope.current.generation
    onDistancePlacementReady(() => {
      if (scope.current.generation !== generation || placementState.current.sceneOwner !== sceneOwner || !placementState.current.ready) return null
      return paperSceneRef.current?.distancePlacementView(viewerPlatform(navigator)) ?? null
    })
    return () => onDistancePlacementReady(null)
  }, [onDistancePlacementReady, sceneUsable, sceneOwner])
  const gestureOwner = JSON.stringify([scope.current.generation, interactionKey, editor.kind,
    editor.kind === "distance" || editor.kind === "angle" || editor.kind === "circle" || editor.kind === "tplo" ? editor.id : null,
    editor.kind === "angle" ? [editor.sessionKey ? null : editor.baseRevision, editor.contextGeneration, editor.sessionKey]
      : editor.kind === "circle" ? [editor.sessionKey ? null : editor.baseRevision, editor.contextGeneration, editor.sessionKey]
      : editor.kind === "landmarks" ? [editor.sessionKey ? null : editor.baseRevision, editor.contextGeneration, editor.sessionKey]
      : editor.kind === "tplo" ? [editor.baseRevision, editor.contextGeneration] : null,
    markerKind, editor.kind === "distance" ? [editor.sessionKey, editor.lockAngle] : null, editor.kind === "distance" ? null : marker,
    angleGeometry, anglePlacement, circleGeometry, circlePlacement, landmarksGeometry, landmarksPlacement,
    rendering.widthPx, rendering.heightPx, mirrored, readOnly, tool, interactionsBlocked, sceneOwner, picking?.selectedId,
    editor.kind === "distance" ? null : picking?.enabled, anglePicking?.selectedId, editor.kind === "angle" && editor.sessionKey ? null : anglePicking?.enabled,
    circlePicking?.selectedId, editor.kind === "circle" && editor.sessionKey ? null : circlePicking?.enabled,
    tploGeometry, tploPlacement, tploFragmentDrawing, originEditable, rotation ? [rotation.degrees, rotation.active, rotation.enabled] : null,
    editor.kind === "tplo" ? editor.keyboardTarget : null,
    tploPicking ? [tploPicking.selectedId, tploPicking.enabled, tploPicking.baseRevision, tploPicking.contextGeneration] : null,
    // Every editor must discard a drag whose input basis changed, including calibration and distance.
    [cameraScale, cameraRotation, viewportSize.width, viewportSize.height, activeTool === "mark" ? pan : null]])
  const currentGestureOwner = useRef(gestureOwner)
  currentGestureOwner.current = gestureOwner
  const markerTools = useMarkerToolController({ owner: gestureOwner, sceneKey: markerSceneKey,
    editor: editor.kind === "calibration" || editor.kind === "distance" || editor.kind === "distance-select" ? editor : null,
    dimensions: rendering, edgeInset, mirrored, blocked: interactionsBlocked, cameraInput: cameraController.input,
    renderer: { ready: paperReady, sceneRef: paperSceneRef } })
  const { preview: draftMarker, hoveredPart: hoveredMarkerPart, cancel: cancelMarkerTool } = markerTools
  const draftAngle = anglePreview?.owner === gestureOwner ? anglePreview.geometry : null
  const draftCircle = circlePreview?.owner === gestureOwner ? circlePreview.geometry : null
  const draftLandmarks = landmarksPreview?.owner === gestureOwner ? landmarksPreview.geometry : null
  const draftTplo = tploPreview?.owner === gestureOwner ? tploPreview.geometry : null
  const draftRotation = rotationPreview?.owner === gestureOwner ? rotationPreview.degrees : null
  const placementPoint = placementCursor?.owner === gestureOwner ? placementCursor.point : null
  const measurementInteraction = editor.kind === "angle" || editor.kind === "circle" || editor.kind === "landmarks" || editor.kind === "tplo"
    || editor.kind === "calibration" || editor.kind === "distance" || editor.kind === "distance-select"
  const creationArmed = Boolean(anglePlacement || circlePlacement || landmarksPlacement || tploPlacement || tploFragmentDrawing
    || editor.kind === "calibration" && (!marker || marker.kind !== markerKind)
    || editor.kind === "distance" && (!marker || editor.intent === "create"))

  const navigation = useViewerNavigation({ surfaceRef: viewportRef, controlsRef: sectionRef, owner: cameraController.presentation,
    enabled: Boolean(cameraView) && !interactionsBlocked, getCamera: cameraController.presentation.getSnapshot,
    onInput: input => { if (input.maxPointers > 1) setPointerActive(!input.isFinal && input.phase !== "cancel") },
    history: history ? { run: runHistory } : undefined,
    keyboard: { release: handleKeyboardRelease },
    interrupt: interruptGesture, zoom: {
      zoom: referenceZoom => cameraController.dispatch({ type: "zoom", referenceZoom }),
      animate: callback => cameraController.presentation.animate(callback),
      settle: cameraController.settle, consolidate: cameraController.consolidate,
      canDoubleTap: canZoomDoubleTap,
    }, multitouch: {
      key: JSON.stringify([sceneOwner, editor.kind, markerSceneKey, interactionsBlocked, viewportSize.width, viewportSize.height, mirrored,
        editor.kind === "angle" || editor.kind === "circle" || editor.kind === "landmarks" || editor.kind === "tplo" ? editor.contextGeneration : null,
        picking?.selectedId, anglePicking?.selectedId, circlePicking?.selectedId, tploPicking?.selectedId]),
      resolve: point => resolveMultitouchTarget(point, viewerPlatform(window.navigator)),
      transform: command => cameraController.dispatch(command, false), settle: cameraController.settle,
    }, context: { key: JSON.stringify([gestureOwner, picking?.lines, anglePicking?.angles, circlePicking?.circles, tploPicking?.objects, distanceOverlay?.selectedCrossingId, scenePicks.selection]), resolve: resolveContextTarget,
      pan: delta => cameraController.dispatch({ type: "pan", delta }, false), settle: cameraController.settle,
      toggleChrome: () => setChromeVisible(value => !value),
    } })

  useEffect(() => { setChromeVisible(true) }, [imageKey, activeTool, interactionsBlocked])

  function resolveMultitouchTarget(local: ImagePoint, platform: ViewerPlatform): ViewerMultitouchGates {
    const blocked = { pan: false, pinch: false, rotate: false }, allowed = { pan: true, pinch: true, rotate: true }
    const current = cameraController.presentation.getSnapshot(), projection = current && getViewerCameraProjection(current)
    const point = projection && transformViewerPoint(projection.inverse, local)
    const scene = paperSceneRef.current
    if (interactionsBlocked || !point || !scene) return blocked
    const hand = !readOnly && activeTool === "pan" || readOnlyHandOwner === gestureOwner
    if (hand) return allowed
    if (scene.isPrecisionTarget(point)) return blocked
    const hits = scene.navigationHits(point)
    const rotationHandle = rotation?.active && rotation.enabled && !readOnly && tploGeometry && tploRotationHandle(tploGeometry, rotation.degrees, cameraScale)
    const rotationHit = rotationHandle && Math.hypot(point.x - rotationHandle.x, point.y - rotationHandle.y) * cameraScale <= 12
    const control = !readOnly && (scene.hasPlacementControl(point) || hits?.marker && hits.marker !== "body" || hits?.angle && hits.angle !== "body"
      || scene.circlePrecisionTarget(point) || hits?.landmarks && LANDMARK_POINT_NAMES.some(name => name === hits.landmarks)
      || originEditable && hits?.tplo && hits.tplo !== "body" && hits.tplo !== "fragment" || rotationHit)
    if (control) return platform === "android" ? { pan: false, pinch: true, rotate: true } : blocked
    const selected = Boolean(scenePicks.selection || editor.kind === "calibration" && marker || ["distance", "angle", "circle", "landmarks", "tplo"].includes(editor.kind))
    const visual = scene.navigationTarget(point, platform === "android" ? 15 : 5)
    const selectedHit = Boolean(hits && Object.values(hits).some(Boolean) || visual && isSceneTarget(scenePicks.selection, visual)
      || distanceOverlay?.selectedCrossingId && scene.pickDistanceCrossing(point)?.id === distanceOverlay.selectedCrossingId)
    return { pan: !selectedHit && (platform !== "android" || !selected), pinch: !selectedHit, rotate: true }
  }

  function resolveContextTarget(local: ImagePoint, platform: ViewerPlatform): ViewerContextTarget {
    const selected = Boolean(scenePicks.selection || editor.kind === "calibration" && marker || ["distance", "angle", "circle", "landmarks", "tplo"].includes(editor.kind))
    const origin = viewportRef.current?.getBoundingClientRect(), current = cameraController.presentation.getSnapshot()
    const input = origin && current && cameraController.input({ clientX: origin.left + local.x, clientY: origin.top + local.y })
    const base: ViewerContextTarget = { route: "camera", canPan: platform !== "android" || !selected, selected,
      deselect: scenePicks.onDeselect, chrome: true }
    if (!input || !current || interactionsBlocked) return { ...base, route: "blocked", canPan: false, chrome: false }
    const hand = !readOnly && activeTool === "pan" || readOnlyHandOwner === gestureOwner
    if (hand) base.canPan = true
    if (creationArmed && !readOnly && !hand) return { ...base, route: "tool", canPan: false, chrome: false }
    const { point, rect } = input
    const source = { x: point.x / current.scale, y: point.y / current.scale }
    const rotationHandle = rotation?.active && rotation.enabled && !readOnly && tploGeometry ? tploRotationHandle(tploGeometry, rotation.degrees, current.scale) : null
    if (rotationHandle && Math.hypot(source.x - rotationHandle.x, source.y - rotationHandle.y) * current.scale <= 12) {
      return hand ? { ...base, selected: false, chrome: false } : { ...base, route: readOnly ? "blocked" : "tool", canPan: false, chrome: false }
    }
    if (!hand && !readOnly && saw && originEditable && !viewerInputContains(point, rect) && paperSceneRef.current?.sawPart(source)) {
      return { ...base, route: "tool", canPan: false, chrome: false }
    }
    if (!viewerInputContains(point, rect)) return base
    const scene = paperReady ? paperSceneRef.current : null
    const hits = scene?.navigationHits(source)
    const markerHit = hits?.marker, angleHit = hits?.angle, circleHit = hits?.circle, landmarksHit = hits?.landmarks, tploHit = hits?.tplo
    const tolerance = platform === "android" ? 15 : 5
    // A selected circle or fragment also owns its interior, but not the objects drawn inside it.
    const areaHit = circleHit === "body" || tploHit === "body" || tploHit === "fragment"
    const visual = scene?.navigationTarget(source, tolerance, areaHit) ?? null
    const ownVisual = Boolean(visual && isSceneTarget(scenePicks.selection, visual))
    const controlHit = Boolean(angleHit || landmarksHit || !areaHit && (circleHit || tploHit))
    // Handles retain precision priority. A crossing is otherwise its own scene selection,
    // including when it lies on the body of the currently selected line.
    const crossingHit = !hand && !controlHit && markerHit !== "start" && markerHit !== "end" && distanceOverlay?.onCrossingSelect
      ? scene?.pickDistanceCrossing(source) : null
    // Only the drawn crossing outranks another family; the free area around it does not.
    const crossing = crossingHit && (crossingHit.priority < 3 || crossingHit.id === distanceOverlay?.selectedCrossingId
      || !visual || visual.family === "distance") && distanceOverlay?.intersections.find(item => distancePairKey(item.firstId, item.secondId) === crossingHit.id)
    if (crossing) {
      if (crossingHit.id === distanceOverlay?.selectedCrossingId) return { ...base,
        route: distanceOverlay.onQuadrantChange ? "tool" : "blocked", canPan: false, chrome: false }
      return { ...base, selected: false, chrome: false,
        select: () => distanceOverlay?.onCrossingSelect?.(crossing.firstId, crossing.secondId) }
    }
    const activeHit = markerHit || angleHit || circleHit || landmarksHit || tploHit
    if (!hand && markerHit === "body" && editor.kind === "distance" && editor.lockAngle) {
      return { ...base, route: "blocked", canPan: false, chrome: false }
    }
    const insideSelected = areaHit && !controlHit && !markerHit && visual && !ownVisual && !scene?.drawsEditorAt(source, tolerance)
    if (activeHit && !insideSelected) return hand ? { ...base, selected: false, chrome: false }
      : { ...base, route: readOnly || !originEditable && editor.kind === "tplo" ? "blocked" : "tool", canPan: false, chrome: false }
    const fragment = !visual && scenePicks.tplos ? scene?.pickTplo(source, scenePicks.tplos, null) : null
    const target = visual ?? (fragment?.target === "fragment" ? { family: "tplo" as const, id: fragment.id } : null)
    if (target) {
      const own = isSceneTarget(scenePicks.selection, target)
      return { ...base, canPan: base.canPan && !own, selected: false, chrome: false,
        select: scenePicks.canSelect(target) ? () => scenePicks.onSelect(target) : undefined }
    }
    if (scene?.hasNavigationTarget(source)) return { ...base, route: hand ? "camera" : "blocked", canPan: hand, chrome: false }
    return base
  }

  function canZoomDoubleTap(input: ViewerGestureInput) {
    if (interactionsBlocked || input.maxPointers !== 1) return false
    if (activeTool === "mark" && creationArmed) return false
    const current = cameraController.presentation.getSnapshot()
    const origin = viewportRef.current?.getBoundingClientRect()
    if (!current || !origin) return false
    const converted = cameraController.input({ clientX: origin.left + input.center.x, clientY: origin.top + input.center.y })
    if (!converted) return false
    const source = { x: converted.point.x / current.scale, y: converted.point.y / current.scale }
    return paperSceneRef.current?.blocksZoom(source) === false
  }

  function interruptGesture() {
    cameraKeys.current.clear(); clinicalKeys.current.clear(); keyboardDraft.current = null
    if (currentGestureOwner.current !== gestureOwner) return
    cameraController.settle()
    const pointerId = activePointerRef.current
    dragRef.current = null
    activePointerRef.current = null
    setPointerActive(false)
    cancelMarkerTool(gestureOwner)
    previewAngle(null)
    previewCircle(null)
    previewLandmarks(null)
    setPlacementCursor(null)
    setHoveredAnglePart(null)
    setHoveredCirclePart(null)
    setHoveredLandmarksPart(null)
    onAngleGeometryPreview?.(null)
    onCircleGeometryPreview?.(null)
    onLandmarksGeometryPreview?.(null)
    tploKeyboardRef.current = null
    rotationKeyboardRef.current = null
    previewTplo(null)
    previewRotation(null)
    adjustmentKeys.current.clear()
    setKeyboardAdjusting(false)
    setHoveredTploPart(null)
    if (pointerId !== null) navigation.releaseCapture(pointerId)
  }

  function previewTplo(next: TploGeometry | null) {
    if (!next) { tploKeysRef.current = { owner: gestureOwner, keys: new Set() }; paperSceneRef.current?.previewSaw(null) }
    const preview = next ? { owner: gestureOwner, geometry: next } : null
    tploPreviewRef.current = preview
    setTploPreview(preview)
    tploPreviewCallback.current?.(next ? tploInNormalized(next, rendering, editor.kind === "tplo" ? editor.geometry ?? undefined : undefined) : null)
  }

  function previewRotation(degrees: number | null) {
    const next = degrees === null ? null : { owner: gestureOwner, degrees }
    rotationPreviewRef.current = next
    setRotationPreview(next)
    rotationCallback.current?.(degrees)
  }

  useEffect(() => {
    const notify = tploPreviewCallback.current
    const notifyRotation = rotationCallback.current
    const cancel = () => {
      tploKeyboardRef.current = null; tploPreviewRef.current = null
      tploKeysRef.current = { owner: gestureOwner, keys: new Set() }
      setTploPreview(null); setHoveredTploPart(null); notify?.(null); paperSceneRef.current?.previewSaw(null)
      rotationKeyboardRef.current = null; rotationPreviewRef.current = null; setRotationPreview(null); notifyRotation?.(null)
    }
    cancel()
    window.addEventListener("blur", cancel)
    return () => {
      tploKeyboardRef.current = null; tploPreviewRef.current = null; tploKeysRef.current.keys.clear()
      notify?.(null); window.removeEventListener("blur", cancel)
      rotationKeyboardRef.current = null; rotationPreviewRef.current = null; notifyRotation?.(null)
    }
  }, [gestureOwner])

  function previewAngle(next: AngleGeometry | null) {
    if (!next) {
      if (anglePreviewFrame.current !== null) window.cancelAnimationFrame(anglePreviewFrame.current)
      anglePreviewFrame.current = null
      pendingAnglePreview.current = null
    }
    setAnglePreview(current => next ? { owner: gestureOwner, geometry: next } : current?.owner === gestureOwner ? null : current)
    onAngleGeometryPreview?.(next ? angleInNormalized(next, rendering, editor.kind === "angle" ? editor.geometry ?? undefined : undefined) : null)
  }

  function queueAnglePreview(geometry: AngleGeometry) {
    pendingAnglePreview.current = { owner: gestureOwner, geometry }
    if (anglePreviewFrame.current !== null) return
    anglePreviewFrame.current = window.requestAnimationFrame(() => {
      anglePreviewFrame.current = null
      const pending = pendingAnglePreview.current
      pendingAnglePreview.current = null
      if (pending?.owner === currentGestureOwner.current) previewAngle(pending.geometry)
    })
  }

  function previewCircle(next: CircleGeometry | null) {
    if (!next) {
      if (circlePreviewFrame.current !== null) window.cancelAnimationFrame(circlePreviewFrame.current)
      circlePreviewFrame.current = null
      pendingCirclePreview.current = null
    }
    setCirclePreview(current => next ? { owner: gestureOwner, geometry: next } : current?.owner === gestureOwner ? null : current)
    onCircleGeometryPreview?.(next ? circleInNormalized(next, rendering, editor.kind === "circle" ? editor.geometry ?? undefined : undefined) : null)
  }

  function queueCirclePreview(geometry: CircleGeometry) {
    pendingCirclePreview.current = { owner: gestureOwner, geometry }
    if (circlePreviewFrame.current !== null) return
    circlePreviewFrame.current = window.requestAnimationFrame(() => {
      circlePreviewFrame.current = null
      const pending = pendingCirclePreview.current
      pendingCirclePreview.current = null
      if (pending?.owner === currentGestureOwner.current) previewCircle(pending.geometry)
    })
  }

  function previewLandmarks(next: LandmarksGeometry | null) {
    if (!next) {
      if (landmarksPreviewFrame.current !== null) window.cancelAnimationFrame(landmarksPreviewFrame.current)
      landmarksPreviewFrame.current = null
      pendingLandmarksPreview.current = null
    }
    setLandmarksPreview(current => next ? { owner: gestureOwner, geometry: next } : current?.owner === gestureOwner ? null : current)
    onLandmarksGeometryPreview?.(next ? landmarksInNormalized(next, rendering, editor.kind === "landmarks" ? editor.geometry ?? undefined : undefined) : null)
  }

  function queueLandmarksPreview(geometry: LandmarksGeometry) {
    pendingLandmarksPreview.current = { owner: gestureOwner, geometry }
    if (landmarksPreviewFrame.current !== null) return
    landmarksPreviewFrame.current = window.requestAnimationFrame(() => {
      landmarksPreviewFrame.current = null
      const pending = pendingLandmarksPreview.current
      pendingLandmarksPreview.current = null
      if (pending?.owner === currentGestureOwner.current) previewLandmarks(pending.geometry)
    })
  }

  useEffect(() => {
    cameraKeys.current.clear(); clinicalKeys.current.clear(); keyboardDraft.current = null
    const pointerId = activePointerRef.current
    const viewport = viewportRef.current
    dragRef.current = null
    activePointerRef.current = null
    setPointerActive(false)
    if (pointerId !== null && viewport?.hasPointerCapture(pointerId)) viewport.releasePointerCapture(pointerId)
    cancelMarkerTool(gestureOwner)
    previewAngle(null)
    previewCircle(null)
    previewLandmarks(null)
    setPlacementCursor(null)
    onAngleGeometryPreview?.(null)
    onCircleGeometryPreview?.(null)
    onLandmarksGeometryPreview?.(null)
    setHoveredAnglePart(null)
    setHoveredCirclePart(null)
    setHoveredLandmarksPart(null)
    return () => {
      if (anglePreviewFrame.current !== null) window.cancelAnimationFrame(anglePreviewFrame.current)
      anglePreviewFrame.current = null
      pendingAnglePreview.current = null
      if (circlePreviewFrame.current !== null) window.cancelAnimationFrame(circlePreviewFrame.current)
      circlePreviewFrame.current = null
      pendingCirclePreview.current = null
      if (landmarksPreviewFrame.current !== null) window.cancelAnimationFrame(landmarksPreviewFrame.current)
      landmarksPreviewFrame.current = null
      pendingLandmarksPreview.current = null
      const pointerId = activePointerRef.current
      dragRef.current = null
      activePointerRef.current = null
      if (pointerId !== null && viewport?.hasPointerCapture(pointerId)) viewport.releasePointerCapture(pointerId)
      onAngleGeometryPreview?.(null)
      onCircleGeometryPreview?.(null)
      onLandmarksGeometryPreview?.(null)
    }
  }, [gestureOwner, cancelMarkerTool, onAngleGeometryPreview, onCircleGeometryPreview, onLandmarksGeometryPreview, measurementInteraction])

  function clearKeyboardAdjustment() {
    if (cameraKeys.current.size) { cameraKeys.current.clear(); cameraController.settle() }
    clinicalKeys.current.clear()
    if (keyboardDraft.current) { keyboardDraft.current = null; previewAngle(null); previewCircle(null); previewLandmarks(null) }
    cancelMarkerTool(gestureOwner)
    if (editor.kind === "tplo") setPlacementCursor(null)
    if (editor.kind === "tplo" || editor.kind === "tplo-select") tploKeysRef.current = { owner: gestureOwner, keys: new Set() }
    if (tploKeyboardRef.current !== null) { tploKeyboardRef.current = null; previewTplo(null) }
    if (rotationKeyboardRef.current !== null) { rotationKeyboardRef.current = null; previewRotation(null) }
    if ((dragRef.current?.kind === "tplo-drag" || dragRef.current?.kind === "saw-drag" || dragRef.current?.kind === "place-tplo" || dragRef.current?.kind === "tplo-rotate") && dragRef.current.owner === gestureOwner) {
      const pointerId = activePointerRef.current
      dragRef.current = null
      activePointerRef.current = null
      setPointerActive(false)
      previewTplo(null)
      previewRotation(null)
      setHoveredTploPart(null)
      if (pointerId !== null && viewportRef.current?.hasPointerCapture(pointerId)) viewportRef.current.releasePointerCapture(pointerId)
    }
    adjustmentKeys.current.clear()
    setKeyboardAdjusting(false)
  }

  function trackAdjustmentKey(event: KeyboardEvent<HTMLElement>) {
    const target = event.target as HTMLElement
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey
      || target !== viewportRef.current && !target.closest("[data-viewer-adjustment]")) return
    if (event.key === "Escape") { clearKeyboardAdjustment(); return }
    if (interactionsBlocked || !viewerArrowDelta(event.key)) return
    if (target === viewportRef.current && (tploPlacement || tploFragmentDrawing)) return
    if (target === viewportRef.current) {
      if (readOnly || activeTool !== "mark" || (editor.kind !== "calibration" && editor.kind !== "distance" && editor.kind !== "angle" && editor.kind !== "circle" && editor.kind !== "landmarks" && editor.kind !== "tplo")) return
      if (editor.kind === "tplo" && event.repeat
        && (tploKeysRef.current.owner !== gestureOwner || !tploKeysRef.current.keys.has(event.key))) return
    } else if ((editor.kind !== "distance" && editor.kind !== "angle" && editor.kind !== "angle-select" && editor.kind !== "circle" && editor.kind !== "circle-select" && editor.kind !== "landmarks" && editor.kind !== "tplo" && editor.kind !== "tplo-select")
      || !target.closest("[data-viewer-adjustment]:not(:disabled)")) return
    adjustmentKeys.current.add(event.key)
    setKeyboardAdjusting(true)
  }

  // Starting the selected angle's editor or switching its adjustment target
  // must not reveal X/check while the same arrow key is still held down.
  const angleKeyboard = editor.kind === "angle" || editor.kind === "angle-select"
  const circleKeyboard = editor.kind === "circle" || editor.kind === "circle-select"
  const landmarksKeyboard = editor.kind === "landmarks"
  const keyboardOwner = editor.kind === "tplo" || editor.kind === "tplo-select" ? gestureOwner : JSON.stringify([scope.current.generation, interactionKey, angleKeyboard ? "angle" : circleKeyboard ? "circle" : editor.kind,
    editor.kind === "distance" || editor.kind === "angle" || editor.kind === "circle" ? editor.id.toLowerCase()
      : editor.kind === "angle-select" || editor.kind === "circle-select" ? editor.picking.selectedId?.toLowerCase() : null,
    mirrored, angleKeyboard || circleKeyboard ? null : landmarksKeyboard ? [readOnly] : [readOnly, tool], interactionsBlocked,
    // A nudge advances the draft generation. It must not reveal X/check while
    // the same arrow is held, including a toolbar nudge that activates Mark.
    landmarksKeyboard ? [editor.sessionKey ?? editor.baseRevision, rendering.widthPx, rendering.heightPx] : null])
  useEffect(() => {
    const reset = () => { adjustmentKeys.current.clear(); setKeyboardAdjusting(false) }
    reset()
    window.addEventListener("blur", reset)
    return () => window.removeEventListener("blur", reset)
  }, [keyboardOwner])

  useEffect(() => {
    const section = sectionRef.current
    if (!section) return
    const handleChange = () => setIsFullscreen(document.fullscreenElement === section)
    document.addEventListener("fullscreenchange", handleChange)
    return () => document.removeEventListener("fullscreenchange", handleChange)
  }, [])

  const displayWidth = cameraView ? rendering.widthPx : 0
  const overlayView: ViewerOverlayView = { widthPx: rendering.widthPx, heightPx: rendering.heightPx, scale: cameraScale, mirrored, rotation: cameraRotation,
    activeGesture: Boolean(draftMarker || draftAngle || draftCircle || draftLandmarks || draftTplo || draftRotation !== null
      || ((landmarksPlacement || tploPlacement || tploFragmentDrawing) && placementPoint)
      || (pointerActive && (anglePlacement || circlePlacement || landmarksPlacement || editor.kind === "tplo"))) }
  // Context actions use screen pixels outside the gesture surface. Only their
  // anchor follows the image transform; buttons never scale or mirror.
  const contextAnchor = contextControls?.anchor
  const projectAnchor = (point: ImagePoint) => cameraView ? transformViewerPoint(cameraView.matrix,
    { x: point.x * rendering.widthPx, y: point.y * rendering.heightPx }) ?? { x: 0, y: 0 } : { x: 0, y: 0 }
  const anchor = projectAnchor(contextAnchor ?? { x: 0.5, y: 0.5 })
  const contextMinLeft = Math.min(editorControls ? 64 : 12, Math.max(12, viewportSize.width - 92))
  const { left: contextLeft, top: contextTop } = viewerContextPlacement(anchor, viewportSize, contextMinLeft,
    contextControls?.avoidPoints?.map(projectAnchor))
  const textureOwner = JSON.stringify([paperOwner, rendering.url, simulation?.id ?? null, rasterAttempt + textureAttempt])
  const textureStatus = textureState?.owner === textureOwner ? textureState.status : "loading"

  function pointFromPointer(event: PointerEvent<HTMLDivElement>): ImagePoint | null {
    const input = cameraController.input(event)
    const rect = input?.rect
    const pointer = input?.point ?? { x: NaN, y: NaN }
    if (!rect) return null
    // The camera inverse supplies an unrotated CSS-space input for existing adapters.
    if (editor.kind === "tplo" && (dragRef.current?.kind === "tplo-drag" || dragRef.current?.kind === "saw-drag" || dragRef.current?.kind === "tplo-rotate")) return tploPointerInPixels(pointer, rect, rendering)
    return mapClientPointToImage(pointer.x, pointer.y, rect, rendering.widthPx, rendering.heightPx, editor.kind === "circle" || editor.kind === "landmarks" || editor.kind === "tplo" ? 0 : edgeInset)
  }


  function anglePartFromPointer(event: PointerEvent<HTMLDivElement>, candidate = angleGeometry): AngleHit {
    const point = placementPointFromPointer(event)
    return paperReady && activeTool === "mark" && candidate && point ? paperSceneRef.current?.hitTestAngle(point) ?? null : null
  }
  function angleFromPointer(event: PointerEvent<HTMLDivElement>) {
    const point = placementPointFromPointer(event)
    return paperReady && anglePicking?.enabled && point ? paperSceneRef.current?.pickAngle(point, anglePicking.angles, anglePicking.selectedId) ?? null : null
  }
  function circlePartFromPointer(event: PointerEvent<HTMLDivElement>, candidate = circleGeometry): MeasurementCircleHit {
    const point = placementPointFromPointer(event)
    return paperReady && activeTool === "mark" && candidate && point ? paperSceneRef.current?.hitTestCircle(point) ?? null : null
  }
  function circleFromPointer(event: PointerEvent<HTMLDivElement>) {
    const point = placementPointFromPointer(event)
    return paperReady && circlePicking?.enabled && point ? paperSceneRef.current?.pickCircle(point, circlePicking.circles, circlePicking.selectedId) ?? null : null
  }
  function tploPartFromPointer(event: PointerEvent<HTMLDivElement>, candidate = tploGeometry): TploHit {
    const point = pointFromPointer(event)
    return paperReady && activeTool === "mark" && originEditable && candidate && point
      ? paperSceneRef.current?.hitTestTplo(point, editor.kind === "tplo" ? editor.keyboardTarget : undefined, candidate) ?? null : null
  }
  function landmarksPartFromPointer(event: PointerEvent<HTMLDivElement>, candidate = landmarksGeometry): LandmarksHit {
    const point = placementPointFromPointer(event), target = editor.kind === "landmarks" ? editor.keyboardTarget : undefined
    const preferred = LANDMARK_POINT_NAMES.find(name => name === target)
    return paperReady && activeTool === "mark" && candidate && point ? paperSceneRef.current?.hitTestLandmarks(point, preferred) ?? null : null
  }
  function placementPointFromPointer(event: PointerEvent<HTMLDivElement>) {
    const input = cameraController.input(event)
    const rect = input?.rect
    const pointer = input?.point ?? { x: NaN, y: NaN }
    return rect && viewerInputContains(pointer, rect)
      ? pointFromPointer(event) : null
  }

  function rotationPointFromPointer(event: PointerEvent<HTMLDivElement>) {
    const input = cameraController.input(event)
    const rect = input?.rect
    const pointer = input?.point ?? { x: NaN, y: NaN }
    if (!rotation?.active || !rotation.enabled || readOnly || activeTool !== "mark" || !tploGeometry || !rect) return null
    const handle = tploRotationHandle(tploGeometry, rotation.degrees, cameraScale)
    const point = tploPointerInPixels(pointer, rect, rendering)
    return handle && point && Math.hypot((point.x - handle.x) * rect.width / rendering.widthPx,
      (point.y - handle.y) * rect.height / rendering.heightPx) <= 12 ? point : null
  }

  function sawDragFromPointer(event: PointerEvent<HTMLDivElement>) {
    const input = cameraController.input(event)
    const point = input && tploPointerInPixels(input.point, input.rect, rendering)
    const part = saw && point && originEditable && !readOnly && activeTool === "mark" ? paperSceneRef.current?.sawPart(point) : null
    return saw && point && part ? beginSawDrag(saw, part, point, cameraScale) : null
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!navigation.allowsRaw(event.nativeEvent)) return
    navigation.cancelZoom()
    if (!cameraView || interactionsBlocked || currentGestureOwner.current !== gestureOwner) return
    if (event.button !== 0 || event.isPrimary === false || dragRef.current) return
    clearKeyboardAdjustment()
    event.currentTarget.focus({ preventScroll: true })
    if (tploKeyboardRef.current !== null) { tploKeyboardRef.current = null; previewTplo(null) }
    if (rotationKeyboardRef.current !== null) { rotationKeyboardRef.current = null; previewRotation(null) }
    const gesture = { owner: gestureOwner, startClient: { x: event.clientX, y: event.clientY } }
    if (navigation.contextPointerDown(event.nativeEvent)) {
      dragRef.current = { kind: "context", ...gesture }
      activePointerRef.current = event.pointerId
      setPointerActive(true)
      event.currentTarget.setPointerCapture(event.pointerId)
      event.preventDefault()
      return
    }
    const comparisonPoint = distanceOverlay?.onQuadrantChange ? pointFromPointer(event) : null
    const activeHit = comparisonPoint && activeTool === "mark" ? paperSceneRef.current?.hitTest(comparisonPoint) : null
    const comparison = comparisonPoint && activeHit !== "start" && activeHit !== "end"
      ? distanceOverlay?.intersections.find(item => distancePairKey(item.firstId, item.secondId) === distanceOverlay.selectedCrossingId
        && Math.hypot(item.center.x - comparisonPoint.x, item.center.y - comparisonPoint.y) <= crossingMarkerStyle.selectedRadiusPx / cameraScale) : undefined
    const rotationPoint = rotationPointFromPointer(event)
    const rotationDrag = rotationPoint && tploGeometry && rotation ? beginTploRotation(tploGeometry.center, rotation.degrees, rotationPoint) : null
    if (comparison) {
      dragRef.current = { kind: "comparison", comparison, ...gesture }
    } else if (rotationDrag) {
      dragRef.current = { ...rotationDrag, ...gesture }
    } else if (saw) {
      const drag = sawDragFromPointer(event)
      if (!drag) return
      dragRef.current = { ...drag, ...gesture }
    } else {
      const input = cameraController.input(event)
      const rect = input?.rect
      const pointer = input?.point ?? { x: NaN, y: NaN }
      if (!rect || !viewerInputContains(pointer, rect)) return
      const start = pointFromPointer(event)
      if (!start) return
      if (editor.kind === "tplo") {
        if (readOnly) return
        if (tploFragmentDrawing) {
          if (tploFragmentCount >= 500) return
          dragRef.current = { kind: "place-tplo", step: "fragment", count: tploFragmentCount, moved: false, ...gesture }
          setPlacementCursor({ owner: gestureOwner, point: start })
        } else if (tploPlacement) {
          dragRef.current = { kind: "place-tplo", step: tploPlacement.step, moved: false, ...gesture }
          setPlacementCursor({ owner: gestureOwner, point: start })
        } else {
          if (!originEditable) return
          const hit = tploPartFromPointer(event), drag = tploGeometry && beginTploDrag(tploGeometry, hit, start)
          if (!drag) return
          dragRef.current = { ...drag, ...gesture }
          setHoveredTploPart(hit)
          // Target selection is committed with the gesture, so changing UI
          // generation cannot cancel the pointer capture we just established.
        }
      } else if (editor.kind === "angle") {
        if (anglePlacement) {
          dragRef.current = { kind: "place-angle", step: anglePlacement.step, ...gesture }
          setPlacementCursor({ owner: gestureOwner, point: start })
        } else {
          const hit = anglePartFromPointer(event)
          const drag = angleGeometry && beginAngleDrag(angleGeometry, hit, start)
          if (!drag || !hit) return
          dragRef.current = { kind: "angle-tool", session: new ViewerToolGesture(event, {
            update: point => angleFromDrag(drag, point, rendering),
            precision: hit !== "body" ? () => paperSceneRef.current?.toggleToolPrecision({ family: "angle", point: hit }) : undefined,
          }), ...gesture }
          setHoveredAnglePart(hit)
          editor.onKeyboardTargetChange?.(hit)
        }
      } else if (editor.kind === "landmarks") {
        if (landmarksPlacement) {
          dragRef.current = { kind: "place-landmarks", point: landmarksPlacement.activePoint, moved: false, ...gesture }
          setPlacementCursor({ owner: gestureOwner, point: start })
        } else {
          const hit = landmarksPartFromPointer(event)
          const drag = landmarksGeometry && beginLandmarksDrag(landmarksGeometry, hit, start)
          if (!drag || !hit) return
          dragRef.current = { kind: "landmarks-tool", session: new ViewerToolGesture(event, {
            update: point => landmarksFromDrag(drag, point, rendering),
            precision: drag.kind === "resize-landmarks" ? () => paperSceneRef.current?.toggleToolPrecision({ family: "landmarks", point: drag.point }) : undefined,
          }), ...gesture }
          setHoveredLandmarksPart(hit)
          editor.onKeyboardTargetChange?.(hit)
        }
      } else if (editor.kind === "circle") {
        if (circlePlacement) {
          dragRef.current = { kind: "place-circle", step: circlePlacement.step, ...gesture }
          setPlacementCursor({ owner: gestureOwner, point: start })
        } else {
          const hit = circlePartFromPointer(event)
          const precision = paperSceneRef.current?.circlePrecisionTarget(start)
          const drag = circleGeometry && beginCircleDrag(circleGeometry, hit, start,
            precision === "edge")
          if (!drag || !hit) return
          dragRef.current = { kind: "circle-tool", session: new ViewerToolGesture(event, {
            update: point => circleFromDrag(drag, point, rendering),
            precision: precision ? () => paperSceneRef.current?.toggleToolPrecision({ family: "circle", point: precision }) : undefined,
          }), ...gesture }
          setHoveredCirclePart(hit)
          editor.onKeyboardTargetChange?.(hit === "center" ? "body" : hit)
        }
      } else {
        const result = markerTools.pointer.begin(event)
        if (result.kind !== "edit") return
        dragRef.current = { kind: "marker-tool", ...gesture }
      }
    }
    activePointerRef.current = event.pointerId
    onDistancePointerActivity?.(true)
    setPointerActive(true)
    event.currentTarget.setPointerCapture(event.pointerId)
    event.preventDefault()
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (navigation.isReserved() || dragRef.current && !navigation.allowsRaw(event.nativeEvent)) return
    if (interactionsBlocked || currentGestureOwner.current !== gestureOwner) return
    const drag = dragRef.current
    if (!drag) {
      if ((anglePlacement || circlePlacement || landmarksPlacement || tploPlacement || tploFragmentDrawing) && !readOnly && activeTool === "mark") {
        const point = placementPointFromPointer(event)
        setPlacementCursor(point ? { owner: gestureOwner, point } : null)
      } else if (editor.kind === "angle") setHoveredAnglePart(anglePartFromPointer(event))
      else if (editor.kind === "circle") setHoveredCirclePart(circlePartFromPointer(event))
      else if (editor.kind === "landmarks") setHoveredLandmarksPart(landmarksPartFromPointer(event))
      else if (editor.kind === "tplo") setHoveredTploPart(tploPartFromPointer(event))
      else markerTools.pointer.move(event)
      return
    }
    if (activePointerRef.current !== event.pointerId) return
    if (drag.owner !== gestureOwner) { handlePointerCancel(event); return }
    if (drag.kind === "context") { navigation.contextPointerMove(event.nativeEvent); return }
    if ((readOnly || activeTool !== "mark") && drag.kind !== "comparison") { handlePointerCancel(event); return }
    if (drag.kind === "marker-tool") { markerTools.pointer.move(event); return }
    if (drag.kind === "comparison") return

    if (drag.kind === "place-angle" || drag.kind === "place-circle" || drag.kind === "place-landmarks" || drag.kind === "place-tplo") {
      if (drag.kind === "place-landmarks" && Math.hypot(event.clientX - drag.startClient.x, event.clientY - drag.startClient.y) >= MIN_DISTANCE_DRAG_PX) drag.moved = true
      if (drag.kind === "place-tplo" && Math.hypot(event.clientX - drag.startClient.x, event.clientY - drag.startClient.y) >= MIN_DISTANCE_DRAG_PX) drag.moved = true
      const point = placementPointFromPointer(event)
      setPlacementCursor(point ? { owner: gestureOwner, point } : null)
      return
    }
    const end = pointFromPointer(event)
    if (!end) return
    if (drag.kind === "tplo-rotate") {
      const degrees = tploRotationFromPointer(drag, end)
      if (degrees !== null) previewRotation(degrees)
    } else if (drag.kind === "saw-drag") {
      const next = updateSawDrag(drag, end, rendering)
      const moved = drag.moved || Math.hypot(event.clientX - drag.startClient.x, event.clientY - drag.startClient.y) >= MIN_DISTANCE_DRAG_PX
      dragRef.current = { ...next, moved, owner: drag.owner, startClient: drag.startClient }
      paperSceneRef.current?.previewSaw({ ...next.saw, fragment: null }, next.stretchPx)
    } else if (drag.kind === "tplo-drag") {
      previewTplo(tploFromDrag(drag, end, rendering))
    } else if (drag.kind === "angle-tool") {
      const next = drag.session.preview(event, end)
      if (next) queueAnglePreview(next)
    } else if (drag.kind === "circle-tool") {
      const next = drag.session.preview(event, end)
      if (next) queueCirclePreview(next)
    } else if (drag.kind === "landmarks-tool") {
      const next = drag.session.preview(event, end)
      if (next) queueLandmarksPreview(next)
    }
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!navigation.allowsRaw(event.nativeEvent)) return
    if (interactionsBlocked || currentGestureOwner.current !== gestureOwner) return
    const drag = dragRef.current
    if (!drag || activePointerRef.current !== event.pointerId) return
    if (drag.owner !== gestureOwner) { handlePointerCancel(event); return }
    if (drag.kind === "context") {
      navigation.contextPointerUp(event.nativeEvent)
      dragRef.current = null; activePointerRef.current = null; setPointerActive(false)
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
      return
    }
    let committedAngle = angleGeometry
    if (drag.kind === "comparison" && distanceOverlay?.onQuadrantChange
      && Math.hypot(event.clientX - drag.startClient.x, event.clientY - drag.startClient.y) < MIN_DISTANCE_DRAG_PX) {
      const point = pointFromPointer(event)
      if (point) distanceOverlay.onQuadrantChange(drag.comparison.firstId, drag.comparison.secondId,
        quadrantAtPoint(drag.comparison, point))
    }
    let committedCircle = circleGeometry
    let committedLandmarks = landmarksGeometry
    let committedTplo = tploGeometry
    if (drag.kind === "tplo-rotate") {
      const point = pointFromPointer(event)
      const degrees = point && tploRotationFromPointer(drag, point)
      if (!readOnly && activeTool === "mark" && rotation?.enabled && degrees !== null
        && Math.hypot(event.clientX - drag.startClient.x, event.clientY - drag.startClient.y) >= MIN_DISTANCE_DRAG_PX) rotation.onChange(degrees)
    } else if (drag.kind === "place-tplo") {
      const point = placementPointFromPointer(event)
      if (editor.kind === "tplo" && !readOnly && activeTool === "mark" && point && !drag.moved
        && Math.hypot(event.clientX - drag.startClient.x, event.clientY - drag.startClient.y) < MIN_DISTANCE_DRAG_PX) {
        if (drag.step === "fragment" && tploFragmentDrawing && drag.count === tploFragmentCount && tploFragmentCount < 500)
          editor.onFragmentPoint?.(imagePointToNormalized(point, rendering), tploFragmentCount)
        else if (drag.step !== "fragment" && tploPlacement?.step === drag.step)
          editor.onPlacePoint?.(imagePointToNormalized(point, rendering), drag.step)
      }
    } else if (drag.kind === "place-angle") {
      const point = placementPointFromPointer(event)
      if (editor.kind === "angle" && !readOnly && activeTool === "mark" && point && anglePlacement?.step === drag.step
        && Math.hypot(event.clientX - drag.startClient.x, event.clientY - drag.startClient.y) < MIN_DISTANCE_DRAG_PX) {
        editor.onPlacePoint?.(imagePointToNormalized(point, rendering), drag.step)
      }
    } else if (drag.kind === "place-circle") {
      const point = placementPointFromPointer(event)
      if (editor.kind === "circle" && !readOnly && activeTool === "mark" && point && circlePlacement?.step === drag.step
        && Math.hypot(event.clientX - drag.startClient.x, event.clientY - drag.startClient.y) < MIN_DISTANCE_DRAG_PX) {
        editor.onPlacePoint?.(imagePointToNormalized(point, rendering), drag.step)
      }
    } else if (drag.kind === "place-landmarks") {
      const point = placementPointFromPointer(event)
      if (editor.kind === "landmarks" && !readOnly && activeTool === "mark" && point && landmarksPlacement?.activePoint === drag.point
        && !drag.moved && Math.hypot(event.clientX - drag.startClient.x, event.clientY - drag.startClient.y) < MIN_DISTANCE_DRAG_PX) {
        editor.onPlacePoint?.(imagePointToNormalized(point, rendering), drag.point)
      }
    } else if (drag.kind === "marker-tool") {
      markerTools.pointer.end(event)
      if (distanceOverlay?.selectedCrossingId) distanceOverlay.onCrossingDeselect?.()
    } else if (drag.kind !== "comparison" && !readOnly && activeTool === "mark") {
      const end = pointFromPointer(event)
      if (end) {
        if (drag.kind === "saw-drag") {
          if (drag.moved || Math.hypot(event.clientX - drag.startClient.x, event.clientY - drag.startClient.y) >= MIN_DISTANCE_DRAG_PX) {
            committedTplo = { ...updateSawDrag(drag, end, rendering).saw, fragment: null }
            onTploGeometryChange(committedTplo)
          } else if (drag.part === "start" || drag.part === "end") paperSceneRef.current?.toggleToolPrecision({ family: "tplo", point: drag.part })
        } else if (drag.kind === "tplo-drag") {
          const next = tploFromDrag(drag, end, rendering)
          if (next && Math.hypot(event.clientX - drag.startClient.x, event.clientY - drag.startClient.y) >= MIN_DISTANCE_DRAG_PX) {
            committedTplo = next
            onTploGeometryChange(next, drag.target)
          } else if (editor.kind === "tplo") editor.onKeyboardTargetChange?.(drag.target)
        } else if (drag.kind === "angle-tool") {
          const next = drag.session.finish(event, end)
          if (next) {
            committedAngle = next
            onAngleGeometryChange(next)
          }
        } else if (drag.kind === "circle-tool") {
          const next = drag.session.finish(event, end)
          if (next) {
            committedCircle = next
            onCircleGeometryChange(next)
          }
        } else if (drag.kind === "landmarks-tool") {
          const next = drag.session.finish(event, end)
          if (next) {
            committedLandmarks = next
            onLandmarksGeometryChange(next)
          }
        }
      }
    }
    dragRef.current = null
    activePointerRef.current = null
    setPointerActive(false)
    previewAngle(null)
    previewCircle(null)
    previewLandmarks(null)
    tploKeyboardRef.current = null
    previewTplo(null)
    rotationKeyboardRef.current = null
    previewRotation(null)
    setPlacementCursor(null)
    if (editor.kind === "angle") setHoveredAnglePart(anglePartFromPointer(event, committedAngle))
    else if (editor.kind === "circle") setHoveredCirclePart(circlePartFromPointer(event, committedCircle))
    else if (editor.kind === "landmarks") setHoveredLandmarksPart(landmarksPartFromPointer(event, committedLandmarks))
    else if (editor.kind === "tplo") setHoveredTploPart(tploPartFromPointer(event, committedTplo))
    cameraController.consolidate()
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }

  function handlePointerCancel(event: PointerEvent<HTMLDivElement>) {
    cameraController.consolidate()
    if (currentGestureOwner.current !== gestureOwner) return
    if (activePointerRef.current !== event.pointerId) return
    dragRef.current = null
    activePointerRef.current = null
    setPointerActive(false)
    cancelMarkerTool(gestureOwner)
    previewAngle(null)
    previewCircle(null)
    previewLandmarks(null)
    tploKeyboardRef.current = null
    previewTplo(null)
    rotationKeyboardRef.current = null
    previewRotation(null)
    setPlacementCursor(null)
    setHoveredAnglePart(null)
    setHoveredCirclePart(null)
    setHoveredLandmarksPart(null)
    setHoveredTploPart(null)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }

  function runHistory(direction: HistoryDirection) {
    if (!history || interactionsBlocked) return
    navigation.cancelControl(); navigation.cancelZoom(); navigation.cancelMultitouch()
    interruptGesture()
    history.setInteractionActive(false)
    void history.run(direction)
  }

  function startCameraControl(end?: () => void) {
    navigation.cancelControl()
    navigation.cancelMultitouch()
    navigation.cancelZoom()
    interruptGesture()
    if (end) navigation.registerControl(end)
  }

  useEffect(() => {
    if (!calibrationFitRequest || !sceneUsable) return
    const camera = cameraController.presentation.getSnapshot()
    if (!camera || !getViewerCameraProjection(camera)) return
    if (!calibrationFitRequest.consume()) return
    startCameraControl()
    cameraController.dispatch({ type: "rotate", degrees: 0 })
    cameraController.dispatch({ type: "fit" })
    cameraController.consolidate()
    cameraController.presentation.settle()
    calibrationFitRequest.onApplied?.()
  }, [calibrationFitRequest, sceneUsable, camera?.viewport.width, camera?.viewport.height])

  function reloadScene(resetCamera: boolean) {
    startCameraControl()
    if (resetCamera) {
      cameraController.dispatch({ type: "reset" })
      history?.clear()
      const camera = cameraController.presentation.getSnapshot()
      if (camera) history?.seedCamera({ center: camera.center, scale: camera.scale, rotation: camera.rotation, mirrored: camera.mirrored })
    }
    setChromeVisible(true)
    setReadOnlyHandOwner(null)
    setRasterState(null)
    setTextureState(null)
    setSceneAttempt(value => value + 1)
  }

  async function reloadView() {
    if (interactionsBlocked) return
    startCameraControl()
    if (!onReload) { reloadScene(true); return }
    setReloading(true)
    try { if (await onReload()) reloadScene(false) } finally { setReloading(false) }
  }

  function applyCameraKey(event: KeyboardEvent<HTMLElement>, current = cameraController.presentation.getSnapshot()) {
    if (!current) return
    const key = viewerKeyboardKey(event.key), command = viewerKeyboardCameraCommand(current, event.key)
    if (!command || event.repeat && !cameraKeys.current.has(key)) return
    if (!cameraKeys.current.size) startCameraControl()
    cameraKeys.current.add(key)
    cameraController.dispatch(command, false)
    event.preventDefault()
  }

  function handleCameraControlKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (interactionsBlocked || currentGestureOwner.current !== gestureOwner || event.defaultPrevented
      || event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey || navigation.isReserved()) return
    if (!(event.target instanceof Element) || !event.target.closest("[data-viewer-rotation-dial]")) return
    applyCameraKey(event)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (interactionsBlocked || currentGestureOwner.current !== gestureOwner || event.defaultPrevented
      || event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || !gestureTarget(event.currentTarget, event.target)) return
    if (navigation.isReserved() && event.key !== "Escape") return
    if (event.key === "Escape") {
      if (distanceOverlay?.selectedCrossingId) {
        event.preventDefault()
        event.stopPropagation()
        interruptGesture()
        distanceOverlay.onCrossingDeselect?.()
        return
      }
      setChromeVisible(true)
      const pointerId = activePointerRef.current
      dragRef.current = null
      activePointerRef.current = null
      setPointerActive(false)
      cancelMarkerTool(gestureOwner)
      previewAngle(null)
      previewCircle(null)
      previewLandmarks(null)
      tploKeyboardRef.current = null
      previewTplo(null)
      rotationKeyboardRef.current = null
      previewRotation(null)
      setPlacementCursor(null)
      setHoveredAnglePart(null)
      setHoveredCirclePart(null)
      setHoveredLandmarksPart(null)
      setHoveredTploPart(null)
      if (pointerId !== null && event.currentTarget.hasPointerCapture(pointerId)) event.currentTarget.releasePointerCapture(pointerId)
      if (editor.kind !== "distance" && editor.kind !== "angle" && editor.kind !== "circle" && editor.kind !== "landmarks" && editor.kind !== "tplo") onToolChange("pan")
      return
    }
    if (dragRef.current) return
    const liveCamera = cameraController.presentation.getSnapshot()
    const delta = viewerKeyboardDelta(liveCamera, event.key) ?? undefined
    const keyInput = { key: event.key, shiftKey: event.shiftKey, altKey: event.altKey, delta }
    const rotationStep = viewerRotationStep(event.key)
    const heldKey = viewerKeyboardKey(event.key)
    const hand = !readOnly && activeTool === "pan" || readOnlyHandOwner === gestureOwner
    const selected = Boolean(marker || angleGeometry || circleGeometry || landmarksGeometry || tploGeometry
      || picking?.selectedId || anglePicking?.selectedId || circlePicking?.selectedId || tploPicking?.selectedId
      || distanceOverlay?.selectedId || angleOverlay?.selectedId || circleOverlay?.selectedId || tploOverlay?.selectedId)
    const clinicalRotation = editor.kind === "tplo" && !hand && !readOnly && activeTool === "mark" && rotation?.active && rotation.enabled
    if (rotationStep !== null && clinicalRotation && !creationArmed) {
      if (event.altKey) return
      event.preventDefault()
      if (tploKeysRef.current.owner !== gestureOwner) tploKeysRef.current = { owner: gestureOwner, keys: new Set() }
      if (event.repeat && !tploKeysRef.current.keys.has(heldKey)) return
      tploKeysRef.current.keys.add(heldKey)
      const degrees = rotationPreviewRef.current?.owner === gestureOwner ? rotationPreviewRef.current.degrees : rotation!.degrees
      rotationKeyboardRef.current = gestureOwner
      previewRotation(Math.max(-180, Math.min(180, degrees + rotationStep)))
      return
    }
    if (liveCamera && !event.altKey && (rotationStep !== null || delta && (hand || !selected && !creationArmed))) {
      applyCameraKey(event, liveCamera)
      return
    }
    if (delta && editor.kind !== "tplo" && !readOnly && activeTool === "mark" && !creationArmed) {
      if (event.repeat && !clinicalKeys.current.has(event.key)) return
      clinicalKeys.current.add(event.key)
    }
    if (editor.kind === "tplo") {
      if (readOnly || activeTool !== "mark" || event.ctrlKey || event.metaKey || event.altKey) return
      if (tploPlacement || tploFragmentDrawing) {
        if (tploFragmentDrawing && tploFragmentCount >= 500) return
        if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
          event.preventDefault()
          if (tploKeysRef.current.owner !== gestureOwner) tploKeysRef.current = { owner: gestureOwner, keys: new Set() }
          if (event.repeat && !tploKeysRef.current.keys.has(event.key)) return
          if (!event.repeat) tploKeysRef.current.keys.add(event.key)
          const key = keyInput
          setPlacementCursor(current => {
            const origin = current?.owner === gestureOwner ? current.point : tploFragmentDrawing ? tploGeometry?.fragment?.at(-1) ?? null : null
            const point = tploPlacementFromKeyboard(tploPlacement ?? { step: "center" }, origin, key, rendering, mirrored)
            return point ? { owner: gestureOwner, point } : current
          })
        } else if (event.key === "Enter" && !event.repeat && placementPoint) {
          event.preventDefault()
          if (tploFragmentDrawing) editor.onFragmentPoint?.(imagePointToNormalized(placementPoint, rendering), tploFragmentCount)
          else if (tploPlacement) editor.onPlacePoint?.(imagePointToNormalized(placementPoint, rendering), tploPlacement.step)
          setPlacementCursor(null)
        }
        return
      }
      if (!tploGeometry) return
      if (rotation?.active && rotation.enabled) {
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return
        event.preventDefault()
        if (tploKeysRef.current.owner !== gestureOwner) tploKeysRef.current = { owner: gestureOwner, keys: new Set() }
        if (event.repeat && !tploKeysRef.current.keys.has(event.key)) return
        if (!event.repeat) tploKeysRef.current.keys.add(event.key)
        const previous = rotationPreviewRef.current?.owner === gestureOwner ? rotationPreviewRef.current.degrees : rotation.degrees
        const next = tploRotationFromKeyboard(previous, event)
        if (next !== null) { rotationKeyboardRef.current = gestureOwner; previewRotation(next) }
        return
      }
      if (!originEditable) return
      const shortcut = ({ "1": "body", "2": "center", "3": "edge", "4": "fragment" } as const)[event.key as "1" | "2" | "3" | "4"]
      if (shortcut && !saw && !event.repeat && tploKeyboardRef.current === null) {
        event.preventDefault(); editor.onKeyboardTargetChange?.(shortcut); return
      }
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return
      event.preventDefault()
      if (tploKeysRef.current.owner !== gestureOwner) tploKeysRef.current = { owner: gestureOwner, keys: new Set() }
      if (event.repeat && !tploKeysRef.current.keys.has(event.key)) return
      if (!event.repeat) tploKeysRef.current.keys.add(event.key)
      const previous = tploPreviewRef.current?.owner === gestureOwner ? tploPreviewRef.current.geometry : tploGeometry
      const next = tploFromKeyboard(previous, saw ? "body" : editor.keyboardTarget ?? "body", keyInput, rendering, mirrored)
      if (next) { tploKeyboardRef.current = gestureOwner; previewTplo(next) }
      return
    }
    if (editor.kind === "landmarks") {
      if (landmarksPlacement) {
        if (readOnly || activeTool !== "mark" || event.ctrlKey || event.metaKey || event.altKey) return
        if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
          event.preventDefault()
          const key = keyInput
          setPlacementCursor(current => {
            const point = landmarksPlacementFromKeyboard(landmarksPlacement, current?.owner === gestureOwner ? current.point : null, key, rendering, mirrored)
            return point ? { owner: gestureOwner, point } : current
          })
        } else if (event.key === "Enter" && !event.repeat && placementPoint) {
          event.preventDefault()
          editor.onPlacePoint?.(imagePointToNormalized(placementPoint, rendering), landmarksPlacement.activePoint)
          setPlacementCursor(null)
        }
        return
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const targetShortcut = ({ "1": "body", "2": "plateau_cranial", "3": "plateau_caudal", "4": "intercondylar_midpoint", "5": "talus_center" } as const)[event.key as "1" | "2" | "3" | "4" | "5"]
      if (!readOnly && activeTool === "mark" && landmarksGeometry && !event.ctrlKey && !event.metaKey && !event.altKey
        && targetShortcut && editor.onKeyboardTargetChange) {
        event.preventDefault()
        editor.onKeyboardTargetChange(targetShortcut)
        return
      }
      if (readOnly || activeTool !== "mark" || !landmarksGeometry || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return
      event.preventDefault()
      const previous = keyboardDraft.current?.kind === "landmarks" && keyboardDraft.current.owner === gestureOwner ? keyboardDraft.current.geometry : landmarksGeometry
      const next = landmarksFromKeyboard(previous, editor.keyboardTarget ?? "body", keyInput, rendering, mirrored)
      if (next) { keyboardDraft.current = { owner: gestureOwner, kind: "landmarks", geometry: next }; previewLandmarks(next) }
      return
    }
    if (editor.kind === "circle") {
      if (circlePlacement) {
        if (!readOnly && activeTool === "mark" && event.key === "Enter" && !event.repeat && editor.onPlaceCentered) {
          event.preventDefault()
          editor.onPlaceCentered()
        }
        return
      }
      const targetShortcut = ({ "1": "body", "2": "edge" } as const)[event.key as "1" | "2"]
      if (!readOnly && activeTool === "mark" && circleGeometry && !event.ctrlKey && !event.metaKey && !event.altKey
        && targetShortcut && editor.onKeyboardTargetChange) {
        event.preventDefault()
        editor.onKeyboardTargetChange(targetShortcut)
        return
      }
      if (readOnly || activeTool !== "mark" || !circleGeometry || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return
      event.preventDefault()
      const previous = keyboardDraft.current?.kind === "circle" && keyboardDraft.current.owner === gestureOwner ? keyboardDraft.current.geometry : circleGeometry
      const next = circleFromKeyboard(previous, editor.keyboardTarget ?? "body", keyInput, rendering, mirrored)
      if (next) { keyboardDraft.current = { owner: gestureOwner, kind: "circle", geometry: next }; previewCircle(next) }
      return
    }
    if (editor.kind === "angle") {
      if (anglePlacement) {
        if (!readOnly && activeTool === "mark" && event.key === "Enter" && !event.repeat && editor.onPlaceCentered) {
          event.preventDefault()
          editor.onPlaceCentered()
        }
        return
      }
      const targetShortcut = ({ "1": "body", "2": "start", "3": "vertex", "4": "end" } as const)[event.key as "1" | "2" | "3" | "4"]
      if (!readOnly && activeTool === "mark" && angleGeometry && !event.ctrlKey && !event.metaKey && !event.altKey
        && targetShortcut && editor.onKeyboardTargetChange) {
        event.preventDefault()
        editor.onKeyboardTargetChange(targetShortcut)
        return
      }
      if (readOnly || activeTool !== "mark" || !angleGeometry || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return
      event.preventDefault()
      const previous = keyboardDraft.current?.kind === "angle" && keyboardDraft.current.owner === gestureOwner ? keyboardDraft.current.geometry : angleGeometry
      const next = angleFromKeyboard(previous, editor.keyboardTarget ?? "body", keyInput, rendering, mirrored)
      if (next) { keyboardDraft.current = { owner: gestureOwner, kind: "angle", geometry: next }; previewAngle(next) }
      return
    }
    markerTools.keyDown(event, delta)
  }

  function handleKeyboardRelease(released: string) {
    const key = viewerKeyboardKey(released)
    markerTools.keyUp(key)
    if (cameraKeys.current.delete(key) && !cameraKeys.current.size) cameraController.settle()
    if (clinicalKeys.current.delete(key) && !clinicalKeys.current.size) {
      const draft = keyboardDraft.current
      keyboardDraft.current = null
      if (draft?.owner === gestureOwner && currentGestureOwner.current === gestureOwner && !readOnly && activeTool === "mark" && !interactionsBlocked) {
        if (draft.kind === "angle") { previewAngle(null); onAngleGeometryChange(draft.geometry) }
        if (draft.kind === "circle") { previewCircle(null); onCircleGeometryChange(draft.geometry) }
        if (draft.kind === "landmarks") { previewLandmarks(null); onLandmarksGeometryChange(draft.geometry) }
      }
    }

    adjustmentKeys.current.delete(key)
    setKeyboardAdjusting(adjustmentKeys.current.size > 0)
    const tploKeys = tploKeysRef.current.owner === gestureOwner ? tploKeysRef.current.keys : null
    tploKeys?.delete(key)
    if (tploKeys?.size === 0 && tploKeyboardRef.current === gestureOwner && currentGestureOwner.current === gestureOwner
      && editor.kind === "tplo" && !readOnly && activeTool === "mark" && !interactionsBlocked) {
      const next = tploPreviewRef.current?.owner === gestureOwner ? tploPreviewRef.current.geometry : null
      tploKeyboardRef.current = null
      previewTplo(null)
      if (next) onTploGeometryChange(next, editor.keyboardTarget ?? "body")
    }
    if (tploKeys?.size === 0 && rotationKeyboardRef.current === gestureOwner && currentGestureOwner.current === gestureOwner
      && rotation?.enabled && !readOnly && activeTool === "mark" && !interactionsBlocked) {
      const next = rotationPreviewRef.current?.owner === gestureOwner ? rotationPreviewRef.current.degrees : null
      rotationKeyboardRef.current = null
      previewRotation(null)
      if (next !== null) rotation.onChange(next)
    }
  }

  async function toggleFullscreen() {
    const section = sectionRef.current
    if (!section) return
    if (document.fullscreenElement === section) await document.exitFullscreen()
    else await section.requestFullscreen()
  }

  async function downloadImage() {
    if (interactionsBlocked || currentRaster?.status !== "ready" || downloadState?.owner === downloadOwner && downloadState.status === "saving") return
    const canvas = viewportRef.current?.querySelector<HTMLCanvasElement>("canvas[data-paper-marker-overlay]")
    if (!canvas || !paperSceneRef.current?.isAvailable()) return
    const request = {}, owner = downloadOwner
    downloadRequest.current = request
    setDownloadState({ owner, status: "saving" })
    try {
      cameraController.presentation.settle()
      const blob = await createViewerJpeg(canvas, inverted ? "#ffffff" : "#000000")
      if (downloadContext.current !== owner || downloadRequest.current !== request) return
      saveViewerJpeg(blob, name, canvas.ownerDocument)
      setDownloadState(null)
    } catch {
      if (downloadContext.current === owner && downloadRequest.current === request) setDownloadState({ owner, status: "error" })
    } finally { if (downloadRequest.current === request) downloadRequest.current = null }
  }

  useViewerNotification(downloadOwner, downloadState?.owner === downloadOwner && downloadState.status === "error" ? {
    kind: "error", title: t("downloadErrorTitle"), description: t("downloadError"), persistent: false,
  } : null)
  const navigationHintId = useId()
  return (
    <section aria-label={t("region")} data-image-viewer className={`relative order-2 flex min-h-[32rem] min-w-0 flex-col overflow-hidden rounded-[var(--radius-token-md)] border border-border text-white lg:col-start-2 lg:row-start-1 lg:min-h-0 lg:order-none fullscreen:rounded-none fullscreen:border-0 ${inverted ? "bg-[var(--case-viewer-canvas-inverted)]" : "bg-[var(--case-viewer-shell)]"}`} ref={sectionRef}
      onKeyDownCapture={trackAdjustmentKey} onKeyDown={handleCameraControlKeyDown} onBlurCapture={clearKeyboardAdjustment}>
      <div className={`flex min-h-0 flex-1 flex-col ${interactionNotice ? "pointer-events-none" : ""}`} inert={Boolean(interactionNotice)}>
        <div className="flex min-h-12 shrink-0 items-center justify-center px-2 py-1">
          <ViewerTopToolbar panelMenu={panelMenu} label={t("tools")} tool={activeTool} readOnly={readOnly} disabled={interactionsBlocked}
            toolActive={!readOnly || readOnlyHandOwner === gestureOwner} toolsLabel={t("interactionTools")} markLabel={t("selectAdjust")}
            panLabel={t("pan")} panHint={t("panHint")}
            onMark={() => { setChromeVisible(true); setReadOnlyHandOwner(null); onToolChange("mark") }}
            onPan={() => { setChromeVisible(true); if (readOnly) setReadOnlyHandOwner(value => value === gestureOwner ? null : gestureOwner); else onToolChange("pan") }}
            downloadLabel={t("download")} downloadHint={t("downloadHint")} downloadDisabled={interactionsBlocked || currentRaster?.status !== "ready"}
            downloading={downloadState?.owner === downloadOwner && downloadState.status === "saving"} onDownload={() => void downloadImage()}
            reloadLabel={t("reload")} reloadHint={t("reloadHint")} reloadDisabled={interactionsBlocked}
            reloading={reloading} onReload={() => void reloadView()}
            fullscreenLabel={t(isFullscreen ? "exitFullscreen" : "fullscreen")} fullscreen={isFullscreen} onFullscreen={() => void toggleFullscreen()}
            portalContainer={sectionRef.current} recovery={<ViewerRecoveryMenu planSaving={planSaving} viewerState={viewerState}
              history={history} portalContainer={sectionRef.current} />} />
        </div>
        <div className="relative min-h-[26rem] flex-1 lg:min-h-0">
          <p id={navigationHintId} className="sr-only">{t("navigationHint")}</p>
          <div
            aria-label={!readOnly && editor.kind === "tplo" ? tTplo(rotation?.active ? "simulation.hint" : tploFragmentDrawing ? "fragment.keyboardHint" : tploPlacement ? "placement.keyboardHint" : saw ? "saw.keyboardHint" : "viewer.keyboardHint") : !readOnly && editor.kind === "landmarks" ? tLandmarks(landmarksPlacement ? "placement.keyboardHint" : "viewer.keyboardHint") : !readOnly && editor.kind === "circle" ? circlePlacement ? tCircle("placement.keyboardHint", { step: tCircle(`placement.${circlePlacement.step}Hint`) }) : tCircle("viewer.keyboardHint") : !readOnly && editor.kind === "angle" ? anglePlacement ? tAngle("placement.keyboardHint", { step: tAngle(`placement.${anglePlacement.step}Hint`) }) : tAngle("viewer.keyboardHint") : !readOnly && editor.kind === "distance" ? tDistance("keyboardHint") : t(readOnly ? "region" : "keyboardHint")}
            className={`absolute inset-0 overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-inset touch-none ${inverted ? "bg-[var(--case-viewer-canvas-inverted)] focus-visible:ring-black/50" : "bg-[var(--case-viewer-canvas)] focus-visible:ring-white/50"} ${activeTool === "pan" ? "cursor-grab active:cursor-grabbing" : (editor.kind === "tplo" ? hoveredTploPart : editor.kind === "landmarks" ? hoveredLandmarksPart : editor.kind === "circle" ? hoveredCirclePart : editor.kind === "angle" ? hoveredAnglePart : hoveredMarkerPart) ? "cursor-grab active:cursor-grabbing" : "cursor-crosshair"}`}
            data-calibration-viewport
            aria-describedby={navigationHintId}
            aria-disabled={!sceneUsable}
            onKeyDown={handleKeyDown}
            onLostPointerCapture={handlePointerCancel}
            onPointerCancel={handlePointerCancel}
            onPointerDown={handlePointerDown}
            onPointerLeave={() => {
              if (!dragRef.current) { markerTools.pointer.leave(); setHoveredAnglePart(null); setHoveredCirclePart(null); setHoveredLandmarksPart(null); setHoveredTploPart(null); setPlacementCursor(null) }
            }}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            ref={viewportRef}
            role="group"
            tabIndex={interactionsBlocked ? -1 : 0}
          >
            <span role="img" aria-label={t("imageAlt", { name })} className="sr-only" />
            {displayWidth > 0 ? <ViewerPaperMarkerOverlay key={sceneOwner} sceneRef={paperSceneRef}
              onMeasurementGeometryReady={onMeasurementGeometryReady}
              cameraPresentation={cameraController.presentation}
              tploOverlay={tploOverlay}
              simulation={simulation}
              onTextureState={value => { setTextureState(value); if (value?.status === "error") onTextureError?.() }}
              tploEditor={editor.kind === "tplo" ? { id: editor.id, geometry: readOnly ? tploGeometry : draftTplo ?? tploGeometry,
                editable: !readOnly && originEditable, placement: tploPlacement, fragmentDrawing: tploFragmentDrawing,
                cursor: !readOnly && activeTool === "mark" && (!tploFragmentDrawing || tploFragmentCount < 500) ? placementPoint : null,
                focusedPart: editor.keyboardTarget, hoveredPart: activeTool === "mark" && !interactionsBlocked ? hoveredTploPart : null,
                rotation: rotation?.active && rotation.enabled && tploGeometry && !readOnly ? {
                  degrees: draftRotation ?? rotation.degrees, preview: draftRotation !== null || simulation?.source === "preview",
                  label: `${draftRotation !== null || simulation?.source === "preview" ? "≈ " : ""}${formatAngleDegrees(draftRotation ?? rotation.degrees, format.number)}`,
                } : undefined,
              } : undefined}
              interactionKey={markerSceneKey}
              onUnavailable={() => { setPaperUnavailableOwner(sceneOwner); setPaperReadyOwner(value => value === sceneOwner ? null : value) }}
              raster={{ owner: paperOwner, url: rendering.url, widthPx: rendering.widthPx, heightPx: rendering.heightPx,
                previewWidthPx: rendering.previewWidthPx, previewHeightPx: rendering.previewHeightPx,
                brightness, contrast, inverted, attempt: rasterAttempt + textureAttempt }}
              onRasterState={value => {
                setRasterState(value)
                if (value?.status === "ready") onImageLoad?.()
                else if (value?.status === "error") onImageError?.({ preserveDisplay: value.retained })
              }}
              onReady={ready => setPaperReadyOwner(value => ready ? sceneOwner : value === sceneOwner ? null : value)}
              distanceOverlay={distanceOverlay} activeGesture={overlayView.activeGesture}
              angleOverlay={angleOverlay} angleEditor={editor.kind === "angle" ? {
                geometry: readOnly ? angleGeometry : draftAngle ?? angleGeometry, editable: !readOnly,
                placement: anglePlacement, cursor: !readOnly && activeTool === "mark" ? placementPoint : null,
                focusedPart: editor.keyboardTarget, hoveredPart: activeTool === "mark" && !interactionsBlocked ? hoveredAnglePart : null,
              } : undefined}
              circleOverlay={circleOverlay} circleEditor={editor.kind === "circle" ? {
                geometry: readOnly ? circleGeometry : draftCircle ?? circleGeometry, editable: !readOnly,
                placement: circlePlacement, cursor: !readOnly && activeTool === "mark" ? placementPoint : null,
                focusedPart: editor.keyboardTarget, hoveredPart: activeTool === "mark" && !interactionsBlocked ? hoveredCirclePart : null,
              } : undefined}
              landmarksOverlay={landmarksOverlay} landmarksEditor={editor.kind === "landmarks" ? {
                geometry: readOnly ? landmarksGeometry : draftLandmarks ?? landmarksGeometry, editable: !readOnly,
                placement: landmarksPlacement, cursor: !readOnly && activeTool === "mark" ? placementPoint : null,
                focusedPart: editor.keyboardTarget, hoveredPart: activeTool === "mark" && !interactionsBlocked ? hoveredLandmarksPart : null,
              } : undefined}
              localScene={markerTools.localScene}
              selection={scenePicking?.selection ?? null}
              calibration={editor.kind === "calibration"}
              lockAngle={editor.kind === "distance" && editor.lockAngle}
              view={{ widthPx: rendering.widthPx, heightPx: rendering.heightPx, width: viewportSize.width, height: viewportSize.height,
                scale: cameraScale, pan, mirrored }} marker={readOnly ? marker : draftMarker ?? marker} editable={!readOnly}
              activePart={activeTool === "mark" && !interactionsBlocked ? hoveredMarkerPart ?? (editor.kind === "distance" ? editor.keyboardTarget ?? null : null) : null} /> : null}
          </div>
          {!paperReady ? <div data-viewer-renderer-state={paperUnavailableOwner === sceneOwner ? "error" : "loading"} role="status" className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[var(--case-viewer-canvas)] px-6 text-center text-sm text-white/80">
            <span>{t(paperUnavailableOwner === sceneOwner ? "unavailable" : "loading")}</span>
            {paperUnavailableOwner === sceneOwner ? <>
              <span className="max-w-sm text-xs text-white/60">{t("unavailableDescription")}</span>
              <button type="button" className="rounded-[var(--radius-token-sm)] px-3 py-2 text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70" onClick={() => { interruptGesture(); setSceneAttempt(value => value + 1) }}>{t("retry")}</button>
            </> : null}
          </div> : null}
          {paperReady && !simulation && currentRaster?.status !== "ready" ? <div role="status" className="absolute right-20 bottom-4 left-4 z-20 ml-auto max-w-56 rounded-[var(--radius-token-sm)] bg-[var(--color-obsidian)] p-2 text-[11px] text-white/80">
            {tPreview(currentRaster?.status === "error" ? "error" : "loading")}
            {currentRaster?.status === "error" ? <button type="button" onClick={() => { setRasterAttempt(value => value + 1); onImageRetry?.() }}
              className="mt-1 block rounded-[var(--radius-token-sm)] px-1 py-1 text-white outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white/70">{tPreview("refresh")}</button> : null}
          </div> : null}
          {paperReady && simulation && textureStatus !== "ready" ? <div role="status" className="absolute right-20 bottom-4 left-4 z-20 ml-auto max-w-56 rounded-[var(--radius-token-sm)] bg-[var(--color-obsidian)] p-2 text-[11px] text-white/80">
            {tTplo(textureStatus === "error" ? "simulation.textureError" : "simulation.textureLoading")}
            {textureStatus === "error" ? <button type="button" onClick={() => { setTextureAttempt(value => value + 1); onTextureRetry?.() }}
              className="mt-1 block rounded-[var(--radius-token-sm)] px-1 py-1 text-white outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white/70">{tTplo("simulation.textureRetry")}</button> : null}
          </div> : null}
          <div data-viewer-chrome data-viewer-camera-controls hidden={!chromeVisible}
            className={`absolute right-3 bottom-3 z-20 flex flex-col items-center gap-1 ${chromeVisible ? "" : "hidden"}`}>
            <ViewerRotationDial presentation={cameraController.presentation} disabled={interactionsBlocked}
              label={t("rotate")}
              onStart={startCameraControl} onRotate={degrees => cameraController.dispatch({ type: "rotate", degrees }, false)} onEnd={cameraController.settle} />
            <div aria-label={t("zoomControls")} role="group" className="flex gap-px overflow-hidden rounded-[var(--radius-token-sm)] bg-[var(--color-obsidian)]">
              <ViewerButton className="size-7 rounded-none" label={t("zoomOut")} {...navigation.zoomButton(-1)} disabled={interactionsBlocked || navigation.zoomButton(-1).disabled}><Minus aria-hidden="true" /></ViewerButton>
              <ViewerButton className="size-7 rounded-none" label={t("zoomIn")} {...navigation.zoomButton(1)} disabled={interactionsBlocked || navigation.zoomButton(1).disabled}><Plus aria-hidden="true" /></ViewerButton>
            </div>
            <span className="sr-only">{t("zoomValue", { percent: Math.round(zoom * 100) })}</span>
          </div>
          {contextControls && !pointerActive && !keyboardAdjusting ? <div className="absolute z-30" style={{ left: contextLeft, top: contextTop }}>{contextControls.content}</div> : null}
        </div>
      </div>
      {editorControls ? <ViewerEditorControls>{editorControls}</ViewerEditorControls> : null}
      {interactionNotice}
    </section>
  )
}

export { CaseImageViewer }
export type { ViewerTool }
