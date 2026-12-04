"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useTranslations } from "next-intl"
import { useEffect, useRef } from "react"

import { toast } from "@/lib/notifications"
import { isCircleCommand } from "../schemas/image-plan-command.schema"
import type { CircleDeleteCommand, ImageCircleState } from "./use-image-circle"

function useCircleSaveActions(circle: ImageCircleState, identity: { caseId: string; imageId: string }, onSaved: (id: string) => void) {
  const client = useQueryClient(), t = useTranslations("cases.workspace.circle")
  const mounted = useRef(false), pending = useRef(false)
  const generation = circle.contextGeneration
  const scope = useRef({ client, ...identity, generation })
  scope.current = { client, ...identity, generation }
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const current = () => mounted.current && scope.current.client === client && scope.current.generation === generation
    && scope.current.caseId === identity.caseId && scope.current.imageId === identity.imageId

  async function submit(expectedDeletion?: CircleDeleteCommand, automatic = false) {
    if (!current() || pending.current) return
    const deleting = Boolean(expectedDeletion || circle.editor?.kind === "circle-delete")
    pending.current = true
    try {
      const result = await circle.submit(expectedDeletion, automatic)
      if (!result || !current() || result.code === "CLINICAL_CONTEXT_CHANGED") return
      if (result.phase === "saved" && isCircleCommand(result.edit)) {
        if (automatic) return result
        onSaved(result.edit.id)
      } else if (result.code !== "OPERATION_BLOCKED") {
        const key = result.phase === "conflict" ? "recovery.conflict" : result.phase === "uncertain" ? "recovery.uncertain"
          : result.edit?.kind === "circle-delete" ? "deleteError" : "saveError"
        toast.error(t(`${key}Title`), { description: t(key === "saveError" || key === "deleteError" ? `${key}Description` : key) })
      }
      return result
    } catch {
      if (current()) toast.error(t(deleting ? "deleteErrorTitle" : "saveErrorTitle"), { description: t(deleting ? "deleteErrorDescription" : "saveErrorDescription") })
    } finally { pending.current = false }
  }

  return { conclude: () => { void submit(undefined, true) }, save: (expectedDeletion?: CircleDeleteCommand) => submit(expectedDeletion) }
}

export { useCircleSaveActions }
