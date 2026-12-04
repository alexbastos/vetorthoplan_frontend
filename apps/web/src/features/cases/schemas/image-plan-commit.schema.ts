import { z } from "zod"

import { removeLineQuadReferences } from "../lib/line-quadrants"
import { SaveCalibrationSchema, type ImagePlan } from "./image-plan.schema"
import { applyHistoryRestore, assertReciprocalLineQuads, historyChanges, historyInputs, historyObjectInput, HistoryChangeSchema,
  refineHistoryChanges, replaceObjectInput, stableHistoryValue, type HistoryChange } from "./image-plan-history.schema"
import { ViewerStateSchema, viewerStateMatches } from "./image-plan-viewer-state.schema"

/** Everything pending in one workspace, as input differences against one revision.
 * Internal to the browser and BFF: the clinical API still receives its full document. */
const WorkspaceCommitSchema = z.object({
  kind: z.literal("workspace-commit"),
  baseRevision: SaveCalibrationSchema.shape.baseRevision,
  changes: z.array(HistoryChangeSchema).max(1004),
  viewerState: ViewerStateSchema.optional(),
}).strict().superRefine((value, context) => refineHistoryChanges(value.changes, context))
  .refine(value => value.changes.length > 0 || value.viewerState !== undefined, { message: "A commit must change something", path: ["changes"] })

type WorkspaceCommitInput = z.infer<typeof WorkspaceCommitSchema>
type PlanDocument = ImagePlan["document"]
type PlanObject = PlanDocument["objects"][number]

const sameId = (left: string, right: string) => left.toLowerCase() === right.toLowerCase()
const sameValue = (left: unknown, right: unknown) => stableHistoryValue(left) === stableHistoryValue(right)
const find = (document: PlanDocument, id: string) => document.objects.find(object => sameId(object.id, id))
const inputOf = (object: PlanObject | undefined) => object && object.type !== "IMPLANT" ? historyObjectInput(object) : null
const sceneInputs = (document: PlanDocument) => historyInputs({ ...document, objects: [] })

/** Input differences by target. Shared references are skipped, so cost follows the edited objects. */
function planChanges(before: PlanDocument, after: PlanDocument): HistoryChange[] {
  if (before === after) return []
  const changes = historyChanges(sceneInputs(before), sceneInputs(after))
  const removed = new Map(before.objects.map((object, index) => [object.id.toLowerCase(), { object, index }]))
  const compare = (id: string, from: PlanObject | undefined, to: PlanObject | undefined, index: number) => {
    if (from === to) return
    const change = { target: "object" as const, id, before: inputOf(from), after: inputOf(to), index }
    if (!sameValue(change.before, change.after)) changes.push(change)
  }
  after.objects.forEach((object, index) => {
    const id = object.id.toLowerCase()
    compare(id, removed.get(id)?.object, object, index)
    removed.delete(id)
  })
  for (const [id, { object, index }] of removed) compare(id, object, undefined, index)
  return changes
}

function containsPlanChanges(document: PlanDocument, changes: readonly HistoryChange[]): boolean {
  try {
    const scene = sceneInputs(document)
    return changes.every(change => change.target === "object"
      ? (change.after !== null || !find(document, change.id)) && sameValue(inputOf(find(document, change.id)), change.after)
      : sameValue(scene[change.target], change.after))
  } catch { return false }
}

/** Put inputs into a document, keeping presentation, server-owned fields and still valid results. */
function applyPlanChanges(document: PlanDocument, changes: readonly HistoryChange[]): PlanDocument {
  const current = sceneInputs(document)
  const scene = historyChanges(current, changes.reduce((inputs, change) =>
    change.target === "object" ? inputs : { ...inputs, [change.target]: change.after }, current))
  const next = scene.length ? applyHistoryRestore({ ...document, objects: [] },
    { kind: "history-restore", baseRevision: 0, changes: scene }) : document
  const edits = changes.filter(change => change.target === "object")
  const removed = new Set(edits.flatMap(change => change.after ? [] : [change.id.toLowerCase()]))
  const objects = document.objects.filter(object => !removed.has(object.id.toLowerCase()))
  for (const { id, after, index } of [...edits].sort((left, right) => left.index - right.index)) {
    if (!after) continue
    const position = objects.findIndex(object => sameId(object.id, id)), stored = objects[position]
    if (!stored) objects.splice(index, 0, { ...after, visible: true, locked: false })
    else if (stored.type !== "IMPLANT") objects[position] = replaceObjectInput(stored, after)
  }
  return { ...next, objects }
}

function applyWorkspaceCommit(document: PlanDocument, command: WorkspaceCommitInput): PlanDocument {
  const scene = sceneInputs(document)
  // Removing a line also clears the quadrants kept by its partners, including locked ones.
  const remaining = command.changes.reduce((next, change) => change.target === "object" && !change.after
    ? removeLineQuadReferences({ ...next, objects: next.objects.filter(object => !sameId(object.id, change.id)) }, change.id) : next, document)
  for (const change of command.changes) {
    if (change.target !== "object") {
      if (!sameValue(scene[change.target], change.before)) return invalidCommit(`The ${change.target} input no longer matches the confirmed plan`)
      continue
    }
    const stored = find(document, change.id)
    if (stored?.type !== change.before?.type || !sameValue(inputOf(stored), change.before)) return invalidCommit("The object input no longer matches the confirmed plan")
    if (stored && change.after && stored.type !== change.after.type) return invalidCommit("An object cannot change type")
    if (stored?.locked && !(change.after && sameValue(inputOf(find(remaining, change.id)), change.after))) return invalidCommit("A committed object is locked")
  }
  const next = applyPlanChanges(document, command.changes)
  if (next.objects.length > 500) return invalidCommit("The plan cannot contain more than 500 objects")
  if (!assertReciprocalLineQuads(next.objects.flatMap(object => inputOf(object) ?? []))) return invalidCommit("The final object graph is invalid")
  return command.viewerState ? { ...next, viewer_state: command.viewerState } : next
}

function workspaceCommitMatches(document: PlanDocument, command: WorkspaceCommitInput): boolean {
  return containsPlanChanges(document, command.changes)
    && (command.viewerState === undefined || viewerStateMatches(document.viewer_state, command.viewerState))
}

/** The service may recompute results and normalize metadata, never lose geometry, references or scale. */
function preservesPlanInputs(sent: PlanDocument, saved: PlanDocument): boolean {
  return sent.objects.length === saved.objects.length && sent.objects.every((object, index) => sameId(object.id, saved.objects[index].id))
    && planChanges(sent, saved).every(change => change.target === "parameters" || change.target === "quality")
}

function invalidCommit(message: string): never {
  throw new z.ZodError([{ code: "custom", path: ["changes"], message }])
}

export { WorkspaceCommitSchema, applyPlanChanges, applyWorkspaceCommit, containsPlanChanges, planChanges, preservesPlanInputs, workspaceCommitMatches }
export type { WorkspaceCommitInput }
