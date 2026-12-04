import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test, { afterEach } from "node:test"
import { QueryClient } from "@tanstack/react-query"
import { imagePlanFixture, publishedPopulatedDocument } from "./fixtures/image-plan.mjs"

registerHooks({ resolve(specifier, context, nextResolve) {
  if (context.parentURL?.includes("/node_modules/")) return nextResolve(specifier, context)
  return nextResolve(specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier) ? `${specifier}.ts` : specifier, context)
} })
const { workspacePlanSaving } = await import("../src/features/cases/lib/workspace-plan-saving.ts")
const { reloadWorkspace } = await import("../src/features/cases/lib/workspace-reload.ts")
const { workspacePlan } = await import("../src/features/cases/lib/workspace-plan-draft.ts")
const { applyPlanCommand } = await import("../src/features/cases/schemas/image-plan-command.schema.ts")
const { casesQueryKeys: keys } = await import("../src/features/cases/hooks/cases-query-keys.ts")

const originalFetch = globalThis.fetch, f = imagePlanFixture(), identity = { caseId: f.caseId, imageId: f.identity.imageId }
const A = "00000000-0000-4000-8000-000000000a01"
afterEach(() => { globalThis.fetch = originalFetch })

function setup(refused = false) {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } }), events = []
  let plan = f.publicPlan(f.persist({ base_revision: 7, document: { ...publishedPopulatedDocument(f), calibration: f.line, objects: [] } }))
  client.setQueryData(keys.imagePlan(identity.caseId, identity.imageId), plan)
  globalThis.fetch = async (_url, init) => {
    events.push(init.method)
    if (init.method === "PATCH" && refused) return Response.json({ error: { code: "VALIDATION_ERROR", uncertain: false } }, { status: 422 })
    if (init.method === "PATCH") plan = { ...plan, revision: plan.revision + 1, document: applyPlanCommand(plan.document, JSON.parse(init.body)) }
    return Response.json(plan)
  }
  const saving = workspacePlanSaving(client, identity, "[2000,1000]")
  saving.stage([{ kind: "distance-create", id: A, start: { x: 0.1, y: 0.1 }, end: { x: 0.4, y: 0.1 }, label: null }])
  const reload = () => reloadWorkspace(client, identity, { saving, read: async () => { events.push("read"); return true },
    visual: { finishInteraction: () => {}, discard: () => { events.push("view"); return true } } })
  return { events, reload, saved: () => plan.document, board: () => workspacePlan(client, identity.caseId, identity.imageId).document }
}

test("reloading saves what is pending and keeps the scale and the markings", async () => {
  const s = setup()
  assert.equal(await s.reload(), true)
  assert.deepEqual(s.events, ["PATCH", "read", "view"])
  for (const document of [s.saved(), s.board()]) {
    assert.deepEqual(document.objects.map(object => object.id), [A])
    assert.ok(document.calibration)
  }
})

test("a refused save keeps the board and its unsaved markings", async () => {
  const s = setup(true)
  assert.equal(await s.reload(), false)
  assert.deepEqual(s.board().objects.map(object => object.id), [A])
  assert.equal(s.events.includes("view"), false)
})
