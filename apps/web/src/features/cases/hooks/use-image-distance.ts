"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useRef, useState } from "react"

import { calibrationGeometryIssue } from "../lib/calibration-editor"
import { hasConfirmedImageScale } from "../lib/calibration-product-state"
import { IDLE_CALIBRATION_SAVE, isPlanImageDeleted, type ImagePlanSaveState } from "../lib/calibration-save-state"
import { nextDistanceLabel, distanceCommandFromEditor, distanceEditorHasChanges, distanceLine,
  sameDistanceGeometry, type DistanceEditor, type DistanceGeometry } from "../lib/distance-editor"
import { putSelectedQuad, selectedQuad, type DistanceQuadrant } from "../lib/line-quadrants"
import { IDLE_DELETION, isImageDeletionBlocking, type ImageDeletionState } from "../lib/image-deletion"
import { closeOtherCleanMeasurementEditor, hasOtherImagePlanDraft } from "../lib/image-plan-draft"
import { imagePlanQueryOptions } from "../lib/image-plan-query-options"
import { distanceMarkerFromKeyboard, type DistanceAdjustmentTarget, type DistanceArrow, type DistanceEndpointProjector } from "../lib/distance-line-interaction"
import { lastDistanceInProject, placeDistanceInView, type DistanceCreationResult, type DistancePlacementReader,
  type DistancePlacementResult, type DistanceRepositionResult } from "../lib/distance-creation-placement"
import { imagePointToPixels, imagePointToNormalized } from "../lib/image-point-space"
import { blocksPlanEditing, isPlanEditingLocked, workspacePlan } from "../lib/workspace-plan-draft"
import { concludePlanEdit } from "../lib/workspace-plan-saving"
import { hasUniquePlanObjectIds, type SaveDistanceInput } from "../schemas/image-plan-command.schema"
import { PlanLineInputSchema, PlanPointSchema, type ImagePlan } from "../schemas/image-plan.schema"
import type { CaseImage } from "../types/case-image"
import { casesQueryKeys as keys } from "./cases-query-keys"
import { useOtherImagePlanDraft } from "./use-image-plan-drafts"
import { useWorkspaceDraft, useWorkspacePlan, useWorkspaceSnapshot } from "./use-workspace-draft"

function useImageDistance(image: CaseImage, ready: boolean, caseLocked: boolean, calibrationEditing = false,
  readPlacementView?: DistancePlacementReader) {
  const client = useQueryClient()
  const mounted = useRef(false)
  const matrix = JSON.stringify([image.widthPx, image.heightPx, image.kind, image.pixelSpacingMm, image.imagerPixelSpacingMm])
  const context = useMemo(() => ({ client, caseId: image.caseId, imageId: image.id, matrix }), [client, image.caseId, image.id, matrix])
  const currentContext = useRef(context)
  currentContext.current = context
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [image.caseId, image.id])
  const identity = { caseId: image.caseId, imageId: image.id }
  const draftKey = keys.imageDistanceDraft(image.caseId, image.id), planKey = keys.imagePlan(image.caseId, image.id)
  const editor = useWorkspaceDraft<DistanceEditor>("image-distance-draft", image.caseId, image.id)
  const [selection, setSelection] = useState<{ imageId: string; id: string } | null>(null)
  const [recoveringSaved, setRecoveringSaved] = useState(false)
  useQuery<ImagePlanSaveState>({ queryKey: keys.imagePlanSave(image.caseId, image.id), queryFn: async () => IDLE_CALIBRATION_SAVE,
    enabled: false, initialData: IDLE_CALIBRATION_SAVE, gcTime: Infinity })
  const planReceipt = useWorkspaceSnapshot<ImagePlanSaveState>("image-plan-save", image.caseId, image.id) ?? IDLE_CALIBRATION_SAVE
  const deletion = useQuery<ImageDeletionState>({ queryKey: keys.imageDeletion(image.caseId, image.id), queryFn: async () => IDLE_DELETION,
    enabled: false, initialData: IDLE_DELETION, gcTime: Infinity }).data
  const deleting = caseLocked || ["deleting", "checking", "uncertain", "deleted"].includes(deletion.phase)
  const planQuery = useQuery(imagePlanQueryOptions(client, identity, { enabled: image.status === "READY" && !deleting }))
  const plan = useWorkspacePlan(image.caseId, image.id)
  const loadingSaved = recoveringSaved && (planQuery.isPending || planQuery.isFetching)
  useEffect(() => {
    if (recoveringSaved && planQuery.isSuccess && !planQuery.isFetching) setRecoveringSaved(false)
  }, [recoveringSaved, planQuery.isSuccess, planQuery.isFetching])
  const otherIntent = useOtherImagePlanDraft(image.caseId, image.id, "distance")
  const issue = calibrationGeometryIssue(image)
  const locked = blocksPlanEditing(planReceipt)
  const target = editor && editor.kind !== "distance-create" && plan ? distanceLine(plan, editor.id) : null
  const targetEditable = !editor || editor.kind === "distance-create" || Boolean(target && !target.locked)
  const canAdjustAny = image.status === "READY" && ready && !caseLocked && !calibrationEditing && !issue && !deleting && !recoveringSaved
    && !locked && !otherIntent && !planQuery.isError && hasConfirmedImageScale(plan, image.id)
    && Boolean(plan && hasUniquePlanObjectIds(plan.document))
  const needsRebase = Boolean(editor && plan && editor.baseRevision !== plan.revision)
  const canEdit = canAdjustAny && !needsRebase && targetEditable
  const canAdjust = canEdit && Boolean(editor && editor.kind !== "distance-delete")
  const placementAllowed = useRef(canAdjustAny)
  placementAllowed.current = canAdjustAny
  // Viewing a saved selection does not require permission to write or an idle read.
  const canSelect = image.status === "READY" && ready && !calibrationEditing && !deleting && !locked
    && Boolean(plan && hasUniquePlanObjectIds(plan.document))
  const hasChanges = Boolean(editor && distanceEditorHasChanges(editor, plan))
  const canSave = canEdit && hasChanges && Boolean(editor && distanceCommandFromEditor(editor))
  const canCreate = canEdit && !hasChanges && Boolean(plan && plan.document.objects.length < 500)
  const canRetryRead = image.status === "READY" && !deleting && !locked && !otherIntent && !planQuery.isFetching
  const selectedId = editor?.id ?? (plan && selection?.imageId === image.id && distanceLine(plan, selection.id) ? selection.id : null)

  const currentEditor = () => client.getQueryData<DistanceEditor | null>(draftKey) ?? null
  const currentPlan = () => workspacePlan(client, image.caseId, image.id)
  function editableNow(): ImagePlan | null {
    const current = currentPlan()
    return mounted.current && currentContext.current === context && canAdjustAny && current && hasConfirmedImageScale(current, image.id)
      && hasUniquePlanObjectIds(current.document) && !isPlanImageDeleted(client, identity)
      && !isImageDeletionBlocking(client, image.caseId, image.id) && !isPlanEditingLocked(client, image.caseId, image.id)
      && !hasOtherImagePlanDraft(client, image.caseId, image.id, "distance") ? current : null
  }
  function select(id: string | null): boolean {
    const current = currentPlan(), active = currentEditor()
    if (!mounted.current || currentContext.current !== context || !canSelect || !current || !hasUniquePlanObjectIds(current.document)
      || isPlanImageDeleted(client, identity) || isImageDeletionBlocking(client, image.caseId, image.id)
      || isPlanEditingLocked(client, image.caseId, image.id)
      || (active && active.id !== id && distanceEditorHasChanges(active, current)) || (id && !distanceLine(current, id))) return false
    if (active && active.id !== id) client.setQueryData(draftKey, null)
    setSelection(id ? { imageId: image.id, id } : null)
    return true
  }
  function adjustablePlan(): ImagePlan | null {
    const current = editableNow(), active = currentEditor()
    if (!current || !active || active.kind === "distance-delete" || active.baseRevision !== current.revision) return null
    const line = active.kind === "distance-update" ? distanceLine(current, active.id) : null
    return active.kind === "distance-create" || line && !line.locked ? current : null
  }
  function placementFor(objects: ImagePlan["document"]["objects"]): DistancePlacementResult {
    const view = readPlacementView?.()
    if (!view || view.image.widthPx !== image.widthPx || view.image.heightPx !== image.heightPx) return { status: "unavailable" }
    return placeDistanceInView(view, lastDistanceInProject(objects))
  }
  /** A new line only needs the scene: its identity is local and no earlier save has to finish. */
  function beginCreate(label: string | null | ((index: number) => string), afterCalibrationRevision?: number): DistanceCreationResult {
    const current = editableNow(), active = currentEditor()
    if (!current || active && distanceEditorHasChanges(active, current) || current.document.objects.length >= 500
      || afterCalibrationRevision !== undefined && current.revision !== afterCalibrationRevision) return { status: "blocked" }
    const objects = current.document.objects, placement = placementFor(objects)
    if (placement.status !== "ready") return placement
    const candidate = typeof label === "function" ? nextDistanceLabel(objects, label) : label
    const name = PlanLineInputSchema.shape.label.safeParse(candidate)
    if (typeof label === "function" && candidate === null || !name.success
      || !closeOtherCleanMeasurementEditor(client, image.caseId, image.id, "distance")) return { status: "blocked" }
    const id = crypto.randomUUID(), referenceId = active?.id ?? selectedId ?? objects.filter(object => object.type === "LINE").at(-1)?.id
    client.setQueryData<DistanceEditor>(draftKey, (): DistanceEditor => ({ kind: "distance-create", id, baseRevision: current.revision,
      label: name.data ?? null, geometry: placement.geometry, referenceId, sessionId: crypto.randomUUID(), localSequence: 0 }))
    setSelection({ imageId: image.id, id })
    return { status: "created" }
  }
  function beginExisting(id: string, kind: "distance-update" | "distance-delete", expectedRevision?: number): boolean {
    const current = editableNow(), active = currentEditor()
    if (!current || expectedRevision !== undefined && current.revision !== expectedRevision
      || active && !(kind === "distance-delete" && active.kind === "distance-update" && active.id === id)) return false
    const line = distanceLine(current, id)
    if (!line || line.locked || !closeOtherCleanMeasurementEditor(client, image.caseId, image.id, "distance")) return false
    client.setQueryData<DistanceEditor>(draftKey, (): DistanceEditor => kind === "distance-delete" ? { kind, id: line.id, baseRevision: current.revision }
      : { kind, id: line.id, baseRevision: current.revision, geometry: { start: { ...line.start }, end: { ...line.end } },
        sessionId: crypto.randomUUID(), localSequence: 0 })
    setSelection({ imageId: image.id, id: line.id })
    return true
  }
  function changeGeometry(geometry: DistanceGeometry, expectedId?: string): boolean {
    const plan = adjustablePlan()
    if (!plan) return false
    const current = currentEditor(), start = PlanPointSchema.safeParse(geometry.start), end = PlanPointSchema.safeParse(geometry.end)
    if (!current || (expectedId !== undefined && expectedId !== current.id)
      || current.kind === "distance-delete" || !start.success || !end.success) return false
    if (current.kind === "distance-update") {
      const line = distanceLine(plan, current.id)
      if (!line || line.locked) return false
    }
    const next = { start: start.data, end: end.data }
    if (current.geometry && sameDistanceGeometry(current.geometry, next)) return false
    client.setQueryData<DistanceEditor>(draftKey, (): DistanceEditor => current.kind === "distance-create"
      ? { ...current, geometry: next, localSequence: (current.localSequence ?? 0) + 1 }
      : { ...current, geometry: next, localSequence: (current.localSequence ?? 0) + 1 })
    return true
  }
  function placeLine(expectedId: string): DistanceRepositionResult {
    if (!placementAllowed.current) return { status: "blocked" }
    const plan = adjustablePlan(), active = currentEditor()
    if (!plan || !active || active.id !== expectedId || active.kind === "distance-delete") return { status: "blocked" }
    // Local adaptation for an explicit reset/unfinished draft: use the creation
    // policy, excluding the target itself. Repeating it must not rotate the same
    // line another 95 degrees. No new identity, project reorder or camera fit.
    const placement = placementFor(plan.document.objects.filter(object => object.id.toLowerCase() !== active.id.toLowerCase()))
    if (placement.status !== "ready") return placement
    if (active.geometry && sameDistanceGeometry(active.geometry, placement.geometry)) return { status: "unchanged" }
    return { status: changeGeometry(placement.geometry, expectedId) ? "placed" : "blocked" }
  }
  function changeQuadrant(firstId: string, secondId: string, selected: DistanceQuadrant): boolean {
    const plan = adjustablePlan(), current = currentEditor()
    if (!plan || !current || current.kind === "distance-delete" || !current.geometry || ![1, 2, 3, 4].includes(selected)) return false
    const ownId = current.id.toLowerCase(), first = firstId.toLowerCase(), second = secondId.toLowerCase()
    if (first === second || ownId !== first && ownId !== second) return false
    const other = distanceLine(plan, ownId === first ? second : first)
    const own = current.kind === "distance-update" ? distanceLine(plan, current.id) : null
    if (!other || other.locked || current.kind === "distance-update" && (!own || own.locked)) return false
    const currentQuad = selectedQuad(current, other.id) ?? (own && selectedQuad(own, other.id)) ?? selectedQuad(other, ownId) ?? 1
    if (currentQuad === selected) return false
    client.setQueryData<DistanceEditor>(draftKey, { ...current,
      selectedQuads: putSelectedQuad(current.selectedQuads, other.id, selected), localSequence: (current.localSequence ?? 0) + 1 })
    return true
  }
  function command(): SaveDistanceInput | null {
    const current = editableNow(), active = currentEditor()
    if (current && active && active.kind !== "distance-create") {
      const line = distanceLine(current, active.id)
      if (!line || line.locked) return null
    }
    return current && active && active.baseRevision === current.revision && distanceEditorHasChanges(active, current) ? distanceCommandFromEditor(active) : null
  }
  function nudge(target: DistanceAdjustmentTarget, event: DistanceArrow, mirrored: boolean, expectedId: string, projectEndpoint?: DistanceEndpointProjector): boolean {
    const active = currentEditor()
    if (!active || active.id !== expectedId || active.kind === "distance-delete" || !active.geometry || !image.widthPx || !image.heightPx) return false
    const dimensions = { widthPx: image.widthPx, heightPx: image.heightPx }
    const next = distanceMarkerFromKeyboard({ kind: "line", start: imagePointToPixels(active.geometry.start, dimensions), end: imagePointToPixels(active.geometry.end, dimensions) }, target, event, dimensions, mirrored, projectEndpoint)
    return Boolean(next && changeGeometry({ start: imagePointToNormalized(next.start, dimensions), end: imagePointToNormalized(next.end, dimensions) }, expectedId))
  }
  function discard(): boolean {
    if (!mounted.current || currentContext.current !== context || deleting || isPlanEditingLocked(client, image.caseId, image.id)
      || isImageDeletionBlocking(client, image.caseId, image.id)) return false
    const active = currentEditor()
    if (!active) return true
    const current = currentPlan(), reload = client.getQueryState(planKey)?.status === "error"
    client.setQueryData(draftKey, null)
    const reference = current && active.kind === "distance-create" && active.referenceId && distanceLine(current, active.referenceId)
    setSelection(reference ? { imageId: image.id, id: reference.id } : null)
    if (reload) {
      setRecoveringSaved(true)
      // Discard may already have started the refresh. Join it without cancelling
      // or issuing a second GET, and keep the recovery panel until it settles.
      void (client.getQueryState(planKey)?.fetchStatus === "fetching"
        ? client.refetchQueries({ queryKey: planKey, exact: true }, { cancelRefetch: false })
        : client.resetQueries({ queryKey: planKey, exact: true }))
    }
    return true
  }
  /** Conclude the open edit in the workspace. The editor stays on the same line, ready for the next adjustment. */
  function conclude(): ImagePlanSaveState | null {
    const input = command(), active = currentEditor()
    if (!input || !active) return null
    const lines = () => currentPlan()?.document.objects.filter(object => object.type === "LINE").filter(line => line.visible !== false) ?? []
    const index = lines().findIndex(line => line.id.toLowerCase() === input.id.toLowerCase())
    const result = concludePlanEdit(client, identity, matrix, input)
    if (result.phase !== "saved") return result
    if (active.kind === "distance-delete" || !active.geometry) {
      client.setQueryData(draftKey, null)
      const remaining = lines(), selected = remaining[Math.max(0, Math.min(index, remaining.length - 1))]
      setSelection(selected ? { imageId: image.id, id: selected.id } : null)
    } else {
      const { id, baseRevision, geometry, sessionId, localSequence } = active
      client.setQueryData<DistanceEditor>(draftKey, (): DistanceEditor =>
        ({ kind: "distance-update", id, baseRevision, geometry, sessionId, localSequence }))
    }
    return result
  }
  function refreshRead() {
    if (!mounted.current || currentContext.current !== context || !canRetryRead || isPlanEditingLocked(client, image.caseId, image.id)
      || isImageDeletionBlocking(client, image.caseId, image.id)) return
    return planQuery.refetch()
  }
  return { identity: context, planQuery, plan, editor, selectedId, hasChanges, needsRebase, canEdit, canAdjust, canSelect, canCreate, canSave, canRetryRead,
    locked, deleting, loadingSaved, recoveringSaved, otherIntent, issue,
    select, beginCreate, beginUpdate: (id: string) => beginExisting(id, "distance-update"),
    beginDelete: (id: string, expectedRevision?: number) => beginExisting(id, "distance-delete", expectedRevision),
    changeGeometry, changeQuadrant, nudge, placeLine, command, conclude, discard, refreshRead }
}

export { useImageDistance }
export type ImageDistanceState = ReturnType<typeof useImageDistance>
