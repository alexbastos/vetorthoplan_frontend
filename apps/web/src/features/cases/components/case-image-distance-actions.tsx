"use client"

import { useTranslations } from "next-intl"

import { ViewerEditActions } from "./viewer-edit-actions"

function CaseImageDistanceActions({ intent, dirty, cancelDisabled, needsRebase, canSave, readError, canRetryRead, onCancel, onSave, onRetryRead }: {
  intent: "create" | "update"; dirty: boolean; cancelDisabled: boolean; needsRebase: boolean
  canSave: boolean; readError: boolean; canRetryRead: boolean
  onCancel: () => void; onSave: () => void; onRetryRead: () => void
}) {
  const t = useTranslations("cases.workspace.distance")
  const conflict = needsRebase
  const canSubmit = readError ? canRetryRead : canSave && !conflict
  const action = readError ? "readAgain" : intent === "create" ? "save" : "update"
  const actionDescription = intent === "create" ? "save" : "update"
  const canDiscard = dirty || conflict

  return <ViewerEditActions label={t("editActions")} pending={false} data-distance-actions
    cancel={canDiscard ? { disabled: cancelDisabled, label: t(conflict ? "loadSaved" : "cancelEditing"),
      description: t(conflict ? "controlTips.loadSaved" : "controlTips.cancel"), onClick: onCancel } : null}
    confirm={{ disabled: !canSubmit && !readError, ariaDisabled: !canSubmit,
      description: readError ? t("readErrorDescription") : t(`controlTips.${actionDescription}`), label: t(action),
      icon: readError ? "refresh" : "check", tone: readError ? "cancel" : "save",
      onClick: () => {
        if (!canSubmit) return
        if (readError) onRetryRead()
        else onSave()
      } }}>
    {conflict ? <p className="sr-only" role="status">{t("planChanged")}</p> : null}
  </ViewerEditActions>
}

export { CaseImageDistanceActions }
