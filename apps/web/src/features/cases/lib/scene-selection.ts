import type { TploPickObject } from "./tplo-interaction"

type SceneFamily = "distance" | "angle" | "circle" | "landmarks" | "tplo"
type SceneObjectFamily = Exclude<SceneFamily, "landmarks">
/** An object drawn on the radiograph. The anatomical set is single and has no object ID. */
type SceneTarget = { family: SceneObjectFamily; id: string } | { family: "landmarks" }
/** The one contextual focus. A crossing is the pair key of its two lines, never a saved ANGLE. */
type SceneSelection = SceneTarget | { family: "crossing"; id: string } | null
type SceneEdit = { family: SceneFamily; changed: boolean; complete: boolean }

/** How the viewer asks for the focus, whichever family its active editor belongs to. */
type ViewerScenePicking = {
  selection: SceneSelection
  canSelect: (target: SceneTarget) => boolean
  onSelect: (target: SceneTarget) => void
  onDeselect?: () => void
  /** A cut fragment is also selectable by its interior. */
  tplos?: readonly TploPickObject[]
}

/** Only the focused family answers. IDs remembered by the other families are preferences, not focus. */
function sceneSelection(family: SceneFamily | null, remembered: Record<SceneObjectFamily, string | null>,
  landmarksAvailable: boolean, crossingId: string | null): SceneSelection {
  if (!family) return null
  if (family === "landmarks") return landmarksAvailable ? { family } : null
  if (family === "distance" && crossingId) return { family: "crossing", id: crossingId }
  const id = remembered[family]
  return id ? { family, id } : null
}

function isSceneTarget(selection: SceneSelection, target: SceneTarget): boolean {
  if (!selection || selection.family !== target.family) return false
  return target.family === "landmarks" || "id" in selection && selection.id.toLowerCase() === target.id.toLowerCase()
}

/** A finished edit is concluded locally before the focus moves. An unfinished one keeps the focus; saving never does. */
function sceneFocusExit(edits: readonly SceneEdit[]): { action: "free" } | { action: "conclude" | "hold"; family: SceneFamily } {
  const pending = edits.find(edit => edit.changed)
  return pending ? { action: pending.complete ? "conclude" : "hold", family: pending.family } : { action: "free" }
}

export { isSceneTarget, sceneFocusExit, sceneSelection }
export type { SceneFamily, SceneSelection, SceneTarget, ViewerScenePicking }
