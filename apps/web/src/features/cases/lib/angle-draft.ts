import type { QueryClient } from "@tanstack/react-query"

import { angleEditorHasChanges, type AngleEditor } from "./angle-editor"
import { workspacePlan } from "./workspace-plan-draft"

function hasAngleDraft(client: QueryClient, caseId: string, imageId?: string): boolean {
  return client.getQueryCache().findAll({ queryKey: ["cases", "image-angle-draft", caseId] }).some(query => {
    if (imageId && query.queryKey[3] !== imageId) return false
    const editor = query.state.data as AngleEditor | null | undefined
    return Boolean(editor && angleEditorHasChanges(editor, workspacePlan(client, caseId, String(query.queryKey[3]))))
  })
}

export { hasAngleDraft }
