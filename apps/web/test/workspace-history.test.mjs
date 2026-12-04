import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test, { afterEach } from "node:test"
import { QueryClient } from "@tanstack/react-query"
import { imagePlanFixture, publishedPopulatedDocument } from "./fixtures/image-plan.mjs"

registerHooks({ resolve(specifier, context, nextResolve) {
  if (context.parentURL?.includes("/node_modules/")) return nextResolve(specifier, context)
  return nextResolve(specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier) ? `${specifier}.ts` : specifier, context)
} })
const { ViewerHistory } = await import("../src/features/cases/lib/viewer-history.ts")
const { workspaceHistory, clearWorkspaceHistory } = await import("../src/features/cases/lib/workspace-history.ts")
const { workspacePlan } = await import("../src/features/cases/lib/workspace-plan-draft.ts")
const { workspacePlanSaving } = await import("../src/features/cases/lib/workspace-plan-saving.ts")
const { applyPlanCommand } = await import("../src/features/cases/schemas/image-plan-command.schema.ts")
const { casesQueryKeys: keys } = await import("../src/features/cases/hooks/cases-query-keys.ts")
const f = imagePlanFixture(), identity = { caseId: f.caseId, imageId: f.identity.imageId }
const id = "00000000-0000-4000-8000-000000000abc"
const pose = { center: { x: 1000, y: 500 }, scale: 1, rotation: 0, mirrored: false }
const flush = () => new Promise(resolve => setImmediate(resolve))
const originalFetch = globalThis.fetch, clients = []
afterEach(() => { globalThis.fetch = originalFetch; clients.splice(0).forEach(client => { clearWorkspaceHistory(client, identity.caseId); client.clear() }) })
function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } }); clients.push(client)
  let plan = f.publicPlan(f.persist({ base_revision: 7, document: { ...publishedPopulatedDocument(f), calibration: f.line } }))
  const planKey = keys.imagePlan(identity.caseId, identity.imageId)
  client.setQueryData(planKey, plan)
  const history = workspaceHistory(client, identity, "2000x1000"), calls = [], cameras = []
  history.setEnabled(true); history.attachCamera(value => { cameras.push(value); return true }); history.seedCamera(pose)
  globalThis.fetch = async (_url, init) => {
    calls.push(init.method)
    if (init.method === "PATCH") {
      const command = JSON.parse(init.body)
      assert.equal(command.baseRevision, plan.revision)
      plan = { ...plan, revision: plan.revision + 1, document: applyPlanCommand(plan.document, command) }
    }
    return Response.json(plan)
  }
  return { client, history, calls, cameras, planKey, getPlan: () => plan, setPlan: value => { plan = value; client.setQueryData(planKey, value) },
    draft: (family, value) => client.setQueryData(["cases", `image-${family}-draft`, identity.caseId, identity.imageId], value),
    readDraft: family => client.getQueryData(["cases", `image-${family}-draft`, identity.caseId, identity.imageId]) }
}

test("global history interleaves channels, branches redo and preserves its cursor after failed or obsolete replay", async () => {
  const history = new ViewerHistory()
  history.record("camera", 0); history.record("clinical", []); history.record("camera", 1); history.record("clinical", ["A"])
  assert.equal(await history.step("undo", () => false), false)
  assert.equal(history.peek("undo").channel, "clinical")
  const restored = []
  assert.equal(await history.step("undo", (entry, value) => { restored.push([entry.channel, value]); return true }), true)
  assert.equal(await history.step("undo", (entry, value) => { restored.push([entry.channel, value]); return true }), true)
  assert.deepEqual(restored, [["clinical", []], ["camera", 0]])
  history.record("camera", 2); assert.equal(history.peek("redo"), null)
  let release
  const pending = history.step("undo", () => new Promise(resolve => { release = resolve }))
  assert.equal(history.busy, true); history.clear(); release(true)
  assert.equal(await pending, false); assert.equal(history.peek("undo"), null); assert.equal(history.busy, false)
})

test("undo and redo of concluded measures stay local and join the next save", async () => {
  const s = setup(), line = s.getPlan().document.objects[0], saving = workspacePlanSaving(s.client, identity, "2000x1000")
  const x = () => workspacePlan(s.client, identity.caseId, identity.imageId).document.objects[0].start.x
  saving.stage([{ kind: "distance-update", id: line.id, start: { x: 0.35, y: 0.3 }, end: line.end }]); await flush()
  assert.equal(await s.history.run("undo"), true); await flush()
  assert.equal(x(), line.start.x)
  assert.equal(await s.history.run("redo"), true); await flush()
  assert.equal(x(), 0.35)
  assert.deepEqual(s.calls, [])
  await saving.flush(); await flush()
  assert.equal(s.getPlan().document.objects[0].start.x, 0.35)
  assert.equal(s.history.getSnapshot().canUndo, true, "our own save must not clear the history")
})

test("partial placements restore locally across tool families without transport or scheduling metadata", async () => {
  for (const family of ["angle", "circle", "landmarks", "tplo"]) {
    const s = setup(), common = { baseRevision: 8, id, sessionId: "old", localSequence: 12, autosave: { sequence: 12, dueAt: 0 } }
    const first = family === "angle" ? { ...common, kind: "angle-create", label: null, placement: { step: "vertex", start: { x: 0.2, y: 0.2 } } }
      : family === "circle" ? { ...common, kind: "circle-create", label: null, placement: { step: "edge", center: { x: 0.3, y: 0.3 } } }
        : family === "landmarks" ? { ...common, kind: "landmarks-set", activePoint: "plateau_caudal", landmarks: { method: "MEDIAL_CONDYLE_CRANIAL_CRUCIATE_FULL_AXIS_V1", plateau_cranial: { x: 0.2, y: 0.2 } } }
          : family === "tplo" ? { ...common, kind: "tplo-create", label: null, rotation_degrees: 0, center: { x: 0.5, y: 0.5 }, fragment: null }
            : { ...common, kind: "line", reference: "invalid", geometry: null }
    s.draft(family, first); await flush()
    assert.equal(s.history.getSnapshot().canUndo, true, family)
    assert.equal(await s.history.run("undo"), true, family); await flush()
    assert.equal(Boolean(s.readDraft(family)), false, family)
    assert.equal(await s.history.run("redo"), true, family); await flush()
    const restored = s.readDraft(family)
    assert.equal(restored.baseRevision, 8); assert.notEqual(restored.sessionId, "old")
    assert.equal(restored.autosave, undefined); assert.deepEqual(s.calls, [])
  }
})

test("camera and clinical actions share chronology and new display changes truncate redo", async () => {
  const s = setup(), moved = { ...pose, center: { x: 1070, y: 500 }, rotation: 15 }
  s.history.recordCamera(moved)
  s.draft("angle", { kind: "angle-create", baseRevision: 8, id, label: null, placement: { step: "vertex", start: { x: 0.2, y: 0.2 } } }); await flush()
  assert.equal(await s.history.run("undo"), true); await flush(); assert.deepEqual(s.cameras, [])
  assert.equal(await s.history.run("undo"), true); await flush(); assert.deepEqual(s.cameras, [pose])
  assert.equal(await s.history.run("redo"), true); await flush(); assert.deepEqual(s.cameras, [pose, moved])
  s.client.setQueryData(keys.imageDisplaySettings(identity.caseId, identity.imageId), { brightness: 120, contrast: 100, inverted: false, mirrored: false }); await flush()
  assert.equal(s.history.getSnapshot().canRedo, false)
})

test("external input changes and matrix or query removal invalidate history; another QueryClient stays isolated", async () => {
  const s = setup(); s.history.recordCamera({ ...pose, rotation: 15 })
  s.setPlan({ ...s.getPlan(), revision: 9, document: { ...s.getPlan().document, objects: [] } }); await flush()
  assert.equal(s.history.getSnapshot().canUndo, false)
  s.history.recordCamera(pose); s.history.recordCamera({ ...pose, rotation: 30 })
  const other = new QueryClient(); clients.push(other)
  assert.equal(workspaceHistory(other, identity, "2000x1000").getSnapshot().canUndo, false)
  const replaced = workspaceHistory(s.client, identity, "1000x500")
  assert.notEqual(replaced, s.history); assert.equal(await s.history.run("undo"), false)
  replaced.setEnabled(true); replaced.attachCamera(() => true); replaced.seedCamera(pose); replaced.recordCamera({ ...pose, rotation: 30 })
  s.client.removeQueries({ queryKey: s.planKey, exact: true }); await flush()
  assert.equal(replaced.getSnapshot().canUndo, false)
})

test("partial TPLO fragment vertices keep their sequence through undo/redo and deleted or incompatible plans disable history", async () => {
  const s = setup(), draft = { kind: "tplo-create", baseRevision: 8, id, label: null, rotation_degrees: 0,
    center: { x: 0.5, y: 0.5 }, edge: { x: 0.6, y: 0.5 }, fragmentComplete: false,
    fragment: { points: [{ x: 0.2, y: 0.2 }] } }
  s.draft("tplo", draft); await flush()
  s.draft("tplo", { ...draft, fragment: { points: [...draft.fragment.points, { x: 0.8, y: 0.2 }] } }); await flush()
  assert.equal(await s.history.run("undo"), true); await flush(); assert.equal(s.readDraft("tplo").fragment.points.length, 1)
  assert.equal(await s.history.run("redo"), true); await flush(); assert.equal(s.readDraft("tplo").fragment.points.length, 2)
  assert.deepEqual(s.calls, [])
  s.client.setQueryData(keys.imageDeletion(identity.caseId, identity.imageId), { phase: "uncertain" }); await flush()
  assert.equal(await s.history.run("undo"), false)
  s.client.setQueryData(keys.imageDeletion(identity.caseId, identity.imageId), { phase: "idle" }); s.draft("tplo", null)
  const plan = structuredClone(s.getPlan()); plan.document.objects[0].end = plan.document.objects[0].start
  s.setPlan(plan); await flush()
  assert.equal(s.history.getSnapshot().reason, "unavailable")
})


test("an interrupted history receipt can be checked after the local cursor was cleared without repeating its write", async () => {
  const { historyInputs, historyChanges } = await import("../src/features/cases/schemas/image-plan-history.schema.ts")
  const s = setup(), before = structuredClone(s.getPlan().document)
  before.objects[0].start = { x: 0.1, y: 0.3 }
  const command = { kind: "history-restore", baseRevision: 7, changes: historyChanges(historyInputs(before), historyInputs(s.getPlan().document)) }
  s.history.clear()
  s.client.setQueryData(keys.imagePlanSave(identity.caseId, identity.imageId), { phase: "checking", edit: command }); await flush()
  assert.equal(s.history.getSnapshot().canCheck, true)
  assert.equal(await s.history.recover(true), true); await flush()
  assert.deepEqual(s.calls, ["GET"])
  assert.equal(s.history.getSnapshot().canUndo, false); assert.equal(s.history.getSnapshot().canRedo, false)
})
