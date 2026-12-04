import type { QueryClient } from "@tanstack/react-query"

import { casesQueryKeys as keys } from "../hooks/cases-query-keys"
import type { ImagePlan } from "../schemas/image-plan.schema"
import { imagePlanSaveOwner, type ImagePlanSaveState } from "./calibration-save-state"

/** Concluded local changes of one image. Never written into the confirmed plan query. */
type WorkspacePlanDraft = {
  /** Plan shown and edited. Its revision identifies the base of the open editors, not the next write. */
  plan: ImagePlan
  confirmed: ImagePlan
  dirty: boolean
}

function workspacePlan(client: QueryClient, caseId: string, imageId: string): ImagePlan | undefined {
  return client.getQueryData<WorkspacePlanDraft>(keys.imageWorkspaceDraft(caseId, imageId))?.plan
    ?? client.getQueryData<ImagePlan>(keys.imagePlan(caseId, imageId))
}

function hasWorkspaceChanges(client: QueryClient, caseId: string, imageId?: string): boolean {
  return client.getQueryCache().findAll({ queryKey: ["cases", "image-workspace-draft", caseId] }).some(query =>
    (!imageId || query.queryKey[3] === imageId) && (query.state.data as WorkspacePlanDraft | undefined)?.dirty === true)
}

/** Saving measures or the view never interrupts local editing. Scale, reset and history writes replace its base. */
function isPlanEditingLocked(client: QueryClient, caseId: string, imageId: string): boolean {
  const receipt = client.getQueryData<ImagePlanSaveState>(keys.imagePlanSave(caseId, imageId))
  return blocksPlanEditing(receipt)
}

function blocksPlanEditing(receipt: ImagePlanSaveState | undefined): boolean {
  const owner = imagePlanSaveOwner(receipt)
  return ["checking", "saving", "uncertain"].includes(receipt?.phase ?? "idle") && owner !== "workspace" && owner !== "viewer"
}

export { blocksPlanEditing, hasWorkspaceChanges, isPlanEditingLocked, workspacePlan }
export type { WorkspacePlanDraft }
