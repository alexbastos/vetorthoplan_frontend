import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { registerHooks } from "node:module"
import test, { after, afterEach } from "node:test"
import ts from "typescript"
import { JSDOM } from "jsdom"

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost:3000" })
for (const name of ["window", "document", "navigator", "HTMLElement", "Element", "Node", "MutationObserver", "getComputedStyle"])
  Object.defineProperty(globalThis, name, { configurable: true, value: name === "getComputedStyle" ? dom.window[name].bind(dom.window) : dom.window[name] })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.requestAnimationFrame = callback => setTimeout(callback, 0)
globalThis.cancelAnimationFrame = clearTimeout
dom.window.matchMedia = () => ({ matches: true, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })

registerHooks({ resolve(specifier, context, nextResolve) {
  if (["next/image", "next/link", "next/navigation"].includes(specifier)) return nextResolve(`${specifier}.js`, context)
  if (context.parentURL?.includes("/node_modules/")) return nextResolve(specifier, context)
  if (specifier.startsWith("@/")) {
    const path = new URL(`../src/${specifier.slice(2)}`, import.meta.url)
    try { return nextResolve(`${path.href}.tsx`, context) } catch { return nextResolve(`${path.href}.ts`, context) }
  }
  if (specifier.startsWith(".") && !/\.[cm]?[jt]sx?$|\.css$/.test(specifier)) {
    try { return nextResolve(`${specifier}.tsx`, context) } catch { return nextResolve(`${specifier}.ts`, context) }
  }
  return nextResolve(specifier, context)
}, load(url, context, nextLoad) {
  // Match Next's bundler interop for its CommonJS image entry in native Node tests.
  if (url.endsWith("/next/image.js")) return { format: "module", shortCircuit: true,
    source: 'import image from "./dist/shared/lib/image-external.js"; export default image.default ?? image' }
  if (url.endsWith(".module.css")) return { format: "module", shortCircuit: true, source: "export default new Proxy({}, { get: (_, name) => name })" }
  if (url.startsWith("file:") && url.endsWith(".tsx") && !url.includes("/node_modules/")) return {
    format: "module", shortCircuit: true, source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText,
  }
  return nextLoad(url, context)
} })

const React = await import("react")
const { render, renderHook, fireEvent, cleanup, within, act, waitFor } = await import("@testing-library/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { NextIntlClientProvider } = await import("next-intl")
const { CaseFilesImportForm } = await import("../src/features/cases/components/case-files-import.tsx")
const { toast } = await import("../src/lib/notifications.ts")
const { CaseImagesList } = await import("../src/features/cases/components/case-images-list.tsx")
const { useCaseImages } = await import("../src/features/cases/hooks/use-case-images.ts")
const { useCaseIngestions } = await import("../src/features/cases/hooks/use-case-ingestions.ts")
const { casesQueryKeys: keys } = await import("../src/features/cases/hooks/cases-query-keys.ts")
const { clinicalUpload } = await import("./fixtures/clinical-upload.mjs")
const cases = JSON.parse(readFileSync(new URL("../src/i18n/messages/pt-BR/cases.json", import.meta.url), "utf8"))
const copy = cases.newCase.fileImport
const h = React.createElement
const errorToast = toast.error
afterEach(() => { cleanup(); toast.error = errorToast })
after(() => dom.window.close())

function setup() {
  const notices = [], retries = [], removals = []
  toast.error = (title, options) => { notices.push({ title, ...options }); return options.id }
  const item = { id: "upload-feedback-file", file: new File(["image"], "scan.jpg", { type: "image/jpeg" }),
    phase: "error", error: "OBJECT_NOT_FOUND", transportFailed: true, progress: null,
    completed: null, persisted: null, identity: null, sessionAttempt: null }
  const ingestion = { entries: [], imagesQuery: { data: [] }, isRefreshing: false }
  const queue = { items: [item], busy: false, addFiles() {}, retry: id => retries.push(id), removeFile: id => removals.push(id) }
  const content = () => h(NextIntlClientProvider, { locale: "pt-BR", timeZone: "UTC", messages: { cases } },
    h(CaseFilesImportForm, { caseId: "test-case", caseTitle: "Test case", ingestion, queue }))
  const view = render(content())
  return { view, item, queue, notices, retries, removals, rerender: () => view.rerender(content()) }
}

test("upload failures announce their explanation once through Sonner and leave a compact row with retry and remove", () => {
  const s = setup()
  assert.equal(s.notices.length, 1)
  assert.equal(s.notices[0].title, copy.uploadFailed)
  assert.equal(s.notices[0].description, copy.transportNotReceived)
  assert.equal(s.view.queryByText(copy.transportNotReceived), null)
  const row = s.view.container.querySelector('[data-upload-row="upload-feedback-file"]')
  assert.ok(within(row).getByText(copy.uploadFailed))
  assert.equal(row.querySelector(".lucide-circle-alert"), null)
  assert.equal(within(row).getAllByRole("button").length, 2)
  fireEvent.click(within(row).getByRole("button", { name: copy.retryFile.replace("{fileName}", s.item.file.name) }))
  fireEvent.click(within(row).getByRole("button", { name: copy.removeFile.replace("{fileName}", s.item.file.name) }))
  assert.deepEqual(s.retries, [s.item.id])
  assert.deepEqual(s.removals, [s.item.id])
  s.rerender(); s.rerender()
  assert.equal(s.notices.length, 1, "queue refreshes do not repeat the same notification")
  s.queue.items = [{ ...s.item, phase: "confirming", error: null }]
  s.rerender()
  s.queue.items = [{ ...s.item }]
  s.rerender()
  assert.equal(s.notices.length, 2, "a new failed attempt announces its outcome")
})

test("case-not-found errors use Sonner without a duplicate alert in the upload form", () => {
  const s = setup()
  s.queue.items = [{ ...s.item, error: "CASE_NOT_FOUND", transportFailed: false }]
  s.rerender()
  assert.equal(s.notices.at(-1).description, copy.sessionErrors.CASE_NOT_FOUND)
  assert.equal(s.view.queryByText(copy.sessionErrors.CASE_NOT_FOUND), null)
  assert.equal(s.view.queryByRole("alert"), null)
})

test("opening a case with only unconfirmed upload sessions offers the empty state and a new upload", () => {
  const f = clinicalUpload(), client = new QueryClient(), additions = []
  let view
  client.setQueryData(keys.images(f.caseId), [f.image])
  function Files() {
    const ingestion = useCaseIngestions(f.caseId, false)
    return h(CaseImagesList, { query: ingestion.imagesQuery, ingestion, selectedId: null,
      onAdd: () => additions.push("upload"), onSelect: () => assert.fail("a failed upload cannot be selected"), onDeleted() {} })
  }
  try {
    view = render(h(QueryClientProvider, { client },
      h(NextIntlClientProvider, { locale: "pt-BR", timeZone: "UTC", messages: { cases } }, h(Files))))
    assert.ok(view.getByText(cases.workspace.images.emptyTitle))
    assert.equal(view.queryByText(f.image.originalFilename), null)
    assert.equal(view.queryByRole("list", { name: cases.workspace.images.title }), null)
    fireEvent.click(view.getByRole("button", { name: cases.workspace.images.addRadiograph }))
    assert.deepEqual(additions, ["upload"])
    assert.deepEqual(client.getQueryData(keys.images(f.caseId)), [f.image], "display filtering preserves the session in the cache")
  } finally { view?.unmount(); client.clear() }
})

test("the case lists received images alongside failed sessions and includes a new upload after confirmation", async () => {
  const f = clinicalUpload(), next = clinicalUpload(1), client = new QueryClient()
  let unmount
  const received = ["QUARANTINED", "PROCESSING", "READY", "FAILED", "REJECTED", "CANCELLED"].map((status, index) =>
    ({ ...clinicalUpload(index + 2).image, status, completedAt: f.completed.completedAt }))
  const cancelledBeforeReceipt = { ...next.image, status: "CANCELLED" }
  const raw = [f.image, cancelledBeforeReceipt, ...received]
  client.setQueryData(keys.images(f.caseId), raw)
  const wrapper = ({ children }) => h(QueryClientProvider, { client }, children)
  try {
    const hook = renderHook(() => useCaseImages(f.caseId, false), { wrapper })
    const { result } = hook
    unmount = hook.unmount
    assert.deepEqual(result.current.data, received)
    assert.deepEqual(client.getQueryData(keys.images(f.caseId)), raw)
    const confirmed = { ...f.image, status: "QUARANTINED", completedAt: f.completed.completedAt }
    act(() => client.setQueryData(keys.images(f.caseId), [confirmed, cancelledBeforeReceipt, ...received]))
    await waitFor(() => assert.deepEqual(result.current.data, [confirmed, ...received]))
  } finally { unmount?.(); client.clear() }
})
