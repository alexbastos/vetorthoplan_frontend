"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"

import { calibrationFromEditor, calibrationGeometryIssue, changeEditorMarkerKind, convertReferenceUnit, defaultReferenceMarker, editorFromPlan,
  editorHasChanges, geometryToMarker, markerToGeometry, type CalibrationEditor } from "../lib/calibration-editor"
import { IDLE_CALIBRATION_SAVE, type CalibrationSaveState } from "../lib/calibration-save-state"
import { calibrationProductState } from "../lib/calibration-product-state"
import { IDLE_DELETION, isImageDeletionLocked, type ImageDeletionState } from "../lib/image-deletion"
import { imagePlanQueryOptions } from "../lib/image-plan-query-options"
import { hasOtherImagePlanDraft } from "../lib/image-plan-draft"
import type { DistanceGeometry } from "../lib/distance-editor"
import { recalibrationChanges } from "../lib/local-calibration"
import { blocksPlanEditing, isPlanEditingLocked, workspacePlan } from "../lib/workspace-plan-draft"
import { workspacePlanSaving } from "../lib/workspace-plan-saving"
import type { CalibrationInput } from "../schemas/image-plan.schema"
import type { CaseImage } from "../types/case-image"
import type { CalibrationMarker } from "../types/case-workspace"
import { casesQueryKeys as keys } from "./cases-query-keys"
import { useCalibrationDraft } from "./use-calibration-draft"
import { useOtherImagePlanDraft } from "./use-image-plan-drafts"
import { useWorkspacePlan } from "./use-workspace-draft"

function useImageCalibration(image: CaseImage, ready: boolean, caseLocked: boolean) {
  const client = useQueryClient()
  const draftKey = keys.imageCalibrationDraft(image.caseId, image.id)
  const draft = useCalibrationDraft(image.caseId, image.id)
  const identity = { caseId: image.caseId, imageId: image.id }
  const planReceipt = useQuery<CalibrationSaveState>({ queryKey: keys.imagePlanSave(image.caseId, image.id), queryFn: async () => IDLE_CALIBRATION_SAVE,
    enabled: false, initialData: IDLE_CALIBRATION_SAVE, gcTime: Infinity }).data
  const deletion = useQuery<ImageDeletionState>({ queryKey: keys.imageDeletion(image.caseId, image.id), queryFn: async () => IDLE_DELETION,
    enabled: false, initialData: IDLE_DELETION, gcTime: Infinity }).data
  const locked = blocksPlanEditing(planReceipt)
  const deleting = caseLocked || ["deleting", "checking", "uncertain", "deleted"].includes(deletion.phase)
  const planQuery = useQuery(imagePlanQueryOptions(client, identity, { enabled: image.status === "READY" && !deleting }))
  const plan = useWorkspacePlan(image.caseId, image.id)
  const editor = draft ?? (plan ? editorFromPlan(plan) : null)
  const dimensions = image.widthPx && image.heightPx ? { widthPx: image.widthPx, heightPx: image.heightPx } : null
  const issue = calibrationGeometryIssue(image)
  const otherIntent = useOtherImagePlanDraft(image.caseId, image.id, "calibration")
  const interactionAvailable = image.status === "READY" && ready && !issue && !deleting && !locked && !otherIntent && !planQuery.isFetching
  const canEdit = interactionAvailable && Boolean(plan) && !planQuery.isError
  const canRetryRead = interactionAvailable && planQuery.isError
  const hasChanges = Boolean(editor && (plan ? editorHasChanges(editor, plan) : draft))
  const input = editor && calibrationFromEditor(editor)
  const needsRebase = Boolean(editor && plan && editor.baseRevision !== plan.revision)
  const canSave = canEdit && hasChanges && Boolean(input) && !needsRebase
  const product = calibrationProductState({ plan, imageId: image.id, receipt: IDLE_CALIBRATION_SAVE, dirty: hasChanges, needsRebase,
    pending: planQuery.isPending, readError: planQuery.isError, available: image.status === "READY" && ready && !issue && !deleting })

  function update(change: (current: CalibrationEditor) => CalibrationEditor) {
    if (canEdit && editor && !isImageDeletionLocked(client, image.caseId, image.id)
      && !hasOtherImagePlanDraft(client, image.caseId, image.id, "calibration")) {
      client.setQueryData<CalibrationEditor | null>(draftKey, current => change(current ?? editor))
    }
  }
  function changeMarker(marker: CalibrationMarker) {
    if (dimensions) update(current => ({ ...current, kind: marker.kind, geometry: markerToGeometry(marker, dimensions, current.geometry), linePlacementRequired: false }))
  }
  function discard() {
    if (locked || isPlanEditingLocked(client, image.caseId, image.id)) return false
    client.setQueryData(draftKey, null)
    return true
  }
  /** Apply the scale in the workspace. It is saved with every other pending change. */
  function conclude(): CalibrationInput | null {
    const current = workspacePlan(client, image.caseId, image.id)
    if (!canSave || !editor || !input || !dimensions || current?.revision !== editor.baseRevision
      || isPlanEditingLocked(client, image.caseId, image.id)) return null
    const matrix = JSON.stringify([image.widthPx, image.heightPx, image.kind, image.pixelSpacingMm, image.imagerPixelSpacingMm])
    const result = workspacePlanSaving(client, identity, matrix).stage(recalibrationChanges(current.document, input, dimensions))
    if (result !== "staged" && result !== "unchanged") return null
    client.setQueryData(draftKey, null)
    return input
  }
  const marker = dimensions && editor ? geometryToMarker(editor.geometry, dimensions) : null

  return { planQuery, plan, editor, issue, canEdit, canRetryRead, canSave, hasChanges, locked, deleting, needsRebase, marker, conclude, discard, otherIntent,
    ...product,
    changeMarker, changeKind: (kind: CalibrationMarker["kind"]) => { if (dimensions) update(current => changeEditorMarkerKind(current, kind, dimensions)) },
    changeReference: (reference: string) => update(current => ({ ...current, reference })),
    changeUnit: (unit: CalibrationEditor["unit"]) => update(current => ({ ...current, unit, reference: convertReferenceUnit(current.reference, current.unit, unit) })),
    placeMarker: () => { if (dimensions) update(current => ({ ...current,
      geometry: markerToGeometry(defaultReferenceMarker(current.kind, dimensions), dimensions, current.geometry) })) },
    /** Every calibration measures a new line. A saved one only lends its known size; otherwise the usual 2.5 cm marker. */
    startLine: (line: DistanceGeometry | null) => { if (dimensions) update(current => ({ ...current, kind: "line", linePlacementRequired: false,
      ...(current.reference.trim() ? {} : { reference: "25", unit: "mm" as const }),
      geometry: line ? { kind: "REFERENCE_LINE", start: line.start, end: line.end }
        : markerToGeometry(defaultReferenceMarker("line", dimensions), dimensions) })) },
    refresh: () => { if (!locked && !deleting) void planQuery.refetch() },
  }
}

export { useImageCalibration }
export type ImageCalibrationState = ReturnType<typeof useImageCalibration>
