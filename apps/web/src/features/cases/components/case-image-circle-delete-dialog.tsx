"use client"

import { useTranslations } from "next-intl"

import type { CircleDeletionState } from "../hooks/use-circle-deletion"
import { ViewerMeasurementDeleteDialog } from "./viewer-measurement-delete-dialog"

function CaseImageCircleDeleteDialog({ deletion }: { deletion: CircleDeletionState }) {
  const t = useTranslations("cases.workspace.circle")
  const { request, conflict, staleEditor, readError, dirty, canConfirm, canCancel } = deletion
  if (!request) return null
  const action = readError ? "readAgain" : conflict ? "loadSaved" : "deleteAction"
  const status = staleEditor ? "deleteStaleDescription" : readError ? "readErrorDescription"
    : conflict ? "recovery.conflict" : null

  return <ViewerMeasurementDeleteDialog kind="circle" title={t("deleteTitle")} description={t("deleteDescription", { name: request.name })}
    warning={dirty ? t("deleteUnsavedDescription") : undefined} status={status ? t(status) : undefined}
    pending={false} canCancel={canCancel} canConfirm={canConfirm} confirmLabel={t(action)}
    neutralConfirm={conflict || readError} onCancel={deletion.cancel} onConfirm={() => void deletion.confirm()} />
}

export { CaseImageCircleDeleteDialog }
