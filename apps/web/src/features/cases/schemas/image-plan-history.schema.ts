import { z } from "zod"

import { angleHasValidArms } from "../lib/angle-geometry"
import { circleHasValidRadius } from "../lib/circle-geometry"
import { SelectedQuadsSchema } from "../lib/line-quadrants"
import {
  CalibrationInputSchema, PlanAngleInputSchema, PlanCircleInputSchema, PlanDocumentSchema,
  PlanFragmentInputSchema, PlanLineInputSchema, PlanTploInputSchema,
  SaveCalibrationSchema, TploLandmarksInputSchema, TploParametersInputSchema,
  calibrationInputOf, calibrationMatches, landmarksMatches,
  type CalibrationInput, type ImagePlan, type TploLandmarksInput,
} from "./image-plan.schema"

const historyId = PlanLineInputSchema.shape.id.transform(id => id.toLowerCase())
const historyLabel = z.string().max(120).nullable().default(null)
const historyFragment = z.object({
  points: PlanFragmentInputSchema.shape.points,
  label: PlanFragmentInputSchema.shape.label.unwrap().default(null),
}).strict()

const HistoryLineInputSchema = z.object({
  id: historyId, type: z.literal("LINE"), start: PlanLineInputSchema.shape.start, end: PlanLineInputSchema.shape.end,
  label: historyLabel, selectedQuads: SelectedQuadsSchema.default([]).transform(entries =>
    [...entries].sort((left, right) => left.otherLineId.localeCompare(right.otherLineId))),
}).strict().refine(value => value.start.x !== value.end.x || value.start.y !== value.end.y, {
  message: "A distance line must have distinct endpoints", path: ["end"],
})
const HistoryAngleInputSchema = z.object({
  id: historyId, type: z.literal("ANGLE"), start: PlanAngleInputSchema.shape.start,
  vertex: PlanAngleInputSchema.shape.vertex, end: PlanAngleInputSchema.shape.end, label: historyLabel,
}).strict().refine(angleHasValidArms, { message: "Both angle arms must have distinct endpoints", path: ["vertex"] })
const HistoryCircleInputSchema = z.object({
  id: historyId, type: z.literal("CIRCLE"), center: PlanCircleInputSchema.shape.center,
  edge: PlanCircleInputSchema.shape.edge, label: historyLabel,
}).strict().refine(circleHasValidRadius, { message: "A circle must have a nonzero radius", path: ["edge"] })
const HistoryTploInputSchema = z.object({
  id: historyId, type: z.literal("TPLO"), center: PlanTploInputSchema.shape.center, edge: PlanTploInputSchema.shape.edge,
  rotation_degrees: PlanTploInputSchema.shape.rotation_degrees, label: historyLabel,
  fragment: historyFragment.nullable().default(null),
}).strict().refine(circleHasValidRadius, { message: "A TPLO radius must be nonzero", path: ["edge"] })

const HistoryInputObjectSchema = z.discriminatedUnion("type", [
  HistoryLineInputSchema, HistoryAngleInputSchema, HistoryCircleInputSchema, HistoryTploInputSchema,
])
const HistoryQualitySchema = PlanDocumentSchema.shape.radiographic_quality.unwrap().unwrap()
  .extend({ notes: z.string().max(2000).nullable().default(null) })
const HistoryParametersSchema = TploParametersInputSchema.extend({
  projection: TploParametersInputSchema.shape.projection.unwrap().default("UNKNOWN"),
}).nullable()
const baseRevision = SaveCalibrationSchema.shape.baseRevision

const CalibrationChangeSchema = z.object({
  target: z.literal("calibration"), before: CalibrationInputSchema.nullable(), after: CalibrationInputSchema.nullable(),
}).strict()
const ObjectChangeSchema = z.object({
  target: z.literal("object"), id: historyId, before: HistoryInputObjectSchema.nullable(), after: HistoryInputObjectSchema.nullable(),
  index: z.number().int().min(0).max(500),
}).strict()
const LandmarksChangeSchema = z.object({
  target: z.literal("landmarks"), before: TploLandmarksInputSchema.nullable(), after: TploLandmarksInputSchema.nullable(),
}).strict()
const ParametersChangeSchema = z.object({
  target: z.literal("parameters"), before: HistoryParametersSchema, after: HistoryParametersSchema,
}).strict()
const QualityChangeSchema = z.object({
  target: z.literal("quality"), before: HistoryQualitySchema.nullable(), after: HistoryQualitySchema.nullable(),
}).strict()
const HistoryChangeSchema = z.discriminatedUnion("target", [
  CalibrationChangeSchema, ObjectChangeSchema, LandmarksChangeSchema, ParametersChangeSchema, QualityChangeSchema,
])
const HistoryRestoreSchema = z.object({
  kind: z.literal("history-restore"), baseRevision, changes: z.array(HistoryChangeSchema).min(1).max(1005),
}).strict().superRefine((value, context) => {
  refineHistoryChanges(value.changes, context)
})

type HistoryInputObject = z.infer<typeof HistoryInputObjectSchema>
type HistoryChange = z.infer<typeof HistoryChangeSchema>
type HistoryRestoreInput = z.infer<typeof HistoryRestoreSchema>
type HistoryInputs = {
  calibration: CalibrationInput | null
  objects: HistoryInputObject[]
  objectOrder: string[]
  landmarks: TploLandmarksInput | null
  parameters: z.infer<typeof HistoryParametersSchema>
  quality: z.infer<typeof HistoryQualitySchema> | null
}
type PlanDocument = ImagePlan["document"]
type EditablePlanObject = Extract<PlanDocument["objects"][number], { type: "LINE" | "ANGLE" | "CIRCLE" | "TPLO" }>

const HistoryInputsSchema = z.object({
  calibration: CalibrationInputSchema.nullable(), objects: z.array(HistoryInputObjectSchema).max(500),
  objectOrder: z.array(historyId).max(500),
  landmarks: TploLandmarksInputSchema.nullable(), parameters: HistoryParametersSchema,
  quality: HistoryQualitySchema.nullable(),
}).strict()

function refineHistoryChanges(changes: readonly HistoryChange[], context: z.core.$RefinementCtx) {
  const scalarTargets = new Set<string>()
  const objectIds = new Set<string>()
  const insertionIndexes = new Set<number>()
  changes.forEach((change, index) => {
    if (change.target !== "object") {
      if (scalarTargets.has(change.target)) context.addIssue({ code: "custom", path: ["changes", index, "target"], message: "A history target may appear only once" })
      scalarTargets.add(change.target)
    } else {
      const id = change.id.toLowerCase()
      if (change.before && change.before.id.toLowerCase() !== id || change.after && change.after.id.toLowerCase() !== id) {
        context.addIssue({ code: "custom", path: ["changes", index], message: "An object history change must retain its ID" })
      }
      if (objectIds.has(id)) context.addIssue({ code: "custom", path: ["changes", index], message: "Object history IDs must be unique" })
      else objectIds.add(id)
      if (change.after) {
        if (insertionIndexes.has(change.index)) context.addIssue({ code: "custom", path: ["changes", index, "index"], message: "Final object indexes must be unique" })
        insertionIndexes.add(change.index)
      }
    }
    if (stableHistoryValue(change.before) === stableHistoryValue(change.after)) {
      context.addIssue({ code: "custom", path: ["changes", index], message: "A history change must change an input" })
    }
  })
}

function historyInputs(document: PlanDocument): HistoryInputs {
  const objects = document.objects.flatMap(object => {
    if (object.type === "IMPLANT") return []
    return [historyObjectInput(object)]
  })
  const parameters = document.tplo == null ? null : TploParametersInputSchema.parse({
    laterality: document.tplo.laterality,
    ...(document.tplo.projection === undefined ? {} : { projection: document.tplo.projection }),
    ...(document.tplo.current_slope_degrees === undefined ? {} : { current_slope_degrees: document.tplo.current_slope_degrees }),
    ...(document.tplo.target_slope_degrees === undefined ? {} : { target_slope_degrees: document.tplo.target_slope_degrees }),
    ...(document.tplo.blade_diameter_mm === undefined ? {} : { blade_diameter_mm: document.tplo.blade_diameter_mm }),
  })
  return HistoryInputsSchema.parse({
    calibration: calibrationInputOf(document.calibration), objects, objectOrder: document.objects.map(object => object.id),
    landmarks: document.tplo_landmarks == null ? null : TploLandmarksInputSchema.parse(document.tplo_landmarks),
    parameters,
    quality: document.radiographic_quality == null ? null : HistoryQualitySchema.parse(document.radiographic_quality),
  })
}

function historyObjectInput(object: EditablePlanObject): HistoryInputObject {
  switch (object.type) {
    case "LINE": return HistoryLineInputSchema.parse({
      id: object.id, type: object.type, start: object.start, end: object.end, label: object.label ?? null,
      selectedQuads: object.selectedQuads ?? [],
    })
    case "ANGLE": return HistoryAngleInputSchema.parse({
      id: object.id, type: object.type, start: object.start, vertex: object.vertex, end: object.end, label: object.label ?? null,
    })
    case "CIRCLE": return HistoryCircleInputSchema.parse({
      id: object.id, type: object.type, center: object.center, edge: object.edge, label: object.label ?? null,
    })
    case "TPLO": return HistoryTploInputSchema.parse({
      id: object.id, type: object.type, center: object.center, edge: object.edge, rotation_degrees: object.rotation_degrees,
      label: object.label ?? null, fragment: object.fragment == null ? null : {
        points: object.fragment.points, label: object.fragment.label ?? null,
      },
    })
  }
}

function historyChanges(beforeValue: HistoryInputs, afterValue: HistoryInputs): HistoryChange[] {
  const before = HistoryInputsSchema.parse(beforeValue), after = HistoryInputsSchema.parse(afterValue)
  assertUniqueHistoryIds(before.objects); assertUniqueHistoryIds(after.objects)
  const changes: HistoryChange[] = []
  const addScalar = <Target extends "calibration" | "landmarks" | "parameters" | "quality">(
    target: Target, from: HistoryInputs[Target], to: HistoryInputs[Target]
  ) => {
    if (stableHistoryValue(from) === stableHistoryValue(to)) return
    changes.push({ target, before: from, after: to } as HistoryChange)
  }
  addScalar("calibration", before.calibration, after.calibration)
  addScalar("landmarks", before.landmarks, after.landmarks)
  addScalar("parameters", before.parameters, after.parameters)
  addScalar("quality", before.quality, after.quality)

  const beforeById = new Map(before.objects.map(object => [object.id.toLowerCase(), { object, index: before.objectOrder.indexOf(object.id) }]))
  const afterById = new Map(after.objects.map(object => [object.id.toLowerCase(), { object, index: after.objectOrder.indexOf(object.id) }]))
  const ids = [...beforeById.keys(), ...afterById.keys()].filter((id, index, all) => all.indexOf(id) === index)
  for (const id of ids) {
    const from = beforeById.get(id), to = afterById.get(id)
    if (stableHistoryValue(from?.object ?? null) === stableHistoryValue(to?.object ?? null)) continue
    changes.push({ target: "object", id, before: from?.object ?? null, after: to?.object ?? null, index: to?.index ?? from!.index })
  }
  return changes.length ? z.array(HistoryChangeSchema).max(1005).parse(changes) : []
}

function applyHistoryRestore(document: PlanDocument, commandValue: HistoryRestoreInput | unknown): PlanDocument {
  const command = HistoryRestoreSchema.parse(commandValue)
  if (!hasUniqueObjectIds(document.objects)) return invalidMutation("Plan object IDs must be unique")
  const current = historyInputs(document)
  const objectChanges = command.changes.filter((change): change is Extract<HistoryChange, { target: "object" }> => change.target === "object")
  const byId = new Map(objectChanges.map(change => [change.id.toLowerCase(), change]))

  for (const change of command.changes) {
    if (change.target === "object") {
      const target = change.before ?? change.after!
      const currentInput = current.objects.find(object => object.id.toLowerCase() === change.id.toLowerCase()) ?? null
      if (stableHistoryValue(currentInput) !== stableHistoryValue(change.before)) return invalidMutation("The object history input no longer matches the confirmed plan")
      const stored = document.objects.find(object => object.id.toLowerCase() === change.id.toLowerCase())
      if (change.before === null) {
        if (stored) return invalidMutation("The history object ID already belongs to a plan object")
      } else {
        if (!stored || stored.type !== change.before.type) return invalidMutation("The history object target must retain its type")
        if (stored.locked) return invalidMutation("A history object target is locked")
        if (stored.visible === false) return invalidMutation("A hidden history object cannot be changed")
      }
      if (change.before && change.after && change.before.type !== change.after.type) return invalidMutation("A history object cannot change type")
    } else if (stableHistoryValue(current[change.target]) !== stableHistoryValue(change.before)) {
      return invalidMutation(`The ${change.target} history input no longer matches the confirmed plan`)
    }
  }

  let next: PlanDocument = document
  for (const change of command.changes) {
    if (change.target === "calibration") next = { ...next, calibration: change.after }
    else if (change.target === "quality") next = { ...next, radiographic_quality: change.after }
    else if (change.target === "landmarks") {
      const { tplo_measurement: _measurement, tplo_correction: _correction, ...retained } = next
      next = { ...retained, tplo_landmarks: change.after }
    } else if (change.target === "parameters") next = setHistoryParameters(next, change.after)
  }

  const nextObjects = document.objects.filter(object => !byId.has(object.id.toLowerCase()))
  for (const change of objectChanges.filter(change => change.after).sort((a, b) => a.index - b.index)) {
    if (change.index > nextObjects.length) return invalidMutation("A history object index is outside the final object list")
    const stored = document.objects.find(object => object.id.toLowerCase() === change.id)
    const restored = stored ? replaceObjectInput(stored as EditablePlanObject, change.after!) : createObject(change.after!)
    nextObjects.splice(change.index, 0, restored)
  }
  if (nextObjects.length > 500 || !hasUniqueObjectIds(nextObjects)) return invalidMutation("The final history plan must have at most 500 uniquely identified objects")
  const finalInputs = nextObjects.flatMap(object => object.type === "IMPLANT" ? [] : [historyObjectInput(object)])
  if (!assertReciprocalLineQuads(finalInputs)) return invalidMutation("The final history object graph is invalid")
  next = { ...next, objects: nextObjects }
  return next
}

function historyRestoreMatches(document: PlanDocument, commandValue: HistoryRestoreInput | unknown): boolean {
  const parsed = HistoryRestoreSchema.safeParse(commandValue)
  if (!parsed.success || !hasUniqueObjectIds(document.objects)) return false
  const command = parsed.data, current = historyInputs(document)
  for (const change of command.changes) {
    if (change.target !== "object") {
      if (stableHistoryValue(current[change.target]) !== stableHistoryValue(change.after)) return false
      continue
    }
    const stored = document.objects.find(object => object.id.toLowerCase() === change.id.toLowerCase())
    const actual = current.objects.find(object => object.id.toLowerCase() === change.id.toLowerCase()) ?? null
    if (change.after === null) {
      if (stored) return false
    } else if (!stored || stableHistoryValue(actual) !== stableHistoryValue(change.after)
      || current.objects.findIndex(object => object.id.toLowerCase() === change.id.toLowerCase()) !== change.index) return false
  }
  return true
}

function setHistoryParameters(document: PlanDocument, parameters: z.infer<typeof HistoryParametersSchema>): PlanDocument {
  if (parameters === null) {
    const { tplo_correction: _correction, ...retained } = document
    return { ...retained, tplo: null }
  }
  const existing = document.tplo ?? { eligibility_reasons: [] }
  const retained = { ...existing } as Record<string, unknown>
  for (const key of ["laterality", "projection", "current_slope_degrees", "target_slope_degrees", "blade_diameter_mm"]) delete retained[key]
  const metadata = PlanDocumentSchema.shape.tplo.unwrap().unwrap().parse({ ...retained, ...parameters })
  const { tplo_correction: _correction, ...documentWithoutCorrection } = document
  return { ...documentWithoutCorrection, tplo: metadata }
}

function replaceObjectInput(current: EditablePlanObject, input: HistoryInputObject): EditablePlanObject {
  if (current.type !== input.type) return invalidMutation("A history object cannot change type")
  const geometryChanged = stableHistoryValue(objectGeometry(current)) !== stableHistoryValue(objectGeometry(input))
  const retained = { ...current } as Record<string, unknown>
  if (geometryChanged) {
    delete retained.measurement
    delete retained.simulation
  }
  return { ...retained, ...input, visible: current.visible, locked: current.locked } as EditablePlanObject
}

function objectGeometry(object: EditablePlanObject | HistoryInputObject): unknown {
  switch (object.type) {
    case "LINE": return { start: object.start, end: object.end }
    case "ANGLE": return { start: object.start, vertex: object.vertex, end: object.end }
    case "CIRCLE": return { center: object.center, edge: object.edge }
    case "TPLO": return { center: object.center, edge: object.edge, rotation_degrees: object.rotation_degrees,
      fragment: object.fragment?.points ?? null }
  }
}

function createObject(input: HistoryInputObject): EditablePlanObject {
  return { ...input, visible: true, locked: false } as EditablePlanObject
}

function assertReciprocalLineQuads(objects: HistoryInputObject[]): boolean {
  if (new Set(objects.map(object => object.id.toLowerCase())).size !== objects.length) return false
  const byId = new Map(objects.map(object => [object.id.toLowerCase(), object]))
  for (const object of objects) {
    if (object.type !== "LINE") continue
    for (const entry of object.selectedQuads) {
      const other = byId.get(entry.otherLineId.toLowerCase())
      if (other?.type !== "LINE" || other.id.toLowerCase() === object.id.toLowerCase()
        || !other.selectedQuads.some(pair => pair.otherLineId.toLowerCase() === object.id.toLowerCase() && pair.selected === entry.selected)) return false
    }
  }
  return true
}

function assertUniqueHistoryIds(objects: HistoryInputObject[]) {
  if (new Set(objects.map(object => object.id.toLowerCase())).size !== objects.length) invalidMutation("History object IDs must be unique")
}

function hasUniqueObjectIds(objects: PlanDocument["objects"]): boolean {
  return new Set(objects.map(object => object.id.toLowerCase())).size === objects.length
}

function stableHistoryValue(value: unknown): string {
  const normalize = (item: unknown): unknown => {
    if (Array.isArray(item)) return item.map(normalize)
    if (item !== null && typeof item === "object") return Object.fromEntries(Object.entries(item)
      .filter(([, child]) => child !== undefined).sort(([left], [right]) => left.localeCompare(right))
      .map(([key, child]) => [key, normalize(child)]))
    return item
  }
  return JSON.stringify(normalize(value)) ?? "undefined"
}

function invalidMutation(message: string): never {
  throw new z.ZodError([{ code: "custom", path: ["changes"], message }])
}

export { HistoryInputObjectSchema, HistoryRestoreSchema, historyInputs, historyObjectInput, historyChanges, applyHistoryRestore, historyRestoreMatches,
  HistoryChangeSchema, refineHistoryChanges, assertReciprocalLineQuads, replaceObjectInput, stableHistoryValue }
export type { HistoryChange, HistoryInputObject, HistoryInputs, HistoryRestoreInput }
