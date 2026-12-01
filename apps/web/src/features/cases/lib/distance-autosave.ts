import { distanceLine, type DistanceEditor } from "./distance-editor"
import type { ImagePlan } from "../schemas/image-plan.schema"
import { planCommandMatches, type SaveDistanceInput } from "../schemas/image-plan-command.schema"
import type { ImagePlanSaveState } from "./calibration-save-state"
import { lineQuadPatchMatches } from "./line-quadrants"

function ownsDistanceAutosave(editor: DistanceEditor | null | undefined, command: SaveDistanceInput | undefined): boolean {
  return Boolean(editor?.autosave && command && command.kind !== "distance-delete" && editor.kind === command.kind
    && editor.id.toLowerCase() === command.id.toLowerCase() && editor.baseRevision === command.baseRevision)
}

/** Only our acknowledged immediate successor may advance a local draft. Never rebase over someone else's revision. */
function acknowledgeDistanceAutosave(editor: DistanceEditor, command: SaveDistanceInput, plan?: ImagePlan): DistanceEditor {
  if (!ownsDistanceAutosave(editor, command) || editor.kind === "distance-delete" || !editor.geometry) return editor
  const line = plan && distanceLine(plan, editor.id)
  if (!plan || plan.revision !== command.baseRevision + 1 || !line || line.locked || !planCommandMatches(plan, command)) {
    return { ...editor, autosave: { ...editor.autosave!, paused: true } }
  }
  // Keep current geometry, including any newer adjustment made after the request snapshot.
  return { kind: "distance-update", id: line.id, baseRevision: plan.revision, geometry: editor.geometry, autosave: editor.autosave,
    selectedQuads: editor.selectedQuads?.filter(entry => !lineQuadPatchMatches(plan.document, line.id, [entry])),
    sessionId: editor.sessionId, localSequence: editor.localSequence }
}

/** A pending write grants local adjustment of that same line, never permission for another write. */
function canContinueDistanceAutosave(editor: DistanceEditor | null | undefined, command: SaveDistanceInput | undefined,
  plan: ImagePlan | undefined, receipt: ImagePlanSaveState): boolean {
  if (!editor?.autosave || editor.autosave.paused || !command || !plan
    || !["idle", "saved", "saving"].includes(receipt.phase)) return false
  if (ownsDistanceAutosave(editor, command)) {
    return plan.revision === command.baseRevision
      || plan.revision === command.baseRevision + 1 && planCommandMatches(plan, command)
  }
  // During acknowledgement the draft may already have become a clean update while the Promise is settling.
  return editor.kind === "distance-update" && command.kind !== "distance-delete"
    && editor.id.toLowerCase() === command.id.toLowerCase() && editor.baseRevision === command.baseRevision + 1
    && plan.revision === editor.baseRevision && planCommandMatches(plan, command)
}

export { ownsDistanceAutosave, acknowledgeDistanceAutosave, canContinueDistanceAutosave }
