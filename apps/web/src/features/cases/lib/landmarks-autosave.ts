import { landmarksGeometryFromEditor, type LandmarksEditor } from "./landmarks-editor"
import type { ImagePlanSaveState } from "./calibration-save-state"
import { planCommandMatches, type SaveLandmarksInput } from "../schemas/image-plan-command.schema"
import type { ImagePlan } from "../schemas/image-plan.schema"

function ownsLandmarksAutosave(editor: LandmarksEditor | null | undefined, command: SaveLandmarksInput | undefined): boolean {
  return Boolean(editor?.kind === "landmarks-set" && editor.autosave && command?.kind === "landmarks-set"
    && editor.baseRevision === command.baseRevision && editor.landmarks.method === command.landmarks.method)
}

/** Acknowledge our exact submitted revision while retaining newer local points and the active handle. */
function acknowledgeLandmarksAutosave(editor: LandmarksEditor, command: SaveLandmarksInput, plan?: ImagePlan): LandmarksEditor {
  if (editor.kind !== "landmarks-set" || !ownsLandmarksAutosave(editor, command) || !landmarksGeometryFromEditor(editor)) return editor
  if (!plan || plan.revision !== command.baseRevision + 1 || !planCommandMatches(plan, command)) {
    return { ...editor, autosave: { ...editor.autosave!, paused: true } }
  }
  return { ...editor, baseRevision: plan.revision }
}

function canContinueLandmarksAutosave(editor: LandmarksEditor | null | undefined, command: SaveLandmarksInput | undefined,
  plan: ImagePlan | undefined, receipt: ImagePlanSaveState): boolean {
  if (editor?.kind !== "landmarks-set" || !editor.autosave || editor.autosave.paused || command?.kind !== "landmarks-set"
    || !plan || !["idle", "saved", "saving"].includes(receipt.phase) || editor.landmarks.method !== command.landmarks.method) return false
  if (ownsLandmarksAutosave(editor, command)) return plan.revision === command.baseRevision
    || plan.revision === command.baseRevision + 1 && planCommandMatches(plan, command)
  return editor.baseRevision === command.baseRevision + 1 && plan.revision === editor.baseRevision && planCommandMatches(plan, command)
}

export { ownsLandmarksAutosave, acknowledgeLandmarksAutosave, canContinueLandmarksAutosave }
