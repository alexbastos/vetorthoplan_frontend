import { z } from "zod"
import type { ImagePlan } from "../schemas/image-plan.schema"

const SelectedQuadSchema = z.object({
  otherLineId: z.string().uuid().transform(id => id.toLowerCase()),
  selected: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
}).strict()
const SelectedQuadsSchema = z.array(SelectedQuadSchema).max(499).refine(entries =>
  new Set(entries.map(entry => entry.otherLineId)).size === entries.length, { message: "Duplicate crossing pair" })
type SelectedQuad = z.infer<typeof SelectedQuadSchema>
type DistanceQuadrant = SelectedQuad["selected"]
type QuadLine = { id: string; selectedQuads?: readonly SelectedQuad[] }
type PlanDocument = ImagePlan["document"]

function selectedQuad(line: QuadLine, otherLineId: string): DistanceQuadrant | undefined {
  return line.selectedQuads?.find(entry => entry.otherLineId.toLowerCase() === otherLineId.toLowerCase())?.selected
}

function putSelectedQuad(entries: readonly SelectedQuad[] | undefined, otherLineId: string, selected: DistanceQuadrant): SelectedQuad[] {
  const key = otherLineId.toLowerCase()
  return [...(entries ?? []).filter(entry => entry.otherLineId.toLowerCase() !== key), { otherLineId: key, selected }]
    .sort((a, b) => a.otherLineId.localeCompare(b.otherLineId))
}

function lineQuadPatchMatches(document: PlanDocument, id: string, patch: readonly SelectedQuad[] | undefined): boolean {
  if (!patch?.length) return true
  const line = document.objects.find(object => object.id.toLowerCase() === id.toLowerCase())
  return line?.type === "LINE" && patch.every(entry => {
    const other = document.objects.find(object => object.id.toLowerCase() === entry.otherLineId.toLowerCase())
    return other?.type === "LINE" && other !== line && selectedQuad(line, other.id) === entry.selected
      && selectedQuad(other, line.id) === entry.selected
  })
}

/** Browser edits are patches. The upstream document contains the complete reciprocal lists. */
function applyLineQuadPatch(document: PlanDocument, id: string, patch: readonly SelectedQuad[] | undefined): PlanDocument {
  if (!patch?.length) return document
  const owner = document.objects.find(object => object.id.toLowerCase() === id.toLowerCase())
  if (owner?.type !== "LINE" || owner.locked) return invalidPair()
  for (const entry of patch) {
    const other = document.objects.find(object => object.id.toLowerCase() === entry.otherLineId.toLowerCase())
    if (other?.type !== "LINE" || other === owner || other.locked) return invalidPair()
  }
  const updates = new Map(patch.map(entry => [entry.otherLineId.toLowerCase(), entry.selected]))
  return { ...document, objects: document.objects.map(object => {
    if (object.type !== "LINE") return object
    if (object === owner) return { ...object, selectedQuads: patch.reduce((entries, entry) =>
      putSelectedQuad(entries, entry.otherLineId, entry.selected), object.selectedQuads ?? []) }
    const selected = updates.get(object.id.toLowerCase())
    return selected === undefined ? object : { ...object, selectedQuads: putSelectedQuad(object.selectedQuads, owner.id, selected) }
  }) }
}

function removeLineQuadReferences(document: PlanDocument, id: string): PlanDocument {
  return { ...document, objects: document.objects.map(object => object.type === "LINE" && object.selectedQuads?.some(entry =>
    entry.otherLineId.toLowerCase() === id.toLowerCase()) ? { ...object, selectedQuads: object.selectedQuads.filter(entry =>
      entry.otherLineId.toLowerCase() !== id.toLowerCase()) } : object) }
}

function lineQuadrants(lines: readonly QuadLine[], pending?: QuadLine | null): Record<string, DistanceQuadrant> {
  const result: Record<string, DistanceQuadrant> = {}
  const key = (a: string, b: string) => [a.toLowerCase(), b.toLowerCase()].sort().join(":")
  for (const line of lines) for (const entry of line.selectedQuads ?? []) result[key(line.id, entry.otherLineId)] = entry.selected
  for (const entry of pending?.selectedQuads ?? []) result[key(pending!.id, entry.otherLineId)] = entry.selected
  return result
}

function invalidPair(): never {
  throw new z.ZodError([{ code: "custom", path: ["selectedQuads"], message: "Crossing pairs require two existing unlocked LINE objects" }])
}

export { SelectedQuadsSchema, selectedQuad, putSelectedQuad, lineQuadPatchMatches, applyLineQuadPatch, removeLineQuadReferences, lineQuadrants }
export type { SelectedQuad, DistanceQuadrant }
