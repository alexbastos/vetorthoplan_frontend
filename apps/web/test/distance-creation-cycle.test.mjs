import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { registerHooks } from "node:module"
import test, { after, afterEach } from "node:test"
import ts from "typescript"
import { JSDOM } from "jsdom"
import { imagePlanFixture } from "./fixtures/image-plan.mjs"

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost:3000" })
for (const name of ["window", "document", "navigator", "HTMLElement", "Element", "MutationObserver", "Node"])
  Object.defineProperty(globalThis, name, { configurable: true, value: dom.window[name] })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const path = new URL(`../src/${specifier.slice(2)}`, import.meta.url)
    try { return nextResolve(`${path.href}.tsx`, context) } catch { return nextResolve(`${path.href}.ts`, context) }
  }
  if (!context.parentURL?.includes("/node_modules/") && specifier.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(specifier)) {
    try { return nextResolve(`${specifier}.ts`, context) } catch { return nextResolve(`${specifier}.tsx`, context) }
  }
  return nextResolve(specifier, context)
}, load(url, context, nextLoad) {
  if (url.startsWith("file:") && url.endsWith(".tsx") && !url.includes("/node_modules/")) return {
    format: "module", shortCircuit: true, source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText,
  }
  return nextLoad(url, context)
} })
const React = await import("react")
const { renderHook, waitFor, act, cleanup } = await import("@testing-library/react")
const { QueryClient, QueryClientProvider, onlineManager } = await import("@tanstack/react-query")
const { NextIntlClientProvider } = await import("next-intl")
const { useImageDistance } = await import("../src/features/cases/hooks/use-image-distance.ts")
const { useDistanceSaveActions } = await import("../src/features/cases/hooks/use-distance-save-actions.ts")
const { applyPlanCommand } = await import("../src/features/cases/schemas/image-plan-command.schema.ts")
const { distanceEditorHasChanges } = await import("../src/features/cases/lib/distance-editor.ts")
const { placeDistanceInView } = await import("../src/features/cases/lib/distance-creation-placement.ts")
const { workspaceViewerState } = await import("../src/features/cases/lib/workspace-viewer-state.ts")
const { casesQueryKeys: keys } = await import("../src/features/cases/hooks/cases-query-keys.ts")
const { toast } = await import("sonner")
const f = imagePlanFixture(), originalFetch = globalThis.fetch, clients = new Set()
const originalToasts = { success: toast.success, error: toast.error, info: toast.info }
const messages = { cases: JSON.parse(readFileSync(new URL("../src/i18n/messages/pt-BR/cases.json", import.meta.url), "utf8")) }
const image = { id: f.identity.imageId, caseId: f.caseId, status: "READY", kind: "PNG", widthPx: 2000, heightPx: 1000,
  pixelSpacingMm: null, imagerPixelSpacingMm: null }
const view = { bounds: { x: 0, y: 0, width: 2000, height: 1000 }, rotation: 0,
  image: { widthPx: 2000, heightPx: 1000 }, referenceScale: 1, platform: "desktop" }
const draftKey = keys.imageDistanceDraft(image.caseId, image.id), planKey = keys.imagePlan(image.caseId, image.id)
const receiptKey = keys.imagePlanSave(image.caseId, image.id)
const name = index => `Distance ${index}`
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done }); return { promise, resolve } }
const tick = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 30)) })
afterEach(() => { cleanup(); for (const client of clients) client.clear(); clients.clear(); onlineManager.setOnline(true)
  globalThis.fetch = originalFetch; Object.assign(toast, originalToasts) })
after(() => dom.window.close())

// Synthetic transport: tests coordination and authoritative result consumption,
// not the remote service's calculation or persistence contract.
async function setup({ objects = [], gate, fail, lostAck = false } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } })
  clients.add(client)
  let plan = f.publicPlan(f.persist({ base_revision: 2, document: { ...structuredClone(f.initial.document), calibration: f.line, objects } }))
  let active = 0, maximum = 0, viewport = structuredClone(view), blockRead = false
  const writes = [], notices = []
  for (const kind of Object.keys(originalToasts)) toast[kind] = title => { notices.push({ kind, title }); return 1 }
  globalThis.fetch = async (_url, init = {}) => {
    if (init.method !== "PATCH") { if (blockRead) throw new TypeError("synthetic lost GET"); return Response.json(plan) }
    const input = JSON.parse(init.body); writes.push(input); maximum = Math.max(maximum, ++active)
    try {
      if (writes.length === 1 && gate) await gate.promise
      if (fail) return Response.json({ error: { code: fail, uncertain: false, currentRevision: plan.revision } }, { status: fail === "PLAN_REVISION_CONFLICT" ? 409 : 422 })
      assert.equal(input.baseRevision, plan.revision)
      const document = applyPlanCommand(plan.document, input)
      const line = document.objects.find(object => object.id === input.id)
      if (line) line.measurement = { status: "CALCULATED", calibration_id: document.calibration.result.calibration_id,
        values: { length: 42.987654 }, units: { length: "mm" } }
      plan = { ...plan, revision: plan.revision + 1, updatedAt: "2026-12-01T15:00:00Z", document }
      if (lostAck) { blockRead = true; throw new TypeError("synthetic lost ACK") }
      return Response.json(plan)
    } finally { active-- }
  }
  let providerClient = client
  const wrapper = ({ children }) => React.createElement(QueryClientProvider, { client: providerClient },
    React.createElement(NextIntlClientProvider, { locale: "pt-BR", timeZone: "UTC", messages }, children))
  const hook = renderHook(({ selected = image, enabled = true, ready = true, locked = false, calibrationEditing = false } = {}) => {
    const distance = useImageDistance(selected, ready, locked, calibrationEditing, () => structuredClone(viewport))
    return { distance, actions: useDistanceSaveActions(distance, () => {}, enabled) }
  }, { wrapper, initialProps: {} })
  await waitFor(() => assert.equal(hook.result.current.distance.canCreate, true))
  return { hook, client, writes, notices, get plan() { return plan }, get maximum() { return maximum },
    setView: next => { viewport = next }, allowRead: () => { blockRead = false }, switchClient: () => {
      providerClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } })
      clients.add(providerClient); hook.rerender({})
    } }
}

const repositionView = { ...view, bounds: { x: 300, y: 100, width: 1000, height: 600 }, rotation: 37 }
const line = (index, geometry = { start: { x: 0.15, y: 0.25 }, end: { x: 0.8, y: 0.3 } }) => ({ type: "LINE",
  id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`, label: name(index), visible: true, locked: false, ...geometry })
function placeWithoutAllocation(distance, id) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis.crypto, "randomUUID")
  Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: () => assert.fail("reposition allocated an identity") })
  let result
  try { act(() => { result = distance.placeLine(id) }); return result }
  finally {
    if (descriptor) Object.defineProperty(globalThis.crypto, "randomUUID", descriptor)
    else delete globalThis.crypto.randomUUID
  }
}

test("stage 5 reposition: an incomplete create uses the view policy and retains identity, label and all saved objects", async () => {
  const previous = line(100), state = await setup({ objects: [previous] }), { hook, client } = state
  const id = line(101).id, before = structuredClone(client.getQueryData(planKey))
  state.setView(repositionView)
  act(() => client.setQueryData(draftKey, { kind: "distance-create", baseRevision: before.revision,
    id, label: "Recovered draft", geometry: null, referenceId: previous.id, sessionId: "original-session", localSequence: 0 }))
  await waitFor(() => assert.equal(hook.result.current.distance.editor?.id, id))
  const result = placeWithoutAllocation(hook.result.current.distance, id)
  assert.deepEqual(result, { status: "placed" })
  const draft = client.getQueryData(draftKey)
  assert.deepEqual(draft.geometry, placeDistanceInView(repositionView, previous).geometry)
  assert.equal(draft.id, id); assert.equal(draft.label, "Recovered draft"); assert.equal(draft.sessionId, "original-session")
  assert.equal(draft.localSequence, 1)
  assert.equal(hook.result.current.distance.command().kind, "distance-create")
  assert.equal(hook.result.current.distance.selectedId, id)
  assert.deepEqual(client.getQueryData(planKey), before)
  assert.equal(state.writes.length, 0)
})

test("stage 5 reposition: an existing target excludes itself, keeps project order and uses the last other hidden locked LINE", async () => {
  const first = line(100), previous = { ...line(101, { start: { x: 0.8, y: 0.1 }, end: { x: 0.8, y: 0.8 } }), visible: false, locked: true }
  const target = line(102), state = await setup({ objects: [first, previous, target] }), { hook, client } = state
  act(() => assert.equal(hook.result.current.distance.beginUpdate(target.id), true))
  const before = structuredClone(client.getQueryData(planKey))
  state.setView(repositionView)
  assert.equal(placeWithoutAllocation(hook.result.current.distance, target.id).status, "placed")
  const editor = structuredClone(client.getQueryData(draftKey))
  assert.deepEqual(editor.geometry, placeDistanceInView(repositionView, previous).geometry)
  assert.equal(editor.kind, "distance-update"); assert.equal(editor.id, target.id)
  assert.equal(hook.result.current.distance.command().kind, "distance-update")
  assert.deepEqual(client.getQueryData(planKey), before)
  assert.deepEqual(placeWithoutAllocation(hook.result.current.distance, target.id), { status: "unchanged" })
  assert.deepEqual(client.getQueryData(draftKey), editor)
})

for (const rotation of [37, -150]) test(`stage 5 reposition: a sole existing target uses compensated view rotation ${rotation} with no image-center fallback`, async () => {
  const target = line(100), state = await setup({ objects: [target] }), { hook, client } = state
  act(() => assert.equal(hook.result.current.distance.beginUpdate(target.id), true))
  const context = { ...repositionView, rotation }
  state.setView(context)
  assert.equal(placeWithoutAllocation(hook.result.current.distance, target.id).status, "placed")
  assert.deepEqual(client.getQueryData(draftKey).geometry, placeDistanceInView(context, null).geometry)
})

for (const platform of ["ios", "android"]) test(`stage 5 reposition: ${platform} reuses the scene-coordinate mobile offset exactly`, async () => {
  const target = line(100), state = await setup({ objects: [target] }), { hook, client } = state
  act(() => assert.equal(hook.result.current.distance.beginUpdate(target.id), true))
  const context = { ...view, bounds: { x: 400, y: 100, width: 1000, height: 600 }, referenceScale: 0.5, platform }
  state.setView(context)
  assert.equal(placeWithoutAllocation(hook.result.current.distance, target.id).status, "placed")
  assert.deepEqual(client.getQueryData(draftKey).geometry, placeDistanceInView(context, null).geometry)
})

for (const [description, context, status] of [
  ["missing view", null, "unavailable"],
  ["mismatched image matrix", { ...view, image: { widthPx: 2100, heightPx: 1000 } }, "unavailable"],
  ["invalid bounds", { ...view, bounds: { ...view.bounds, width: Number.NaN } }, "unavailable"],
  ["external points", { ...view, bounds: { x: -4000, y: 0, width: 2000, height: 1000 } }, "integration-required"],
]) test(`stage 5 reposition: ${description} preserves the existing draft, selection, plan and autosave without allocation`, async () => {
  const target = line(100), state = await setup({ objects: [target] }), { hook, client } = state
  act(() => assert.equal(hook.result.current.distance.beginUpdate(target.id), true))
  const before = structuredClone(client.getQueryData(draftKey)), saved = structuredClone(client.getQueryData(planKey))
  const receipt = structuredClone(client.getQueryData(receiptKey))
  state.setView(context)
  const result = placeWithoutAllocation(hook.result.current.distance, target.id)
  assert.equal(result.status, status)
  if (status === "integration-required") assert.deepEqual(result, placeDistanceInView(context, null))
  assert.deepEqual(client.getQueryData(draftKey), before)
  assert.deepEqual(client.getQueryData(planKey), saved)
  assert.deepEqual(client.getQueryData(receiptKey), receipt)
  assert.equal(hook.result.current.distance.selectedId, target.id)
  assert.equal(state.writes.length, 0)
})
