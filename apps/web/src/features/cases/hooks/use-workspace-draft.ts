"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useMemo, useSyncExternalStore } from "react"

// Controlled inputs need a synchronous cache snapshot between successive events.
// Drafts and display settings survive unmounts in this organization's QueryClient, never in storage.
type WorkspaceValueKind = "image-calibration-draft" | "image-quality-draft" | "image-distance-draft" | "image-angle-draft" | "image-angle-selection" | "image-circle-draft" | "image-circle-selection" | "image-landmarks-draft" | "image-tplo-draft" | "image-tplo-editor-ui" | "image-display-settings"

function useWorkspaceCacheValue<T>(kind: WorkspaceValueKind, caseId: string, imageId: string) {
  const key = useMemo(() => ["cases", kind, caseId, imageId] as const, [kind, caseId, imageId])
  useQuery<T | null>({ queryKey: key, queryFn: async () => null, enabled: false, initialData: null, gcTime: Infinity })
  return useWorkspaceSnapshot<T>(kind, caseId, imageId)
}

/** Observe live query data synchronously without changing its fetch function or query options. */
function useWorkspaceSnapshot<T>(kind: WorkspaceValueKind | "image-plan" | "image-plan-save", caseId: string, imageId: string) {
  const client = useQueryClient()
  const key = useMemo(() => ["cases", kind, caseId, imageId] as const, [kind, caseId, imageId])
  const subscribe = useCallback((notify: () => void) => client.getQueryCache().subscribe(event => {
    if (key.every((part, index) => event.query.queryKey[index] === part)) notify()
  }), [client, key])
  const snapshot = useCallback(() => client.getQueryData<T | null>(key) ?? null, [client, key])
  return useSyncExternalStore(subscribe, snapshot, () => null)
}

export { useWorkspaceCacheValue, useWorkspaceCacheValue as useWorkspaceDraft, useWorkspaceSnapshot }
