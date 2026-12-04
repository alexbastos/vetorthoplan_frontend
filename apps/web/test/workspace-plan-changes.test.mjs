import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"
import { imagePlanFixture, publishedPopulatedDocument } from "./fixtures/image-plan.mjs"

registerHooks({ resolve(specifier, context, nextResolve) {
  if (context.parentURL?.includes("/node_modules/")) return nextResolve(specifier, context)
  return nextResolve(specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier) ? `${specifier}.ts` : specifier, context)
} })
const { WorkspacePlanChanges } = await import("../src/features/cases/lib/workspace-plan-changes.ts")

const f = imagePlanFixture()
const uuid = suffix => `00000000-0000-4000-8000-000000000${suffix}`
const A = uuid("a01"), B = uuid("b01"), C = uuid("c01"), ANGLE = uuid("d01"), CIRCLE = uuid("e01")
const point = (x, y) => ({ x, y })
const official = value => ({ status: "CALCULATED", values: { length: value }, units: { length: "mm" } })
const line = (id, y, extra = {}) => ({ id, type: "LINE", start: point(0.1, y), end: point(0.4, y), label: null,
  visible: true, locked: false, measurement: official(y), ...extra })

function confirmedPlan(objects = [line(A, 0.1), line(C, 0.3)]) {
  return f.publicPlan({ image_id: f.identity.imageId, revision: 20, updated_at: "2026-12-03T12:00:00Z",
    document: { ...publishedPopulatedDocument(f), objects } })
}
// The service is the only source of official results, so every confirmation brings fresh ones.
const confirm = (capture, change = document => document) => ({ ...confirmedPlan(), revision: capture.baseRevision + 1,
  document: change({ ...structuredClone(capture.document),
    objects: structuredClone(capture.document.objects).map(object => ({ ...object, measurement: official(capture.baseRevision + 1) })) }) })
const moveLine = (id, y) => ({ kind: "distance-update", id, start: point(0.1, y), end: point(0.4, y) })
const createLine = (id, y) => ({ kind: "distance-create", id, start: point(0.1, y), end: point(0.4, y), label: null })
const removeLine = id => ({ kind: "distance-delete", id })
const object = (changes, id) => changes.getSnapshot().document.objects.find(item => item.id === id)
const height = (changes, id) => object(changes, id)?.start.y

test("valid changes to different families stay pending together in one capture", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan())
  changes.stage([moveLine(A, 0.2)])
  changes.stage([createLine(B, 0.5)])
  changes.stage([{ kind: "angle-create", id: ANGLE, start: point(0.1, 0.1), vertex: point(0.2, 0.2), end: point(0.3, 0.1), label: null }])
  changes.stage([{ kind: "circle-create", id: CIRCLE, center: point(0.5, 0.5), edge: point(0.6, 0.5), label: null }])
  const capture = changes.capture()
  assert.equal(capture.baseRevision, 20)
  assert.deepEqual(capture.changes.map(change => change.id).sort(), [A, B, ANGLE, CIRCLE].sort())
})

test("repeated edits to one object are sent as its latest intent", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan())
  for (const y of [0.2, 0.25, 0.28]) changes.stage([moveLine(A, y)])
  const { changes: sent } = changes.capture()
  assert.equal(sent.length, 1)
  assert.equal(sent[0].after.start.y, 0.28)
})

test("several lines are created and edited without any confirmation", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan())
  changes.stage([createLine(B, 0.5)])
  changes.stage([createLine(uuid("b02"), 0.6)])
  changes.stage([moveLine(B, 0.55)])
  assert.equal(height(changes, B), 0.55)
  assert.equal(height(changes, uuid("b02")), 0.6)
})

test("creating and deleting an unsent object leaves nothing to save", () => {
  const plan = confirmedPlan(), changes = new WorkspacePlanChanges(plan)
  changes.stage([createLine(B, 0.5)])
  changes.stage([removeLine(B)])
  assert.equal(changes.getSnapshot().dirty, false)
  assert.equal(changes.getSnapshot().document, plan.document)
  assert.equal(changes.capture(), null)
})

test("a confirmation keeps geometry edited and created during the write", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan())
  changes.stage([moveLine(A, 0.2)])
  const sent = changes.capture()
  changes.stage([moveLine(A, 0.25)])
  changes.stage([createLine(B, 0.5)])
  assert.equal(changes.acknowledge(sent, confirm(sent)), true)
  assert.equal(changes.getSnapshot().plan.document.objects.find(item => item.id === A).start.y, 0.2)
  assert.equal(height(changes, A), 0.25)
  assert.equal(height(changes, B), 0.5)
  const next = changes.capture()
  assert.equal(next.baseRevision, 21)
  assert.deepEqual(next.changes.map(change => change.id).sort(), [A, B].sort())
})

test("returning to the original geometry during a write is still a pending change", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan())
  changes.stage([moveLine(A, 0.2)])
  const sent = changes.capture()
  changes.stage([moveLine(A, 0.1)])
  changes.acknowledge(sent, confirm(sent))
  assert.equal(height(changes, A), 0.1)
  assert.equal(changes.capture().changes[0].after.start.y, 0.1)
})

test("deleting an object whose creation is being written survives the confirmation", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan())
  changes.stage([createLine(B, 0.5)])
  const sent = changes.capture()
  changes.stage([removeLine(B)])
  changes.acknowledge(sent, confirm(sent))
  assert.equal(object(changes, B), undefined)
  const [change] = changes.capture().changes
  assert.equal(change.id, B)
  assert.equal(change.after, null)
})

test("landmarks edited during a write survive the confirmation of the earlier set", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan())
  const { method: _method, ...saved } = changes.getSnapshot().document.tplo_landmarks
  const place = x => [{ kind: "landmarks-set", landmarks: { method: _method, ...saved, talus_center: point(x, 0.9) } }]
  changes.stage(place(0.41))
  const sent = changes.capture()
  changes.stage(place(0.42))
  changes.acknowledge(sent, confirm(sent))
  assert.equal(changes.getSnapshot().plan.document.tplo_landmarks.talus_center.x, 0.41)
  assert.equal(changes.getSnapshot().document.tplo_landmarks.talus_center.x, 0.42)
  assert.equal(changes.getSnapshot().document.tplo_measurement, undefined)
})

test("deleting a line also removes the quadrant its crossing partner stores", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan())
  changes.stage([{ ...moveLine(A, 0.1), selectedQuads: [{ otherLineId: C, selected: 3 }] }])
  assert.deepEqual(object(changes, C).selectedQuads, [{ otherLineId: A, selected: 3 }])
  const sent = changes.capture()
  changes.acknowledge(sent, confirm(sent))
  changes.stage([removeLine(A)])
  const next = changes.capture()
  assert.deepEqual(next.changes.map(change => change.id).sort(), [A, C].sort())
  assert.deepEqual(object(changes, C).selectedQuads, [])
})

test("a group with one refused change is refused as a whole", () => {
  const plan = confirmedPlan([line(A, 0.1), line(C, 0.3, { locked: true })]), changes = new WorkspacePlanChanges(plan)
  assert.equal(changes.stage([moveLine(A, 0.2), moveLine(C, 0.4)]), "rejected")
  assert.equal(changes.getSnapshot().document, plan.document)
})

test("an edit without any effect neither changes the snapshot nor notifies", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan())
  let notified = 0
  changes.subscribe(() => notified++)
  const before = changes.getSnapshot()
  assert.equal(changes.stage([moveLine(A, 0.1)]), "unchanged")
  assert.equal(changes.getSnapshot(), before)
  assert.equal(notified, 0)
})

test("the projection keeps the identity of every object that was not edited", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan()), before = object(changes, C)
  changes.stage([moveLine(A, 0.2)])
  assert.equal(object(changes, C), before)
  changes.stage([createLine(B, 0.5)])
  const edited = object(changes, A)
  changes.stage([moveLine(B, 0.6)])
  assert.equal(object(changes, A), edited)
})

test("official results only accompany the geometry that produced them", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan())
  changes.stage([moveLine(A, 0.2)])
  assert.equal(object(changes, A).measurement, undefined)
  changes.stage([moveLine(A, 0.1)])
  assert.deepEqual(object(changes, A).measurement, official(0.1))
  changes.stage([moveLine(A, 0.2)])
  const sent = changes.capture()
  changes.acknowledge(sent, confirm(sent))
  assert.deepEqual(object(changes, A).measurement, official(21))
})

test("only one write is captured at a time and a refused one keeps every change", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan())
  changes.stage([moveLine(A, 0.2)])
  const sent = changes.capture()
  changes.stage([createLine(B, 0.5)])
  assert.equal(changes.capture(), null)
  changes.release(sent)
  assert.deepEqual(changes.capture().changes.map(change => change.id).sort(), [A, B].sort())
})

test("a response that does not contain the captured inputs confirms nothing", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan())
  changes.stage([moveLine(A, 0.2)])
  const sent = changes.capture()
  assert.equal(changes.acknowledge(sent, confirm(sent, document => ({ ...document,
    objects: document.objects.map(item => item.id === A ? { ...item, start: point(0.9, 0.9) } : item) }))), false)
  assert.equal(changes.getSnapshot().plan.revision, 20)
  assert.equal(height(changes, A), 0.2)
})

test("a late confirmation is refused when a later revision also changed other inputs", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan())
  changes.stage([moveLine(A, 0.2)])
  const sent = changes.capture(), later = confirm(sent, document => ({ ...document,
    objects: document.objects.map(item => item.id === C ? { ...item, start: point(0.1, 0.9) } : item) }))
  assert.equal(changes.acknowledge(sent, { ...later, revision: 22 }), false)
})

test("another session's inputs block saving until the local changes are discarded", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan())
  changes.stage([moveLine(A, 0.2)])
  const remote = { ...confirmedPlan([line(A, 0.1), line(C, 0.8)]), revision: 21 }
  changes.observe(remote)
  assert.equal(changes.getSnapshot().diverged, true)
  assert.equal(height(changes, A), 0.2)
  assert.equal(changes.capture(), null)
  changes.discard()
  assert.equal(changes.getSnapshot().diverged, false)
  assert.equal(changes.getSnapshot().document, remote.document)
})

test("a newer revision with the same inputs is adopted under the local changes", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan())
  changes.stage([moveLine(A, 0.2)])
  changes.observe({ ...confirmedPlan(), revision: 21 })
  assert.equal(changes.getSnapshot().diverged, false)
  assert.equal(height(changes, A), 0.2)
  assert.equal(changes.capture().baseRevision, 21)
})

test("a newer revision is adopted directly when nothing is pending", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan())
  const remote = { ...confirmedPlan([line(C, 0.8)]), revision: 21 }
  changes.observe(remote)
  assert.equal(changes.getSnapshot().document, remote.document)
  changes.observe(confirmedPlan())
  assert.equal(changes.getSnapshot().plan, remote)
})

test("a saved object with unreadable inputs is refused without blocking the others", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan([line(A, 0.1), line(C, 0.3, { end: point(0.1, 0.3) })]))
  assert.equal(changes.stage([moveLine(C, 0.4)]), "rejected")
  assert.equal(changes.stage([moveLine(A, 0.2)]), "staged")
  const sent = changes.capture()
  assert.equal(changes.acknowledge(sent, confirm(sent)), true)
})

test("objects keep their local order when a confirmation arrives after a removal and a creation", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan())
  changes.stage([moveLine(C, 0.35)])
  const sent = changes.capture()
  changes.stage([removeLine(A)])
  changes.stage([createLine(B, 0.5)])
  changes.acknowledge(sent, confirm(sent))
  assert.deepEqual(changes.getSnapshot().document.objects.map(item => item.id), [C, B])
})

test("open editors keep the same plan identity across our own confirmations", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan())
  changes.stage([moveLine(A, 0.2)])
  const sent = changes.capture()
  changes.acknowledge(sent, confirm(sent))
  assert.equal(changes.getSnapshot().plan.revision, 21)
  assert.equal(changes.getSnapshot().working.revision, 20)
  assert.equal(changes.getSnapshot().working.document, changes.getSnapshot().document)
  changes.observe({ ...changes.getSnapshot().plan, revision: 22 })
  assert.equal(changes.getSnapshot().working.revision, 20)
})

test("inputs changed elsewhere start a new plan identity", () => {
  const changes = new WorkspacePlanChanges(confirmedPlan())
  changes.observe({ ...confirmedPlan([line(A, 0.8)]), revision: 21 })
  assert.equal(changes.getSnapshot().working.revision, 21)
  changes.stage([moveLine(A, 0.2)])
  changes.observe({ ...confirmedPlan([line(A, 0.9)]), revision: 22 })
  assert.equal(changes.getSnapshot().working.revision, 21)
  changes.discard()
  assert.equal(changes.getSnapshot().working.revision, 22)
})
