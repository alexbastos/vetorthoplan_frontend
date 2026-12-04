"use client"

import { useTranslations } from "next-intl"

import { toast } from "@/lib/notifications"
import type { DistanceCreationResult } from "../lib/distance-creation-placement"
import type { ImageDistanceState } from "./use-image-distance"

/** Completes distance edits in the workspace. Saving them remotely belongs to the image, not to this tool. */
function useDistanceSaveActions(distance: ImageDistanceState, onSaved: (id: string, deleted: boolean) => void) {
  const t = useTranslations("cases.workspace.distance")

  function conclude() {
    const result = distance.conclude()
    if (result && result.phase !== "saved") toast.error(t("saveErrorTitle"), { description: t("saveErrorDescription") })
    return result
  }
  function save() {
    const input = distance.command(), result = conclude()
    if (!input || result?.phase !== "saved") return result
    onSaved(input.id, input.kind === "distance-delete")
    return result
  }
  function requestCreate(label: string | null | ((index: number) => string), expectedRevision?: number): DistanceCreationResult {
    const result = distance.beginCreate(label, expectedRevision)
    if (result.status === "created") conclude()
    return result
  }
  return { conclude, save, requestCreate }
}

export { useDistanceSaveActions }
