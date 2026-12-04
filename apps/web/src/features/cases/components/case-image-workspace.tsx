"use client"

import { reloadWorkspace } from "../lib/workspace-reload"
import { fetchImagePlan } from "../services/image-plan-api"
import type { ImagePlan } from "../schemas/image-plan.schema"
import { hasWorkspaceChanges, workspacePlan } from "../lib/workspace-plan-draft"
import { workspacePlanSaving } from "../lib/workspace-plan-saving"
import { workspaceHistory } from "../lib/workspace-history"
import { existingWorkspaceViewerState, workspaceViewerState } from "../lib/workspace-viewer-state"
import { useViewerStateLifecycle } from "../hooks/use-viewer-state-lifecycle"

import type { ViewerCameraStore } from "../lib/viewer-camera-store"
import { Menu } from "lucide-react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useTranslations } from "next-intl"
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type KeyboardEvent } from "react"
import { toast } from "@/lib/notifications"

import { useUnsavedChangesGuard } from "@/components/shared/app-shell/unsaved-changes-guard"
import { useCaseImagePreview } from "../hooks/use-case-image-preview"
import { useImageCalibration } from "../hooks/use-image-calibration"
import { useImageDistance } from "../hooks/use-image-distance"
import { useImageAngle } from "../hooks/use-image-angle"
import { useImageCircle } from "../hooks/use-image-circle"
import { useImageLandmarks } from "../hooks/use-image-landmarks"
import { useImageTplo } from "../hooks/use-image-tplo"
import { useTploParameterSaveActions } from "../hooks/use-tplo-parameter-save-actions"
import { useTploGeometrySaveActions, type TploGeometryConfirmation } from "../hooks/use-tplo-geometry-save-actions"
import { useTploDeletion } from "../hooks/use-tplo-deletion"
import { useDistanceSaveActions } from "../hooks/use-distance-save-actions"
import { useAngleSaveActions } from "../hooks/use-angle-save-actions"
import { useCircleSaveActions } from "../hooks/use-circle-save-actions"
import { useLandmarksSaveActions } from "../hooks/use-landmarks-save-actions"
import { useAngleDeletion } from "../hooks/use-angle-deletion"
import { useCircleDeletion } from "../hooks/use-circle-deletion"
import { useLandmarksDeletion } from "../hooks/use-landmarks-deletion"
import { useImageDisplaySettings } from "../hooks/use-image-display-settings"
import { closeOtherCleanMeasurementEditor, hasImagePlanDraft, hasUnsavedPlanChanges } from "../lib/image-plan-draft"
import { hasConfirmedImageScale } from "../lib/calibration-product-state"
import { selectSavedDistances } from "../lib/distance-result"
import { selectSavedAngles } from "../lib/angle-result"
import { circleMeasureFor, selectSavedCircles } from "../lib/circle-result"
import { selectSavedLandmarks } from "../lib/landmarks-result"
import { selectSavedTplo } from "../lib/tplo-result"
import { SAW_ARC_DEGREES } from "../lib/crescentic-saw"
import { tploInPixels, tploRadiusMm, type TploGeometry } from "../lib/tplo-geometry"
import { tploEditorPlacement } from "../lib/tplo-placement"
import { tploValuesPreview, type ViewerTploSimulation } from "../lib/tplo-preview"
import { tploParameterFields } from "../lib/tplo-parameters"
import { landmarksValuesPreview, type LandmarksPreview } from "../lib/landmarks-preview"
import type { LandmarksGeometry } from "../lib/landmarks-geometry"
import type { LandmarksAdjustmentTarget } from "../lib/landmarks-interaction"
import { LANDMARK_POINT_NAMES } from "../lib/landmarks-editor"
import { tploClinicalProtocolQueryOptions } from "../lib/tplo-reference-query-options"
import { circleValuesPreview, type CirclePreview } from "../lib/circle-preview"
import { circleHasValidRadius, type CircleGeometry } from "../lib/circle-geometry"
import { angleDegreesPreview, type AnglePreview } from "../lib/angle-preview"
import type { AngleGeometry } from "../lib/angle-geometry"
import { calibrationDistanceLine } from "../lib/calibration-distance"
import { CalibrationMeasureIntent, type CalibrationMeasureToken } from "../lib/calibration-measure-intent"
import { distanceLengthPreview, type DistancePreview } from "../lib/distance-preview"
import { distancePairKey, type DistanceMeasurementGeometry } from "../lib/distance-measurement-geometry"
import { lastDistanceInProject, placeDistanceInView, type DistancePlacementReader, type DistanceCreationResult, type DistanceRepositionResult } from "../lib/distance-creation-placement"
import { lineQuadrants, type DistanceQuadrant } from "../lib/line-quadrants"
import { sameDistanceGeometry, type DistanceEditor, type DistanceGeometry } from "../lib/distance-editor"
import { isSceneTarget, sceneFocusExit, sceneSelection, type SceneFamily, type SceneSelection, type SceneTarget } from "../lib/scene-selection"
import { segmentMeasureFor } from "../lib/segment-measure"
import { hasUniquePlanObjectIds, tploCommandMatchesDocument, type SaveLandmarksInput } from "../schemas/image-plan-command.schema"
import { imagePlanSaveOwner, imagePlanSaveSection, isCalibrationSaveLocked, type ImagePlanSaveState } from "../lib/calibration-save-state"
import type { CaseImage } from "../types/case-image"
import { CaseImageCalibrationPanel } from "./case-image-calibration-panel"
import { CaseImageOptionsPanel } from "./case-image-options-panel"
import { CaseImageToolsPanel } from "./case-image-tools-panel"
import { CaseImageDistanceValues } from "./case-image-distance-values"
import { CaseImageDistanceCrossingToolbar } from "./case-image-distance-crossing-toolbar"
import { CaseImageDistanceToolbar } from "./case-image-distance-toolbar"
import { CaseImageDistanceActions } from "./case-image-distance-actions"
import { CaseImageDistanceDeleteDialog } from "./case-image-distance-delete-dialog"
import { CaseImageTploSaved } from "./case-image-tplo-saved"
import { CaseImageTploValues } from "./case-image-tplo-values"
import { CaseImageTploActions } from "./case-image-tplo-actions"
import { CaseImageTploDeleteDialog } from "./case-image-tplo-delete-dialog"
import { CaseImageTploDeleteButton, CaseImageTploNewAction } from "./case-image-tplo-menu-actions"
import { CaseImageTploParameters } from "./case-image-tplo-parameters"
import { CaseImageSawControls } from "./case-image-saw-controls"
import { CaseImageTploCutControls } from "./case-image-tplo-cut-controls"
import { CaseImageTploFragmentControls } from "./case-image-tplo-fragment-controls"
import { CaseImageTploFragmentActions, CaseImageTploFragmentDrawing } from "./case-image-tplo-fragment-drawing"
import { CaseImageTploRotationControls, CaseImageTploComparison } from "./case-image-tplo-rotation-controls"
import { CaseImageLandmarksValues } from "./case-image-landmarks-values"
import { CaseImageLandmarksCreationControls } from "./case-image-landmarks-creation-controls"
import { CaseImageLandmarksAdjustmentControls } from "./case-image-landmarks-adjustment-controls"
import { CaseImageLandmarksActions } from "./case-image-landmarks-actions"
import { CaseImageLandmarksProtocol } from "./case-image-landmarks-protocol"
import { CaseImageLandmarksDeleteDialog } from "./case-image-landmarks-delete-dialog"
import { CaseImageLandmarksMethodDialog } from "./case-image-landmarks-method-dialog"
import { CaseImageCircleValues } from "./case-image-circle-values"
import { CaseImageCircleCreationControls } from "./case-image-circle-creation-controls"
import { CaseImageCircleToolbar } from "./case-image-circle-toolbar"
import { CaseImageCircleActions } from "./case-image-circle-actions"
import { CaseImageCircleDeleteDialog } from "./case-image-circle-delete-dialog"
import { CaseImageAngleValues } from "./case-image-angle-values"
import { CaseImageAngleCreationControls } from "./case-image-angle-creation-controls"
import { CaseImageAngleToolbar } from "./case-image-angle-toolbar"
import { CaseImageAngleActions } from "./case-image-angle-actions"
import { CaseImageAngleDeleteDialog } from "./case-image-angle-delete-dialog"
import type { DistanceAdjustmentTarget } from "../lib/distance-line-interaction"
import type { AngleAdjustmentTarget } from "../lib/angle-interaction"
import type { CircleAdjustmentTarget } from "../lib/circle-interaction"
import type { TploAdjustmentTarget } from "../lib/tplo-interaction"
import { CalibrationIntroductionDialog } from "./calibration-introduction-dialog"
import { casesQueryKeys as keys } from "../hooks/cases-query-keys"
import { CasePreviewPanel } from "./case-preview-panel"
import { CaseWorkspacePanel, type WorkspacePanelSection } from "./case-workspace-panel"
import type { ViewerTool } from "./case-image-viewer"
import { ViewerButton } from "./viewer-toolbar"

type DistanceDeletionRequest = { id: string; baseRevision: number; name: string; caseId: string; imageId: string; client: ReturnType<typeof useQueryClient> }
/** Family in contextual focus. Each hook remembers its own object; only this choice gives it handles and a panel. */
type MeasurementChoice = { tool: SceneFamily; caseId: string; imageId: string; client: ReturnType<typeof useQueryClient> }

type SceneRequest = SceneSelection | { open: SceneFamily | "calibration" }

function CaseImageWorkspace({ cameraStore, image, activeSection, onSectionChange, caseContext, imageList, imageActions, caseLocked, onReadError }: {
  cameraStore?: ViewerCameraStore
  image: CaseImage; activeSection: WorkspacePanelSection; onSectionChange: (section: WorkspacePanelSection) => void;
  caseContext: ReactNode; imageList: ReactNode; imageActions: ReactNode; caseLocked: boolean
  /** The plan could not be read after every attempt. The image closes and keeps its unsaved changes. */
  onReadError: () => void
}) {
  const t = useTranslations("cases.workspace.calibration")
  const tImage = useTranslations("cases.workspace.image")
  const tPanel = useTranslations("cases.workspace.panel")
  const tDistance = useTranslations("cases.workspace.distance")
  const tAngle = useTranslations("cases.workspace.angle")
  const tCircle = useTranslations("cases.workspace.circle")
  const tLandmarks = useTranslations("cases.workspace.landmarks")
  const tTplo = useTranslations("cases.workspace.tplo")
  const tViewer = useTranslations("cases.workspace.viewer")
  const client = useQueryClient()
  const calibrationMatrix = JSON.stringify([image.widthPx, image.heightPx, image.kind, image.pixelSpacingMm, image.imagerPixelSpacingMm])
  const calibrationContext = useMemo(() => ({ client, caseId: image.caseId, imageId: image.id,
    matrix: calibrationMatrix, measure: new CalibrationMeasureIntent(() => existingWorkspaceViewerState(client,
      { caseId: image.caseId, imageId: image.id })?.holdClinicalCreation()) }), [client, image.caseId, image.id, calibrationMatrix])
  const currentCalibrationContext = useRef(calibrationContext)
  currentCalibrationContext.current = calibrationContext
  const calibrationAvailable = useRef(true)
  calibrationAvailable.current = !caseLocked && image.status === "READY"
  useEffect(() => () => calibrationContext.measure.cancel(), [calibrationContext])
  const history = useMemo(() => workspaceHistory(client, { caseId: image.caseId, imageId: image.id },
    JSON.stringify([image.widthPx, image.heightPx, image.kind, image.pixelSpacingMm, image.imagerPixelSpacingMm])),
    [client, image.caseId, image.id, image.widthPx, image.heightPx, image.kind, image.pixelSpacingMm, image.imagerPixelSpacingMm])
  const planSaving = useMemo(() => workspacePlanSaving(client, { caseId: image.caseId, imageId: image.id }, history.matrix),
    [client, image.caseId, image.id, history])
  const preview = useCaseImagePreview(image)
  const calibration = useImageCalibration(image, preview.ready, caseLocked)
  calibrationAvailable.current = !caseLocked && image.status === "READY" && !calibration.deleting
  const calibrationConflicted = useRef(false)
  calibrationConflicted.current = calibration.needsRebase
  const visual = useMemo(() => workspaceViewerState(client, { caseId: image.caseId, imageId: image.id }, history.matrix,
    { widthPx: image.widthPx, heightPx: image.heightPx }), [client, image.caseId, image.id, image.widthPx, image.heightPx, history.matrix])
  useViewerStateLifecycle(visual, image.status === "READY" && !caseLocked)
  const display = useImageDisplaySettings(image.caseId, image.id, { commit: () => visual.captureDisplay(), interaction: active => visual.setDisplayInteraction(active) })
  const discardCalibrationDraft = calibration.discard
  const { registerUnsavedChangesHandler } = useUnsavedChangesGuard()
  const [tool, setTool] = useState<ViewerTool>("pan")
  const [measurementChoice, setMeasurementChoice] = useState<MeasurementChoice | null>(null)
  const [crossingSelection, setCrossingSelection] = useState<{ context: typeof calibrationContext; id: string } | null>(null)
  const [sceneRequest, setSceneRequest] = useState<{ context: typeof calibrationContext; request: SceneRequest } | null>(null)
  const [distanceTarget, setDistanceTarget] = useState<DistanceAdjustmentTarget>("body")
  const [angleTarget, setAngleTarget] = useState<AngleAdjustmentTarget>("body")
  const [circleTarget, setCircleTarget] = useState<CircleAdjustmentTarget>("body")
  const [landmarksTarget, setLandmarksTarget] = useState<LandmarksAdjustmentTarget>("body")
  const [landmarksMethodRequest, setLandmarksMethodRequest] = useState<{
    generation: number; revision: number; trigger: HTMLElement | null
  } | null>(null)
  const [landmarksGesture, setLandmarksGesture] = useState<{ owner: string; client: typeof client; geometry: LandmarksGeometry } | null>(null)
  const [distanceGesture, setDistanceGesture] = useState<{ owner: string; client: typeof client; geometry: DistanceGeometry } | null>(null)
  const [measurementGeometry, setMeasurementGeometry] = useState<DistanceMeasurementGeometry | null>(null)
  const [angleGesture, setAngleGesture] = useState<{ owner: string; client: typeof client; geometry: AngleGeometry } | null>(null)
  const [circleGesture, setCircleGesture] = useState<{ owner: string; client: typeof client; geometry: CircleGeometry } | null>(null)
  const [tploGesture, setTploGesture] = useState<{ owner: string; client: typeof client; geometry: TploGeometry } | null>(null)
  const [tploRotationGesture, setTploRotationGesture] = useState<{ owner: string; client: typeof client; degrees: number } | null>(null)
  const [tploHandoff, setTploHandoff] = useState<{
    client: typeof client; caseId: string; imageId: string; id: string | null; selectionId?: string; revision: number; comparison: "original" | "simulated"
    queries: readonly unknown[]; command?: TploGeometryConfirmation["command"]
  } | null>(null)
  const [requestedDistanceDeletion, setRequestedDistanceDeletion] = useState<DistanceDeletionRequest | null>(null)
  const distanceDeletionPending = useRef(false)
  const scope = useRef({ client, caseId: image.caseId, imageId: image.id })
  scope.current = { client, caseId: image.caseId, imageId: image.id }
  const [calibrationRequested, setCalibrationRequested] = useState(false)
  const [calibrationHandoff, setCalibrationHandoff] = useState<{
    context: typeof calibrationContext; token: CalibrationMeasureToken; revision: number
    planQuery: object | undefined
  } | null>(null)
  useEffect(() => {
    if (caseLocked || image.status !== "READY" || calibrationConflicted.current) {
      calibrationContext.measure.cancel()
      calibrationSession.current = null
      setCalibrationHandoff(null)
      setCalibrationFitRequest(null)
    }
  }, [calibrationContext, caseLocked, image.status, calibration.needsRebase])
  const [calibrationFitRequest, setCalibrationFitRequest] = useState<{
    context: typeof calibrationContext
    client: typeof client; caseId: string; imageId: string; entry: number; consume: () => boolean; applied: boolean; onApplied: () => void
  } | null>(null)
  const [distancePlacement, setDistancePlacement] = useState<{
    client: typeof client; caseId: string; imageId: string; read: DistancePlacementReader
  } | null>(null)
  const onDistancePlacementReady = useCallback((read: DistancePlacementReader | null) => {
    if (scope.current.client !== client || scope.current.caseId !== image.caseId || scope.current.imageId !== image.id) return
    setDistancePlacement(read ? { client, caseId: image.caseId, imageId: image.id, read } : null)
  }, [client, image.caseId, image.id])
  const [introductionRequested, setIntroductionRequested] = useState(false)
  const calibrationEditing = calibrationRequested || calibration.hasChanges
  // Undoing a measure would open its editor over the calibration line.
  const historyAvailable = image.status === "READY" && !caseLocked && !calibrationEditing
  useEffect(() => { history.setEnabled(historyAvailable); return () => history.setEnabled(false) }, [history, historyAvailable])
  const requestedMeasurement = measurementChoice?.client === client && measurementChoice.caseId === image.caseId && measurementChoice.imageId === image.id
    ? measurementChoice.tool : null
  function readDistancePlacement() {
    if (calibrationFitRequest?.context === calibrationContext && calibrationFitRequest.client === client && calibrationFitRequest.caseId === image.caseId
      && calibrationFitRequest.imageId === image.id && calibrationFitRequest.entry === calibrationEntry.current && !calibrationFitRequest.applied) return null
    return distancePlacement?.client === client && distancePlacement.caseId === image.caseId && distancePlacement.imageId === image.id
      ? distancePlacement.read() : null
  }
  const distance = useImageDistance(image, preview.ready, caseLocked, calibrationEditing, readDistancePlacement)
  // Objects stay selectable whatever section the side panel shows.
  const angle = useImageAngle(image, preview.ready, caseLocked, { active: true, calibrationEditing })
  const circle = useImageCircle(image, preview.ready, caseLocked, {
    active: true, toolActive: requestedMeasurement === "circle", calibrationEditing,
  })
  const landmarks = useImageLandmarks(image, preview.ready, caseLocked, {
    active: true, toolActive: requestedMeasurement === "landmarks", calibrationEditing,
  })
  const tplo = useImageTplo(image, preview.ready, caseLocked, {
    active: true, toolActive: requestedMeasurement === "tplo", calibrationEditing, readPlacementView: readDistancePlacement,
  })
  const tploIntent = Boolean(tplo.editor)
  const editedFamily: SceneFamily | null = tploIntent ? "tplo" : landmarks.editor ? "landmarks" : circle.editor ? "circle" : angle.editor ? "angle" : distance.editor ? "distance" : null
  const activeMeasurement = editedFamily ?? requestedMeasurement
  const clinicalProtocol = useQuery({ ...tploClinicalProtocolQueryOptions({ enabled: activeMeasurement === "landmarks"
    && preview.ready && !caseLocked && !landmarks.deleting }), staleTime: Infinity, gcTime: Infinity })
  const measurementIntent = editedFamily !== null
  // An editor reopened by recovery or history brings its own focus.
  useEffect(() => {
    if (editedFamily && requestedMeasurement !== editedFamily) setMeasurementChoice({ tool: editedFamily, client, caseId: image.caseId, imageId: image.id })
  }, [editedFamily, requestedMeasurement, client, image.caseId, image.id])
  const cachedTools = preview.ready && !distance.deleting && distance.planQuery.isError && hasConfirmedImageScale(distance.plan, image.id)
  const toolsAvailable = Boolean(tploIntent || !calibrationEditing && (calibration.measurementEligible || measurementIntent || cachedTools || distance.recoveringSaved
    || preview.ready && !caseLocked && (requestedMeasurement === "tplo" || tplo.plan?.document.objects.some(object => object.type === "TPLO" && object.visible !== false))))
  const distanceActions = useDistanceSaveActions(distance, onDistanceSaved)
  const angleActions = useAngleSaveActions(angle, { caseId: image.caseId, imageId: image.id }, onAngleSaved)
  const circleActions = useCircleSaveActions(circle, { caseId: image.caseId, imageId: image.id }, onCircleSaved)
  const landmarksActions = useLandmarksSaveActions(landmarks, { caseId: image.caseId, imageId: image.id }, onLandmarksSaved)
  const angleDeletion = useAngleDeletion(image, angle, angleActions, onAngleSaved)
  const circleDeletion = useCircleDeletion(image, circle, circleActions, onCircleSaved)
  const landmarksDeletion = useLandmarksDeletion(image, landmarks, landmarksActions, onLandmarksSaved)
  // Objects not yet confirmed have no official result. Show the same local preview used while adjusting them.
  const confirmedObjects = useMemo(() => new Set<unknown>(calibration.planQuery.data?.document.objects), [calibration.planQuery.data])
  const dimensions = useMemo(() => ({ widthPx: image.widthPx ?? 0, heightPx: image.heightPx ?? 0 }), [image.widthPx, image.heightPx])
  const distances = useMemo(() => selectSavedDistances(distance.plan, { readError: distance.planQuery.isError }).map(item => {
    if (item.result.status === "available" || item.result.reason !== "missing" || confirmedObjects.has(item.line)) return item
    const lengthMm = distanceLengthPreview(item.line, dimensions, distance.plan?.document.calibration ?? null, measurementGeometry)
    return lengthMm === null ? item : { ...item, result: { status: "available" as const, lengthMm, preview: true as const } }
  }), [distance.plan, distance.planQuery.isError, confirmedObjects, dimensions, measurementGeometry])
  const angles = useMemo(() => selectSavedAngles(angle.plan, { readError: angle.planQuery.isError }).map(item => {
    if (item.result.status === "available" || item.result.reason !== "missing" || confirmedObjects.has(item.angle)) return item
    const degrees = angleDegreesPreview(item.angle)
    return degrees === null ? item : { ...item, result: { status: "available" as const, degrees, preview: true as const } }
  }), [angle.plan, angle.planQuery.isError, confirmedObjects])
  const circleDrawingAvailable = Boolean(image.widthPx && image.heightPx)
  const circles = useMemo(() => selectSavedCircles(circle.plan, { readError: circle.planQuery.isError, dimensionsAvailable: circleDrawingAvailable }).map(item => {
    if (item.result.status === "available" || item.result.reason !== "missing" || confirmedObjects.has(item.circle)) return item
    const values = circleValuesPreview(item.circle, dimensions, circle.plan?.document.calibration ?? null)
    return values === null ? item : { ...item, result: { status: "available" as const, values, preview: true as const } }
  }), [circle.plan, circle.planQuery.isError, circleDrawingAvailable, confirmedObjects, dimensions])
  const landmarksDimensionsAvailable = typeof image.widthPx === "number" && Number.isFinite(image.widthPx) && image.widthPx > 0
    && typeof image.heightPx === "number" && Number.isFinite(image.heightPx) && image.heightPx > 0
  const landmarksReadUnverified = landmarks.planQuery.isError || !landmarks.plan
    || landmarks.plan.imageId.toLowerCase() !== image.id.toLowerCase()
  const savedLandmarks = useMemo(() => selectSavedLandmarks(landmarks.plan, {
    expectedImageId: image.id, dimensionsAvailable: landmarksDimensionsAvailable,
    readError: landmarksReadUnverified,
  }), [landmarks.plan, image.id, landmarksDimensionsAvailable, landmarksReadUnverified])
  // Guard the render immediately when changing image or losing a confirmed
  // scale; then synchronize the parent's selection so Tools cannot reopen itself.
  const needsScale = !hasConfirmedImageScale(distance.plan, image.id)
  const toolsListed = toolsAvailable || !calibrationEditing && preview.ready && !caseLocked && !calibration.deleting && !calibration.issue && Boolean(distance.plan)
  const panelSection = activeSection === "tools" && !toolsListed ? "calibration" : activeSection
  const lastMenuSection = useRef<"tools" | "calibration">("calibration")
  useEffect(() => {
    if (panelSection === "tools" || panelSection === "calibration") lastMenuSection.current = panelSection
  }, [panelSection])
  const tploVisible = toolsAvailable && activeMeasurement === "tplo"
  const tploDrawingAvailable = tplo.issue !== "dimensions"
  const tploReadUnverified = tplo.planQuery.isError
  const savedTplo = useMemo(() => selectSavedTplo(tplo.plan, {
    dimensions: landmarksDimensionsAvailable ? { widthPx: image.widthPx!, heightPx: image.heightPx! } : null,
    expectedImageId: image.id, geometryIssue: tplo.issue,
    readError: tploReadUnverified,
  }), [tplo.plan, image.widthPx, image.heightPx, image.id, landmarksDimensionsAvailable, tplo.issue, tploReadUnverified])
  const tploSelectionVisible = savedTplo.find(item => item.object.id.toLowerCase() === tplo.selectedId?.toLowerCase())?.object.visible !== false
  const visibleTploEditor = tploVisible && tplo.editor
    && tploSelectionVisible
    && (tplo.editor.kind === "tplo-create" || tplo.editor.kind === "tplo-update") ? tplo.editor : null
  const tploPreviewOwner = visibleTploEditor ? JSON.stringify([image.caseId, image.id, visibleTploEditor.id,
    visibleTploEditor.baseRevision, tplo.contextGeneration, tplo.originGeometry]) : null
  const onTploGeometryPreview = useCallback((geometry: TploGeometry | null) => {
    setTploGesture(current => geometry && tploPreviewOwner
      ? { owner: tploPreviewOwner, client, geometry }
      : current?.owner === tploPreviewOwner && current.client === client ? null : current)
  }, [tploPreviewOwner, client])
  const onTploRotationPreview = useCallback((degrees: number | null) => {
    setTploRotationGesture(current => degrees !== null && tploPreviewOwner ? { owner: tploPreviewOwner, client, degrees }
      : current?.owner === tploPreviewOwner && current.client === client ? null : current)
  }, [tploPreviewOwner, client])
  const tploGestureActive = tploPreviewOwner !== null && tploGesture?.owner === tploPreviewOwner && tploGesture.client === client
  const rotationGestureDegrees = tploPreviewOwner !== null && tploRotationGesture?.owner === tploPreviewOwner && tploRotationGesture.client === client ? tploRotationGesture.degrees : null
  const tploPlacement = tploEditorPlacement(visibleTploEditor)
  const tploFragmentDrawing = visibleTploEditor?.fragmentComplete === false && !tploPlacement
  const tploCutRadius = tplo.originGeometry && landmarksDimensionsAvailable && tplo.plan?.document.calibration?.result
    ? tploRadiusMm(tploInPixels(tplo.originGeometry, { widthPx: image.widthPx!, heightPx: image.heightPx! }), tplo.plan.document.calibration.result.mm_per_pixel) : null
  // Until it is cut, the object is a saw blade with its own panel and gestures.
  const sawEditor = visibleTploEditor?.kind === "tplo-update" && visibleTploEditor.fragment === null && tplo.originGeometry ? visibleTploEditor : null
  const sawArcDegrees = visibleTploEditor?.kind === "tplo-update" ? display.settings.sawArcDegrees?.[visibleTploEditor.id.toLowerCase()] ?? SAW_ARC_DEGREES : undefined
  const sawInteraction = useRef<(() => void) | null>(null)
  const setSawInteraction = useCallback((active: boolean) => {
    if (active) { sawInteraction.current ??= history.suspendRecording(); return }
    sawInteraction.current?.(); sawInteraction.current = null
  }, [history])
  useEffect(() => () => setSawInteraction(false), [setSawInteraction, sawEditor?.id])
  const dirtyTploId = visibleTploEditor && (tplo.hasChanges || tploGestureActive || rotationGestureDegrees !== null) ? visibleTploEditor.id : null
  const selectedSavedTplo = savedTplo.find(item => item.object.id.toLowerCase() === tplo.selectedId?.toLowerCase() && item.object.visible !== false)
  const currentTploGeometry = tploGestureActive ? tploGesture.geometry : tplo.originGeometry ?? selectedSavedTplo?.origin ?? null
  const currentRotationDegrees = rotationGestureDegrees ?? visibleTploEditor?.rotation_degrees ?? selectedSavedTplo?.object.rotation_degrees ?? 0
  const tploLocal = tploValuesPreview(currentTploGeometry, currentRotationDegrees,
    landmarksDimensionsAvailable ? { widthPx: image.widthPx!, heightPx: image.heightPx! } : null, tplo.plan?.document.calibration,
    { issue: tplo.issue, unverified: tplo.planQuery.isError || tplo.needsRebase })
  const useTploLocal = Boolean(dirtyTploId || selectedSavedTplo && !confirmedObjects.has(selectedSavedTplo.object))
  const tploMeasure = useTploLocal ? tploLocal.measurement : selectedSavedTplo?.measurement
  const tploSimulationResult = useTploLocal ? tploLocal.simulation : selectedSavedTplo?.simulation
  const tploResultSource = tploMeasure?.status === "available" ? useTploLocal ? "preview" as const : "official" as const : "unavailable" as const
  const simulationReason = tploSimulationResult?.status === "unavailable" ? tploSimulationResult.reason : null
  const tploStatusText = tploResultSource === "preview" ? tTplo("simulation.preview") : tploResultSource === "official" ? tTplo("simulation.official") : tTplo("read.unavailable")
  // The composition remains while another object is selected.
  const tploSimulation: ViewerTploSimulation | null = !calibrationEditing && tplo.ui.comparison === "simulated" && tploSimulationResult?.status === "available"
    && currentTploGeometry?.fragment && tplo.selectedId && landmarksDimensionsAvailable ? {
      id: tplo.selectedId, source: useTploLocal ? "preview" : "official", matrix: tploSimulationResult.matrix,
      pointsPx: tploSimulationResult.pointsPx,
      originPointsPx: tploInPixels(currentTploGeometry, { widthPx: image.widthPx!, heightPx: image.heightPx! }).fragment!,
    } : null
  const tploParameterActions = useTploParameterSaveActions(tplo, { caseId: image.caseId, imageId: image.id }, focusViewerViewport)
  const tploGeometryActions = useTploGeometrySaveActions(tplo, { caseId: image.caseId, imageId: image.id }, onTploGeometrySaved)
  const tploDeletion = useTploDeletion(image, tplo, tploGeometryActions, restoreTploAfterDeletion)
  const tploDialogOpen = Boolean(tploDeletion.request)
  const tploComparison = { value: tplo.ui.comparison, enabled: tplo.canSelect && !tploDialogOpen && !tploGestureActive && rotationGestureDegrees === null,
    canSimulate: tploSimulationResult?.status === "available", onChange: tplo.setComparison }
  const parameterEditor = tploVisible && tplo.editor?.kind === "tplo-parameters-set" ? tplo.editor : null
  const tploTarget: TploAdjustmentTarget = tplo.ui.activeVertex !== null ? { vertex: tplo.ui.activeVertex }
    : tplo.ui.activePoint ?? tplo.ui.area ?? "body"
  const tploPicking = {
    objects: savedTplo.filter(item => item.origin !== null && !item.ambiguous).map(({ object, origin }) => ({
      id: object.id, center: origin!.center, edge: origin!.edge, fragment: origin!.fragment, visible: object.visible, locked: object.locked,
    })), selectedId: tplo.selectedId, enabled: tploVisible && tploDrawingAvailable && tplo.canSelect && !tplo.hasChanges && !tploDialogOpen,
    baseRevision: tplo.plan?.revision ?? 0, contextGeneration: tplo.contextGeneration,
    onDeselect: () => requestScene(null), onSelect: selectTplo,
  }
  useEffect(() => {
    const handoff = tploHandoff
    if (!handoff) return
    const current = workspacePlan(client, image.caseId, image.id)
    const sameQueries = tploHandoffQueries().every((query, index) => query === handoff.queries[index])
    if (handoff.client !== client || handoff.caseId !== image.caseId || handoff.imageId !== image.id || !tploVisible || tplo.deleting
      || !sameQueries || client.getQueryData(keys.imageTploDraft(image.caseId, image.id)) || !current || current.revision !== handoff.revision
      || (tplo.ui.selectedId?.toLowerCase() ?? null) !== ((handoff.selectionId ?? handoff.id)?.toLowerCase() ?? null)
      || handoff.command && !tploCommandMatchesDocument(current.document, handoff.command)) {
      setTploHandoff(null); return
    }
    if (tplo.editor || !tplo.canOpen || tplo.planQuery.isFetching) return
    // Wait for a fresh observer after the writer unlocks. A newer intent,
    // selection or revision is never replaced by this completed operation.
    const opened = handoff.id ? tplo.reopenSaved(handoff.id, handoff.revision, handoff.comparison) || tplo.select(handoff.id, handoff.comparison) : tplo.select(null)
    setTploHandoff(null)
    if (opened) { setTool("pan"); focusViewerViewport() }
  }, [tploHandoff, tplo, tploVisible, client, image.caseId, image.id, tploHandoffQueries, focusViewerViewport])
  useEffect(() => {
    if (panelSection !== activeSection) onSectionChange(panelSection)
  }, [panelSection, activeSection, onSectionChange])
  const introductionConfirmed = useRef(false)
  const mounted = useRef(true)
  const operationPending = useRef<{ context: typeof calibrationContext } | null>(null)
  const calibrationEntry = useRef(0)
  const calibrationSession = useRef<{ context: typeof calibrationContext; entry: number; planQuery: object | undefined } | null>(null)
  const [calibrationInteraction, setCalibrationInteraction] = useState<{
    client: typeof client; caseId: string; imageId: string; active: boolean
  } | null>(null)
  const calibrationInteractionRef = useRef(calibrationInteraction)
  const calibrationInteracting = calibrationInteraction?.client === client && calibrationInteraction.caseId === image.caseId
    && calibrationInteraction.imageId === image.id && calibrationInteraction.active
  const setCalibrationActivity = useCallback((active: boolean) => {
    if (scope.current.client !== client || scope.current.caseId !== image.caseId || scope.current.imageId !== image.id) return
    const next = { client, caseId: image.caseId, imageId: image.id, active }
    calibrationInteractionRef.current = next
    setCalibrationInteraction(current => current?.client === client && current.caseId === image.caseId
      && current.imageId === image.id && current.active === active ? current : next)
  }, [client, image.caseId, image.id])
  const focusAfterDistanceCancel = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const calibrationCallbackEntry = calibrationEntry.current
  const calibrationCallbackQuery = client.getQueryCache().find({ queryKey: keys.imagePlan(image.caseId, image.id), exact: true })
  function isCurrentCalibrationAction() {
    return mounted.current && currentCalibrationContext.current === calibrationContext && calibrationCallbackEntry === calibrationEntry.current
      && calibrationCallbackQuery === client.getQueryCache().find({ queryKey: keys.imagePlan(image.caseId, image.id), exact: true })
  }
  const discardCalibration = useCallback(() => {
    if (!mounted.current || currentCalibrationContext.current !== calibrationContext || calibrationCallbackEntry !== calibrationEntry.current
      || calibrationCallbackQuery !== client.getQueryCache().find({ queryKey: keys.imagePlan(image.caseId, image.id), exact: true })) return false
    if (!discardCalibrationDraft()) return false
    calibrationContext.measure.cancel()
    calibrationSession.current = null
    calibrationEntry.current++
    setCalibrationHandoff(null)
    setCalibrationFitRequest(null)
    setCalibrationRequested(false)
    setIntroductionRequested(false)
    setTool("pan")
    return true
  }, [discardCalibrationDraft, calibrationContext, calibrationCallbackEntry, calibrationCallbackQuery, client, image.caseId, image.id])
  // As in the reference, leaving the calibration panel, the image or the page cancels it.
  const previousCalibrationPanel = useRef({ context: calibrationContext, section: activeSection })
  useLayoutEffect(() => {
    const previous = previousCalibrationPanel.current
    previousCalibrationPanel.current = { context: calibrationContext, section: activeSection }
    if (previous.context === calibrationContext && previous.section === "calibration" && activeSection !== "calibration"
      && (calibrationEditing || calibrationHandoff)) discardCalibration()
  }, [calibrationContext, activeSection, calibrationEditing, calibrationHandoff, discardCalibration])
  useEffect(() => () => {
    const key = keys.imageCalibrationDraft(image.caseId, image.id)
    if (client.getQueryData(key)) client.setQueryData(key, null)
  }, [client, image.caseId, image.id])
  const discardChanges = useCallback(() => {
    if (isCalibrationSaveLocked(client, image.caseId, image.id)) return false
    if (!tplo.discard()) return false
    if (!landmarks.discard()) return false
    if (!circle.discard()) return false
    if (!angle.discard()) return false
    if (!distance.discard() || !discardCalibration()) return false
    if (hasWorkspaceChanges(client, image.caseId, image.id) && !planSaving.discard()) return false
    if (visual.hasUnsavedChanges() && !visual.discard()) return false
    return !hasUnsavedPlanChanges(client, image.caseId, image.id)
  }, [client, image.caseId, image.id, tplo.discard, landmarks.discard, circle.discard, angle.discard, distance.discard, discardCalibration, planSaving, visual])

  useEffect(() => registerUnsavedChangesHandler({
    discardChanges,
    navigationScope: visual,
    canPrepareNavigation: () => {
      const receipt = client.getQueryData<ImagePlanSaveState>(keys.imagePlanSave(image.caseId, image.id))
      return (visual.hasUnsavedChanges() || hasWorkspaceChanges(client, image.caseId, image.id))
        && (!receipt || ["idle", "saved", "saving"].includes(receipt.phase) || imagePlanSaveOwner(receipt) === "workspace" && receipt.phase !== "conflict")
    },
    prepareNavigation: async () => {
      visual.finishInteraction()
      return await planSaving.flushBeforeLeavingImage() && !visual.hasUnsavedChanges()
    },
    hasUnsavedChanges: () => hasUnsavedPlanChanges(client, image.caseId, image.id) || visual.hasUnsavedChanges(),
    isNavigationBlocked: () => isCalibrationSaveLocked(client, image.caseId, image.id),
    onNavigationBlocked: () => {
      const receipt = client.getQueryData<ImagePlanSaveState>(keys.imagePlanSave(image.caseId, image.id))
      const section = imagePlanSaveSection(receipt)
      const owner = imagePlanSaveOwner(receipt)
      if (owner === "viewer") { toast.info(tImage("visualNavigationBlocked"), { description: tImage("visualUnsaved") }); return }
      const measurementTranslations = owner === "tplo" ? tTplo : owner === "landmarks" ? tLandmarks : owner === "circle" ? tCircle : owner === "angle" ? tAngle : tDistance
      onSectionChange(section)
      toast.info(section === "tools" ? measurementTranslations("navigationBlockedTitle") : t("remote.navigationBlockedTitle"), {
        description: section === "tools" ? measurementTranslations("navigationBlockedDescription") : t("remote.navigationBlockedDescription"),
      })
    },
    getUnsavedChanges: () => [
      ...(distance.hasChanges ? [{ field: "distance", label: tDistance("title"), previousValue: "",
        value: tDistance(distance.editor?.kind === "distance-delete" ? "deleteDraft" : "unsavedDraft") }] : []),
      ...(angle.hasChanges ? [{ field: "angle", label: tAngle("title"), previousValue: "",
        value: tAngle(angle.editor?.kind === "angle-delete" ? "deleteDraft" : "unsavedDraft") }] : []),
      ...(circle.hasChanges ? [{ field: "circle", label: tCircle("title"), previousValue: "",
        value: tCircle(circle.editor?.kind === "circle-delete" ? "deleteDraft" : "unsavedDraft") }] : []),
      ...(landmarks.hasChanges ? [{ field: "landmarks", label: tLandmarks("title"), previousValue: "",
        value: tLandmarks(landmarks.editor?.kind === "landmarks-clear" ? "deleteDraft" : "unsavedDraft") }] : []),
      ...(tplo.hasChanges ? [{ field: "tplo", label: tTplo("title"), previousValue: "",
        value: tTplo(tplo.editor?.kind === "tplo-delete" ? "deleteDraft" : "unsavedDraft") }] : []),
      ...(hasWorkspaceChanges(client, image.caseId, image.id) ? [{ field: "plan", label: tPanel("tools"), previousValue: "", value: tViewer("planSaving.unsaved") }] : []),
      ...(visual.hasUnsavedChanges() ? [{ field: "viewer", label: tImage("visualChanges"), previousValue: "", value: tImage("visualUnsaved") }] : [])],
  }), [discardChanges, distance.hasChanges, distance.editor, planSaving,
    angle.hasChanges, angle.editor, circle.hasChanges, circle.editor,
    landmarks.hasChanges, landmarks.editor, tplo.hasChanges, tplo.editor, client, image.caseId, image.id, onSectionChange, registerUnsavedChangesHandler, t, tPanel, tViewer, tDistance, tAngle, tCircle, tLandmarks, tTplo, tImage, visual])
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!hasUnsavedPlanChanges(client, image.caseId, image.id) && !isCalibrationSaveLocked(client, image.caseId, image.id) && !visual.hasUnsavedChanges()) return
      event.preventDefault(); event.returnValue = ""
    }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [client, image.caseId, image.id, visual])
  const readFailed = calibration.planQuery.isError && !calibration.planQuery.isFetching
  useEffect(() => { if (readFailed) onReadError() }, [readFailed])

  function chooseMeasurement(next: MeasurementChoice["tool"]) {
    if (scope.current.client !== client || scope.current.caseId !== image.caseId || scope.current.imageId !== image.id) return false
    if (tploDialogOpen) return false
    if (next !== "tplo" && client.getQueryData(keys.imageTploDraft(image.caseId, image.id)) && !tplo.closeCleanEditor({ keepComposition: true })) return false
    if (next !== "distance") setCrossingSelection(null)
    setMeasurementChoice({ tool: next, client, caseId: image.caseId, imageId: image.id })
    return true
  }

  function clearSceneFocus() {
    const closed = activeMeasurement === "tplo" ? tplo.closeCleanEditor({ keepComposition: true }) : activeMeasurement === "landmarks" ? landmarks.closeCleanEditor()
      : activeMeasurement === "circle" ? circle.closeCleanEditor() : activeMeasurement === "angle" ? angle.closeCleanEditor() : distance.select(null)
    if (!closed) return
    setMeasurementChoice(null)
    setCrossingSelection(null)
    setTool("pan")
  }
  function applySceneRequest(request: SceneRequest) {
    if (!request) clearSceneFocus()
    else if ("open" in request) {
      if (request.open === "calibration") void startCalibration()
      else if (request.open === "tplo") enterTplo()
      else if (request.open === "landmarks") enterLandmarks()
      else if (request.open === "circle") openSavedCircles()
      else if (request.open === "angle") openAngle()
      else openDistance()
    }
    else if (request.family === "landmarks") openLandmarks()
    else if (request.family === "tplo") selectTplo(request.id)
    else if (request.family === "circle") selectCircle(request.id)
    else if (request.family === "angle") selectAngle(request.id)
    else if (request.family === "distance") selectDistance(request.id)
    else {
      const crossing = intersections.find(item => distancePairKey(item.firstId, item.secondId) === request.id)
      if (crossing) selectDistanceCrossing(crossing.firstId, crossing.secondId)
    }
  }
  function concludeSceneEdit(family: SceneFamily) {
    return family === "tplo" ? tplo.submit() : family === "landmarks" ? landmarks.submit(undefined, true)
      : family === "circle" ? circle.submit(undefined, true) : family === "angle" ? angle.submit() : Promise.resolve(distance.conclude())
  }
  async function reload() {
    if (calibrationEditing && !discardCalibration()) return false
    if (sceneExit.action === "conclude") await concludeSceneEdit(sceneExit.family)
    const reloaded = await reloadWorkspace(client, { caseId: image.caseId, imageId: image.id }, { saving: planSaving, visual,
      read: () => fetchImagePlan(image.caseId, image.id).then(plan => {
        client.setQueryData<ImagePlan>(keys.imagePlan(image.caseId, image.id), current => current && current.revision > plan.revision ? current : plan)
        return true
      }, () => false) })
    if (!mounted.current || currentCalibrationContext.current !== calibrationContext) return false
    if (!reloaded) { toast.error(tViewer("reloadErrorTitle"), { description: tViewer("reloadError") }); return false }
    setMeasurementChoice(null); setCrossingSelection(null); setSceneRequest(null)
    setCalibrationHandoff(null); setTploHandoff(null); setLandmarksMethodRequest(null)
    setTool("pan")
    return true
  }
  /** Every change of focus enters here. It may conclude a finished edit locally, but never saves, discards or waits for the network. */
  function requestScene(request: SceneRequest) {
    if (sceneBusy) return
    const resuming = request && "open" in request && sceneExit.action !== "free" && sceneExit.family === request.open
    if (sceneExit.action === "free" || resuming) { applySceneRequest(request); return }
    if (sceneExit.action === "hold") return
    // The other families read the concluded plan on the next render.
    void concludeSceneEdit(sceneExit.family).then(result => {
      if (result?.phase === "saved" && mounted.current && currentCalibrationContext.current === calibrationContext) setSceneRequest({ context: calibrationContext, request })
    })
  }
  useEffect(() => {
    if (!sceneRequest) return
    setSceneRequest(null)
    if (sceneRequest.context === calibrationContext && !sceneBusy && sceneExit.action === "free") applySceneRequest(sceneRequest.request)
  }, [sceneRequest])

  function applyCalibration() {
    if (!isCurrentCalibrationAction() || introductionRequested) return
    const interaction = calibrationInteractionRef.current
    if (interaction?.client === client && interaction.caseId === image.caseId && interaction.imageId === image.id && interaction.active) return
    const entry = calibrationEntry.current
    const planQuery = client.getQueryCache().find({ queryKey: keys.imagePlan(image.caseId, image.id), exact: true })
    const currentEntry = () => mounted.current && calibrationAvailable.current && currentCalibrationContext.current === calibrationContext
      && scope.current.client === client && scope.current.caseId === image.caseId && scope.current.imageId === image.id && entry === calibrationEntry.current
      && client.getQueryCache().find({ queryKey: keys.imagePlan(image.caseId, image.id), exact: true }) === planQuery
    if (!currentEntry()) return
    const session = calibrationSession.current
    const request = session?.context === calibrationContext && session.entry === entry && session.planQuery === planQuery
      ? calibrationContext.measure.awaitingScale(entry) : null
    const revision = calibration.conclude() ? workspacePlan(client, image.caseId, image.id)?.revision : undefined
    if (revision === undefined) { toast.error(t("saveErrorTitle"), { description: t("saveErrorDescription") }); return }
    calibrationSession.current = null
    setCalibrationRequested(false)
    setTool("pan")
    let pendingFit = true
    const fitRequest: NonNullable<typeof calibrationFitRequest> = { context: calibrationContext, client, caseId: image.caseId, imageId: image.id, entry, applied: false, consume: () => {
      if (!pendingFit || !currentEntry() || calibrationConflicted.current
        || workspacePlan(client, image.caseId, image.id)?.revision !== revision) return false
      pendingFit = false
      return true
    }, onApplied: () => {
      if (currentEntry()) setCalibrationFitRequest(current => current === fitRequest ? { ...current, applied: true } : current)
    } }
    setCalibrationFitRequest(fitRequest)
    if (request && calibrationContext.measure.confirm(request, revision)) {
      setCalibrationHandoff({ context: calibrationContext, token: request, revision, planQuery })
    }
    toast.success(t("savedTitle"), { description: t("savedDescription") })
  }
  function selectSection(section: WorkspacePanelSection) {
    if (!isCurrentCalibrationAction()) return
    if (tploDialogOpen) return
    focusAfterDistanceCancel.current = false
    const cancelling = section !== "calibration" && calibrationEditing
    if (cancelling && !discardCalibration()) return
    if (section === activeSection) return
    if (!cancelling) {
      calibrationContext.measure.cancel()
      calibrationSession.current = null
      setCalibrationHandoff(null)
      setCalibrationFitRequest(null)
      calibrationEntry.current += 1
    }
    onSectionChange(section)
  }
  /** A tool chosen before the image has a scale opens as soon as it is calibrated. */
  async function startCalibration(tool?: SceneFamily) {
    if (!isCurrentCalibrationAction() || !calibrationAvailable.current) return
    if (tploDialogOpen || circleDeletion.request || landmarksDeletion.request) return
    if (operationPending.current?.context === calibrationContext) return
    if (calibrationSession.current?.context === calibrationContext && calibrationRequested
      && calibrationSession.current.planQuery === calibrationCallbackQuery) return
    if (!tplo.closeCleanEditor()) {
      toast.info(tTplo("finishEditingTitle"), { description: tTplo("finishEditingDescription") })
      return
    }
    if (!landmarks.closeCleanEditor()) {
      toast.info(tLandmarks("finishEditingTitle"), { description: tLandmarks("finishEditingDescription") })
      return
    }
    if (!circle.closeCleanEditor()) {
      toast.info(tCircle("finishEditingTitle"), { description: tCircle("finishEditingDescription") })
      return
    }
    if (!angle.closeCleanEditor()) {
      toast.info(tAngle("finishEditingTitle"), { description: tAngle("finishEditingDescription") })
      return
    }
    let plan = workspacePlan(client, image.caseId, image.id)
    if (calibration.planQuery.isError) {
      if (!calibration.canRetryRead) return
      const operation = { context: calibrationContext }
      operationPending.current = operation
      const entry = ++calibrationEntry.current
      try {
        const recovered = await calibration.planQuery.refetch()
        if (!mounted.current || !calibrationAvailable.current || currentCalibrationContext.current !== calibrationContext || entry !== calibrationEntry.current || scope.current.client !== client
          || calibrationCallbackQuery !== client.getQueryCache().find({ queryKey: keys.imagePlan(image.caseId, image.id), exact: true })
          || scope.current.caseId !== image.caseId || scope.current.imageId !== image.id || !recovered.isSuccess) return
        plan = recovered.data
      } finally { if (operationPending.current === operation) operationPending.current = null }
    } else if (!calibration.canEdit) return
    if (distance.editor && !distance.hasChanges && !distance.discard()) return
    const sameSession = calibrationSession.current?.context === calibrationContext
      && calibrationSession.current.entry === calibrationEntry.current
      && calibrationSession.current.planQuery === client.getQueryCache().find({ queryKey: keys.imagePlan(image.caseId, image.id), exact: true })
    if (!sameSession) {
      calibrationContext.measure.cancel()
      const entry = ++calibrationEntry.current
      calibrationSession.current = { context: calibrationContext, entry,
        planQuery: client.getQueryCache().find({ queryKey: keys.imagePlan(image.caseId, image.id), exact: true }) }
    }
    if (tool) calibrationContext.measure.request(calibrationEntry.current, tool)
    if (activeSection !== "calibration") onSectionChange("calibration")
    setCalibrationHandoff(null)
    setCalibrationFitRequest(null)
    introductionConfirmed.current = false
    setMeasurementChoice(null)
    setCrossingSelection(null)
    setCalibrationRequested(true)
    setIntroductionRequested(!calibration.hasChanges)
    if (!calibration.hasChanges) {
      const line = placeDistanceInView(readDistancePlacement(), lastDistanceInProject(plan?.document.objects ?? []))
      calibration.startLine(line.status === "ready" ? line.geometry : null)
    }
    setTool("mark")
  }
  function openTool(tool: SceneFamily) {
    // A saved osteotomy can still be read without a scale. A new blade cannot be sized without one.
    const readable = tool === "tplo" && toolsAvailable && savedTplo.some(item => item.object.visible !== false)
    if (needsScale && !readable) void startCalibration(tool)
    else requestScene({ open: tool })
  }
  const recalibrating = Boolean(calibration.plan?.document.calibration)
  const introductionOpen = introductionRequested && activeSection === "calibration" && calibration.canEdit
  function confirmIntroduction() {
    if (!introductionOpen || !isCurrentCalibrationAction()) return
    introductionConfirmed.current = true
    setIntroductionRequested(false)
    setTool("mark")
  }
  function cancelIntroduction() {
    if (!isCurrentCalibrationAction()) return
    introductionConfirmed.current = false
    discardCalibration()
  }
  function focusViewerViewport() {
    const entry = calibrationEntry.current
    requestAnimationFrame(() => {
      if (mounted.current && entry === calibrationEntry.current && scope.current.client === client
        && scope.current.caseId === image.caseId && scope.current.imageId === image.id) {
        document.querySelector<HTMLElement>("[data-calibration-viewport]")?.focus({ preventScroll: true })
      }
    })
  }

  function tploHandoffQueries() {
    return [keys.imagePlan(image.caseId, image.id), keys.imageTploDraft(image.caseId, image.id),
      keys.imageTploEditorUi(image.caseId, image.id), keys.imagePlanSave(image.caseId, image.id)]
      .map(queryKey => client.getQueryCache().find({ queryKey, exact: true }))
  }
  function onTploGeometrySaved({ command, revision }: TploGeometryConfirmation) {
    if (!mounted.current || scope.current.client !== client || scope.current.caseId !== image.caseId || scope.current.imageId !== image.id) return
    if (command.kind === "tplo-delete") { restoreTploAfterDeletion(command.id, revision, true, command); return }
    setTploHandoff({ client, caseId: image.caseId, imageId: image.id, id: command.id, revision, comparison: tplo.ui.comparison,
      queries: tploHandoffQueries(), command })
  }
  function restoreTploAfterDeletion(id: string, revision: number, removed: boolean, command?: TploGeometryConfirmation["command"]) {
    if (!mounted.current || scope.current.client !== client || scope.current.caseId !== image.caseId || scope.current.imageId !== image.id) return
    const plan = workspacePlan(client, image.caseId, image.id)
    const nextId = removed ? plan?.document.objects.find(object => object.type === "TPLO" && object.visible !== false && object.id.toLowerCase() !== id.toLowerCase())?.id ?? null : id
    setTploHandoff({ client, caseId: image.caseId, imageId: image.id, id: nextId, selectionId: id, revision, comparison: "original", queries: tploHandoffQueries(), command })
    setTool("pan")
  }
  function enterTplo(create = false) {
    if (tploDialogOpen || angleDeletion.request || circleDeletion.request || landmarksDeletion.request || deleteRequest || !tplo.canOpen) return
    const opened = create ? tplo.canCreate && tplo.beginNew(index => tTplo("entry.defaultName", { index })) ? "create" : null
      : tplo.open(index => tTplo("entry.defaultName", { index }))
    if (!opened || !chooseMeasurement("tplo")) return
    setTool(opened === "create" || opened === "edit" ? "mark" : "pan")
    focusViewerViewport()
  }
  function selectTplo(id: string) {
    // Returning to the same osteotomy keeps the view that was already on screen.
    const comparison = tplo.ui.selectedId?.toLowerCase() === id.toLowerCase() ? tplo.ui.comparison : "original"
    const editing = Boolean(tplo.plan && tplo.reopenSaved(id, tplo.plan.revision, comparison))
    if (!(editing || tplo.select(id, comparison)) || !chooseMeasurement("tplo")) return
    setTool(editing ? "mark" : "pan")
  }
  function cancelTploGeometry() {
    const source = visibleTploEditor
    if (!source || source.kind !== "tplo-create" && source.kind !== "tplo-update") return
    const revision = workspacePlan(client, image.caseId, image.id)?.revision
    if (!tplo.discard()) return
    setTool("pan")
    if (source.kind === "tplo-update" && revision !== undefined) setTploHandoff({ client, caseId: image.caseId, imageId: image.id,
      id: source.id, revision, comparison: "original", queries: tploHandoffQueries() })
    else focusViewerViewport()
  }

  function cancelLandmarksPlacement(): boolean {
    if (!landmarks.discard()) return false
    setLandmarksTarget("body")
    setTool("pan")
    focusViewerViewport()
    return true
  }
  function openLandmarks(intent: "edit" | "view" | "create" = "edit"): boolean {
    if (landmarksDeletion.request || circleDeletion.request || angleDeletion.request) return false
    if (intent === "create" && !landmarks.canOpen) return false
    const editing = intent !== "view" && landmarks.canOpen
    if (!(editing ? landmarks.open({ newOnly: intent === "create" }) : landmarks.selectSaved()) || !chooseMeasurement("landmarks")) return false
    setLandmarksTarget("body")
    setTool(editing ? "mark" : "pan")
    if (intent !== "create") focusViewerViewport()
    return true
  }
  const canIntroduceLandmarks = toolsAvailable && landmarks.canOpen && landmarks.plan
    && !landmarks.plan.document.tplo_landmarks && !landmarks.editor
    && !landmarksDeletion.request && !circleDeletion.request && !angleDeletion.request
  const landmarksMethodDialog = landmarksMethodRequest && canIntroduceLandmarks
    && landmarksMethodRequest.generation === landmarks.contextGeneration
    && landmarksMethodRequest.revision === landmarks.plan?.revision ? landmarksMethodRequest : null
  useEffect(() => {
    if (landmarksMethodRequest && !landmarksMethodDialog) setLandmarksMethodRequest(null)
  }, [landmarksMethodRequest, landmarksMethodDialog])

  function enterLandmarks() {
    if (landmarks.editor) {
      openLandmarks()
    } else if (landmarks.plan?.document.tplo_landmarks) {
      openLandmarks("view")
    } else if (canIntroduceLandmarks && landmarks.plan) {
      setLandmarksMethodRequest({ generation: landmarks.contextGeneration, revision: landmarks.plan.revision,
        trigger: document.activeElement instanceof HTMLElement ? document.activeElement : null })
    }
  }
  function onLandmarksSaved(command: SaveLandmarksInput) {
    const saved = workspacePlan(client, image.caseId, image.id)
    if (!saved || saved.imageId.toLowerCase() !== image.id.toLowerCase() || hasImagePlanDraft(client, image.caseId, image.id)
      || !chooseMeasurement("landmarks")) return
    setLandmarksTarget("body")
    setTool("pan")
    if (command.kind === "landmarks-clear") {
      requestAnimationFrame(() => {
        if (!mounted.current || scope.current.client !== client || scope.current.caseId !== image.caseId || scope.current.imageId !== image.id) return
        (document.querySelector<HTMLButtonElement>("[data-landmarks-tool]:not(:disabled):not([aria-disabled=true])")
          ?? document.querySelector<HTMLElement>("[data-calibration-viewport]"))?.focus({ preventScroll: true })
      })
    } else focusViewerViewport()
  }
  useEffect(() => {
    const handoff = calibrationHandoff
    if (!handoff) return
    const currentQuery = client.getQueryCache().find({ queryKey: keys.imagePlan(image.caseId, image.id), exact: true })
    const valid = handoff.context === calibrationContext && currentCalibrationContext.current === calibrationContext
      && handoff.token.entry === calibrationEntry.current && handoff.planQuery === currentQuery
      && calibrationContext.measure.isConfirmed(handoff.token, handoff.revision)
    if (!valid || distance.deleting || caseLocked) {
      handoff.context.measure.cancel()
      setCalibrationHandoff(null)
      return
    }
    // A scale ACK and a fit ACK are separate. Read bounds only after both,
    // with a settled observer and the exact plan revision that was confirmed.
    if (calibrationEditing || distance.planQuery.isFetching || !distance.plan) return
    if (distance.plan.revision !== handoff.revision || hasImagePlanDraft(client, image.caseId, image.id)
      || !hasConfirmedImageScale(distance.plan, image.id)) {
      calibrationContext.measure.cancel()
      setCalibrationHandoff(null)
      return
    }
    if (!calibrationFitRequest?.applied || calibrationFitRequest.entry !== handoff.token.entry
      || calibrationFitRequest.client !== client || calibrationFitRequest.caseId !== image.caseId || calibrationFitRequest.imageId !== image.id) return
    if (!toolsAvailable) return
    const { tool: chosen } = handoff.token
    if (chosen !== "distance") {
      const ready = chosen === "angle" ? angle.canEdit : chosen === "circle" ? circle.canSelect : chosen === "landmarks" ? landmarks.canOpen : tplo.canOpen && Boolean(readDistancePlacement())
      if (!ready || !calibrationContext.measure.consume(handoff.token, handoff.revision)) return
      setCalibrationHandoff(null)
      onSectionChange("tools")
      applySceneRequest({ open: chosen })
      return
    }
    if (!distance.canSelect) return
    if (distance.plan.document.objects.length >= 500) {
      calibrationContext.measure.consume(handoff.token, handoff.revision)
      setCalibrationHandoff(null)
      toast.info(t("remote.distanceLimitTitle"), { description: t("remote.distanceLimitDescription") })
      return
    }
    if (!distance.canCreate) return
    if (!readDistancePlacement()) return
    // Consume before mutation, preventing duplicate effects/ACKs from allocating
    // another object after the scale and fit were both acknowledged.
    if (!calibrationContext.measure.consume(handoff.token, handoff.revision)) return
    const result = distanceActions.requestCreate(index => tDistance("defaultName", { index }), handoff.revision)
    if (result.status === "unavailable" || result.status === "blocked") {
      // The operation has ended without creating. No intent is silently retained
      // to reappear after a later context, gesture or camera movement.
      setCalibrationHandoff(null)
      return
    }
    setCalibrationHandoff(null)
    if (!reportDistancePlacement(result) || !chooseMeasurement("distance")) return
    setDistanceTarget("body")
    setTool("mark")
    onSectionChange("tools")
    focusViewerViewport()
  }, [calibrationHandoff, calibrationContext, calibrationFitRequest, calibrationEditing, toolsAvailable, distance, angle, circle, landmarks, tplo, caseLocked, client, image.caseId, image.id, onSectionChange, t, tDistance])
  function reportDistancePlacement(result: DistanceCreationResult | DistanceRepositionResult, reposition = false): boolean {
    if (result.status === "integration-required") {
      toast.info(tDistance("placement.externalTitle"), { description: tDistance(reposition ? "placement.externalRepositionDescription" : "placement.externalDescription") })
    }
    return result.status === "created" || result.status === "placed"
  }
  function openDistance() {
    if (!distance.canSelect || !closeOtherCleanMeasurementEditor(client, image.caseId, image.id, "distance")) return
    const saved = workspacePlan(client, image.caseId, image.id)
    if (distance.editor?.kind === "distance-create") {
      if (!chooseMeasurement("distance")) return
      setTool("mark")
      focusViewerViewport()
      return
    }
    const target = saved && calibrationDistanceLine(saved, distance.selectedId)
    if (!target) {
      if (distance.editor || !chooseMeasurement("distance")) return
      const started = Boolean(saved && !saved.document.objects.some(object => object.type === "LINE")
        && reportDistancePlacement(distanceActions.requestCreate(index => tDistance("defaultName", { index }), saved.revision)))
      setDistanceTarget("body")
      setTool(started ? "mark" : "pan")
      focusViewerViewport()
      return
    }
    if (distance.editor && distance.editor.id !== target.id) return
    if (!distance.editor) {
      if (distance.canEdit && !target.locked) {
        if (!distance.beginUpdate(target.id)) return
      } else if (!distance.select(target.id)) return
    }
    if (!chooseMeasurement("distance")) return
    setDistanceTarget("body")
    setTool("mark")
    focusViewerViewport()
  }
  function placeDistance() {
    if (!distance.editor || !reportDistancePlacement(distance.placeLine(distance.editor.id), true)) return
    distanceActions.conclude()
    setTool("mark")
    focusViewerViewport()
  }
  function newDistance() {
    if (deleteRequest || angleDeletion.request || circleDeletion.request || landmarksDeletion.request) return
    if (!reportDistancePlacement(distanceActions.requestCreate(index => tDistance("defaultName", { index }))) || !chooseMeasurement("distance")) return
    setCrossingSelection(null)
    setDistanceTarget("body")
    setTool("mark")
    focusViewerViewport()
  }
  function refreshDistanceRead() {
    const request = distance.refreshRead()
    if (!request) return
    focusAfterDistanceCancel.current = true
    void request
  }
  function cancelDistance() {
    if (!distance.discard()) return false
    if (distance.editor?.kind !== "distance-create") setMeasurementChoice(null)
    focusAfterDistanceCancel.current = true
    setTool("pan")
    setDistanceTarget("body")
    return true
  }
  useEffect(() => {
    if (!focusAfterDistanceCancel.current) return
    if (activeSection !== "tools") { focusAfterDistanceCancel.current = false; return }
    requestAnimationFrame(() => {
      if (mounted.current && focusAfterDistanceCancel.current) {
        (document.querySelector<HTMLButtonElement>("[data-distance-tool]:not(:disabled):not([aria-disabled=true])")
          ?? document.querySelector<HTMLButtonElement>("nav button[aria-pressed=true]:not(:disabled)"))?.focus({ preventScroll: true })
        if (!distance.loadingSaved && (!distance.recoveringSaved || distance.planQuery.isError)) focusAfterDistanceCancel.current = false
      }
    })
  }, [distance.editor, distance.loadingSaved, distance.recoveringSaved, distance.planQuery.isError, activeSection])
  function onDistanceSaved(id: string, deleted: boolean) {
    if (hasImagePlanDraft(client, image.caseId, image.id)) return
    if (!chooseMeasurement("distance")) return
    const retained = client.getQueryData<DistanceEditor | null>(keys.imageDistanceDraft(image.caseId, image.id))
    setTool(!deleted && retained?.kind === "distance-update" && retained.id === id ? "mark" : "pan")
    setDistanceTarget("body")
    requestAnimationFrame(() => {
      if (!mounted.current || scope.current.client !== client || scope.current.caseId !== image.caseId || scope.current.imageId !== image.id) return
      const rowSelector = deleted ? '[data-distance-row][aria-pressed="true"]' : `[data-distance-row="${id}"]`
      const focusTarget = document.querySelector<HTMLButtonElement>(`${rowSelector}:not(:disabled)`)
        ?? document.querySelector<HTMLButtonElement>("[data-distance-tool]:not(:disabled)")
        ?? document.querySelector<HTMLButtonElement>("nav button[aria-pressed=true]:not(:disabled)")
      focusTarget?.focus({ preventScroll: true })
    })
  }
  function selectDistance(id: string) {
    if (!closeOtherCleanMeasurementEditor(client, image.caseId, image.id, "distance")) return
    if (!distance.select(id)) return
    if (!chooseMeasurement("distance")) return
    setCrossingSelection(null)
    setDistanceTarget("body")
    setTool("pan")
  }
  function selectAngle(id: string) {
    if (!angle.select(id) || !chooseMeasurement("angle")) return
    setAngleTarget("body")
    setTool("pan")
  }
  function selectCircle(id: string) {
    if (!circle.select(id) || !chooseMeasurement("circle")) return
    const editable = circle.beginUpdate(id)
    setCircleTarget("body")
    setTool(editable ? "mark" : "pan")
  }
  function onAngleSaved(id: string) {
    if (hasImagePlanDraft(client, image.caseId, image.id) || !chooseMeasurement("angle")) return
    setAngleTarget("body")
    setTool("pan")
    requestAnimationFrame(() => {
      if (mounted.current && scope.current.client === client && scope.current.caseId === image.caseId && scope.current.imageId === image.id) {
        (document.querySelector<HTMLButtonElement>(`[data-angle-row="${id}"]:not(:disabled)`)
          ?? document.querySelector<HTMLButtonElement>("[data-angle-tool]:not(:disabled):not([aria-disabled=true])")
          ?? document.querySelector<HTMLElement>("[data-calibration-viewport]"))?.focus({ preventScroll: true })
      }
    })
  }
  function editAngle() {
    if (!angle.selectedId || !angle.beginUpdate(angle.selectedId)) return false
    setTool("mark")
    return true
  }
  function refreshAngleRead() {
    void angle.refreshRead()
  }
  function openAngle() {
    const result = angle.open(index => tAngle("defaultName", { index }))
    if (!result || !chooseMeasurement("angle")) return
    setAngleTarget("body")
    setTool(result === "select" ? "pan" : "mark")
    focusViewerViewport()
  }
  function newAngle() {
    if (!angle.beginNew(index => tAngle("defaultName", { index })) || !chooseMeasurement("angle")) return
    setAngleTarget("body")
    setTool("mark")
    focusViewerViewport()
  }
  function placeAngleCentered() {
    const editor = angle.editor
    if (!editor || editor.kind !== "angle-create" || editor.placement.step === "complete"
      || !angle.placeCentered(editor.id, editor.placement.step)) return
    angleActions.conclude()
    setAngleTarget("body")
    setTool("mark")
    focusViewerViewport()
  }
  function cancelAngle() {
    if (!angle.discard()) return
    setAngleTarget("body")
    setTool("pan")
    focusViewerViewport()
  }
  function openSavedCircles() {
    // Preserve standalone objects and unfinished drafts from the earlier flow.
    // This entry must never create another independent circle.
    const saved = workspacePlan(client, image.caseId, image.id)
    if (!circle.editor && !saved?.document.objects.some(object => object.type === "CIRCLE" && object.visible !== false)) return
    const result = circle.open(index => tCircle("defaultName", { index }))
    if (!result || !chooseMeasurement("circle")) return
    setCircleTarget("body")
    setTool(result === "select" ? "pan" : "mark")
    focusViewerViewport()
  }
  function placeCircleCentered() {
    const editor = circle.editor
    if (!editor || editor.kind !== "circle-create" || editor.placement.step === "complete"
      || !circle.placeCentered(editor.id, editor.placement.step)) return
    circleActions.conclude()
    setCircleTarget("body")
    setTool("mark")
    focusViewerViewport()
  }
  function restoreCircleFocus(id: string | null) {
    const entry = calibrationEntry.current
    requestAnimationFrame(() => {
      if (!mounted.current || entry !== calibrationEntry.current || scope.current.client !== client
        || scope.current.caseId !== image.caseId || scope.current.imageId !== image.id || hasImagePlanDraft(client, image.caseId, image.id)) return
      const row = id ? document.querySelector<HTMLButtonElement>(`[data-circle-row="${id}"]:not(:disabled)`) : null
      const target = row ?? document.querySelector<HTMLButtonElement>("[data-circle-tool]:not(:disabled):not([aria-disabled=true])")
        ?? document.querySelector<HTMLElement>("[data-calibration-viewport]")
      target?.focus({ preventScroll: true })
    })
  }
  function cancelCircle(): boolean {
    if (!circle.discard()) return false
    setCircleTarget("body")
    setTool("pan")
    restoreCircleFocus(client.getQueryData<string | null>(keys.imageCircleSelection(image.caseId, image.id)) ?? null)
    return true
  }
  function onCircleSaved(id: string) {
    if (hasImagePlanDraft(client, image.caseId, image.id) || !chooseMeasurement("circle")) return
    setCircleTarget("body")
    setTool("pan")
    restoreCircleFocus(client.getQueryData<string | null>(keys.imageCircleSelection(image.caseId, image.id)) ?? id)
  }
  function editCircle(): boolean {
    if (!circle.selectedId || !circle.beginUpdate(circle.selectedId)) return false
    setTool("mark")
    return true
  }
  function refreshCircleRead() {
    void circle.refreshRead()
  }
  function editDistance() {
    if (!distance.selectedId || !distance.beginUpdate(distance.selectedId)) return
    setDistanceTarget("body")
    setTool("mark")
    focusViewerViewport()
  }
  const distanceEditor = distance.editor && distance.editor.kind !== "distance-delete" ? distance.editor : null
  const selectedIndex = distances.findIndex(item => item.line.id === distance.selectedId)
  const selectedDistance = distances[selectedIndex]?.line
  const distanceName = distanceEditor?.kind === "distance-create" ? distanceEditor.label || tDistance("title")
    : selectedDistance?.label?.trim() || (selectedIndex >= 0 ? tDistance("defaultName", { index: selectedIndex + 1 }) : tDistance("title"))
  const segmentValueId = distanceEditor?.id ?? selectedDistance?.id
  const segmentMeasure = segmentMeasureFor(segmentValueId ?? "", display.settings.segmentMeasures)
  const lineAngleLocked = Boolean(segmentValueId && display.settings.lockedLineAngles?.includes(segmentValueId.toLowerCase()))
  const canChangeLineAngle = Boolean(segmentValueId && !selectedDistance?.locked) && !distance.deleting && !caseLocked
    && !distance.issue && !distance.planQuery.isError
  const canChangeSegmentMeasure = Boolean(segmentValueId) && !distance.locked && !distance.deleting
    && !distance.planQuery.isError && !caseLocked
  const angleActive = activeMeasurement === "angle"
  const circleActive = activeMeasurement === "circle"
  const landmarksVisible = toolsAvailable && activeMeasurement === "landmarks"
  const visibleLandmarksEditor = landmarksVisible && landmarks.editor?.kind === "landmarks-set" ? landmarks.editor : null
  const landmarksPlacement = visibleLandmarksEditor && !landmarks.geometry
    ? { landmarks: visibleLandmarksEditor.landmarks, activePoint: visibleLandmarksEditor.activePoint } : null
  const canEditLandmarks = landmarks.canAdjust && !landmarks.needsRebase && landmarksDimensionsAvailable
  const canPlaceLandmarks = Boolean(landmarksPlacement) && canEditLandmarks
  const canAdjustLandmarks = Boolean(visibleLandmarksEditor && landmarks.geometry) && canEditLandmarks
  const landmarksPreviewOwner = visibleLandmarksEditor && !landmarksPlacement ? JSON.stringify([image.caseId, image.id,
    visibleLandmarksEditor.sessionId ?? visibleLandmarksEditor.baseRevision, landmarks.contextGeneration, visibleLandmarksEditor.landmarks,
    canAdjustLandmarks, display.settings.mirrored, tool]) : null
  const onLandmarksGeometryPreview = useCallback((geometry: LandmarksGeometry | null) => {
    setLandmarksGesture(current => geometry && landmarksPreviewOwner ? { owner: landmarksPreviewOwner, client, geometry }
      : current?.owner === landmarksPreviewOwner && current.client === client ? null : current)
  }, [landmarksPreviewOwner, client])
  const landmarksGestureGeometry = landmarksGesture?.owner === landmarksPreviewOwner && landmarksGesture.client === client ? landmarksGesture.geometry : null
  const landmarksPreviewGeometry = visibleLandmarksEditor && !landmarksPlacement && (landmarks.hasChanges || landmarksGestureGeometry
    || landmarks.plan?.document.tplo_landmarks !== calibration.planQuery.data?.document.tplo_landmarks)
    ? landmarksGestureGeometry ?? landmarks.geometry : null
  const landmarksPreview: LandmarksPreview | null = landmarksPreviewGeometry ? { geometry: landmarksPreviewGeometry,
    values: canAdjustLandmarks && !landmarksReadUnverified ? landmarksValuesPreview(landmarksPreviewGeometry,
      { widthPx: image.widthPx ?? 0, heightPx: image.heightPx ?? 0 }, landmarks.plan?.document.calibration) : null } : null
  const landmarksActionEditor = landmarks.editor?.kind === "landmarks-set" ? landmarks.editor : null
  const landmarksActionGeometry = landmarksGestureGeometry ?? landmarks.geometry
  const landmarksTargetPoint = LANDMARK_POINT_NAMES.find(name => name === landmarksTarget)
  const landmarksActionAnchor = landmarksActionGeometry ? !landmarksTargetPoint
    ? { x: (landmarksActionGeometry.plateau_cranial.x + landmarksActionGeometry.plateau_caudal.x) / 2,
      y: (landmarksActionGeometry.plateau_cranial.y + landmarksActionGeometry.plateau_caudal.y) / 2 } : landmarksActionGeometry[landmarksTargetPoint]
    : landmarksActionEditor ? landmarksActionEditor.landmarks[landmarksActionEditor.activePoint]
      ?? LANDMARK_POINT_NAMES.map(name => landmarksActionEditor.landmarks[name]).filter(point => Boolean(point)).at(-1) ?? null : null
  const showLandmarksActions = landmarksVisible && !landmarksDeletion.request && Boolean(landmarksActionEditor)
    && (!landmarksPlacement || landmarks.needsRebase || landmarks.planQuery.isError)
    && (landmarks.hasChanges || landmarks.needsRebase || landmarks.planQuery.isError)
  const canPresentLandmarks = Boolean(savedLandmarks || landmarks.geometry) && !landmarks.deleting && !caseLocked
  const landmarksMethod = visibleLandmarksEditor?.landmarks.method ?? savedLandmarks?.landmarks.method
  const circleVisible = toolsAvailable && circleActive
  const visibleCircleEditor = circleVisible && circle.editor && circle.editor.kind !== "circle-delete" ? circle.editor : null
  const circleCreating = visibleCircleEditor?.kind === "circle-create"
  const circlePlacing = Boolean(circle.placement && circle.placement.step !== "complete")
  const selectedCircleIndex = circles.findIndex(item => item.circle.id.toLowerCase() === circle.selectedId?.toLowerCase())
  const selectedCircleEntry = circles[selectedCircleIndex]
  const selectedCircle = selectedCircleEntry?.circle
  const circleValueId = visibleCircleEditor?.id ?? selectedCircle?.id
  const circleMeasure = circleMeasureFor(circleValueId ?? "", display.settings.circleMeasures)
  const circleValueVisible = !display.settings.hiddenCircleValues?.some(id => id.toLowerCase() === circleValueId?.toLowerCase())
  const circleName = visibleCircleEditor?.kind === "circle-create" ? visibleCircleEditor.label || tCircle("title")
    : selectedCircle?.label?.trim() || (selectedCircleIndex >= 0 ? tCircle("defaultName", { index: selectedCircleIndex + 1 }) : tCircle("title"))
  const circleGeometry = circle.geometry ?? selectedCircle
  const canAdjustCircle = circle.canAdjust && !circle.needsRebase && Boolean(circleGeometry && circleHasValidRadius(circleGeometry)) && !selectedCircle?.locked
  const canPresentCircle = Boolean(circleValueId) && !selectedCircleEntry?.ambiguous && !circle.deleting && !caseLocked
  const circlePreviewOwner = visibleCircleEditor ? JSON.stringify([image.caseId, image.id,
    visibleCircleEditor.id, visibleCircleEditor.sessionId ?? visibleCircleEditor.baseRevision, circle.contextGeneration, circle.geometry]) : null
  const onCircleGeometryPreview = useCallback((geometry: CircleGeometry | null) => {
    setCircleGesture(current => geometry && circlePreviewOwner ? { owner: circlePreviewOwner, client, geometry }
      : current?.owner === circlePreviewOwner && current.client === client ? null : current)
  }, [circlePreviewOwner, client])
  const circleGestureGeometry = circleGesture?.owner === circlePreviewOwner && circleGesture.client === client ? circleGesture.geometry : null
  const circlePreviewGeometry = visibleCircleEditor && (circle.hasChanges || circleGestureGeometry) ? circleGestureGeometry ?? circle.geometry : null
  const previewCircleValues = circlePreviewGeometry && circle.plan?.imageId === image.id && circle.plan.revision === visibleCircleEditor?.baseRevision
    && preview.ready && !circle.deleting && !caseLocked && !circle.issue && !circle.planQuery.isError
    && hasConfirmedImageScale(circle.plan, image.id) && hasUniquePlanObjectIds(circle.plan.document) && !circle.needsRebase
    ? circleValuesPreview(circlePreviewGeometry, { widthPx: image.widthPx ?? 0, heightPx: image.heightPx ?? 0 }, circle.plan.document.calibration) : null
  const circlePreview: CirclePreview | null = visibleCircleEditor && circlePreviewGeometry
    ? { id: visibleCircleEditor.id, geometry: circlePreviewGeometry, values: previewCircleValues } : null
  const circleActionGeometry = circleGestureGeometry ?? circle.geometry
  const circleActionAnchor = circleActionGeometry ? circleActionGeometry[circleTarget === "body" ? "center" : "edge"] : null
  const showCircleActions = Boolean(visibleCircleEditor && !circlePlacing && (circle.needsRebase || circle.planQuery.isError
    || circle.hasChanges))
  const angleVisible = toolsAvailable && angleActive
  const distanceActive = activeMeasurement === "distance"
  const distanceVisible = toolsAvailable && distanceActive
  // Keep an editable saved selection ready for direct dragging after selecting,
  // saving or discarding. A clean editor performs no write and has no changes.
  // An explicit Pan choice remains intact while that editor is already open.
  useEffect(() => {
    if (caseLocked || tploDialogOpen || angleDeletion.request || circleDeletion.request || landmarksDeletion.request
      || requestedDistanceDeletion?.client === client && requestedDistanceDeletion.caseId === image.caseId && requestedDistanceDeletion.imageId === image.id
      || hasImagePlanDraft(client, image.caseId, image.id)) return
    const ready = distanceVisible && !distance.editor && distance.canEdit && distance.selectedId
      ? distance.beginUpdate(distance.selectedId)
      : angleVisible && !angle.editor && angle.canEdit && angle.selectedId ? angle.beginUpdate(angle.selectedId)
      : circleVisible && !circle.editor && circle.canEdit && circle.selectedId ? circle.beginUpdate(circle.selectedId) : false
    if (ready) setTool("mark")
  }, [caseLocked, tploDialogOpen, angleDeletion.request, circleDeletion.request, landmarksDeletion.request, requestedDistanceDeletion, client, image.caseId, image.id,
    distanceVisible, angleVisible, circleVisible, distance, angle, circle])
  const distanceEditing = distanceVisible && Boolean(distanceEditor)
  const visibleDistanceEditor = distanceEditing ? distanceEditor : null
  const visibleAngleEditor = angleVisible && angle.editor && angle.editor.kind !== "angle-delete" ? angle.editor : null
  const selectedAngleEntry = angles.find(item => item.angle.id.toLowerCase() === angle.selectedId?.toLowerCase())
  const selectedAngle = selectedAngleEntry?.angle
  const anglePlacing = Boolean(angle.placement && angle.placement.step !== "complete")
  const angleValueId = visibleAngleEditor?.id ?? selectedAngle?.id
  const angleValueVisible = !display.settings.hiddenAngleValues?.some(id => id.toLowerCase() === angleValueId?.toLowerCase())
  const angleName = visibleAngleEditor?.kind === "angle-create" ? visibleAngleEditor.label || tAngle("title") : selectedAngle?.label?.trim() || tAngle("title")
  const canStartNewAngle = angle.canEdit && !angle.hasChanges && Boolean(angle.plan && angle.plan.document.objects.length < 500)
  const anglePreviewOwner = visibleAngleEditor ? JSON.stringify([image.caseId, image.id,
    visibleAngleEditor.id, visibleAngleEditor.sessionId ?? visibleAngleEditor.baseRevision, angle.contextGeneration, angle.geometry]) : null
  const onAngleGeometryPreview = useCallback((geometry: AngleGeometry | null) => {
    setAngleGesture(current => geometry && anglePreviewOwner ? { owner: anglePreviewOwner, client, geometry }
      : current?.owner === anglePreviewOwner && current.client === client ? null : current)
  }, [anglePreviewOwner, client])
  const angleGestureGeometry = angleGesture?.owner === anglePreviewOwner && angleGesture?.client === client ? angleGesture.geometry : null
  const anglePreviewGeometry = visibleAngleEditor && (angle.hasChanges || angleGestureGeometry) ? angleGestureGeometry ?? angle.geometry : null
  const previewDegrees = anglePreviewGeometry && angle.plan?.imageId === image.id && angle.plan.revision === visibleAngleEditor?.baseRevision
    && preview.ready && !angle.deleting && !caseLocked && !angle.issue && !angle.planQuery.isError
    && hasConfirmedImageScale(angle.plan, image.id) && !angle.needsRebase
    ? angleDegreesPreview(anglePreviewGeometry) : null
  const anglePreview: AnglePreview | null = visibleAngleEditor && anglePreviewGeometry
    ? { id: visibleAngleEditor.id, geometry: anglePreviewGeometry, degrees: previewDegrees } : null
  const angleActionGeometry = angleGestureGeometry ?? angle.geometry
  const angleActionAnchor = angleActionGeometry ? angleActionGeometry[angleTarget === "body" ? "vertex" : angleTarget] : null
  const showAngleActions = Boolean(visibleAngleEditor && !anglePlacing && (angle.needsRebase || angle.planQuery.isError
    || angle.hasChanges))
  const anglePicking = { angles: angles.map(item => item.angle), selectedId: angle.selectedId,
    onDeselect: () => requestScene(null),
    enabled: angleVisible && angle.canSelect && !angle.hasChanges, onSelect: selectAngle }
  const circlePicking = { circles: circles.map(item => item.circle), selectedId: circle.selectedId,
    onDeselect: () => requestScene(null),
    enabled: circleVisible && circleDrawingAvailable && circle.canSelect && !circle.hasChanges, onSelect: selectCircle }
  const distancePreviewOwner = visibleDistanceEditor ? JSON.stringify([image.caseId, image.id,
    visibleDistanceEditor.id, visibleDistanceEditor.geometry]) : null
  const onDistanceGeometryPreview = useCallback((geometry: DistanceGeometry | null) => {
    setDistanceGesture(current => geometry && distancePreviewOwner ? { owner: distancePreviewOwner, client, geometry }
      : current?.owner === distancePreviewOwner && current.client === client ? null : current)
  }, [distancePreviewOwner, client])
  const gestureGeometry = distanceGesture?.owner === distancePreviewOwner && distanceGesture?.client === client ? distanceGesture.geometry : null
  const savedActiveDistance = distances.find(item => item.line.id === visibleDistanceEditor?.id)?.line
  const distanceGeometryChanged = Boolean(visibleDistanceEditor && (visibleDistanceEditor.kind === "distance-create"
    || !savedActiveDistance || !sameDistanceGeometry(visibleDistanceEditor.geometry, savedActiveDistance)))
  const previewGeometry = visibleDistanceEditor && (distanceGeometryChanged || gestureGeometry)
    ? gestureGeometry ?? visibleDistanceEditor.geometry : null
  const previewLength = previewGeometry && distance.plan?.imageId === image.id && distance.plan.revision === visibleDistanceEditor?.baseRevision
    && !distance.issue && !distance.planQuery.isError && image.widthPx && image.heightPx
    ? distanceLengthPreview(previewGeometry, { widthPx: image.widthPx, heightPx: image.heightPx }, distance.plan.document.calibration, measurementGeometry) : null
  const distancePreview: DistancePreview | null = visibleDistanceEditor && previewGeometry && previewLength !== null
    ? { id: visibleDistanceEditor.id, geometry: previewGeometry, lengthMm: previewLength } : null
  const showDistanceIntersections = !distance.issue && !distance.planQuery.isError
  const quadrantDraftId = visibleDistanceEditor?.id, quadrantDraft = visibleDistanceEditor?.selectedQuads
  const distanceQuadrants = useMemo(() => lineQuadrants(distances.map(item => item.line),
    quadrantDraftId ? { id: quadrantDraftId, selectedQuads: quadrantDraft } : null), [distances, quadrantDraftId, quadrantDraft])
  function changeDistanceQuadrant(firstId: string, secondId: string, quadrant: DistanceQuadrant) {
    if (distance.changeQuadrant(firstId, secondId, quadrant)) distanceActions.conclude()
  }
  const savedIntersections = useMemo(() => showDistanceIntersections && measurementGeometry && image.widthPx && image.heightPx
    ? measurementGeometry.intersections(distances.map(item => item.line), { widthPx: image.widthPx, heightPx: image.heightPx }, distanceQuadrants) : [],
  [showDistanceIntersections, measurementGeometry, distances, image.widthPx, image.heightPx, distanceQuadrants])
  const activeDistanceId = visibleDistanceEditor?.id ?? (distanceVisible ? distance.selectedId : null)
  const activeIntersections = showDistanceIntersections && measurementGeometry && distancePreview && image.widthPx && image.heightPx
    ? measurementGeometry.intersections(distances.map(item => item.line), { widthPx: image.widthPx, heightPx: image.heightPx },
      distanceQuadrants, { id: distancePreview.id, ...distancePreview.geometry }) : []
  const replacingActive = Boolean(visibleDistanceEditor && (previewGeometry || distanceGeometryChanged))
  const orderedSavedIntersections = useMemo(() => {
    const selected = [], other = []
    for (const intersection of savedIntersections) {
      if (intersection.firstId !== activeDistanceId && intersection.secondId !== activeDistanceId) other.push(intersection)
      else if (!replacingActive) selected.push(intersection)
    }
    return selected.length ? [...selected, ...other] : other
  }, [activeDistanceId, replacingActive, savedIntersections])
  const intersections = activeIntersections.length ? [...activeIntersections, ...orderedSavedIntersections] : orderedSavedIntersections
  const selectedCrossing = distanceVisible && crossingSelection?.context === calibrationContext
    ? intersections.find(item => distancePairKey(item.firstId, item.secondId) === crossingSelection.id) : undefined
  const selectedCrossingId = selectedCrossing ? distancePairKey(selectedCrossing.firstId, selectedCrossing.secondId) : null
  const selectedCrossingNumbers = selectedCrossing ? [selectedCrossing.firstId, selectedCrossing.secondId]
    .map(id => distances.findIndex(item => item.line.id === id) + 1).sort((a, b) => a - b) : []
  useEffect(() => {
    if (crossingSelection && !selectedCrossingId) setCrossingSelection(null)
  }, [crossingSelection, selectedCrossingId])
  function closeDistanceCrossing() {
    setCrossingSelection(null)
    focusViewerViewport()
  }
  function selectDistanceCrossing(firstId: string, secondId: string) {
    if (deleteRequest || angleDeletion.request || circleDeletion.request || landmarksDeletion.request
      || distance.editor?.kind === "distance-create" || distance.editor?.kind === "distance-delete"
      || !intersections.some(item => distancePairKey(item.firstId, item.secondId) === distancePairKey(firstId, secondId))) return
    if (!closeOtherCleanMeasurementEditor(client, image.caseId, image.id, "distance")) return
    const pair = [firstId, secondId]
    const ownerId = pair.includes(distance.selectedId ?? "") ? distance.selectedId! : firstId
    if (distance.selectedId !== ownerId && !distance.select(ownerId)) return
    if (!chooseMeasurement("distance")) return
    const editablePair = pair.every(id => distances.some(item => item.line.id === id && !item.line.locked))
    if (editablePair && distance.editor?.id !== ownerId) distance.beginUpdate(ownerId)
    setCrossingSelection({ context: calibrationContext, id: distancePairKey(firstId, secondId) })
    setDistanceTarget("body")
    setTool("mark")
    focusViewerViewport()
  }
  const canChangeSelectedQuadrant = Boolean(selectedCrossing && distance.canAdjust
    && [selectedCrossing.firstId, selectedCrossing.secondId].every(id => distances.some(item => item.line.id === id && !item.line.locked)))
  const actionGeometry = gestureGeometry ?? visibleDistanceEditor?.geometry
  const actionAnchor = actionGeometry ? distanceTarget === "body"
    ? visibleDistanceEditor?.kind === "distance-create" && distances.length ? actionGeometry.start
      : { x: (actionGeometry.start.x + actionGeometry.end.x) / 2, y: (actionGeometry.start.y + actionGeometry.end.y) / 2 }
    : actionGeometry[distanceTarget] : null
  const showDistanceActions = distanceEditing && (distance.needsRebase || distance.planQuery.isError || distance.hasChanges)
  const deleteDraft = distance.editor?.kind === "distance-delete" ? distance.editor : null
  const scopedDeleteRequest = requestedDistanceDeletion?.client === client && requestedDistanceDeletion.caseId === image.caseId
    && requestedDistanceDeletion.imageId === image.id ? requestedDistanceDeletion : null
  const deleteRequest: DistanceDeletionRequest | null = deleteDraft ? { id: deleteDraft.id, baseRevision: deleteDraft.baseRevision,
    name: distances.find(item => item.line.id === deleteDraft.id)?.line.label?.trim()
      || (scopedDeleteRequest?.id === deleteDraft.id ? scopedDeleteRequest.name : null) || tDistance("title"),
    caseId: image.caseId, imageId: image.id, client } : scopedDeleteRequest
  const sceneBusy = !toolsAvailable || calibrationEditing || Boolean(tploDialogOpen || landmarksMethodDialog || deleteRequest
    || angleDeletion.request || circleDeletion.request || landmarksDeletion.request)
  const sceneExit = sceneFocusExit([
    { family: "tplo", changed: tplo.hasChanges, complete: tplo.canSave && (tplo.editor?.kind === "tplo-create" || tplo.editor?.kind === "tplo-update") },
    { family: "landmarks", changed: landmarks.hasChanges, complete: landmarks.canSave && landmarks.editor?.kind === "landmarks-set" },
    { family: "circle", changed: circle.hasChanges, complete: circle.canSave && circle.editor?.kind !== "circle-delete" },
    { family: "angle", changed: angle.hasChanges, complete: angle.canSave && angle.editor?.kind !== "angle-delete" },
    { family: "distance", changed: distance.hasChanges, complete: distance.canSave && distance.editor?.kind !== "distance-delete" },
  ])
  const concludesOnExit = sceneExit.action === "conclude"
  const startsCalibration = needsScale && calibration.canEdit
  const selection = sceneSelection(toolsAvailable ? activeMeasurement : null, { distance: distance.selectedId, angle: angle.selectedId,
    circle: circle.selectedId, tplo: tplo.selectedId }, Boolean(savedLandmarks || landmarks.editor), selectedCrossingId)
  const sceneAccess = { distance: distance.canSelect, angle: angle.canSelect, circle: circle.canSelect, landmarks: landmarks.canSelect, tplo: tplo.canSelect }
  const scenePicking = { selection, tplos: tploDrawingAvailable ? tploPicking.objects : undefined,
    canSelect: (target: SceneTarget) => !sceneBusy && !(editedFamily === target.family && isSceneTarget(selection, target)) && (concludesOnExit || sceneExit.action === "free" && sceneAccess[target.family]),
    onSelect: requestScene, onDeselect: () => requestScene(null) }
  const deleteConflict = Boolean(deleteRequest && (distance.needsRebase
    || distance.plan && distance.plan.revision !== deleteRequest.baseRevision))
  function canDeleteDistance(id: string) {
    const line = distances.find(item => item.line.id === id)?.line
    return Boolean(line && !line.locked && distance.canEdit && !distance.locked && !distance.planQuery.isFetching && !distance.hasChanges && !distanceDeletionPending.current
      && (!distance.editor || distance.editor.kind === "distance-update" && distance.editor.id === id))
  }
  function requestDistanceDeletion(id: string) {
    if (!canDeleteDistance(id) || !distance.plan) return
    const latest = workspacePlan(client, image.caseId, image.id)
    if (latest?.revision !== distance.plan.revision) return
    setRequestedDistanceDeletion({ id, baseRevision: distance.plan.revision,
      name: distances.find(item => item.line.id === id)?.line.label?.trim() || tDistance("title"),
      caseId: image.caseId, imageId: image.id, client })
  }
  function cancelDistanceDeletion() {
    if (distanceDeletionPending.current || distance.locked || distance.deleting) return
    if (deleteDraft && !cancelDistance()) return
    setRequestedDistanceDeletion(null)
    requestAnimationFrame(() => {
      if (mounted.current) (document.querySelector<HTMLButtonElement>(`[data-distance-delete="${deleteRequest?.id}"]:not(:disabled)`)
        ?? document.querySelector<HTMLButtonElement>("[data-distance-tool]:not(:disabled)")
        ?? document.querySelector<HTMLButtonElement>("nav button[aria-pressed=true]:not(:disabled)"))?.focus({ preventScroll: true })
    })
  }
  async function confirmDistanceDeletion() {
    const request = deleteRequest
    if (!request || distanceDeletionPending.current || !mounted.current || distance.deleting
      || scope.current.client !== request.client || scope.current.caseId !== request.caseId || scope.current.imageId !== request.imageId) return
    if (distance.planQuery.isError) { await distance.refreshRead(); return }
    const latest = workspacePlan(client, image.caseId, image.id)
    if (!latest || client.getQueryState(keys.imagePlan(image.caseId, image.id))?.fetchStatus === "fetching") return
    if (latest.revision > request.baseRevision && !latest.document.objects.some(object => object.id.toLowerCase() === request.id.toLowerCase())) {
      if (!distance.discard()) return
      setRequestedDistanceDeletion(null)
      onDistanceSaved(request.id, true)
      toast.info(tDistance("alreadyRemovedTitle"), { description: tDistance("alreadyRemovedDescription") })
      return
    }
    if (deleteConflict || latest.revision !== request.baseRevision) {
      if (cancelDistance()) setRequestedDistanceDeletion(null)
      return
    }
    if (!deleteDraft && !distance.beginDelete(request.id, request.baseRevision)) return
    distanceDeletionPending.current = true
    try {
      const result = distanceActions.save()
      if (mounted.current && scope.current.client === request.client && scope.current.caseId === request.caseId && scope.current.imageId === request.imageId
        && result?.phase === "saved") setRequestedDistanceDeletion(null)
    } finally { distanceDeletionPending.current = false }
  }
  const picking = { lines: distances.map(item => item.line), selectedId: distance.selectedId,
    onDeselect: () => requestScene(null),
    enabled: distanceVisible && distance.canSelect && !distance.hasChanges, onSelect: selectDistance }
  function nudgeDistance(event: KeyboardEvent<HTMLButtonElement>, target: DistanceAdjustmentTarget) {
    if (!distanceEditor || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return
    event.preventDefault()
    if (lineAngleLocked && !measurementGeometry?.projectLineEndpoint) return
    if (distance.nudge(target, event, display.settings.mirrored, distanceEditor.id, lineAngleLocked
      ? (marker, endpoint, point) => measurementGeometry?.projectLineEndpoint?.(marker, endpoint, point,
        { widthPx: image.widthPx!, heightPx: image.heightPx! }) ?? null : undefined)) distanceActions.conclude()
  }
  function nudgeAngle(event: KeyboardEvent<HTMLButtonElement>, target: AngleAdjustmentTarget) {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return
    event.preventDefault()
    const id = visibleAngleEditor?.id ?? selectedAngle?.id
    if (!id || (!visibleAngleEditor && !angle.beginUpdate(id))) return
    if (angle.nudge(target, event, display.settings.mirrored, id)) { angleActions.conclude(); setAngleTarget(target); setTool("mark") }
  }
  function nudgeCircle(event: KeyboardEvent<HTMLButtonElement>, target: CircleAdjustmentTarget) {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return
    event.preventDefault()
    const id = visibleCircleEditor?.id ?? selectedCircle?.id
    if (!id || (!visibleCircleEditor && !circle.beginUpdate(id))) return
    if (circle.nudge(target, event, display.settings.mirrored, id)) { circleActions.conclude(); setCircleTarget(target); setTool("mark") }
  }
  function selectLandmarksAdjustmentTarget(target: LandmarksAdjustmentTarget) {
    const point = LANDMARK_POINT_NAMES.find(name => name === target)
    if (!canAdjustLandmarks || !visibleLandmarksEditor || !landmarks.selectPoint(point ?? visibleLandmarksEditor.activePoint)) return
    setLandmarksTarget(target)
    setTool("mark")
    focusViewerViewport()
  }
  function nudgeLandmarks(event: KeyboardEvent<HTMLButtonElement>, target: LandmarksAdjustmentTarget) {
    if (!canAdjustLandmarks || event.ctrlKey || event.metaKey || event.altKey || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return
    event.preventDefault()
    if (landmarks.nudge(target, event, display.settings.mirrored)) { landmarksActions.conclude(); setLandmarksTarget(target); setTool("mark") }
  }
  function setAngleDegrees(degrees: number) {
    const id = visibleAngleEditor?.id ?? selectedAngle?.id
    if (!id || (!visibleAngleEditor && !angle.beginUpdate(id)) || !angle.setDegrees(degrees, id)) return false
    angleActions.conclude()
    setAngleTarget("end")
    setTool("mark")
    focusViewerViewport()
    return true
  }
  const circleValues = <CaseImageCircleValues circles={circles} selectedId={circle.selectedId} creating={circleCreating} preview={circlePreview} measures={display.settings.circleMeasures}
    selectionDisabled={!circle.canSelect || circle.hasChanges} onSelect={selectCircle} />
  const angleValues = <CaseImageAngleValues angles={angles} selectedId={angle.selectedId} preview={anglePreview} placing={Boolean(angle.placement && angle.placement.step !== "complete")}
    selectionDisabled={!angle.canSelect || angle.hasChanges} onSelect={selectAngle} />
  const editing = activeSection === "calibration" && calibrationEditing && calibration.canEdit
  const toolsDisabled = !measurementIntent && !distance.recoveringSaved && (calibration.planQuery.isPending || (calibration.planQuery.isFetching && !calibration.measurementEligible))
  const landmarksProtocol = <CaseImageLandmarksProtocol data={clinicalProtocol.data} error={clinicalProtocol.isError}
    loading={clinicalProtocol.isFetching} canRetry={!clinicalProtocol.isFetching && !landmarks.deleting && !caseLocked}
    onRetry={() => { if (!clinicalProtocol.isFetching && !landmarks.deleting && !caseLocked) void clinicalProtocol.refetch() }} />
  const tploDeleteButton = tplo.selectedId && (tplo.editor?.kind === "tplo-update" || !tplo.editor) ? <CaseImageTploDeleteButton id={tplo.selectedId}
    enabled={!tploDialogOpen && !tploGestureActive && rotationGestureDegrees === null && tploDeletion.canRequest(tplo.selectedId)} onRequest={() => tploDeletion.open(tplo.selectedId!)} /> : null
  const tploNewAction = <CaseImageTploNewAction enabled={tplo.canCreate && !tploDialogOpen && !tploGestureActive && rotationGestureDegrees === null} onCreate={() => enterTplo(true)} />
  return <>
    <CaseWorkspacePanel activeSection={panelSection} calibrationAvailable={(preview.ready || measurementIntent) && !caseLocked && !calibration.deleting}
      calibrationEditing={calibrationEditing && !calibration.planQuery.isError}
      toolsDisabled={toolsDisabled}
      toolsContent={toolsListed ? <CaseImageToolsPanel
        tploActive={tploVisible} tploEntry={{ disabled: !(tplo.canOpen || concludesOnExit || startsCalibration) || tploDialogOpen || Boolean(angleDeletion.request || circleDeletion.request || landmarksDeletion.request || deleteRequest), onOpen: () => openTool("tplo") }}
        readError={!angleActive && !circleActive && distance.planQuery.isError && !distanceEditor} canRetryRead={distance.canRetryRead} onRetryRead={refreshDistanceRead} loading={distance.loadingSaved}
        distanceActive={distanceActive} angleActive={angleActive}
        landmarksActive={activeMeasurement === "landmarks"} landmarksEntry={{ disabled: !(landmarks.canOpen || landmarks.canSelect && Boolean(savedLandmarks) || concludesOnExit || startsCalibration)
          || tploDialogOpen || Boolean(landmarksDeletion.request || angleDeletion.request || circleDeletion.request), onOpen: () => openTool("landmarks") }}
        angleEntry={{ disabled: tploDialogOpen || !(angle.canEdit || concludesOnExit || startsCalibration) || Boolean(angleDeletion.request || circleDeletion.request || landmarksDeletion.request), onOpen: () => openTool("angle") }}
        savedCircleEntry={circles.length ? { active: circleActive, disabled: tploDialogOpen || !(circle.canSelect || concludesOnExit || startsCalibration) || Boolean(circleDeletion.request || angleDeletion.request || landmarksDeletion.request), onOpen: () => openTool("circle") } : undefined}
        openDisabled={tploDialogOpen || sceneExit.action === "hold" && sceneExit.family !== "distance" || !(distance.canSelect || startsCalibration) || Boolean(landmarksDeletion.request)} onOpen={() => openTool("distance")} /> : null}
      calibrationUnavailableReason={tImage("unavailable")}
      caseContext={caseContext} imageList={imageList} imageActions={imageActions} onSectionChange={selectSection}>
    {calibrationEditing && !calibration.planQuery.isError ? <CaseImageCalibrationPanel calibration={calibration} display={display} interactionBlocked={introductionOpen || calibrationInteracting} onSave={applyCalibration} onPlace={() => {
        calibration.placeMarker(); setTool("mark")
        requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-calibration-viewport]")?.focus({ preventScroll: true }))
      }} onCancel={discardCalibration} /> : <CaseImageOptionsPanel calibration={calibration} display={display} onCalibrate={() => { if (concludesOnExit) requestScene({ open: "calibration" }); else void startCalibration() }} />}
    </CaseWorkspacePanel>
    <CasePreviewPanel viewerState={visual} planSaving={planSaving} onReload={reload} history={history} cameraStore={cameraStore} image={image} preview={preview} display={display.settings} interactionContext={client} simulation={tploSimulation}
      panelMenu={<ViewerButton label={tPanel("menu")} active={panelSection === "tools" || panelSection === "calibration"}
        disabled={!(preview.ready || measurementIntent) || caseLocked || calibration.deleting}
        onClick={() => selectSection(lastMenuSection.current === "tools" && !toolsDisabled ? "tools" : "calibration")}>
        <Menu aria-hidden="true" strokeWidth={1.5} />
      </ViewerButton>}
      onDistancePlacementReady={onDistancePlacementReady}
      calibrationFitRequest={calibrationFitRequest?.context === calibrationContext && calibrationFitRequest.client === client && calibrationFitRequest.caseId === image.caseId
        && calibrationFitRequest.imageId === image.id && calibrationFitRequest.entry === calibrationEntry.current ? calibrationFitRequest : undefined}
      editorControls={parameterEditor ? <CaseImageTploParameters fields={parameterEditor.parameterFields ?? tploParameterFields(tplo.plan?.document.tplo, parameterEditor.parameters)}
          canEdit={tplo.canEdit} canSave={tplo.canSave} canCancel={!tplo.locked && !tplo.deleting} stale={tplo.needsRebase}
          readFailure={tplo.planQuery.isError ? { canRetry: tplo.canRetryRead, onRetry: () => { void tplo.refreshRead() } } : undefined}
          onChange={tplo.changeParameterFields} onSave={() => void tploParameterActions.save()} onCancel={() => { if (tplo.discard()) { setTool("pan"); focusViewerViewport() } }} />
        : visibleTploEditor && tploFragmentDrawing ? <CaseImageTploFragmentDrawing
          name={visibleTploEditor.kind === "tplo-create" ? visibleTploEditor.label?.trim() || tTplo("read.title") : selectedSavedTplo?.object.label?.trim() || tTplo("read.title")}
          count={visibleTploEditor.fragment?.points.length ?? 0} canEdit={tplo.canEdit && !tploDialogOpen && !tploGestureActive} marking={tool === "mark"}
          stale={tplo.needsRebase}
          onMark={() => { if (tplo.canEdit) { setTool("mark"); focusViewerViewport() } }}
          onUndo={() => { if (tplo.undoFragmentPoint(visibleTploEditor.id)) focusViewerViewport() }}
          onCancel={() => { if (tplo.cancelFragment(visibleTploEditor.id)) focusViewerViewport() }}
          readFailure={tplo.planQuery.isError ? { canRetry: tplo.canRetryRead, onRetry: () => { void tplo.refreshRead() } } : undefined} />
        : sawEditor ? <CaseImageSawControls key={`${image.id}:${sawEditor.id}`} name={selectedSavedTplo?.object.label?.trim() || tTplo("title")}
          radiusMm={tploCutRadius} canEdit={tplo.canEdit && !tploDialogOpen} stale={tplo.needsRebase} deletion={tploDeleteButton}
          readFailure={tplo.planQuery.isError ? { canRetry: tplo.canRetryRead, onRetry: () => { void tplo.refreshRead() } } : undefined}
          onInteraction={setSawInteraction} onRadiusChange={value => tplo.setCutRadius(value, sawEditor.id)}
          onCut={() => { if (tplo.beginFragment(sawEditor.id)) { setTool("mark"); focusViewerViewport() } }}
          newAction={{ enabled: tplo.canCreate && !tploDialogOpen, onCreate: () => enterTplo(true) }} />
        : visibleTploEditor ? <CaseImageTploCutControls key={JSON.stringify([image.caseId, image.id, visibleTploEditor.id,
          visibleTploEditor.baseRevision, tplo.contextGeneration, tplo.originGeometry, tploCutRadius])} placement={tploPlacement} target={tploTarget}
          canEdit={tplo.canEdit && !tploDialogOpen && !tploGestureActive} canCancel={!tplo.locked && !tplo.deleting && !tploDialogOpen} marking={tool === "mark"}
          radiusMm={tploCutRadius} fragmentMissing={visibleTploEditor.fragment === null}
          name={visibleTploEditor.kind === "tplo-create" ? visibleTploEditor.label?.trim() || tTplo("read.title") : selectedSavedTplo?.object.label?.trim() || tTplo("read.title")}
          headerAction={tploDeleteButton}
          values={!tploPlacement ? <CaseImageTploValues measurement={tploMeasure} source={tploResultSource} /> : undefined}
          valuesDescription={simulationReason ? <p>{tTplo("read.simulationState", {
            state: simulationReason === "incomplete" ? tTplo("simulation.incomplete") : tTplo(`read.reasons.${simulationReason}`),
          })}</p> : undefined}
          footerAction={!tploPlacement && !tplo.hasChanges ? tploNewAction : undefined}
          showCancel={Boolean(tploPlacement)}
          previewRadiusMm={tploGestureActive && tploLocal.measurement.status === "available" ? tploLocal.measurement.radiusMm : undefined}
          stale={tplo.needsRebase} fragmentDrawing={tploFragmentDrawing}
          onMark={() => { if (tplo.canEdit) { setTool("mark"); focusViewerViewport() } }}
          onTargetChange={target => { if (tplo.canEdit && tplo.selectTarget(target)) { setTool("mark"); focusViewerViewport() } }}
          onRadiusChange={value => tplo.setCutRadius(value, visibleTploEditor.id)}
          onCancel={() => cancelTploGeometry()}
          readFailure={tplo.planQuery.isError ? { canRetry: tplo.canRetryRead, onRetry: () => { void tplo.refreshRead() } } : undefined}>
          {!tploPlacement ? <CaseImageTploFragmentControls points={visibleTploEditor.fragment?.points ?? null}
            activeVertex={tplo.ui.activeVertex} canEdit={tplo.canEdit && !tploDialogOpen && !tploGestureActive}
            onBegin={() => { if (tplo.beginFragment(visibleTploEditor.id)) { setTool("mark"); focusViewerViewport() } }}
            onSelect={index => { if (tplo.selectVertex(index)) { setTool("mark"); focusViewerViewport() } }}
            onInsert={() => { if (tplo.ui.activeVertex !== null && tplo.insertFragmentVertex(tplo.ui.activeVertex, visibleTploEditor.id)) { setTool("mark"); focusViewerViewport() } }}
            onRemoveVertex={() => { if (tplo.ui.activeVertex !== null && tplo.removeFragmentVertex(tplo.ui.activeVertex, visibleTploEditor.id)) focusViewerViewport() }}
            onClear={() => { if (tplo.clearFragment(visibleTploEditor.id)) focusViewerViewport() }} /> : null}
          {!tploPlacement && !tploFragmentDrawing ? <CaseImageTploRotationControls showValue={false} collapsed={visibleTploEditor.fragment === null} degrees={visibleTploEditor.rotation_degrees}
            previewDegrees={rotationGestureDegrees} canEdit={tplo.canEdit && !tploDialogOpen && !tploGestureActive}
            canRotate={tplo.canEdit && !tploDialogOpen && !tploGestureActive && tploLocal.simulation.status === "available"} active={Boolean(tplo.ui.rotationActive)}
            source={tploResultSource} statusText={`${tploStatusText}${simulationReason ? ` · ${simulationReason === "incomplete" ? tTplo("simulation.incomplete") : tTplo(`read.reasons.${simulationReason}`)}` : ""}`}
            comparison={tploComparison} onApply={degrees => tplo.changeRotation(degrees, visibleTploEditor.id)}
            onRotate={() => { if (tplo.setRotationActive(!tplo.ui.rotationActive)) { setTool("mark"); focusViewerViewport() } }} /> : null}
        </CaseImageTploCutControls>
        : tploVisible ? <CaseImageTploSaved key={`${image.caseId}:${image.id}`} objects={savedTplo} selectedId={tplo.selectedId}
          headerAction={tploDeleteButton}
          dirtyId={dirtyTploId} selectionDisabled={!tplo.canSelect || tplo.hasChanges || tploGestureActive}
          onSelect={tploPicking.onSelect} readError={tplo.planQuery.isError} canRetryRead={tplo.canRetryRead}
          refreshing={tplo.planQuery.isFetching} onRetryRead={() => { void tplo.refreshRead() }}>
          {selectedSavedTplo ? <CaseImageTploComparison {...tploComparison} /> : null}
          {tploNewAction}
        </CaseImageTploSaved>
        : landmarksVisible ? <section aria-label={tLandmarks("title")} className="flex max-h-full flex-col items-start gap-2">
        {clinicalProtocol.isError && !landmarksDeletion.request ?
          <div className="w-56 max-w-full rounded-[var(--radius-token-md)] bg-[var(--color-obsidian)]">{landmarksProtocol}</div> : null}
        {!landmarksDeletion.request && (landmarks.needsRebase || landmarks.planQuery.isError) ?
          <p className="w-56 max-w-full rounded-[var(--radius-token-md)] bg-[var(--color-obsidian)] p-3 text-xs text-white/85" role="status">
            {tLandmarks(landmarks.needsRebase ? "recovery.conflict" : "readErrorDescription")}
          </p> : null}
        {landmarksPlacement ? <CaseImageLandmarksCreationControls placement={landmarksPlacement}
          canPlace={canPlaceLandmarks} marking={tool === "mark"} canCancel={!landmarks.locked && !landmarks.deleting}
          protocol={clinicalProtocol.isError ? undefined : landmarksProtocol}
          onSelectPoint={point => { if (landmarks.selectPoint(point)) { setTool("mark"); focusViewerViewport() } }}
          onMark={() => { if (canPlaceLandmarks) { setTool("mark"); focusViewerViewport() } }} onCancel={cancelLandmarksPlacement}
          readFailure={landmarks.planQuery.isError ? { canRetry: landmarks.canRetryRead, onRetry: () => { void landmarks.refreshRead() } } : undefined} />
          : landmarksMethod && (visibleLandmarksEditor && landmarks.geometry || savedLandmarks) ? <CaseImageLandmarksAdjustmentControls target={landmarksTarget} canAdjust={canAdjustLandmarks}
            method={landmarksMethod} editing={Boolean(visibleLandmarksEditor)}
            canOpen={landmarks.canOpen} onEdit={() => openLandmarks()} canPresent={canPresentLandmarks}
            valueVisible={!display.settings.hiddenLandmarksValue} onToggleValue={() => { if (canPresentLandmarks) display.setLandmarksValueVisible(Boolean(display.settings.hiddenLandmarksValue)) }}
            deletion={{ enabled: landmarksDeletion.canRequest(), onRequest: landmarksDeletion.open }}
            onTargetChange={selectLandmarksAdjustmentTarget} onNudge={nudgeLandmarks}
            readFailure={landmarks.planQuery.isError ? { canRetry: landmarks.canRetryRead, onRetry: () => { void landmarks.refreshRead() } } : undefined}>
            <CaseImageLandmarksValues saved={savedLandmarks} preview={landmarksPreview} compact readUnverified={landmarksReadUnverified} />
          </CaseImageLandmarksAdjustmentControls>
            : <CaseImageLandmarksValues saved={savedLandmarks} readUnverified={landmarksReadUnverified} loading={!landmarks.plan && landmarks.planQuery.isFetching}
              readFailure={landmarks.planQuery.isError ? { canRetry: landmarks.canRetryRead, onRetry: () => { void landmarks.refreshRead() } } : undefined}
              emptyAction={!landmarks.editor && !landmarksDeletion.request ?
                <button type="button" disabled={!landmarks.canOpen} onClick={enterLandmarks}
                  className="min-h-9 w-full rounded-[var(--radius-token-sm)] bg-white/10 px-3 text-left text-xs font-medium text-white outline-none hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white/70 disabled:cursor-not-allowed disabled:opacity-40">
                  {tLandmarks("startMarking")}
                </button> : null} />}
      </section>
        : circleVisible ? <section aria-label={tCircle("title")} className="flex max-h-full flex-col items-start gap-2">
        {circlePlacing || circleDeletion.request && circleDeletion.committed ? circleValues : null}
        {circleDeletion.request && circleDeletion.committed ? null : circlePlacing ? <CaseImageCircleCreationControls
          placement={circle.placement}
          canPlace={circle.canEdit && !circle.needsRebase} canCancel={circleCreating && !circle.locked && !circle.deleting}
          onPlaceCentered={placeCircleCentered} onCancel={cancelCircle}
          readFailure={circle.planQuery.isError ? { canRetry: circle.canRetryRead, onRetry: refreshCircleRead } : undefined} /> : <CaseImageCircleToolbar
          key={circleValueId ?? "circle-empty"} name={circleName} editing={Boolean(visibleCircleEditor)} dirty={circle.hasChanges}
          canAdjust={canAdjustCircle} canPresent={canPresentCircle} hasGeometry={Boolean(circleGeometry)} target={circleTarget} measure={circleMeasure}
          valueVisible={circleValueVisible} readError={circle.planQuery.isError} canRetryRead={circle.canRetryRead}
          deletion={selectedCircle ? { id: selectedCircle.id, enabled: circleDeletion.canRequest(selectedCircle.id), onRequest: () => circleDeletion.open(selectedCircle.id) } : null}
          onRetryRead={refreshCircleRead} onEdit={editCircle} onTargetChange={part => { setCircleTarget(part); setTool("mark") }} onNudge={nudgeCircle}
          onMeasureChange={measure => { if (circleValueId && canPresentCircle) display.setCircleMeasure(circleValueId, measure) }}
          onToggleValue={() => { if (circleValueId && canPresentCircle) display.setCircleValueVisible(circleValueId, !circleValueVisible) }}>
          {circleValues}
          <span className="sr-only">{tCircle("viewer.adjustHint")}</span>
        </CaseImageCircleToolbar>}
      </section> : angleVisible ? <section aria-label={tAngle("title")} className="flex max-h-full flex-col items-start gap-2">
        {anglePlacing || angleDeletion.request && angleDeletion.committed ? angleValues : null}
        {angleDeletion.request && angleDeletion.committed ? null  : anglePlacing ? <CaseImageAngleCreationControls placement={angle.placement}
          canStartNew={canStartNewAngle}
          canPlace={angle.canEdit && !angle.needsRebase} canCancel={!angle.locked && !angle.deleting}
          onNew={newAngle} onPlaceCentered={placeAngleCentered} onCancel={cancelAngle} /> : <CaseImageAngleToolbar
          key={angleValueId ?? "angle-empty"} name={angleName} editing={Boolean(visibleAngleEditor)} dirty={angle.hasChanges}
          canAdjust={angle.canAdjust && !selectedAngle?.locked} target={angleTarget}
          hasGeometry={Boolean(angle.geometry || selectedAngle)} valueVisible={angleValueVisible} canStartNew={canStartNewAngle}
          currentDegrees={angle.geometry ? angleDegreesPreview(angle.geometry) : selectedAngleEntry?.result.status === "available" ? selectedAngleEntry.result.degrees : null}
          deletion={selectedAngle ? { id: selectedAngle.id, enabled: angleDeletion.canRequest(selectedAngle.id), onRequest: () => angleDeletion.open(selectedAngle.id) } : null}
          readError={angle.planQuery.isError} canRetryRead={angle.canRetryRead} onRetryRead={refreshAngleRead}
          onEdit={editAngle} onTargetChange={part => { setAngleTarget(part); setTool("mark") }} onNudge={nudgeAngle} onSetDegrees={setAngleDegrees} onNew={newAngle}
          onToggleValue={() => { if (angleValueId) display.setAngleValueVisible(angleValueId, !angleValueVisible) }}>
          {angleValues}
          <span className="sr-only">{tAngle("viewer.adjustHint")}</span>
        </CaseImageAngleToolbar>}
      </section>
        : distanceVisible && selectedCrossing ? <CaseImageDistanceCrossingToolbar key={selectedCrossingId}
          intersection={selectedCrossing} first={selectedCrossingNumbers[0]} second={selectedCrossingNumbers[1]}
          disabled={!canChangeSelectedQuadrant} onBack={closeDistanceCrossing}
          onChange={quadrant => changeDistanceQuadrant(selectedCrossing.firstId, selectedCrossing.secondId, quadrant)} />
        : distanceVisible ? <CaseImageDistanceToolbar name={distanceName} hasGeometry={Boolean(distanceEditor?.geometry ?? selectedDistance)} editing={Boolean(distanceEditor)}
        angleLock={segmentValueId ? { locked: lineAngleLocked, disabled: !canChangeLineAngle,
          onToggle: () => { if (canChangeLineAngle) display.setLineAngleLocked(segmentValueId, !lineAngleLocked) } } : undefined}
        measure={segmentMeasure} canChangeMeasure={canChangeSegmentMeasure}
        onMeasureChange={measure => { if (segmentValueId && canChangeSegmentMeasure) display.setSegmentMeasure(segmentValueId, measure) }}
        selection={selectedDistance ? { id: selectedDistance.id, locked: selectedDistance.locked, canEdit: distance.canEdit,
          canDelete: canDeleteDistance(selectedDistance.id), valueVisible: !display.settings.hiddenDistanceValues?.includes(selectedDistance.id),
          onEdit: editDistance, onToggleValue: () => display.setDistanceValueVisible(selectedDistance.id, Boolean(display.settings.hiddenDistanceValues?.includes(selectedDistance.id))),
          onDelete: () => requestDistanceDeletion(selectedDistance.id) } : null}
        editable={distance.canAdjust} dirty={distance.hasChanges}
        creating={distanceEditor?.kind === "distance-create"}
        canStartNew={distance.canCreate
          && !deleteRequest && !angleDeletion.request && !circleDeletion.request && !landmarksDeletion.request} onNew={newDistance}
        target={distanceTarget} onTargetChange={part => { setDistanceTarget(part); setTool("mark") }} onNudge={nudgeDistance} onPlace={placeDistance}>
        <CaseImageDistanceValues distances={distances} selectedId={distance.selectedId} preview={distancePreview} showLineNames
          measures={display.settings.segmentMeasures}
          dirtyId={distanceEditor?.kind === "distance-update" && distanceGeometryChanged ? distanceEditor.id : null} />
      </CaseImageDistanceToolbar> : undefined}
      contextControls={visibleTploEditor && tploFragmentDrawing && !tploDialogOpen && !tplo.needsRebase && !tplo.planQuery.isError ? {
        anchor: visibleTploEditor.fragment?.points.at(-1) ?? currentTploGeometry?.edge ?? null,
        avoidPoints: visibleTploEditor.fragment?.points.length ? visibleTploEditor.fragment.points
          : currentTploGeometry ? [currentTploGeometry.edge] : undefined,
        content: <CaseImageTploFragmentActions count={visibleTploEditor.fragment?.points.length ?? 0}
          canEdit={tplo.canEdit && !tploGestureActive}
          onFinish={() => { if (tplo.finishFragment(visibleTploEditor.id)) focusViewerViewport() }}
          onCancel={() => { if (tplo.cancelFragment(visibleTploEditor.id)) focusViewerViewport() }} />,
      } : visibleTploEditor && !tploPlacement && !tploDialogOpen
        && (tplo.hasChanges || tplo.needsRebase || tplo.planQuery.isError) ? { anchor: currentTploGeometry?.edge ?? null,
          content: <CaseImageTploActions creating={visibleTploEditor.kind === "tplo-create"} canSave={tplo.canSave && !tploGestureActive && rotationGestureDegrees === null}
            canCancel={!tplo.locked && !tplo.deleting} stale={tplo.needsRebase} fragmentDrawing={tploFragmentDrawing}
            onSave={() => void tploGeometryActions.save()} onCancel={() => cancelTploGeometry()} /> }
        : showLandmarksActions && landmarksActionEditor ? { anchor: landmarksActionAnchor, content: <CaseImageLandmarksActions
        creating={!savedLandmarks} needsRebase={landmarks.needsRebase} canSave={landmarks.canSave}
        canCancel={!landmarks.locked && !landmarks.deleting}
        readError={landmarks.planQuery.isError} canRetryRead={landmarks.canRetryRead} onRetryRead={() => { void landmarks.refreshRead() }}
        onCancel={cancelLandmarksPlacement} onSave={() => { void landmarksActions.save() }} /> }
        : showCircleActions && visibleCircleEditor ? { anchor: circleActionAnchor, content: <CaseImageCircleActions
        creating={circleCreating} needsRebase={circle.needsRebase}
        canSave={circle.canSave}
        canCancel={!circle.locked && !circle.deleting}
        readError={circle.planQuery.isError} canRetryRead={circle.canRetryRead} onRetryRead={refreshCircleRead}
        onCancel={cancelCircle} onSave={() => void circleActions.save()} /> }
        : showAngleActions && visibleAngleEditor ? { anchor: angleActionAnchor, content: <CaseImageAngleActions
        creating={visibleAngleEditor.kind === "angle-create"} needsRebase={angle.needsRebase}
        canSave={angle.canSave}
        canCancel={!angle.locked && !angle.deleting}
        readError={angle.planQuery.isError} canRetryRead={angle.canRetryRead} onRetryRead={refreshAngleRead}
        onCancel={cancelAngle} onSave={() => void angleActions.save()} /> }
        : showDistanceActions && distanceEditor ? { anchor: actionAnchor, content: <CaseImageDistanceActions
        intent={distanceEditor.kind === "distance-create" ? "create" : "update"} dirty={distance.hasChanges}
        cancelDisabled={distance.locked || distance.deleting} needsRebase={distance.needsRebase}
        canSave={distance.canSave} readError={distance.planQuery.isError} canRetryRead={distance.canRetryRead}
        onCancel={cancelDistance} onSave={() => void distanceActions.save()} onRetryRead={refreshDistanceRead} /> } : undefined}
      scenePicking={scenePicking}
      distanceOverlay={{ distances, preview: distancePreview, activeGeometry: actionGeometry, intersections,
        lockedLineAngles: display.settings.lockedLineAngles,
        selectedCrossingId, onCrossingSelect: !sceneBusy && (concludesOnExit || sceneExit.action === "free" && distance.canSelect)
          ? (firstId, secondId) => requestScene({ family: "crossing", id: distancePairKey(firstId, secondId) }) : undefined,
        onCrossingDeselect: closeDistanceCrossing,
        onQuadrantChange: canChangeSelectedQuadrant ? changeDistanceQuadrant : undefined,
        measures: display.settings.segmentMeasures,
        hiddenValueIds: display.settings.hiddenDistanceValues, hideActiveSaved: distanceGeometryChanged,
        labelOnlyId: visibleDistanceEditor?.id, selectedId: distanceVisible ? distance.selectedId : null }}
      onMeasurementGeometryReady={setMeasurementGeometry}
      circleOverlay={circleDrawingAvailable ? { circles, selectedId: circleVisible ? circle.selectedId : null,
        labelOnlyId: visibleCircleEditor?.id, preview: circlePreview, measures: display.settings.circleMeasures, hiddenValueIds: display.settings.hiddenCircleValues } : undefined}
      angleOverlay={{ angles, selectedId: angleVisible ? angle.selectedId : null, labelOnlyId: visibleAngleEditor?.id,
        preview: anglePreview, hiddenValueIds: display.settings.hiddenAngleValues }}
      landmarksOverlay={landmarksDimensionsAvailable && !landmarksPlacement && (savedLandmarks || landmarksPreview) ? { saved: savedLandmarks,
        valueVisible: !display.settings.hiddenLandmarksValue, preview: landmarksPreview, labelOnly: Boolean(visibleLandmarksEditor) } : undefined}
      tploOverlay={tploDrawingAvailable ? { objects: savedTplo, selectedId: tploVisible ? tplo.selectedId : null,
        labelOnlyId: visibleTploEditor?.id, dirtyId: dirtyTploId, showResult: false,
        sawArcDegrees: display.settings.sawArcDegrees, mmPerPixel: tplo.plan?.document.calibration?.result?.mm_per_pixel }
        : undefined}
      interactionNotice={landmarksMethodDialog ? <CaseImageLandmarksMethodDialog
        onStart={() => openLandmarks("create")}
        onCancel={() => setLandmarksMethodRequest(null)}
        onRestoreFocus={selected => {
          if (!mounted.current || scope.current.client !== client || scope.current.caseId !== image.caseId || scope.current.imageId !== image.id) return
          if (selected) focusViewerViewport()
          else if (landmarksMethodDialog.trigger?.isConnected) landmarksMethodDialog.trigger.focus({ preventScroll: true })
        }} /> : tploDialogOpen ? <span className="sr-only">{tTplo("deletion.title")}</span> : landmarksDeletion.request ? <span className="sr-only">{tLandmarks("deleteTitle")}</span> : circleDeletion.request ? <span className="sr-only">{tCircle("deleteTitle")}</span> : introductionOpen ? <CalibrationIntroductionDialog open recalibrating={recalibrating} onConfirm={confirmIntroduction} onCancel={cancelIntroduction}
        onRestoreFocus={() => {
          if (introductionConfirmed.current) document.querySelector<HTMLElement>("[data-calibration-viewport]")?.focus({ preventScroll: true })
          else document.querySelector<HTMLButtonElement>("nav button[aria-pressed=true]")?.focus({ preventScroll: true })
        }} /> : null} editor={visibleTploEditor && tploDrawingAvailable && (tplo.originGeometry || tploPlacement) ? {
      kind: "tplo", id: visibleTploEditor.id, baseRevision: visibleTploEditor.baseRevision, contextGeneration: tplo.contextGeneration,
      geometry: tplo.originGeometry && sawArcDegrees !== undefined ? { ...tplo.originGeometry, arcDegrees: sawArcDegrees } : tplo.originGeometry,
      editable: tplo.canEdit && !tploDialogOpen, originEditable: Boolean(sawEditor) || tplo.ui.comparison === "original", tool, onToolChange: setTool,
      rotation: { degrees: visibleTploEditor.rotation_degrees, active: Boolean(tplo.ui.rotationActive),
        enabled: tplo.canEdit && !tploFragmentDrawing && tploLocal.simulation.status === "available",
        onPreview: onTploRotationPreview, onChange: degrees => { tplo.changeRotation(degrees, visibleTploEditor.id) } },
      placement: tploPlacement ?? undefined, onPlacePoint: (point, step) => { tplo.placePoint(point, visibleTploEditor.id, step) },
      fragmentDrawing: tploFragmentDrawing,
      onFragmentPoint: (point, count) => { tplo.appendFragmentPoint(point, count, visibleTploEditor.id) },
      picking: tploPicking, keyboardTarget: tploTarget, onKeyboardTargetChange: tplo.selectTarget,
      onGeometryPreview: onTploGeometryPreview,
      onGeometryChange: (geometry, target) => {
        if (!sawEditor) tplo.changeOrigin(geometry, visibleTploEditor.id, target)
        else if (tplo.changeSaw(geometry, sawEditor.id) && geometry.arcDegrees !== undefined && geometry.arcDegrees !== sawArcDegrees) display.setSawArc(sawEditor.id, geometry.arcDegrees)
      },
    } : tploVisible && !tplo.editor ? { kind: "tplo-select", picking: tploPicking }
      : tploIntent ? { kind: "none" } : calibrationEditing ? { kind: "calibration",
      editable: editing, marker: activeSection === "calibration" && calibrationEditing ? calibration.marker : null,
      markerKind: calibration.editor?.kind ?? "line", tool, onMarkerChange: calibration.changeMarker, onToolChange: setTool,
      onPointerActivity: setCalibrationActivity,
    } : visibleLandmarksEditor && landmarksDimensionsAvailable ? { kind: "landmarks",
      onDeselect: () => requestScene(null),
      baseRevision: visibleLandmarksEditor.baseRevision, contextGeneration: landmarks.contextGeneration,
      sessionKey: visibleLandmarksEditor.sessionId, geometrySequence: visibleLandmarksEditor.localSequence ?? 0,
      geometry: landmarks.geometry, placement: landmarksPlacement ?? undefined, editable: canEditLandmarks, tool, onToolChange: setTool,

      keyboardTarget: landmarksTarget, onKeyboardTargetChange: setLandmarksTarget, onGeometryPreview: onLandmarksGeometryPreview,
      onPlacePoint: (point, name) => { if (landmarks.placePoint(point, name)) landmarksActions.conclude() },
      onGeometryChange: geometry => { if (landmarks.changeGeometry(geometry)) landmarksActions.conclude() },
    } : visibleCircleEditor ? { kind: "circle", id: visibleCircleEditor.id, baseRevision: visibleCircleEditor.baseRevision,
      sessionKey: visibleCircleEditor.sessionId ?? visibleCircleEditor.id, geometrySequence: visibleCircleEditor.localSequence ?? 0,
      contextGeneration: circle.contextGeneration, geometry: circle.geometry, placement: circle.placement ?? undefined,
      onPlacePoint: (point, step) => { if (circle.placePoint(point, visibleCircleEditor.id, step)) circleActions.conclude() }, onPlaceCentered: placeCircleCentered,

      picking: circlePicking, onGeometryPreview: onCircleGeometryPreview,
      keyboardTarget: circleTarget, onKeyboardTargetChange: setCircleTarget,
      editable: circle.canAdjust, tool, onToolChange: setTool,
      onGeometryChange: geometry => { if (circle.changeGeometry(geometry, visibleCircleEditor.id)) circleActions.conclude() },
    } : visibleAngleEditor ? { kind: "angle", id: visibleAngleEditor.id, baseRevision: visibleAngleEditor.baseRevision,
      sessionKey: visibleAngleEditor.sessionId ?? visibleAngleEditor.id, geometrySequence: visibleAngleEditor.localSequence ?? 0,
      contextGeneration: angle.contextGeneration, geometry: angle.geometry,
      placement: angle.placement ?? undefined,
      onPlacePoint: (point, step) => { if (angle.placePoint(point, visibleAngleEditor.id, step)) angleActions.conclude() }, onPlaceCentered: placeAngleCentered,

      picking: anglePicking, onGeometryPreview: onAngleGeometryPreview,
      keyboardTarget: angleTarget, onKeyboardTargetChange: setAngleTarget,
      editable: angle.canAdjust, tool, onToolChange: setTool,
      onGeometryChange: geometry => { if (angle.changeGeometry(geometry, visibleAngleEditor.id)) angleActions.conclude() },
    } : visibleDistanceEditor ? { kind: "distance", id: visibleDistanceEditor.id, geometry: visibleDistanceEditor.geometry,
      lockAngle: lineAngleLocked,
      sessionKey: visibleDistanceEditor.sessionId ?? visibleDistanceEditor.id, geometrySequence: visibleDistanceEditor.localSequence ?? 0,
      intent: visibleDistanceEditor.kind === "distance-create" ? "create" : "update", picking,
      onGeometryPreview: onDistanceGeometryPreview,
      keyboardTarget: distanceTarget, onKeyboardTargetChange: setDistanceTarget,
      editable: distanceEditing && distance.canAdjust, tool,
      onGeometryChange: (geometry, source) => {
        if (distance.changeGeometry(geometry, visibleDistanceEditor.id)) distanceActions.conclude()
      }, onToolChange: setTool,
    } : circleVisible ? { kind: "circle-select", picking: circlePicking }
      : angleVisible ? { kind: "angle-select", picking: anglePicking } : distanceVisible ? { kind: "distance-select", picking } : { kind: "none" }} />
    <CaseImageAngleDeleteDialog deletion={angleDeletion} />
    <CaseImageCircleDeleteDialog deletion={circleDeletion} />
    <CaseImageLandmarksDeleteDialog deletion={landmarksDeletion} />
    <CaseImageTploDeleteDialog deletion={tploDeletion} />
    {deleteRequest ? <CaseImageDistanceDeleteDialog name={deleteRequest.name} phase="idle" pending={false}
      conflict={deleteConflict} readError={distance.planQuery.isError} dirty={Boolean(!deleteDraft && distance.hasChanges)}
      canConfirm={!distance.deleting && (distance.planQuery.isError ? distance.canRetryRead : deleteConflict || distance.canEdit)}
      canCancel={!distance.locked && !distance.deleting} onCancel={cancelDistanceDeletion} onConfirm={() => void confirmDistanceDeletion()} /> : null}
  </>
}

export { CaseImageWorkspace }
