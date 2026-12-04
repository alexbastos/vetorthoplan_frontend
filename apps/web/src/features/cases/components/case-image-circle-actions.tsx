"use client"

import { useTranslations } from "next-intl"

import { ViewerEditActions } from "./viewer-edit-actions"

function CaseImageCircleActions({ creating, needsRebase, canSave, canCancel, readError, canRetryRead, onSave, onCancel, onRetryRead }: {
  creating: boolean; needsRebase: boolean
  canSave: boolean; canCancel: boolean; readError: boolean; canRetryRead: boolean
  onSave: () => void; onCancel: () => void; onRetryRead: () => void
}) {
  const t = useTranslations("cases.workspace.circle")
  const conflict = needsRebase
  const canSubmit = !conflict && (readError ? canRetryRead : canSave)
  const action = readError ? "readAgain" : creating ? "save" : "update"
  const description = readError ? "readErrorDescription" : creating ? "controlTips.save" : "controlTips.update"

  return <ViewerEditActions label={t("editActions")} pending={false} data-circle-actions
    cancel={{ disabled: !canCancel, label: t(conflict ? "loadSaved" : "cancelEditing"),
      description: t(conflict ? "controlTips.loadSaved" : "controlTips.cancel"), onClick: onCancel }}
    confirm={{ disabled: !canSubmit, label: t(action), description: t(description), icon: readError ? "refresh" : "check",
      onClick: () => {
        if (!canSubmit) return
        if (readError) onRetryRead()
        else onSave()
      } }}>
    {conflict ? <p className="sr-only" role="status">{t("recovery.conflict")}</p> : null}
  </ViewerEditActions>
}

export { CaseImageCircleActions }
