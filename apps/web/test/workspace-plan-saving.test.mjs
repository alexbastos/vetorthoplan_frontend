import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test, { afterEach } from "node:test"
import { onlineManager, QueryClient } from "@tanstack/react-query"
import { imagePlanFixture, publishedPopulatedDocument } from "./fixtures/image-plan.mjs"

registerHooks({ resolve(specifier, context, nextResolve) {
  if (context.parentURL?.includes("/node_modules/")) return nextResolve(specifier, context)
  return nextResolve(specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier) ? `${specifier}.ts` : specifier, context)
} })
const { workspacePlanSaving } = await import("../src/features/cases/lib/workspace-plan-saving.ts")
const { requestCalibrationSave, requestPlanEditSave } = await import("../src/features/cases/lib/image-plan-saving.ts")
const { hasOtherImagePlanDraft } = await import("../src/features/cases/lib/image-plan-draft.ts")
const { hasWorkspaceChanges, workspacePlan } = await import("../src/features/cases/lib/workspace-plan-draft.ts")
const { applyPlanCommand } = await import("../src/features/cases/schemas/image-plan-command.schema.ts")
const { casesQueryKeys: keys } = await import("../src/features/cases/hooks/cases-query-keys.ts")

const f = imagePlanFixture(), identity = { caseId: f.caseId, imageId: f.identity.imageId }
const uuid = suffix => `00000000-0000-4000-8000-000000000${suffix}`
const A = uuid("a01"), B = uuid("b01"), C = uuid("c01")
const point = (x, y) => ({ x, y })
const line = (id, y) => ({ id, type: "LINE", start: point(0.1, y), end: point(0.4, y), label: null, visible: true, locked: false })
const moveLine = (id, y) => ({ kind: "distance-update", id, start: point(0.1, y), end: point(0.4, y) })
const createLine = (id, y) => ({ kind: "distance-create", id, start: point(0.1, y), end: point(0.4, y), label: null })
const originalFetch = globalThis.fetch, clients = []
afterEach(() => { globalThis.fetch = originalFetch; onlineManager.setOnline(true); clients.splice(0).forEach(client => client.clear()) })

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } }); clients.push(client)
  const planKey = keys.imagePlan(identity.caseId, identity.imageId)
  const server = { plan: f.publicPlan(f.persist({ base_revision: 7, document: { ...publishedPopulatedDocument(f), calibration: f.line,
    objects: [line(A, 0.1), line(C, 0.3)] } })), calls: [], patch: null }
  client.setQueryData(planKey, server.plan)
  const apply = command => { server.plan = { ...server.plan, revision: server.plan.revision + 1, document: applyPlanCommand(server.plan.document, command) } }
  globalThis.fetch = async (_url, init) => {
    server.calls.push(init.method)
    if (init.method === "PATCH") {
      const command = JSON.parse(init.body)
      const answer = await server.patch?.(command, apply)
      if (answer) return answer
      apply(command)
    }
    return Response.json(server.plan)
  }
  const saving = workspacePlanSaving(client, identity, "2000x1000")
  const height = id => workspacePlan(client, identity.caseId, identity.imageId).document.objects.find(object => object.id === id)?.start.y
  return { client, server, saving, height, planKey }
}
const refusal = (status, code, extra = {}) => Response.json({ error: { code, uncertain: false, ...extra } }, { status })
const dirty = s => hasWorkspaceChanges(s.client, identity.caseId, identity.imageId)
const tick = () => new Promise(resolve => setTimeout(resolve, 5))

test("staging performs no request and one flush saves every pending object", async () => {
  const s = setup()
  s.saving.stage([moveLine(A, 0.2)]); s.saving.stage([createLine(B, 0.5)]); s.saving.stage([moveLine(C, 0.35)])
  assert.deepEqual(s.server.calls, [])
  assert.equal(await s.saving.flush(), true)
  assert.deepEqual(s.server.calls, ["PATCH"])
  assert.deepEqual(s.server.plan.document.objects.map(object => object.start.y), [0.2, 0.35, 0.5])
  assert.equal(dirty(s), false)
  assert.equal(await s.saving.flush(), true)
  assert.deepEqual(s.server.calls, ["PATCH"])
})

test("edits made during a flush stay local until the next one", async () => {
  const s = setup()
  s.saving.stage([moveLine(A, 0.2)])
  s.server.patch = () => { s.saving.stage([moveLine(A, 0.25)]); s.saving.stage([createLine(B, 0.5)]); s.server.patch = null }
  await s.saving.flush()
  assert.deepEqual(s.server.calls, ["PATCH"])
  assert.equal(s.height(A), 0.25)
  assert.equal(s.height(B), 0.5)
  await s.saving.flush()
  assert.equal(s.server.plan.revision, 10)
  assert.equal(s.server.plan.document.objects[0].start.y, 0.25)
})

test("simultaneous flushes share one write", async () => {
  const s = setup()
  s.saving.stage([moveLine(A, 0.2)])
  assert.deepEqual(await Promise.all([s.saving.flush(), s.saving.flush()]), [true, true])
  assert.deepEqual(s.server.calls, ["PATCH"])
})

test("a definitive refusal keeps the changes and a corrected set can be sent", async () => {
  const s = setup()
  s.saving.stage([moveLine(A, 0.2)])
  s.server.patch = () => refusal(422, "VALIDATION_ERROR")
  assert.equal(await s.saving.flush(), false)
  assert.equal(s.height(A), 0.2)
  s.server.patch = null
  s.saving.stage([moveLine(A, 0.22)])
  assert.equal(await s.saving.flush(), true)
  assert.equal(s.server.plan.document.objects[0].start.y, 0.22)
})

test("a conflict with another session keeps the changes and stops sending until discarded", async () => {
  const s = setup()
  s.saving.stage([moveLine(A, 0.2)])
  s.server.patch = (_command, apply) => { apply({ ...moveLine(C, 0.9), baseRevision: 8 }); return refusal(409, "PLAN_REVISION_CONFLICT", { currentRevision: 9 }) }
  assert.equal(await s.saving.flush(), false)
  assert.equal(s.saving.getSnapshot().phase, "conflict")
  assert.equal(s.height(A), 0.2)
  s.server.calls.length = 0
  assert.equal(await s.saving.flush(), false)
  assert.deepEqual(s.server.calls, [])
  assert.equal(s.saving.discard(), true)
  assert.equal(s.height(A), 0.1)
  assert.equal(s.height(C), 0.9)
  s.server.patch = null
  s.saving.stage([moveLine(A, 0.2)])
  assert.equal(await s.saving.flush(), true)
})

test("a lost response is confirmed by reading the plan, without a second write", async () => {
  const s = setup()
  s.saving.stage([createLine(B, 0.5)])
  s.server.patch = (command, apply) => { apply(command); throw new TypeError("connection lost") }
  assert.equal(await s.saving.flush(), true)
  assert.deepEqual(s.server.calls, ["PATCH", "GET"])
  assert.equal(dirty(s), false)
})

test("a write that never arrived is read first and then repeated", async () => {
  const s = setup()
  s.saving.stage([createLine(B, 0.5)])
  s.server.patch = () => { s.server.patch = null; throw new TypeError("connection lost") }
  assert.equal(await s.saving.flush(), false)
  assert.equal(s.saving.getSnapshot().phase, "uncertain")
  s.saving.stage([moveLine(B, 0.6)])
  s.server.calls.length = 0
  assert.equal(await s.saving.flushBeforeLeavingImage(), true)
  assert.deepEqual(s.server.calls, ["GET", "PATCH", "PATCH"])
  assert.equal(s.server.plan.document.objects.at(-1).start.y, 0.6)
})

test("a repeated write that loses to its delayed first attempt is not applied twice", async () => {
  const s = setup()
  s.saving.stage([createLine(B, 0.5)])
  let late
  s.server.patch = (command, apply) => { late = () => apply(command); throw new TypeError("connection lost") }
  await s.saving.flush()
  s.server.patch = () => { late(); return refusal(409, "PLAN_REVISION_CONFLICT", { currentRevision: 9 }) }
  assert.equal(await s.saving.flush(), true)
  assert.equal(s.server.plan.document.objects.filter(object => object.id === B).length, 1)
  assert.equal(dirty(s), false)
})

test("nothing is sent while offline", async () => {
  const s = setup()
  s.saving.stage([moveLine(A, 0.2)])
  onlineManager.setOnline(false)
  assert.equal(await s.saving.flush(), false)
  assert.deepEqual(s.server.calls, [])
})

test("the direct writers refuse to run over pending workspace changes, which never block other editors", async () => {
  const s = setup(), viewerState = { version: 1, camera: null, display: { brightness: 90, contrast: 100, inverted: false } }
  s.saving.stage([moveLine(A, 0.2)])
  assert.equal(hasOtherImagePlanDraft(s.client, identity.caseId, identity.imageId, "angle"), false)
  assert.equal((await requestCalibrationSave(s.client, identity, { baseRevision: 8, calibration: f.circle })).code, "OPERATION_BLOCKED")
  assert.equal((await requestPlanEditSave(s.client, identity, { kind: "viewer-state-set", baseRevision: 8, viewerState })).code, "OPERATION_BLOCKED")
  assert.deepEqual(s.server.calls, [])
  await s.saving.flush()
  assert.equal((await requestPlanEditSave(s.client, identity, { kind: "viewer-state-set", baseRevision: 9, viewerState })).phase, "saved")
  assert.equal(workspacePlan(s.client, identity.caseId, identity.imageId).revision, 8)
})

test("a refused set is only sent again when it changes or the user asks", async () => {
  const s = setup()
  s.saving.stage([moveLine(A, 0.2)])
  s.server.patch = () => refusal(422, "VALIDATION_ERROR")
  await s.saving.flush()
  assert.equal(s.saving.getSnapshot().phase, "error")
  s.server.calls.length = 0
  s.saving.requestFlush(); await tick()
  assert.deepEqual(s.server.calls, [])
  s.server.patch = null
  assert.equal(await s.saving.flush(), true)
  assert.equal(s.saving.getSnapshot().phase, "idle")
})

test("a requested flush waits for the gesture and the connection, and returning to the scene cancels it", async () => {
  const s = setup()
  s.saving.stage([moveLine(A, 0.2)])
  s.saving.setInteractionActive(true)
  s.saving.requestFlush(); await tick()
  assert.deepEqual(s.server.calls, [])
  s.saving.cancelFlush()
  s.saving.setInteractionActive(false); await tick()
  assert.deepEqual(s.server.calls, [])
  onlineManager.setOnline(false)
  s.saving.requestFlush(); await tick()
  assert.deepEqual(s.server.calls, [])
  onlineManager.setOnline(true); await tick()
  assert.deepEqual(s.server.calls, ["PATCH"])
})

test("leaving the image drains changes made while the previous write was running", async () => {
  const s = setup()
  s.saving.stage([moveLine(A, 0.2)])
  s.server.patch = () => { s.saving.stage([moveLine(A, 0.25)]); s.server.patch = null }
  assert.equal(await s.saving.flushBeforeLeavingImage(), true)
  assert.deepEqual(s.server.calls, ["PATCH", "PATCH"])
  assert.equal(s.server.plan.document.objects[0].start.y, 0.25)
})

test("each image context has one instance, whose changes end with its matrix or its plan", async () => {
  const s = setup()
  assert.equal(workspacePlanSaving(s.client, identity, "2000x1000"), s.saving)
  s.saving.stage([moveLine(A, 0.2)])
  const resized = workspacePlanSaving(s.client, identity, "1000x1000")
  assert.notEqual(resized, s.saving)
  assert.equal(dirty(s), false)
  assert.equal(s.saving.stage([moveLine(A, 0.2)]), "unavailable")
  assert.equal(await s.saving.flush(), false)
  resized.stage([moveLine(A, 0.2)])
  s.client.removeQueries({ queryKey: s.planKey, exact: true })
  assert.equal(dirty(s), false)
  assert.equal(resized.stage([moveLine(A, 0.2)]), "unavailable")
  assert.deepEqual(s.server.calls, [])
})

test("a late response cannot reach an image context that was replaced", async () => {
  const s = setup()
  s.saving.stage([moveLine(A, 0.2)])
  s.server.patch = () => { workspacePlanSaving(s.client, identity, "1000x1000").stage([moveLine(C, 0.4)]) }
  assert.equal(await s.saving.flush(), false)
  assert.equal(s.height(C), 0.4)
  assert.equal(dirty(s), true)
})

const view = { version: 1, camera: null, display: { brightness: 120, contrast: 100, inverted: false } }

test("the view joins the measures in one write", async () => {
  const s = setup()
  s.saving.attachView({ pending: () => view, refuse: () => assert.fail("accepted view") })
  s.saving.stage([moveLine(A, 0.2)])
  assert.equal(await s.saving.flush(), true)
  assert.deepEqual(s.server.calls, ["PATCH"])
  assert.deepEqual(s.server.plan.document.viewer_state, view)
})

test("a refused view never holds the measures back", async () => {
  const s = setup()
  let refused = null
  s.saving.attachView({ pending: () => refused ? null : view, refuse: value => { refused = value } })
  s.server.patch = command => command.viewerState && refusal(422, "VALIDATION_ERROR")
  s.saving.stage([moveLine(A, 0.2)])
  assert.equal(await s.saving.flush(), true)
  assert.deepEqual(s.server.calls, ["PATCH", "PATCH"])
  assert.equal(s.server.plan.document.objects[0].start.y, 0.2)
  assert.deepEqual(refused, view)
  assert.equal(dirty(s), false)
})

test("a temporary outage is retried by the next automatic save", async () => {
  const s = setup()
  s.server.patch = () => refusal(503, "SERVICE_UNAVAILABLE")
  s.saving.stage([createLine(B, 0.5)]); s.saving.requestFlush(); await tick()
  assert.equal(dirty(s), true)
  s.server.patch = null
  s.saving.requestFlush(); await tick()
  assert.equal(dirty(s), false)
  assert.ok(s.server.plan.document.objects.some(object => object.id === B))
})

test("a failed read keeps the unsaved changes for when the radiograph opens again", async () => {
  const { imagePlanQueryOptions } = await import("../src/features/cases/lib/image-plan-query-options.ts")
  const s = setup(), online = globalThis.fetch, calls = []
  s.saving.stage([createLine(B, 0.5)])
  globalThis.fetch = async () => { calls.push("GET"); return refusal(503, "SERVICE_UNAVAILABLE") }
  const read = () => s.client.fetchQuery({ ...imagePlanQueryOptions(s.client, identity), retryDelay: 0 })
  await assert.rejects(read())
  assert.equal(calls.length, 4)
  assert.equal(s.height(B), 0.5)
  globalThis.fetch = online
  await read()
  assert.equal(s.height(B), 0.5)
  assert.equal(await s.saving.flush(), true)
  assert.ok(s.server.plan.document.objects.some(object => object.id === B))
})
