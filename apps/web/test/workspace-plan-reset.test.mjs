import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test, { afterEach } from "node:test"
import { QueryClient } from "@tanstack/react-query"
import { imagePlanFixture, publishedPopulatedDocument } from "./fixtures/image-plan.mjs"

registerHooks({ resolve(specifier, context, nextResolve) {
  if (context.parentURL?.includes("/node_modules/")) return nextResolve(specifier, context)
  return nextResolve(specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier) ? `${specifier}.ts` : specifier, context)
} })
const { workspacePlanReset } = await import("../src/features/cases/lib/workspace-plan-reset.ts")
const { workspaceHistory } = await import("../src/features/cases/lib/workspace-history.ts")
const { applyPlanCommand } = await import("../src/features/cases/schemas/image-plan-command.schema.ts")
const { planResetMatches } = await import("../src/features/cases/schemas/image-plan-reset.schema.ts")
const { casesQueryKeys: keys } = await import("../src/features/cases/hooks/cases-query-keys.ts")
const f = imagePlanFixture(), identity = { caseId: f.caseId, imageId: f.identity.imageId }
const originalFetch = globalThis.fetch, clients = []
const resetResult = document => ({ ...document, clinical_validation: document.clinical_validation ? {
  ...document.clinical_validation, status: "DRAFT", orientation_confirmed: false, image_quality_confirmed: false,
  calibration_confirmed: false, anatomical_references_confirmed: false } : null })
const flush = () => new Promise(resolve => setImmediate(resolve))
const deferred = () => { let resolve; const promise = new Promise(yes => { resolve = yes }); return { promise, resolve } }
afterEach(() => { globalThis.fetch = originalFetch; clients.splice(0).forEach(client => client.clear()) })
function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } }); clients.push(client)
  let plan = f.publicPlan(f.persist({ base_revision: 7, document: { ...publishedPopulatedDocument(f), calibration: f.line } }))
  const planKey = keys.imagePlan(identity.caseId, identity.imageId), receiptKey = keys.imagePlanSave(identity.caseId, identity.imageId)
  client.setQueryData(planKey, plan)
  const history = workspaceHistory(client, identity, "2000x1000"), reset = workspacePlanReset(client, identity, "2000x1000")
  history.setEnabled(true); history.attachCamera(() => true)
  history.seedCamera({ center: { x: 1000, y: 500 }, scale: 1, rotation: 0, mirrored: false })
  history.recordCamera({ center: { x: 1100, y: 500 }, scale: 2, rotation: 45, mirrored: true }); reset.setEnabled(true)
  const draftKey = keys.imageDistanceDraft(identity.caseId, identity.imageId), draft = { kind: "distance-update", baseRevision: 8,
    id: plan.document.objects[0].id, geometry: { start: { x: 0.23, y: 0.31 }, end: { x: 0.4, y: 0.3 } },
    sessionId: "original-session", localSequence: 2, autosave: { sequence: 2, dueAt: 0 } }
  client.setQueryData(draftKey, draft)
  client.setQueryData(keys.imageDisplaySettings(identity.caseId, identity.imageId), { brightness: 140, contrast: 80, inverted: true, mirrored: true })
  const calls = []
  const server = async (_url, init) => {
    calls.push(init.method)
    if (init.method === "PATCH") {
      const command = JSON.parse(init.body)
      assert.deepEqual(command, { kind: "plan-reset", baseRevision: plan.revision })
      plan = { ...plan, revision: plan.revision + 1, document: resetResult(applyPlanCommand(plan.document, command)) }
    }
    return Response.json(plan)
  }
  globalThis.fetch = server
  return { client, reset, history, calls, server, planKey, receiptKey, draftKey, draft, plan: () => plan,
    update: value => { plan = value; client.setQueryData(planKey, plan) } }
}

test("reset sends one atomic intent, waits for ACK, clears all local state and cannot be undone into the old plan", async () => {
  const s = setup(), gate = deferred(), entered = deferred()
  globalThis.fetch = async (url, init) => { entered.resolve(); await gate.promise; return s.server(url, init) }
  const pending = s.reset.run(); await entered.promise
  assert.equal(await s.reset.run(), false)
  assert.equal(s.reset.getSnapshot().pending, true)
  assert.equal(s.client.getQueryData(s.planKey).document.calibration !== null, true)
  assert.equal(s.client.getQueryData(s.draftKey), null)
  gate.resolve(); assert.equal(await pending, true); await flush()
  assert.equal(s.plan().revision, 9); assert.equal(planResetMatches(s.plan().document), true)
  assert.equal(s.client.getQueryData(s.draftKey), null)
  assert.deepEqual(s.client.getQueryData(keys.imageDisplaySettings(identity.caseId, identity.imageId)), { brightness: 100, contrast: 100, inverted: false, mirrored: false })
  assert.equal(s.reset.getSnapshot().version, 1); assert.equal(s.history.getSnapshot().canUndo, false)
  assert.equal(s.reset.needsViewReset(), true)
  s.reset.acknowledgeViewReset(0); assert.equal(s.reset.needsViewReset(), true)
  s.reset.acknowledgeViewReset(1); assert.equal(s.reset.needsViewReset(), false)
  assert.equal(await s.history.run("undo"), false); assert.deepEqual(s.calls, ["PATCH"])
  const reopened = new QueryClient(); clients.push(reopened); reopened.setQueryData(s.planKey, s.plan())
  assert.equal(planResetMatches(reopened.getQueryData(s.planKey).document), true)
})

test("reset of an already empty saved plan clears local drafts without another write", async () => {
  const s = setup()
  s.update({ ...s.plan(), revision: 9, document: resetResult(applyPlanCommand(s.plan().document, { kind: "plan-reset", baseRevision: 8 })) })
  await flush(); assert.equal(await s.reset.run(), true)
  assert.deepEqual(s.calls, []); assert.equal(s.reset.getSnapshot().version, 1)
  assert.equal(s.client.getQueryData(s.draftKey), null)
})

test("lost reset response retains draft/receipt and checks GET without replaying PATCH", async () => {
  const s = setup(); let checking = false
  globalThis.fetch = async (url, init) => {
    if (init.method === "PATCH") { await s.server(url, init); throw new TypeError("lost response") }
    if (!checking) { s.calls.push("GET"); throw new TypeError("offline") }
    return s.server(url, init)
  }
  assert.equal(await s.reset.run(), false); await flush()
  assert.equal(s.reset.getSnapshot().canCheck, true); assert.equal(s.reset.getSnapshot().version, 0)
  const draft = s.client.getQueryData(s.draftKey)
  assert.deepEqual(draft.geometry, s.draft.geometry); assert.equal(draft.sessionId, s.draft.sessionId)
  assert.equal(draft.baseRevision, 8); assert.equal(draft.autosave.paused, true)
  s.client.getQueryCache().find({ queryKey: s.planKey, exact: true }).setState({ status: "error", error: new Error("last read failed") })
  checking = true; assert.equal(await s.reset.recover(true), true); await flush()
  assert.deepEqual(s.calls, ["PATCH", "GET", "GET"]); assert.equal(s.reset.getSnapshot().version, 1)
  assert.equal(s.client.getQueryData(s.draftKey), null)
})

test("definitive reset refusal retains the original input and retry never rebases it", async () => {
  const s = setup(), failed = []
  globalThis.fetch = async (_url, init) => { failed.push(JSON.parse(init.body)); return Response.json({ error: { code: "PLAN_SAVE_NOT_ALLOWED", uncertain: false } }, { status: 409 }) }
  assert.equal(await s.reset.run(), false); await flush()
  assert.equal(s.reset.getSnapshot().canRetry, true); assert.equal(s.reset.getSnapshot().canDiscard, true)
  assert.equal(s.client.getQueryData(s.draftKey).autosave.paused, true)
  s.client.getQueryCache().find({ queryKey: s.planKey, exact: true }).setState({ status: "error", error: new Error("background read failed") })
  assert.equal(await s.reset.recover(false), false); await flush()
  assert.deepEqual(failed, [{ kind: "plan-reset", baseRevision: 8 }, { kind: "plan-reset", baseRevision: 8 }])
  assert.equal(s.reset.discard(), true); assert.equal(s.reset.getSnapshot().active, false)
  assert.deepEqual(s.client.getQueryData(s.draftKey).geometry, s.draft.geometry)
  assert.equal(s.plan().document.objects.length, 2)
})

test("reset conflict keeps stale drafts explicit and never clears the newer plan or history as success", async () => {
  const s = setup(), current = { ...s.plan(), revision: 10 }
  globalThis.fetch = async (_url, init) => {
    s.calls.push(init.method)
    return init.method === "PATCH" ? Response.json({ error: { code: "PLAN_REVISION_CONFLICT", currentRevision: 10, uncertain: false } }, { status: 409 }) : Response.json(current)
  }
  assert.equal(await s.reset.run(), false); await flush()
  assert.equal(s.reset.getSnapshot().phase, "conflict"); assert.equal(s.reset.getSnapshot().version, 0)
  assert.equal(s.reset.getSnapshot().canRetry, false); assert.equal(s.reset.getSnapshot().canDiscard, true)
  assert.equal(s.client.getQueryData(s.draftKey).baseRevision, 8)
  assert.equal(s.client.getQueryData(s.planKey).revision, 10)
  assert.equal(s.client.getQueryData(s.planKey).document.objects.length, 2)
  assert.deepEqual(s.calls, ["PATCH", "GET"])
})

test("deletion locks, foreign receipts, disabled context and old matrix completion cannot reset a replacement workspace", async () => {
  const s = setup()
  s.reset.setEnabled(false); assert.equal(await s.reset.run(), false); s.reset.setEnabled(true)
  s.client.setQueryData(keys.imageDeletion(identity.caseId, identity.imageId), { phase: "uncertain" }); assert.equal(await s.reset.run(), false)
  s.client.setQueryData(keys.imageDeletion(identity.caseId, identity.imageId), { phase: "idle" })
  s.client.setQueryData(s.receiptKey, { phase: "uncertain", draft: { baseRevision: 8, calibration: f.line } }); assert.equal(await s.reset.run(), false)
  s.client.setQueryData(s.receiptKey, { phase: "idle" })
  assert.deepEqual(s.calls, [])
  s.client.setQueryData(s.receiptKey, { phase: "saving", edit: { kind: "distance-update", baseRevision: 8, id: s.draft.id, ...s.draft.geometry } })
  assert.equal(s.reset.getSnapshot().pending, false); assert.equal(await s.reset.run(), false)
  s.client.setQueryData(s.receiptKey, { phase: "idle" })
  const gate = deferred(), entered = deferred()
  globalThis.fetch = async (url, init) => { entered.resolve(); await gate.promise; return s.server(url, init) }
  const pending = s.reset.run(); await entered.promise
  const next = workspacePlanReset(s.client, identity, "1000x500")
  const display = s.client.getQueryData(keys.imageDisplaySettings(identity.caseId, identity.imageId))
  gate.resolve(); assert.equal(await pending, false); await flush()
  assert.equal(next.getSnapshot().version, 0); assert.equal(s.reset.getSnapshot().version, 0)
  assert.deepEqual(s.client.getQueryData(keys.imageDisplaySettings(identity.caseId, identity.imageId)), display)
})
