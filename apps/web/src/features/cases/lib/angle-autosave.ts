import { angleEditorGeometry, angleObject, type AngleEditor } from "./angle-editor"
import type { ImagePlan } from "../schemas/image-plan.schema"
import { planCommandMatches, type SaveAngleInput } from "../schemas/image-plan-command.schema"
import type { ImagePlanSaveState } from "./calibration-save-state"

function ownsAngleAutosave(editor: AngleEditor | null | undefined, command: SaveAngleInput | undefined): boolean {
  return Boolean(editor?.autosave && command && command.kind !== "angle-delete" && editor.kind === command.kind
    && editor.id.toLowerCase() === command.id.toLowerCase() && editor.baseRevision === command.baseRevision)
}

/** Advance only our own acknowledged revision; retain the newest local geometry and session. */
function acknowledgeAngleAutosave(editor: AngleEditor, command: SaveAngleInput, plan?: ImagePlan): AngleEditor {
  const geometry = angleEditorGeometry(editor)
  if (!ownsAngleAutosave(editor, command) || !geometry) return editor
  const angle = plan && angleObject(plan, editor.id)
  if (!plan || plan.revision !== command.baseRevision + 1 || !angle || angle.locked || !planCommandMatches(plan, command)) {
    return { ...editor, autosave: { ...editor.autosave!, paused: true } }
  }
  return { kind: "angle-update", id: angle.id, baseRevision: plan.revision, geometry, autosave: editor.autosave,
    sessionId: editor.sessionId, localSequence: editor.localSequence }
}

function canContinueAngleAutosave(editor: AngleEditor | null | undefined, command: SaveAngleInput | undefined,
  plan: ImagePlan | undefined, receipt: ImagePlanSaveState): boolean {
  if (!editor?.autosave || editor.autosave.paused || !command || !plan || !["idle", "saved", "saving"].includes(receipt.phase)) return false
  if (ownsAngleAutosave(editor, command)) return plan.revision === command.baseRevision
    || plan.revision === command.baseRevision + 1 && planCommandMatches(plan, command)
  return editor.kind === "angle-update" && command.kind !== "angle-delete" && editor.id.toLowerCase() === command.id.toLowerCase()
    && editor.baseRevision === command.baseRevision + 1 && plan.revision === editor.baseRevision && planCommandMatches(plan, command)
}

export { ownsAngleAutosave, acknowledgeAngleAutosave, canContinueAngleAutosave }
