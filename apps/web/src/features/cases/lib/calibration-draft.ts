import type { QueryClient } from "@tanstack/react-query"

import { editorHasChanges, type CalibrationEditor } from "./calibration-editor"
import { workspacePlan } from "./workspace-plan-draft"

// This cache belongs to the organization's QueryClient and is memory-only.
// Leaving the calibration cancels it, so a draft never outlives its workspace.
function hasCalibrationDraft(client: QueryClient, caseId: string, imageId?: string): boolean {
  return client.getQueryCache().findAll({ queryKey: ["cases", "image-calibration-draft", caseId] }).some(query => {
    if (imageId && query.queryKey[3] !== imageId) return false
    const editor = query.state.data as CalibrationEditor | null | undefined
    if (!editor) return false
    const plan = workspacePlan(client, caseId, String(query.queryKey[3]))
    return !plan || editorHasChanges(editor, plan)
  })
}

export { hasCalibrationDraft }
