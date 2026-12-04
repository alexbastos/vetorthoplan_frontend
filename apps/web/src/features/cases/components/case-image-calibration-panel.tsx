"use client"

import { Crosshair, RefreshCw } from "lucide-react"
import { useTranslations } from "next-intl"

import { Button } from "@/components/ui/button"
import type { ImageCalibrationState } from "../hooks/use-image-calibration"
import type { ImageDisplayState } from "../hooks/use-image-display-settings"
import { referenceInMillimetres } from "../lib/calibration-editor"
import { ImagePlanError } from "../services/image-plan-api"
import { CalibrationReferenceSize } from "./calibration-reference-size"
import { CasePanelHelp } from "./case-panel-help"
import { CasePanelChoice } from "./case-panel-choice"
import { ImageMirrorControl } from "./image-display-controls"

function CaseImageCalibrationPanel({ calibration: c, display, interactionBlocked = false, onSave, onPlace, onCancel }: {
  calibration: ImageCalibrationState; display: ImageDisplayState; interactionBlocked?: boolean; onSave: () => void; onPlace: () => void; onCancel?: () => void
}) {
  const t = useTranslations("cases.workspace.calibration")
  const tImage = useTranslations("cases.workspace.image")
  const { editor } = c
  const saveLabel = t(c.plan?.document.calibration ? "update" : "remote.save")
  const code = c.planQuery.error instanceof ImagePlanError ? c.planQuery.error.code : undefined
  const errorKey = code === "IMAGE_NOT_READY" || code === "IMAGE_NOT_FOUND" ? "notReady" : "remote.readError"

  if (c.issue) return <p className="text-[12px] leading-5 text-description" role="status">{t(c.issue === "anisotropy" ? "remote.anisotropy" : "remote.dimensions")}</p>
  if (!c.plan && !editor && c.planQuery.isPending) return <p aria-busy="true" className="text-[12px] text-description" role="status">{t("remote.loading")}</p>

  return <div className="flex min-w-0 flex-1 flex-col gap-4">
    {c.state === "loading" ? <p aria-busy="true" className="text-[12px] text-description" role="status">{t("remote.loading")}</p> : null}
    {code || c.planQuery.isError ? <div className="space-y-2" role="alert">
      <p className="text-[12px] leading-5 text-destructive">{t(errorKey)}</p>
      {c.planQuery.isError ? <Button disabled={c.locked || c.deleting || c.planQuery.isFetching} onClick={c.refresh} size="sm" variant="secondary"><RefreshCw aria-hidden="true" />{t("remote.retry")}</Button> : null}
    </div> : null}
    {editor ? <>
      <section aria-label={tImage("orientation")} className="space-y-1">
        <h3 className="font-data text-[11px] font-medium">{tImage("orientation")}</h3>
        <ImageMirrorControl display={display} disabled={c.locked || c.deleting || interactionBlocked} />
      </section>
      <fieldset className="min-w-0" disabled={!c.canEdit || interactionBlocked}>
        <legend className="flex w-full items-center justify-between gap-2 font-data text-[11px] font-medium text-foreground">
          <span>{t("markerTitle")}</span>
          <CasePanelHelp label={t("remote.help")}>
            <p>{t(editor.kind === "line" ? "lineHint" : "circleHint")}</p>
            <p>{t("remote.keyboard")}</p>
          </CasePanelHelp>
        </legend>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <CasePanelChoice layout="row" className="justify-center" active={editor.kind === "line"} label={t("line")} onClick={() => c.changeKind("line")} />
          <CasePanelChoice layout="row" className="justify-center" active={editor.kind === "circle"} label={t("circle")} onClick={() => c.changeKind("circle")} />
        </div>
        {editor.linePlacementRequired ? <p className="mt-3 text-[12px] leading-5 text-description" role="status">{t("remote.linePlacementRequired")}</p> : null}
        <CalibrationReferenceSize disabled={!c.canEdit} editor={editor} onReferenceChange={c.changeReference} onUnitChange={c.changeUnit} />
        {!c.marker ? <Button className="mt-3 w-full" onClick={onPlace} size="sm" type="button" variant="secondary"><Crosshair aria-hidden="true" />{t("remote.place")}</Button> : null}
      </fieldset>
      {!c.canEdit && !c.locked && !c.deleting && !c.planQuery.isError && c.state !== "loading" ? <p className="text-[12px] leading-5 text-description" role="status">{t(c.otherIntent ? "remote.otherEdit" : "notReady")}</p> : null}
      {c.hasChanges && editor.geometry && referenceInMillimetres(editor.reference, editor.unit) !== null && !c.canSave && !c.needsRebase && !c.locked && c.canEdit ? <p className="text-[11px] leading-4 text-destructive" role="alert">{t("invalidScale")}</p> : null}
      {c.needsRebase ? <p className="text-[12px] leading-5 text-destructive" role="alert">{t("remote.conflict")}</p> : null}
      <div className="pt-2">
        <div className={`grid gap-2 ${onCancel ? "grid-cols-2" : "grid-cols-1"}`}>
          {onCancel ? <Button className="min-w-0 w-full px-2" disabled={c.locked || c.deleting} onClick={onCancel} size="sm" type="button" variant="ghost">{t("cancelEditing")}</Button> : null}
          <Button aria-label={saveLabel} className="min-w-0 w-full px-2" disabled={!c.canSave || interactionBlocked} onClick={onSave} size="sm" title={saveLabel} type="button">{t(c.plan?.document.calibration ? "actions.update" : "actions.save")}</Button>
        </div>
      </div>
    </> : null}
  </div>
}

export { CaseImageCalibrationPanel }
