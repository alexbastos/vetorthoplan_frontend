import type { QueryClient } from "@tanstack/react-query"

import { distanceEditorHasChanges, type DistanceEditor } from "./distance-editor"
import { workspacePlan } from "./workspace-plan-draft"

function hasDistanceDraft(client: QueryClient, caseId: string, imageId?: string): boolean {
  return client.getQueryCache().findAll({ queryKey: ["cases", "image-distance-draft", caseId] }).some(query => {
    if (imageId && query.queryKey[3] !== imageId) return false
    const editor = query.state.data as DistanceEditor | null | undefined
    return Boolean(editor && distanceEditorHasChanges(editor, workspacePlan(client, caseId, String(query.queryKey[3]))))
  })
}

export { hasDistanceDraft }
