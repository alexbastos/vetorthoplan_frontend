"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useRef } from "react"
import { useTranslations } from "next-intl"

import { toast } from "@/lib/notifications"
import type { ImageDistanceState } from "./use-image-distance"
import type { ImagePlanSaveState } from "../lib/calibration-save-state"
import { isDistanceCommand } from "../schemas/image-plan-command.schema"
import { distanceEditorHasChanges, type DistanceEditor } from "../lib/distance-editor"
import type { ImagePlan } from "../schemas/image-plan.schema"
import { casesQueryKeys as keys } from "./cases-query-keys"
import { useMeasurementAutosave } from "./use-measurement-autosave"

type DistanceAdjustmentSource = "pointer" | "keyboard"

function useDistanceSaveActions(distance: ImageDistanceState, onSaved: (id: string, deleted: boolean) => void) {
  const t = useTranslations("cases.workspace.distance"), client = useQueryClient(), scope = distance.identity
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const latest = useRef({ client, distance })
  latest.current = { client, distance }
  async function submit(checkOnly: boolean, automatic = false): Promise<ImagePlanSaveState | undefined> {
    try {
      const result = await distance.submit(checkOnly, automatic)
      if (!result || !mounted.current || latest.current.client !== client || latest.current.distance.identity !== scope || result.code === "CLINICAL_CONTEXT_CHANGED") return
      if (result.phase === "saved" && isDistanceCommand(result.edit)) {
        if (automatic) return result
        const remaining = client.getQueryData<DistanceEditor | null>(keys.imageDistanceDraft(scope.caseId, scope.imageId))
        if (remaining && distanceEditorHasChanges(remaining, client.getQueryData<ImagePlan>(keys.imagePlan(scope.caseId, scope.imageId)))) {
          toast.info(t("autosave.previousConfirmedTitle"), { description: t("autosave.previousConfirmed") })
          return result
        }
        onSaved(result.edit.id, result.edit.kind === "distance-delete")
        if (result.code === "DISTANCE_ALREADY_REMOVED") toast.info(t("alreadyRemovedTitle"), { description: t("alreadyRemovedDescription") })
        else toast.success(t(result.edit.kind === "distance-delete" ? "deletedTitle" : "savedTitle"), {
          description: t(result.edit.kind === "distance-delete" ? "deletedDescription" : "savedDescription"),
        })
      } else {
        const key = result.phase === "conflict" ? "conflict" : result.phase === "uncertain" ? "uncertain" : result.edit?.kind === "distance-delete" ? "deleteError"
          : result.code === "CLINICAL_VALIDATION_INVALID" || result.code === "PLAN_SAVE_NOT_ALLOWED" || result.code === "ACCESS_DENIED" ? "notAllowed" : "saveError"
        toast.error(t(`${key}Title`), { description: t(`${key}Description`) })
      }
      return result
    } catch {
      if (mounted.current && latest.current.distance.identity === scope) toast.error(t("saveErrorTitle"), { description: t("saveErrorDescription") })
    }
  }

  const autosave = useMeasurementAutosave("distance", distance, () => submit(false, true), distanceEditorHasChanges)
  return { ...autosave, save: () => submit(false), check: () => submit(true),
    queueAutosave: (_source: DistanceAdjustmentSource, onConfirmed?: (revision: number) => void) => autosave.queueAutosave(onConfirmed) }
}

export { useDistanceSaveActions }
