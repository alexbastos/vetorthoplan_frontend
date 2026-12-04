import type { QueryClient } from "@tanstack/react-query"

import { landmarksEditorHasChanges, type LandmarksEditor } from "./landmarks-editor"
import { workspacePlan } from "./workspace-plan-draft"

function hasLandmarksDraft(client: QueryClient, caseId: string, imageId?: string): boolean {
  return client.getQueryCache().findAll({ queryKey: ["cases", "image-landmarks-draft", caseId] }).some(query => {
    if (imageId && query.queryKey[3] !== imageId) return false
    const editor = query.state.data as LandmarksEditor | null | undefined
    return Boolean(editor && landmarksEditorHasChanges(editor, workspacePlan(client, caseId, String(query.queryKey[3]))))
  })
}

export { hasLandmarksDraft }
