import type { QueryClient } from "@tanstack/react-query"

import { circleEditorHasChanges, type CircleEditor } from "./circle-editor"
import { workspacePlan } from "./workspace-plan-draft"

function hasCircleDraft(client: QueryClient, caseId: string, imageId?: string): boolean {
  return client.getQueryCache().findAll({ queryKey: ["cases", "image-circle-draft", caseId] }).some(query => {
    if (imageId && query.queryKey[3] !== imageId) return false
    const editor = query.state.data as CircleEditor | null | undefined
    return Boolean(editor && circleEditorHasChanges(editor, workspacePlan(client, caseId, String(query.queryKey[3]))))
  })
}

export { hasCircleDraft }
