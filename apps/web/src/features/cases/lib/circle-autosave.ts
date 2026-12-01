import { circleEditorGeometry, circleObject, type CircleEditor } from "./circle-editor"
import type { ImagePlan } from "../schemas/image-plan.schema"
import { planCommandMatches, type SaveCircleInput } from "../schemas/image-plan-command.schema"
import type { ImagePlanSaveState } from "./calibration-save-state"

function ownsCircleAutosave(editor: CircleEditor | null | undefined, command: SaveCircleInput | undefined): boolean {
  return Boolean(editor?.autosave && command && command.kind !== "circle-delete" && editor.kind === command.kind
    && editor.id.toLowerCase() === command.id.toLowerCase() && editor.baseRevision === command.baseRevision)
}

/** Advance only our own acknowledged revision; retain the newest local geometry and session. */
function acknowledgeCircleAutosave(editor: CircleEditor, command: SaveCircleInput, plan?: ImagePlan): CircleEditor {
  const geometry = circleEditorGeometry(editor)
  if (!ownsCircleAutosave(editor, command) || !geometry) return editor
  const circle = plan && circleObject(plan, editor.id)
  if (!plan || plan.revision !== command.baseRevision + 1 || !circle || circle.locked || !planCommandMatches(plan, command)) {
    return { ...editor, autosave: { ...editor.autosave!, paused: true } }
  }
  return { kind: "circle-update", id: circle.id, baseRevision: plan.revision, geometry, autosave: editor.autosave,
    sessionId: editor.sessionId, localSequence: editor.localSequence }
}

function canContinueCircleAutosave(editor: CircleEditor | null | undefined, command: SaveCircleInput | undefined,
  plan: ImagePlan | undefined, receipt: ImagePlanSaveState): boolean {
  if (!editor?.autosave || editor.autosave.paused || !command || !plan || !["idle", "saved", "saving"].includes(receipt.phase)) return false
  if (ownsCircleAutosave(editor, command)) return plan.revision === command.baseRevision
    || plan.revision === command.baseRevision + 1 && planCommandMatches(plan, command)
  return editor.kind === "circle-update" && command.kind !== "circle-delete" && editor.id.toLowerCase() === command.id.toLowerCase()
    && editor.baseRevision === command.baseRevision + 1 && plan.revision === editor.baseRevision && planCommandMatches(plan, command)
}

export { ownsCircleAutosave, acknowledgeCircleAutosave, canContinueCircleAutosave }
