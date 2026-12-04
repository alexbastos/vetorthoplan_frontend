import type { QueryClient } from "@tanstack/react-query"

import type { PlanIdentity } from "./calibration-save-state"
import { hasWorkspaceChanges } from "./workspace-plan-draft"
import type { WorkspacePlanSaving } from "./workspace-plan-saving"
import type { WorkspaceViewerState } from "./workspace-viewer-state"

type ReloadOwners = {
  saving: Pick<WorkspacePlanSaving, "flushBeforeLeavingImage" | "discard">
  visual: Pick<WorkspaceViewerState, "finishInteraction" | "discard">
  /** Read the saved plan again. False when it could not be read. */
  read: () => Promise<boolean>
}

/** As in the reference, reloading shows what is saved and deletes nothing.
 * The reference drops what it had not sent yet; here those changes are saved first or keep the board as it is. */
async function reloadWorkspace(client: QueryClient, { caseId, imageId }: PlanIdentity, { saving, visual, read }: ReloadOwners): Promise<boolean> {
  visual.finishInteraction()
  // A refused view does not hold the reload back. Only unsaved measures do.
  await saving.flushBeforeLeavingImage()
  if (hasWorkspaceChanges(client, caseId, imageId) || !await read() || hasWorkspaceChanges(client, caseId, imageId)) return false
  saving.discard()
  visual.discard()
  return true
}

export { reloadWorkspace }
