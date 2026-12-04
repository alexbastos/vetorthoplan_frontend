import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { registerHooks } from "node:module"
import test, { after, afterEach } from "node:test"
import ts from "typescript"
import { JSDOM } from "jsdom"
import { installViewerPaperRuntime } from "./helpers/viewer-paper-runtime.mjs"
import { imagePlanFixture } from "./fixtures/image-plan.mjs"

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost:3000" })
for (const name of ["window", "document", "navigator", "HTMLElement", "Element", "HTMLInputElement", "HTMLFormElement", "DocumentFragment", "MutationObserver", "getComputedStyle", "Node", "NodeFilter", "CustomEvent"])
  Object.defineProperty(globalThis, name, { configurable: true, value: name === "getComputedStyle" ? dom.window[name].bind(dom.window) : dom.window[name] })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.requestAnimationFrame = callback => setTimeout(callback, 0)
globalThis.cancelAnimationFrame = clearTimeout
dom.window.requestAnimationFrame = globalThis.requestAnimationFrame
dom.window.cancelAnimationFrame = globalThis.cancelAnimationFrame
const resizeObservers = new Set()
globalThis.ResizeObserver = class {
  constructor(callback) { this.callback = callback; resizeObservers.add(this) }
  resize(width, height) { this.callback([{ contentRect: { width, height } }]) }
  observe() { this.resize(1000, 700) }
  disconnect() { resizeObservers.delete(this) }
}
dom.window.PointerEvent = dom.window.MouseEvent
dom.window.HTMLElement.prototype.setPointerCapture = function () {}
dom.window.HTMLElement.prototype.hasPointerCapture = function () { return false }
dom.window.HTMLElement.prototype.scrollIntoView = function () {}

registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "paper/dist/paper-core" || specifier === "next/image") return nextResolve(`${specifier}.js`, context)
  if (specifier.endsWith(".module.css")) return nextResolve(specifier, context)
  if (specifier.startsWith("@/")) {
    const path = new URL(`../src/${specifier.slice(2)}`, import.meta.url)
    try { return nextResolve(`${path.href}.tsx`, context) } catch { return nextResolve(`${path.href}.ts`, context) }
  }
  if (context.parentURL?.includes("/node_modules/")) return nextResolve(specifier, context)
  if (specifier.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(specifier)) {
    try { return nextResolve(`${specifier}.ts`, context) } catch { return nextResolve(`${specifier}.tsx`, context) }
  }
  return nextResolve(specifier, context)
}, load(url, context, nextLoad) {
  if (url.endsWith(".module.css")) return { format: "module", shortCircuit: true, source: "export default new Proxy({}, { get: (_, name) => name })" }
  if (url.startsWith("file:") && url.endsWith(".tsx") && !url.includes("/node_modules/")) {
    return { format: "module", shortCircuit: true, source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText }
  }
  return nextLoad(url, context)
} })

const { PaperMarkerScene } = await import("../src/features/cases/lib/paper-marker-scene.ts")
const { layoutDistanceOverlay } = await import("../src/features/cases/lib/distance-overlay-layout.ts")
const runtime = installViewerPaperRuntime(dom.window, PaperMarkerScene)
const React = await import("react")
const { render, renderHook, fireEvent, waitFor, cleanup, act, within } = await import("@testing-library/react")
const { QueryClient, QueryClientProvider, QueryObserver, focusManager } = await import("@tanstack/react-query")
const { NextIntlClientProvider } = await import("next-intl")
const { UnsavedChangesGuard, useUnsavedChangesGuard } = await import("../src/components/shared/app-shell/unsaved-changes-guard.tsx")
const { CaseImageWorkspace } = await import("../src/features/cases/components/case-image-workspace.tsx")
const { CalibrationReferenceSize } = await import("../src/features/cases/components/calibration-reference-size.tsx")
const { convertReferenceUnit, referenceInMillimetres } = await import("../src/features/cases/lib/calibration-editor.ts")
const { CaseImageViewer } = await import("../src/features/cases/components/case-image-viewer.tsx")
const { CaseImageToolsPanel } = await import("../src/features/cases/components/case-image-tools-panel.tsx")
const { CaseImageDistanceValues } = await import("../src/features/cases/components/case-image-distance-values.tsx")
const { CaseImageDistanceToolbar } = await import("../src/features/cases/components/case-image-distance-toolbar.tsx")
const { CaseImageDistanceActions } = await import("../src/features/cases/components/case-image-distance-actions.tsx")
const { CaseImageAngleValueControl } = await import("../src/features/cases/components/case-image-angle-value-control.tsx")
const { selectSavedDistances } = await import("../src/features/cases/lib/distance-result.ts")
const { CaseImageDeleteAction } = await import("../src/features/cases/components/case-image-delete-action.tsx")
const { useImageCalibration } = await import("../src/features/cases/hooks/use-image-calibration.ts")
const { useImageDistance: useImageDistanceHook } = await import("../src/features/cases/hooks/use-image-distance.ts")
const { distanceEditorFromCommand } = await import("../src/features/cases/lib/distance-editor.ts")
const { applyPlanCommand } = await import("../src/features/cases/schemas/image-plan-command.schema.ts")
const { qualityFields } = await import("../src/features/cases/lib/image-quality-draft.ts")
const { hasImagePlanDraft } = await import("../src/features/cases/lib/image-plan-draft.ts")
const { casesQueryKeys: keys } = await import("../src/features/cases/hooks/cases-query-keys.ts")
const { requestCalibrationSave, requestPlanEditSave, checkImagePlanSave } = await import("../src/features/cases/lib/image-plan-saving.ts")
const { requestImageDeletion } = await import("../src/features/cases/lib/image-deletion.ts")
const { requestCaseDeletion } = await import("../src/features/cases/lib/case-deletion.ts")
const { calibrationProductState } = await import("../src/features/cases/lib/calibration-product-state.ts")
const { toast } = await import("sonner")
const { Toaster } = await import("../src/components/ui/sonner.tsx")
const originalToasts = { success: toast.success, error: toast.error, info: toast.info }
const messages = { cases: JSON.parse(readFileSync(new URL("../src/i18n/messages/pt-BR/cases.json", import.meta.url), "utf8")),
  common: JSON.parse(readFileSync(new URL("../src/i18n/messages/pt-BR/common.json", import.meta.url), "utf8")) }
const h = React.createElement
const ready = view => runtime.ready(view, { waitFor, act, assert })
const frame = () => act(async () => { await new Promise(resolve => window.requestAnimationFrame(resolve)) })
const f = imagePlanFixture()
const initial = f.publicPlan(f.initial)
const image = { id: f.identity.imageId, caseId: f.caseId, status: "READY", kind: "PNG", widthPx: 2000, heightPx: 1000,
  previewAvailable: true, previewWidthPx: 1600, previewHeightPx: 800, pixelSpacingMm: null, imagerPixelSpacingMm: null,
  originalFilename: "reference.png", displayName: null }
function distancePlacementFixture(selectedImage, overrides = {}) {
  return { bounds: { x: 0, y: 0, width: selectedImage.widthPx, height: selectedImage.heightPx }, rotation: 0,
    image: { widthPx: selectedImage.widthPx, heightPx: selectedImage.heightPx }, referenceScale: 1, platform: "desktop", ...overrides }
}
function useImageDistance(selectedImage, previewReady, caseLocked, calibrationEditing = false,
  readPlacementView = () => distancePlacementFixture(selectedImage)) {
  return useImageDistanceHook(selectedImage, previewReady, caseLocked, calibrationEditing, readPlacementView)
}
function captureRandomUUID(work) {
  const cryptoObject = globalThis.crypto, descriptor = Object.getOwnPropertyDescriptor(cryptoObject, "randomUUID")
  let calls = 0
  Object.defineProperty(cryptoObject, "randomUUID", { configurable: true, value: () => { calls++; throw new Error("unexpected UUID allocation") } })
  try { return { value: work(), calls: () => calls } }
  finally {
    if (descriptor) Object.defineProperty(cryptoObject, "randomUUID", descriptor)
    else delete cryptoObject.randomUUID
  }
}
const clients = new Set(), originalFetch = globalThis.fetch
afterEach(() => { cleanup(); runtime.setMode("ready"); for (const client of clients) client.clear(); clients.clear(); globalThis.fetch = originalFetch; Object.assign(toast, originalToasts) })
after(() => { runtime.restore(); dom.window.close() })
function client() { const value = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } }); clients.add(value); return value }
function wrapper(queryClient) { return ({ children }) => h(QueryClientProvider, { client: queryClient }, children) }
const deferred = () => { let resolve; const promise = new Promise(yes => { resolve = yes }); return { promise, resolve } }
function backend(dimensions = image) {
  let persisted = initial
  const calls = []
  return { calls, get persisted() { return persisted }, set persisted(value) { persisted = value },
    fetch: async (url, init = {}) => {
      calls.push({ url, method: init.method ?? "GET", body: init.body ? JSON.parse(init.body) : undefined })
      if (url.endsWith("/preview")) return Response.json({ url: "https://storage.example/preview.png", mediaType: "image/png", widthPx: dimensions.previewWidthPx, heightPx: dimensions.previewHeightPx, expiresAt: new Date(Date.now() + 600000).toISOString() })
      if (init.method === "PATCH") {
        const input = JSON.parse(init.body)
        if (input.baseRevision !== persisted.revision) return Response.json({ error: { code: "PLAN_REVISION_CONFLICT", uncertain: false, currentRevision: persisted.revision } }, { status: 409 })
        persisted = { ...persisted, revision: persisted.revision + 1, updatedAt: "2026-10-27T15:00:00Z",
          document: input.kind === "radiographic-quality" ? { ...persisted.document, radiographic_quality: input.quality }
            : applyPlanCommand(persisted.document, input) }
        return Response.json(persisted)
      }
      if (init.method !== "PUT") return Response.json(persisted)
      const input = JSON.parse(init.body), calibration = input.calibration
      const length = calibration.kind === "REFERENCE_LINE"
        ? Math.hypot((calibration.end.x - calibration.start.x) * dimensions.widthPx, (calibration.end.y - calibration.start.y) * dimensions.heightPx)
        : 2 * Math.hypot((calibration.edge.x - calibration.center.x) * dimensions.widthPx, (calibration.edge.y - calibration.center.y) * dimensions.heightPx)
      const document = applyPlanCommand(persisted.document, input)

      persisted = { ...persisted, revision: input.baseRevision + 1, updatedAt: "2026-10-26T15:00:00Z", document: { ...document,
        calibration: { ...calibration, result: { calibration_id: "b".repeat(64), reference_length_px: length, mm_per_pixel: (calibration.known_length_mm ?? calibration.known_diameter_mm) / length } } } }
      return Response.json(persisted)
    } }
}
function NavigationProbe({ navigate }) {
  const { requestNavigation } = useUnsavedChangesGuard()
  return h("button", { onClick: () => requestNavigation(navigate) }, "Navigate")
}
function Workspace({ queryClient, selected = image, navigate, actions = null, introduction = false, caseLocked = false }) {
  const [section, setSection] = React.useState("images")
  // Existing interaction fixtures represent a workspace whose guide was read.
  const guideKey = keys.imageCalibrationIntroduction(selected.caseId, selected.id)
  if (!introduction && queryClient.getQueryData(guideKey) === undefined) queryClient.setQueryData(guideKey, true)
  return h(QueryClientProvider, { client: queryClient }, h(NextIntlClientProvider, { locale: "pt-BR", timeZone: "UTC", messages },
    h(UnsavedChangesGuard, null, h(CaseImageWorkspace, { key: selected.id, image: selected, activeSection: section, onSectionChange: setSection,
      caseContext: "Case details", imageList: "Image list", imageActions: null, caseLocked }),
    navigate ? h(NavigationProbe, { navigate }) : null, actions)))
}

async function referenceInput(view, name) {
  await view.findByRole("slider", { name })
  if (!view.queryByRole("textbox", { name })) fireEvent.click(view.getByRole("button", { name: "Outro valor" }))
  return view.getByRole("textbox", { name })
}

async function chooseUnit(view, unit) {
  fireEvent.keyDown(view.getByRole("combobox", { name: "Unidade de medida" }), { key: "ArrowDown" })
  const option = await view.findByRole("option", { name: unit, exact: true })
  fireEvent.keyDown(option, { key: "Enter" })
  await waitFor(() => assert.equal(view.queryByRole("listbox"), null))
}

async function acknowledgeRecalibration(view) {
  const copy = messages.cases.workspace.calibration.introduction
  const popup = view.queryByRole("dialog", { name: copy.title })
  if (popup?.textContent.includes(copy.recalibrationDescription)) {
    fireEvent.click(view.getByRole("button", { name: copy.confirm }))
    await waitFor(() => assert.equal(view.queryByRole("dialog", { name: copy.title }), null))
  }
}

async function openCalibration(view, { confirmRecalibration = true } = {}) {
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await openPanelMenu(view)
  await waitFor(() => assert.equal(view.getByRole("button", { name: messages.cases.workspace.image.title, exact: true }).disabled, false))
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.image.title, exact: true }))
  let action
  await waitFor(() => {
    action = view.queryByRole("button", { name: messages.cases.workspace.image.calibrate, exact: true })
      ?? view.queryByRole("button", { name: messages.cases.workspace.image.recalibrate, exact: true })
    assert.ok(action && !action.disabled)
  })
  fireEvent.click(action)
  if (confirmRecalibration) await acknowledgeRecalibration(view)
}

async function editingWorkspace(view) {
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await openCalibration(view)
  fireEvent.change(await referenceInput(view, "Comprimento real"), { target: { value: "25" } })
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.place }))
}

const imageCopy = messages.cases.workspace.image
const toolsCopy = messages.cases.workspace.tools

test("custom circle diameter converts 2.55 cm and 25.5 mm exactly and the five millimetre ruler never rewrites custom precision", async () => {
  let current
  function Size() {
    const [editor, setEditor] = React.useState({ baseRevision: 0, kind: "circle", geometry: null, reference: "2,55", unit: "cm" })
    current = editor
    return h(CalibrationReferenceSize, { disabled: false, editor,
      onReferenceChange: reference => setEditor(value => ({ ...value, reference })),
      onUnitChange: unit => setEditor(value => ({ ...value, unit, reference: convertReferenceUnit(value.reference, value.unit, unit) })) })
  }
  const view = render(h(NextIntlClientProvider, { locale: "pt-BR", messages }, h(Size)))
  assert.equal(view.getByRole("textbox", { name: "Diâmetro real" }).value, "2,55")
  assert.equal(view.getByRole("slider", { name: "Diâmetro real" }).value, "2.5")
  assert.equal(referenceInMillimetres(current.reference, current.unit), 25.5)
  await chooseUnit(view, "mm")
  assert.equal(view.getByRole("textbox", { name: "Diâmetro real" }).value, "25.5")
  fireEvent.change(view.getByRole("textbox", { name: "Diâmetro real" }), { target: { value: "25,5123456789012" } })
  const expected = referenceInMillimetres(current.reference, current.unit)
  fireEvent.click(view.getByRole("button", { name: "Outro valor" }))
  assert.equal(view.queryByRole("textbox"), null)
  assert.equal(referenceInMillimetres(current.reference, current.unit), expected)
  fireEvent.click(view.getByRole("button", { name: "Outro valor" }))
  await chooseUnit(view, "cm")
  assert.equal(referenceInMillimetres(current.reference, current.unit), expected)
  await chooseUnit(view, "mm")
  assert.equal(view.getByRole("textbox", { name: "Diâmetro real" }).value, String(expected))
  assert.equal(view.getByRole("slider", { name: "Diâmetro real" }).value, "2.5")
  assert.equal(referenceInMillimetres(current.reference, current.unit), expected)
})

test("calibration completion fits only after its valid acknowledgement and autosaves the initial distance", async () => {
  const server = backend(), queryClient = client(), entered = deferred(), gate = deferred()
  globalThis.fetch = async (url, init) => {
    if (init?.method === "PUT") { entered.resolve(); await gate.promise }
    return server.fetch(url, init)
  }
  const view = render(h(Workspace, { queryClient }))
  await ready(view); await openCalibration(view)
  fireEvent.click(await view.findByRole("button", { name: messages.cases.workspace.calibration.circle, exact: true }))
  fireEvent.change(await referenceInput(view, "Diâmetro real"), { target: { value: "25,5" } })
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.place }))
  const draftKey = keys.imageCalibrationDraft(image.caseId, image.id)
  const geometry = structuredClone(queryClient.getQueryData(draftKey).geometry)
  const dial = view.getByRole("slider", { name: messages.cases.workspace.viewer.rotate })
  fireEvent.keyDown(dial, { key: "ArrowRight" }); fireEvent.keyUp(window, { key: "ArrowRight" })
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.viewer.zoomIn })); await frame()
  const surface = view.container.querySelector("[data-calibration-viewport]"), canvas = surface.querySelector("canvas")
  const scope = runtime.getScope(canvas), before = runtime.matrix(view)
  await act(async () => {
    fireEvent.click(view.getByRole("button", { name: "Confirmar calibração" }))
    await entered.promise
  })
  await frame()
  assert.equal(runtime.matrix(view), before)
  assert.deepEqual(queryClient.getQueryData(draftKey).geometry, geometry)
  assert.equal(scope.project.getItem({ name: "active-marker" }).visible, true)
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)) ?? null, null)
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 0)
  await act(async () => gate.resolve())
  await waitFor(() => assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "true"))
  await frame()
  assert.equal(surface.querySelector("canvas"), canvas)
  assert.equal(scope.project.getItem({ name: "calibration-circle" }).visible, false)
  assert.equal(queryClient.getQueryData(draftKey), null)
  assert.deepEqual(server.persisted.document.objects, [])
  const distanceDraft = queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id))
  assert.ok(["distance-create", "distance-update"].includes(distanceDraft.kind))
  assert.equal(distanceDraft.untouched, undefined)
  const distanceId = distanceDraft.id
  const officialFactor = server.persisted.document.calibration.result.mm_per_pixel
  const bounds = scope.view.bounds, halfLength = Math.min(bounds.width, bounds.height) / 6
  const radians = -scope.view.matrix.rotation * Math.PI / 180
  const dx = -Math.sin(radians) * halfLength, dy = Math.cos(radians) * halfLength
  const sourceGeometry = { start: { x: distanceDraft.geometry.start.x * image.widthPx, y: distanceDraft.geometry.start.y * image.heightPx },
    end: { x: distanceDraft.geometry.end.x * image.widthPx, y: distanceDraft.geometry.end.y * image.heightPx } }
  assert.ok(Math.abs(sourceGeometry.start.x - (bounds.center.x - dx)) < 1e-8)
  assert.ok(Math.abs(sourceGeometry.start.y - (bounds.center.y - dy)) < 1e-8)
  assert.ok(Math.abs(sourceGeometry.end.x - (bounds.center.x + dx)) < 1e-8)
  assert.ok(Math.abs(sourceGeometry.end.y - (bounds.center.y + dy)) < 1e-8)
  const center = scope.view.viewToProject({ x: 500, y: 350 })
  assert.ok(Math.abs(center.x - 1000) < 1e-8 && Math.abs(center.y - 500) < 1e-8)
  assert.ok(Math.abs(scope.view.matrix.rotation - 1) < 1e-8)
  assert.notEqual(runtime.matrix(view), before)
  const fitted = runtime.matrix(view)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.viewer.zoomIn })); await frame()
  const afterZoom = runtime.matrix(view)
  assert.notEqual(afterZoom, fitted)
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 650)) })
  assert.equal(runtime.matrix(view), afterZoom)
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
  assert.equal(server.persisted.document.calibration.result.mm_per_pixel, officialFactor)
  assert.ok(server.persisted.document.objects.some(object => object.type === "LINE" && object.id === distanceId))
})

test("a calibration acknowledgement from an older panel entry cannot fit the camera or reopen Tools", async () => {
  const server = backend(), queryClient = client(), entered = deferred(), gate = deferred()
  globalThis.fetch = async (url, init) => {
    if (init?.method === "PUT") { entered.resolve(); await gate.promise }
    return server.fetch(url, init)
  }
  const view = render(h(Workspace, { queryClient }))
  await openCalibration(view)
  fireEvent.change(await referenceInput(view, "Comprimento real"), { target: { value: "25,5" } })
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.place }))
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.viewer.zoomIn })); await frame()
  const before = runtime.matrix(view)
  await act(async () => {
    fireEvent.click(view.getByRole("button", { name: "Confirmar calibração" }))
    await entered.promise
  })
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.sidebar.title, exact: true }))
  await act(async () => gate.resolve())
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "saved"))
  await frame()
  assert.equal(view.getByRole("button", { name: messages.cases.workspace.sidebar.title, exact: true }).getAttribute("aria-pressed"), "true")
  assert.equal(runtime.matrix(view), before)
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)) ?? null, null)
  assert.deepEqual(server.persisted.document.objects, [])
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 0)
})

test("calibration confirmation waits for the active pointer or keyboard preview to finish before capturing its geometry", async () => {
  for (const input of ["pointer", "keyboard"]) {
    const server = backend(), queryClient = client()
    globalThis.fetch = server.fetch
    const view = render(h(Workspace, { queryClient }))
    await editingWorkspace(view); await ready(view)
    const surface = view.container.querySelector("[data-calibration-viewport]")
    const scope = runtime.getScope(surface.querySelector("canvas")), start = scope.view.projectToView({ x: 1000, y: 500 })
    const button = view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save })
    const draftKey = keys.imageCalibrationDraft(image.caseId, image.id), before = structuredClone(queryClient.getQueryData(draftKey).geometry)
    if (input === "pointer") {
      fireEvent.pointerDown(surface, { button: 0, clientX: start.x, clientY: start.y })
      fireEvent.pointerMove(surface, { clientX: start.x + 20, clientY: start.y + 10 })
    } else fireEvent.keyDown(surface, { key: "ArrowRight" })
    await frame()
    assert.deepEqual(queryClient.getQueryData(draftKey).geometry, before)
    assert.equal(button.disabled, true, `${input} preview must block calibration confirmation`)
    fireEvent.click(button)
    await frame()
    assert.equal(server.calls.filter(call => call.method === "PUT").length, 0)
    if (input === "pointer") fireEvent.pointerUp(surface, { clientX: start.x + 20, clientY: start.y + 10 })
    else fireEvent.keyUp(window, { key: "ArrowRight" })
    await waitFor(() => assert.equal(button.disabled, false))
    const geometry = structuredClone(queryClient.getQueryData(draftKey).geometry)
    assert.notDeepEqual(geometry, before)
    fireEvent.click(button)
    await waitFor(() => assert.equal(server.calls.filter(call => call.method === "PUT").length, 1))
    const sent = server.calls.find(call => call.method === "PUT").body.calibration
    assert.deepEqual({ kind: sent.kind, start: sent.start, end: sent.end }, geometry)
    await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "saved"))
    view.unmount()
  }
})

test("a calibration read retry from an older QueryClient cannot open the editor in a replacement session", async () => {
  const server = backend(), first = client(), replacement = client(), entered = deferred(), gate = deferred()
  let reads = 0
  globalThis.fetch = async (url, init) => {
    if (url.endsWith("/plan") && init?.method !== "PUT" && init?.method !== "PATCH") {
      reads++
      if (reads === 1) return Response.json({ error: { code: "SERVICE_UNAVAILABLE" } }, { status: 503 })
      if (reads === 2) { entered.resolve(); await gate.promise; return Response.json(initial) }
    }
    return server.fetch(url, init)
  }
  const view = render(h(Workspace, { queryClient: first }))
  await openImageOptions(view)
  await waitFor(() => assert.equal(first.getQueryState(keys.imagePlan(image.caseId, image.id)).status, "error"))
  const observer = new QueryObserver(first, { queryKey: keys.imagePlan(image.caseId, image.id), enabled: false })
  const release = observer.subscribe(() => {})
  await act(async () => {
    fireEvent.click(view.getByRole("button", { name: imageCopy.calibrate, exact: true }))
    await entered.promise
  })
  view.rerender(h(Workspace, { queryClient: replacement }))
  await waitFor(() => assert.ok(view.queryByRole("button", { name: imageCopy.calibrate, exact: true })))
  await ready(view)
  await act(async () => gate.resolve())
  await waitFor(() => assert.equal(first.getQueryState(keys.imagePlan(image.caseId, image.id)).fetchStatus, "idle"))
  assert.equal(first.getQueryState(keys.imagePlan(image.caseId, image.id)).status, "success")
  release()
  await frame()
  assert.ok(view.getByRole("heading", { name: imageCopy.title, exact: true }))
  assert.ok(view.getByRole("button", { name: imageCopy.calibrate, exact: true }))
  assert.equal(view.queryByRole("slider", { name: messages.cases.workspace.calibration.remote.length }), null)
  assert.equal(view.queryByRole("dialog"), null)
  assert.equal(replacement.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)) ?? null, null)
  assert.equal(server.calls.filter(call => call.method !== "GET").length, 0)
})

async function openToolsMeasurements(view) {
  await openPanelMenu(view)
  if (view.queryByRole("heading", { name: toolsCopy.measurements, exact: true })) {
    await view.findByRole("region", { name: toolsCopy.measurements, exact: true })
    return
  }
  const tools = view.getByRole("button", { name: toolsCopy.title, exact: true })
  if (tools.getAttribute("aria-pressed") !== "true") fireEvent.click(tools)
  if (!view.queryByRole("heading", { name: toolsCopy.measurements, exact: true })) {
    const measurements = view.queryByRole("button", { name: toolsCopy.measurements, exact: true })
    if (measurements) fireEvent.click(measurements)
  }
  await view.findByRole("heading", { name: toolsCopy.measurements, exact: true })
  await view.findByRole("region", { name: toolsCopy.measurements, exact: true })
}
async function openImageOptions(view) {
  await waitFor(() => assert.ok(view.queryByRole("img")))
  // A remount can renew the signed URL; decode the resulting image, not a stale
  // cached element that React will replace after the metadata promise settles.
  await act(async () => {})
  fireEvent.load(view.getByRole("img"))
  await openPanelMenu(view)
  await waitFor(() => assert.equal(view.getByRole("button", { name: imageCopy.title, exact: true }).disabled, false))
  fireEvent.click(view.getByRole("button", { name: imageCopy.title, exact: true }))
  await view.findByRole("slider", { name: imageCopy.brightness })
}

async function openPanelMenu(view) {
  if (view.queryByRole("group", { name: messages.cases.workspace.panel.navigation })) return
  const menu = await view.findByRole("button", { name: messages.cases.workspace.panel.menu, exact: true })
  await waitFor(() => assert.equal(menu.disabled, false))
  fireEvent.click(menu)
}

async function savedImageOptions(view) {
  // An initial measure request may hand off to Tools; explicit recalibration
  // remains in the image summary. Adjustment tests accept either completion.
  await waitFor(() => assert.ok(view.queryByRole("button", { name: imageCopy.recalibrate, exact: true })
    || view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed") === "true"))
  await openImageOptions(view)
}

test("Files lists uploads and Image opens adjustments before calibration, without starting an edit or API write", async () => {
  const server = backend(), queryClient = client(); let navigated = 0
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient, introduction: true, navigate: () => navigated++ }))
  assert.equal(view.getByRole("button", { name: messages.cases.workspace.images.title }).textContent, "")
  assert.equal(view.getByRole("button", { name: messages.cases.workspace.images.title }).getAttribute("aria-pressed"), "true")
  await openImageOptions(view)
  assert.equal(view.queryByRole("dialog"), null)
  assert.equal(view.queryByRole("slider", { name: "Comprimento real" }), null)
  assert.equal(Boolean(view.container.querySelector("[data-calibration-viewport] svg line")), false)
  assert.ok(view.getByRole("button", { name: imageCopy.calibrate }))
  const mirror = view.getByRole("button", { name: imageCopy.mirror })
  assert.equal(mirror.getAttribute("aria-pressed"), "false")
  const raster = view.getByRole("img"), source = raster.src
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  assert.ok(viewport.classList.contains("bg-[var(--case-viewer-canvas)]"))
  fireEvent.change(view.getByRole("slider", { name: imageCopy.brightness }), { target: { value: "145" } })
  fireEvent.change(view.getByRole("slider", { name: imageCopy.contrast }), { target: { value: "80" } })
  fireEvent.click(view.getByRole("switch", { name: imageCopy.invert }))
  fireEvent.click(mirror)
  assert.equal(mirror.getAttribute("aria-pressed"), "true")
  assert.ok(raster.parentElement.style.transform.endsWith("scaleX(-1)"))
  fireEvent.click(mirror)
  assert.equal(mirror.getAttribute("aria-pressed"), "false")
  assert.equal(raster.parentElement.style.transform.includes("scaleX(-1)"), false)
  fireEvent.click(mirror)
  assert.equal(raster.style.filter, "brightness(145%) contrast(80%) invert(1)")
  assert.ok(viewport.classList.contains("bg-[var(--case-viewer-canvas-inverted)]"))
  assert.ok(viewport.closest("section").classList.contains("bg-[var(--case-viewer-canvas-inverted)]"))
  assert.ok(view.getByRole("toolbar").classList.contains("bg-[var(--color-obsidian)]"))
  assert.equal(viewport.classList.contains("bg-[var(--case-viewer-canvas)]"), false)
  assert.equal(viewport.querySelector("svg").style.filter, "")
  assert.equal(raster.src, source)
  assert.equal(hasImagePlanDraft(queryClient, image.caseId, image.id), false)
  const unload = new dom.window.Event("beforeunload", { cancelable: true }); window.dispatchEvent(unload)
  assert.equal(unload.defaultPrevented, false)
  const resetDisplay = view.getByRole("button", { name: imageCopy.reset })
  assert.equal(within(resetDisplay.closest("section")).getByRole("button", { name: imageCopy.title, exact: true }).getAttribute("aria-pressed"), "true")
  fireEvent.click(resetDisplay)
  assert.equal(raster.style.filter, "brightness(100%) contrast(100%)")
  assert.ok(viewport.classList.contains("bg-[var(--case-viewer-canvas)]"))
  assert.ok(viewport.closest("section").classList.contains("bg-[var(--case-viewer-shell)]"))
  assert.equal(viewport.classList.contains("bg-[var(--case-viewer-canvas-inverted)]"), false)
  assert.equal(view.getByRole("switch", { name: imageCopy.invert }).getAttribute("aria-checked"), "false")
  assert.equal(mirror.getAttribute("aria-pressed"), "false")
  assert.equal(raster.parentElement.style.transform.includes("scaleX(-1)"), false)
  fireEvent.click(view.getByRole("button", { name: "Navigate" }))
  assert.equal(navigated, 1); assert.equal(view.queryByRole("alertdialog"), null)
  assert.equal(server.calls.some(call => call.method === "PUT" || call.method === "PATCH"), false)
})

test("calibrated Image opens its summary, hides the reference, and explicit recalibration can be cancelled without changing its saved scale", async () => {
  const server = backend(), queryClient = client()
  // An old session may still have this removed preference enabled.
  queryClient.setQueryData(keys.imageDisplaySettings(image.caseId, image.id), { brightness: 100, contrast: 100, inverted: false, mirrored: false, showReference: true })
  server.persisted = f.publicPlan(f.persist({ base_revision: 0, document: { ...f.initial.document, calibration: f.circle } }))
  const persisted = structuredClone(server.persisted)
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient, introduction: true }))
  await openImageOptions(view)
  assert.ok(view.getByRole("button", { name: imageCopy.recalibrate }))
  assert.match(view.getByLabelText(messages.cases.workspace.calibration.savedScale).textContent, /mm\/px/)
  assert.equal(view.queryByRole("button", { name: "Confirmar calibração" }), null)
  await ready(view)
  const marker = runtime.item(view, "active-marker")
  assert.equal(marker.visible, false)
  assert.equal(view.queryByRole("switch", { name: "Mostrar referência" }), null)
  assert.equal(view.queryByText("Referência da calibração"), null)
  fireEvent.click(view.getByRole("button", { name: imageCopy.recalibrate }))
  await acknowledgeRecalibration(view)
  assert.equal(view.queryByRole("dialog"), null)
  const panel = within(view.getByRole("complementary", { name: messages.cases.workspace.panel.region }))
  assert.ok(panel.getByRole("button", { name: imageCopy.mirror, exact: true }))
  assert.ok(panel.getByRole("heading", { name: imageCopy.orientation, exact: true }))
  assert.equal(panel.queryByRole("switch", { name: imageCopy.invert, exact: true }), null)
  assert.equal(panel.queryByRole("button", { name: messages.cases.workspace.calibration.reset, exact: true }), null)
  assert.equal(panel.queryByRole("button", { name: imageCopy.reset, exact: true }), null)
  assert.equal(panel.getByRole("button", { name: messages.cases.workspace.calibration.update, exact: true }).textContent, messages.cases.workspace.calibration.actions.update)
  const calibrationDraft = structuredClone(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)))
  const mirror = panel.getByRole("button", { name: imageCopy.mirror, exact: true })
  fireEvent.click(mirror)
  assert.equal(mirror.getAttribute("aria-pressed"), "true")
  assert.deepEqual(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), calibrationDraft)
  fireEvent.click(mirror)
  assert.equal(view.getByRole("button", { name: "Círculo", exact: true }).getAttribute("aria-pressed"), "true")
  fireEvent.change(await referenceInput(view, "Diâmetro real"), { target: { value: "30" } })
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.cancelEditing, exact: true }))
  assert.ok(view.getByRole("heading", { name: imageCopy.title, exact: true }))
  assert.ok(view.getByRole("button", { name: imageCopy.recalibrate }))
  assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), null)
  assert.deepEqual(server.persisted, persisted)
  assert.equal(marker.visible, false)
  assert.equal(server.calls.some(call => call.method === "PUT"), false)
  await openCalibration(view)
  assert.equal((await referenceInput(view, "Diâmetro real")).value, String(f.circle.known_diameter_mm))
  assert.equal(runtime.item(view, "calibration-circle").position.x, f.circle.center.x * image.widthPx)
  assert.deepEqual(server.persisted, persisted)
})

test("line calibration opens Tools only after acknowledgement and preserves image adjustments when returning to Image", async () => {
  const server = backend(), queryClient = client(), entered = deferred(), barrier = deferred()
  globalThis.fetch = async (url, init) => {
    if (init?.method === "PUT") { entered.resolve(); await barrier.promise }
    return server.fetch(url, init)
  }
  const view = render(h(Workspace, { queryClient }))
  try {
    await openImageOptions(view)
    fireEvent.change(view.getByRole("slider", { name: imageCopy.brightness }), { target: { value: "120" } })
    await editingWorkspace(view)
    assert.ok(view.getByRole("button", { name: toolsCopy.title, exact: true }))
    fireEvent.click(view.getByRole("button", { name: "Confirmar calibração" }))
    await entered.promise
    assert.ok(view.getByRole("button", { name: toolsCopy.title, exact: true }))
    assert.ok(view.getByRole("heading", { name: messages.cases.workspace.calibration.title, exact: true }))
    assert.ok(view.container.querySelector("[data-calibration-viewport] svg line"))
    await waitFor(() => assert.equal(view.getByRole("button", { name: messages.cases.workspace.calibration.cancelEditing, exact: true }).disabled, true))
    await act(async () => barrier.resolve())
    await waitFor(() => assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "true"))
    await savedImageOptions(view)
    assert.ok(view.getByRole("button", { name: toolsCopy.title, exact: true }))
    assert.ok(view.getByRole("heading", { name: imageCopy.title, exact: true }))
    assert.equal(view.queryByRole("slider", { name: "Comprimento real" }), null)
    assert.equal(view.queryByRole("button", { name: "Marcar referência" }), null)
    assert.equal(view.container.querySelector("[data-calibration-handle]"), null)
    assert.ok(!view.container.querySelector("[data-distance-id] text"))
    assert.equal(view.queryByRole("switch", { name: "Mostrar referência" }), null)
    assert.equal(view.getByRole("slider", { name: imageCopy.brightness }).value, "120")
    assert.ok(view.getByRole("img").style.filter.startsWith("brightness(120%)"))
  } finally { barrier.resolve() }
})

test("display settings survive a workspace remount and preview renewal but stay isolated by image and organization", async () => {
  const server = backend(), queryClient = client(), other = { ...image, id: "00000000-0000-4000-8000-000000000991" }
  // A workspace already open before this option existed has no mirrored field.
  queryClient.setQueryData(keys.imageDisplaySettings(image.caseId, image.id), { brightness: 100, contrast: 100, inverted: false, showReference: false })
  let renewed = false
  globalThis.fetch = async (url, init) => {
    if (url.includes(other.id) && url.endsWith("/plan")) return Response.json({ ...initial, imageId: other.id })
    const response = await server.fetch(url, init)
    return renewed && url.endsWith("/preview") ? Response.json({ ...await response.json(), url: "https://storage.example/renewed-display.png" }) : response
  }
  let view = render(h(Workspace, { queryClient }))
  await openImageOptions(view)
  assert.equal(view.getByRole("button", { name: imageCopy.mirror }).getAttribute("aria-pressed"), "false")
  fireEvent.change(view.getByRole("slider", { name: imageCopy.contrast }), { target: { value: "170" } })
  fireEvent.click(view.getByRole("button", { name: imageCopy.mirror }))
  renewed = true
  act(() => queryClient.setQueryData(keys.preview(image.caseId, image.id), current => ({ ...current, url: "https://storage.example/renewed-display.png" })))
  await waitFor(() => assert.ok(view.getByRole("img").src.endsWith("renewed-display.png")))
  assert.ok(view.getByRole("img").style.filter.includes("contrast(170%)"))
  assert.equal(view.getByRole("img").parentElement.dataset.imageMirrored, "true")
  view.unmount()
  view = render(h(Workspace, { queryClient }))
  await openImageOptions(view)
  assert.equal(view.getByRole("slider", { name: imageCopy.contrast }).value, "170")
  assert.equal(view.getByRole("button", { name: imageCopy.mirror }).getAttribute("aria-pressed"), "true")
  view.rerender(h(Workspace, { queryClient, selected: other }))
  await openImageOptions(view)
  assert.equal(view.getByRole("slider", { name: imageCopy.contrast }).value, "100")
  assert.equal(view.getByRole("button", { name: imageCopy.mirror }).getAttribute("aria-pressed"), "false")
  view.unmount()
  view = render(h(Workspace, { queryClient: client() }))
  await openImageOptions(view)
  assert.equal(view.getByRole("slider", { name: imageCopy.contrast }).value, "100")
  assert.equal(view.getByRole("button", { name: imageCopy.mirror }).getAttribute("aria-pressed"), "false")
})

for (const kind of ["line", "circle"]) test(`mirrored ${kind} gestures, handles and keyboard keep source coordinates through zoom, pan, save and reset`, async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await openImageOptions(view)
  fireEvent.click(view.getByRole("button", { name: imageCopy.mirror }))
  fireEvent.click(view.getByRole("switch", { name: imageCopy.invert }))
  await openCalibration(view)
  if (kind === "circle") fireEvent.click(view.getByRole("button", { name: "Círculo", exact: true }))
  fireEvent.change(await referenceInput(view, kind === "line" ? "Comprimento real" : "Diâmetro real"), { target: { value: "20" } })
  act(() => { for (const observer of resizeObservers) observer.resize(1048, 548) })
  const viewport = view.container.querySelector("[data-calibration-viewport]"), raster = view.getByRole("img").parentElement
  let rect = { left: 100, top: 50, width: 1000, height: 500, right: 1100, bottom: 550 }
  raster.getBoundingClientRect = () => rect
  const pointer = (type, x, y) => fireEvent[type](viewport, { button: 0,
    clientX: rect.left + (1 - x / image.widthPx) * rect.width, clientY: rect.top + y / image.heightPx * rect.height })
  const segment = () => viewport.querySelector(kind === "line" ? "svg line" : "[data-calibration-diameter]")
  const near = (actual, expected) => assert.ok(Math.abs(Number(actual) - expected) < 1e-8, `${actual} != ${expected}`)
  // On screen this gesture travels left; stored x increases in source space.
  pointer("pointerDown", 200, 200)
  pointer("pointerMove", 1000, 600)
  pointer("pointerUp", 1000, 600)
  near(segment().getAttribute("x1"), 200); near(segment().getAttribute("x2"), 1000)
  assert.equal(segment().parentElement.getAttribute("stroke"), "var(--radiograph-mark-measurement)")
  for (const handle of viewport.querySelectorAll("[data-calibration-handle]")) assert.equal(handle.getAttribute("fill"), "var(--radiograph-mark-measurement)")
  if (kind === "circle") assert.equal(viewport.querySelector("[data-calibration-circle]").getAttribute("stroke"), "var(--radiograph-mark-interest)")
  assert.ok(raster.contains(segment()))
  assert.ok(raster.style.transform.endsWith("scaleX(-1)"))
  assert.ok(view.getByRole("img").style.filter.endsWith("invert(1)"))
  for (let index = 0; index < 4; index++) fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.viewer.zoomIn }))
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.viewer.pan }))
  fireEvent.pointerDown(viewport, { button: 0, clientX: 400, clientY: 300 })
  fireEvent.pointerMove(viewport, { clientX: 420, clientY: 290 })
  fireEvent.pointerUp(viewport, { clientX: 420, clientY: 290 })
  rect = { left: -380, top: -260, width: 2000, height: 1000, right: 1620, bottom: 740 }
  assert.ok(raster.style.transform.includes("translate(20px, -10px) scale(2)"))
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.viewer.mark }))
  for (const [endpoint, x, y] of [["start", 200, 200], ["end", 1000, 600]]) {
    pointer("pointerMove", x, y)
    near(viewport.querySelector(`[data-calibration-handle="${endpoint}"]`).getAttribute("r"), 7)
  }
  pointer("pointerDown", 1000, 600)
  pointer("pointerMove", 1200, 700)
  pointer("pointerUp", 1200, 700)
  near(segment().getAttribute("x1"), 200); near(segment().getAttribute("x2"), 1200)
  pointer("pointerDown", 200, 200)
  pointer("pointerMove", 300, 250)
  pointer("pointerUp", 300, 250)
  near(segment().getAttribute("x1"), 300); near(segment().getAttribute("x2"), 1200)
  pointer("pointerDown", 300, 250)
  pointer("pointerUp", 200, 200)
  // Move the body right and down on screen: source x decreases, y increases.
  pointer("pointerDown", 700, 450)
  pointer("pointerMove", 600, 550)
  pointer("pointerUp", 600, 550)
  near(segment().getAttribute("x1"), 100); near(segment().getAttribute("x2"), 1100)
  fireEvent.keyDown(viewport, { key: "ArrowRight" })
  near(segment().getAttribute("x2"), 1099)
  fireEvent.keyDown(viewport, { key: "ArrowUp", shiftKey: true })
  near(segment().getAttribute("y2"), 790)
  const size = kind === "circle" ? Number(viewport.querySelector("[data-calibration-circle]").getAttribute("r")) : 1099
  fireEvent.keyDown(viewport, { key: "ArrowLeft", altKey: true })
  if (kind === "line") near(segment().getAttribute("x2"), 1100)
  else near(viewport.querySelector("[data-calibration-circle]").getAttribute("r"), size - 1)
  fireEvent.keyDown(viewport, { key: "ArrowRight", altKey: true })
  assert.equal(server.calls.some(call => call.method === "PUT"), false)
  fireEvent.click(view.getByRole("button", { name: "Confirmar calibração" }))
  await savedImageOptions(view)
  const sent = server.calls.find(call => call.method === "PUT").body.calibration
  if (kind === "line") assert.deepEqual(sent, { kind: "REFERENCE_LINE", start: { x: 0.0495, y: 0.29 }, end: { x: 0.5495, y: 0.79 }, known_length_mm: 20 })
  else {
    assert.equal(sent.kind, "REFERENCE_CIRCLE"); assert.equal(sent.known_diameter_mm, 20)
    near(sent.center.x, 0.2995); near(sent.center.y, 0.54)
    near(sent.edge.x, 0.5495); near(sent.edge.y, 0.79)
  }
  near(server.persisted.document.calibration.result.reference_length_px, Math.hypot(1000, 500))
  const savedPlan = structuredClone(server.persisted)
  assert.ok(!viewport.querySelector("[data-calibration-circle]"))
  assert.equal(viewport.querySelectorAll("[data-distance-id]").length, 0)
  const savedSegments = [...viewport.querySelectorAll("svg line")].map(line => ["x1", "x2", "y1", "y2"].map(key => line.getAttribute(key)))
  assert.equal(viewport.querySelector("[data-calibration-handle]"), null)
  fireEvent.click(view.getByRole("button", { name: imageCopy.mirror }))
  assert.equal(raster.dataset.imageMirrored, "false")
  assert.deepEqual([...viewport.querySelectorAll("svg line")].map(line => ["x1", "x2", "y1", "y2"].map(key => line.getAttribute(key))), savedSegments)
  fireEvent.click(view.getByRole("button", { name: imageCopy.mirror }))
  await openCalibration(view)
  near(segment().getAttribute("x2"), 1099)
  assert.equal(view.getByRole("button", { name: "Confirmar calibração" }).disabled, true)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.cancelEditing, exact: true }))
  fireEvent.click(view.getByRole("button", { name: imageCopy.reset }))
  assert.equal(raster.dataset.imageMirrored, "false")
  assert.ok(raster.style.transform.includes("translate(20px, -10px) scale(2)"))
  assert.deepEqual(server.persisted, savedPlan)
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
})

test("mirrored drawing clamps both source edges and a cancelled pointer gesture preserves the committed reference", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await openImageOptions(view)
  fireEvent.click(view.getByRole("button", { name: imageCopy.mirror }))
  await openCalibration(view)
  fireEvent.change(await referenceInput(view, "Comprimento real"), { target: { value: "20" } })
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  view.getByRole("img").parentElement.getBoundingClientRect = () => ({ left: 100, top: 50, width: 1000, height: 500, right: 1100, bottom: 550 })
  fireEvent.pointerDown(viewport, { button: 0, clientX: 1100, clientY: 150 })
  fireEvent.pointerMove(viewport, { clientX: 50, clientY: 350 })
  fireEvent.pointerUp(viewport, { clientX: 50, clientY: 350 })
  const line = viewport.querySelector("svg line")
  assert.equal(line.getAttribute("x1"), "0"); assert.equal(line.getAttribute("x2"), "2000")
  const committed = line.outerHTML
  fireEvent.pointerDown(viewport, { button: 0, clientX: 100, clientY: 350 })
  fireEvent.pointerMove(viewport, { clientX: 1200, clientY: 400 })
  assert.equal(line.getAttribute("x2"), "0")
  fireEvent.pointerCancel(viewport)
  assert.equal(viewport.querySelector("svg line").outerHTML, committed)
  fireEvent.click(view.getByRole("button", { name: "Confirmar calibração" }))
  await savedImageOptions(view)
  const sent = server.calls.find(call => call.method === "PUT").body.calibration
  assert.deepEqual(sent.start, { x: 0, y: 0.2 }); assert.deepEqual(sent.end, { x: 1, y: 0.6 })
})

test("an unconfirmed recalibration stays in its editor across remounts and confirms without a Tools handoff", async () => {
  const server = backend(), queryClient = client()
  server.persisted = f.publicPlan(f.persist({ base_revision: 0, document: { ...f.initial.document, calibration: f.circle } }))
  const previous = structuredClone(server.persisted)
  let showCommit = false, committed = null, writes = 0
  globalThis.fetch = async (url, init = {}) => {
    if (init.method === "PUT") { writes++; committed = await (await server.fetch(url, init)).json(); throw new TypeError("lost acknowledgement") }
    if (url.endsWith("/plan")) return Response.json(showCommit ? committed : previous)
    return server.fetch(url, init)
  }
  let view = render(h(Workspace, { queryClient }))
  await openImageOptions(view)
  fireEvent.click(view.getByRole("button", { name: imageCopy.recalibrate }))
  await acknowledgeRecalibration(view)
  fireEvent.change(await referenceInput(view, "Diâmetro real"), { target: { value: "30" } })
  fireEvent.click(view.getByRole("button", { name: "Confirmar calibração" }))
  await view.findByText(messages.cases.workspace.calibration.remote.uncertain)
  assert.equal(view.queryByRole("button", { name: imageCopy.recalibrate }), null)
  assert.equal(view.getByRole("button", { name: messages.cases.workspace.calibration.cancelEditing, exact: true }).disabled, true)
  assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id))?.kind, "circle")
  view.unmount()
  view = render(h(Workspace, { queryClient }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await waitFor(() => assert.equal(view.getByRole("button", { name: imageCopy.title, exact: true }).disabled, false))
  fireEvent.click(view.getByRole("button", { name: imageCopy.title, exact: true }))
  await view.findByText(messages.cases.workspace.calibration.remote.uncertain)
  showCommit = true
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.check }))
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "saved"))
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)), null)
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "false")
  assert.equal(view.queryByRole("region", { name: toolsCopy.measurements }), null)
  assert.equal(view.container.querySelectorAll("[data-distance-id]").length, 0)
  assert.equal(queryClient.getQueryData(keys.imagePlan(image.caseId, image.id)).document.calibration.known_diameter_mm, 30)
  assert.equal(writes, 1)
})

const qualityCopy = messages.cases.workspace.quality
const internalQuality = { ...Object.fromEntries(qualityFields.map(field => [field, "PASS"])), tibial_plateau_visible: "FAIL", notes: "Internal backend assessment" }

test("radiographic quality stays internal across all workspace panels and never creates a manual draft or write", async () => {
  const server = backend(), queryClient = client()
  server.persisted = f.publicPlan(f.persist({ base_revision: 0, document: { ...f.initial.document, calibration: f.circle } }))
  server.persisted = { ...server.persisted, document: { ...server.persisted.document, radiographic_quality: internalQuality,
    tplo: { laterality: "RIGHT", projection: "MEDIOLATERAL", image_quality: "LIMITED", eligibility: "INELIGIBLE" } } }
  const persisted = structuredClone(server.persisted)
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  const assertInternal = () => {
    assert.equal(view.container.querySelectorAll("nav button").length, 2)
    assert.equal(view.queryByRole("button", { name: qualityCopy.title, exact: true }), null)
    assert.equal(view.queryByRole("heading", { name: qualityCopy.title }), null)
    assert.equal(view.queryByRole("combobox", { name: qualityCopy.fields.true_lateral }), null)
    assert.equal(view.queryByRole("textbox", { name: qualityCopy.notes }), null)
    assert.equal(view.queryByRole("button", { name: qualityCopy.save }), null)
  }
  assertInternal()
  await openImageOptions(view)
  for (const label of [messages.cases.workspace.sidebar.title, messages.cases.workspace.images.title, imageCopy.title]) {
    if (label === imageCopy.title) await openPanelMenu(view)
    fireEvent.click(view.getByRole("button", { name: label, exact: true })); assertInternal()
  }
  await openCalibration(view)
  assertInternal()
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.cancelEditing, exact: true }))
  assert.equal(queryClient.getQueryData(keys.imageQualityDraft(image.caseId, image.id)) ?? null, null)
  assert.deepEqual(queryClient.getQueryData(keys.imagePlan(image.caseId, image.id)).document.radiographic_quality, internalQuality)
  assert.deepEqual(server.persisted, persisted)
  assert.equal(server.calls.some(call => call.method === "PATCH" || call.method === "PUT"), false)
})

test("saving calibration preserves backend quality and eligibility without asking the user to assess or approve them", async () => {
  const server = backend(), queryClient = client()
  const internalTplo = { laterality: "RIGHT", projection: "MEDIOLATERAL", image_quality: "LIMITED", eligibility: "INELIGIBLE" }
  server.persisted = { ...initial, revision: 1, updatedAt: "2026-10-27T15:00:00Z", document: { ...initial.document, radiographic_quality: internalQuality, tplo: internalTplo } }
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await editingWorkspace(view)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save }))
  await savedImageOptions(view)
  assert.deepEqual(server.persisted.document.radiographic_quality, internalQuality)
  assert.deepEqual(server.persisted.document.tplo, internalTplo)
  const input = server.calls.find(call => call.method === "PUT").body
  assert.deepEqual(Object.keys(input).sort(), ["baseRevision", "calibration"])
  assert.deepEqual(server.persisted.document.objects, [])
  assert.equal(server.calls.some(call => call.method === "PATCH"), false)
  assert.equal(view.queryByRole("button", { name: qualityCopy.title, exact: true }), null)
})

test("Menu does not bypass unsupported DICOM calibration or expose its selector in case details", async () => {
  const server = backend(), queryClient = client()
  const selected = { ...image, kind: "DICOM", pixelSpacingMm: [0.2, 0.3] }
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient, selected }))
  assert.equal(view.container.querySelectorAll("nav button").length, 2)
  assert.equal(view.queryByRole("button", { name: toolsCopy.title, exact: true }), null)
  assert.equal(view.queryByRole("group", { name: messages.cases.workspace.panel.navigation }), null)
  await openImageOptions(view)
  assert.equal(view.getByRole("button", { name: imageCopy.calibrate }).disabled, true)
  assert.ok(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  assert.equal(view.queryByRole("heading", { name: toolsCopy.title, exact: true }), null)
  assert.equal(view.queryByRole("button", { name: qualityCopy.title, exact: true }), null)
  assert.equal(view.queryByRole("combobox", { name: qualityCopy.fields.true_lateral }), null)
  view.rerender(h(Workspace, { queryClient, selected: { ...selected, status: "QUARANTINED" } }))
  await waitFor(() => assert.equal(view.getByRole("button", { name: imageCopy.title, exact: true }).disabled, true))
  assert.equal(view.container.querySelectorAll("nav button").length, 2)
  assert.ok(view.getByRole("button", { name: toolsCopy.title, exact: true }))
})

test("Menu restores the selected view and keeps its selector out of case details and files without editing or writing", async () => {
  const server = backend(), queryClient = client()
  server.persisted = f.publicPlan(f.persist({ base_revision: 0, document: { ...f.initial.document, calibration: f.circle } }))
  const saved = structuredClone(server.persisted)
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  assert.equal(view.container.querySelectorAll("nav button").length, 2)
  assert.equal(view.queryByRole("group", { name: messages.cases.workspace.panel.navigation }), null)
  assert.equal(view.queryByRole("button", { name: toolsCopy.title, exact: true }), null)
  await openImageOptions(view)
  const tools = view.getByRole("button", { name: toolsCopy.title, exact: true })
  await waitFor(() => assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).disabled, false))
  const rail = [...view.container.querySelectorAll("nav button")]
  assert.deepEqual(rail.map(button => button.getAttribute("aria-label")), [messages.cases.workspace.sidebar.title, messages.cases.workspace.images.title])
  const selector = view.getByRole("group", { name: messages.cases.workspace.panel.navigation })
  assert.ok(selector.contains(tools))
  assert.ok(selector.contains(view.getByRole("button", { name: imageCopy.title, exact: true })))
  const enabledTools = view.getByRole("button", { name: toolsCopy.title, exact: true })
  enabledTools.focus(); assert.equal(document.activeElement, enabledTools)
  fireEvent.click(enabledTools)
  assert.equal(document.activeElement, enabledTools)
  assert.equal(enabledTools.getAttribute("aria-pressed"), "true")
  assert.ok(view.getByRole("region", { name: toolsCopy.measurements }))
  assert.ok(!view.queryByRole("list", { name: messages.cases.workspace.distance.list }))
  assert.equal(view.queryByRole("button", { name: messages.cases.workspace.viewer.mark }), null)
  assert.equal(view.queryByRole("slider", { name: "Comprimento real" }), null)
  assert.ok(view.getByRole("button", { name: toolsCopy.catalog.linearMeasure, exact: true }))
  assert.ok(!view.queryByRole("list", { name: messages.cases.workspace.distance.list }))
  const imageChoice = view.getByRole("button", { name: imageCopy.title, exact: true })
  imageChoice.focus()
  fireEvent.click(imageChoice)
  assert.equal(document.activeElement, imageChoice)
  assert.equal(view.getByRole("slider", { name: imageCopy.brightness }).value, "100")
  assert.equal(view.getByRole("button", { name: imageCopy.mirror }).getAttribute("aria-pressed"), "false")
  for (const label of [messages.cases.workspace.sidebar.title, messages.cases.workspace.images.title]) {
    fireEvent.click(view.getByRole("button", { name: label, exact: true }))
    assert.equal(view.queryByRole("group", { name: messages.cases.workspace.panel.navigation }), null)
    assert.equal(view.getByRole("button", { name: messages.cases.workspace.panel.menu, exact: true }).getAttribute("aria-pressed"), "false")
    await openPanelMenu(view)
    assert.equal(view.getByRole("button", { name: imageCopy.title, exact: true }).getAttribute("aria-pressed"), "true")
  }
  assert.deepEqual(server.persisted, saved)
  assert.equal(server.calls.some(call => call.method === "PUT" || call.method === "PATCH"), false)
})

test("Tools and its saved scale stay available while a background plan read resolves, then lose content if scale is absent", async () => {
  const server = backend(), queryClient = client()
  const saved = f.publicPlan(f.persist({ base_revision: 0, document: { ...f.initial.document, calibration: f.circle } }))
  const uncalibrated = f.publicPlan(f.persist({ base_revision: saved.revision, document: { ...f.initial.document, calibration: null } }))
  server.persisted = saved
  let planReads = 0, pendingPlan = null
  globalThis.fetch = (url, init) => {
    if (url.endsWith("/plan")) {
      planReads++
      if (pendingPlan) { const current = pendingPlan; pendingPlan = null; return current.promise }
    }
    return server.fetch(url, init)
  }
  const view = render(h(Workspace, { queryClient }))
  await openImageOptions(view)
  await waitFor(() => assert.equal(queryClient.getQueryState(keys.imagePlan(image.caseId, image.id)).fetchStatus, "idle"))
  await waitFor(() => assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).disabled, false))
  fireEvent.click(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  await openToolsMeasurements(view)

  const stableRead = deferred()
  pendingPlan = stableRead
  act(() => { void queryClient.refetchQueries({ queryKey: keys.imagePlan(image.caseId, image.id) }) })
  await waitFor(() => {
    assert.equal(planReads, 2)
    assert.equal(queryClient.getQueryState(keys.imagePlan(image.caseId, image.id)).fetchStatus, "fetching")
  })
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "true")
  assert.ok(view.getByRole("region", { name: toolsCopy.measurements }))
  assert.equal(view.queryByText(messages.cases.workspace.calibration.remote.loading), null)
  fireEvent.click(view.getByRole("button", { name: imageCopy.title, exact: true }))
  assert.match(view.getByLabelText(messages.cases.workspace.calibration.savedScale).textContent, /mm\/px/)
  assert.equal(view.queryByText(messages.cases.workspace.calibration.remote.loading), null)
  assert.equal(view.getByRole("button", { name: imageCopy.recalibrate, exact: true }).disabled, true)
  await act(async () => stableRead.resolve(Response.json(saved)))
  await waitFor(() => assert.equal(queryClient.getQueryState(keys.imagePlan(image.caseId, image.id)).fetchStatus, "idle"))
  assert.ok(view.getByLabelText(messages.cases.workspace.calibration.savedScale))
  fireEvent.click(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  await openToolsMeasurements(view)

  const losingRead = deferred()
  server.persisted = uncalibrated
  pendingPlan = losingRead
  act(() => { void queryClient.refetchQueries({ queryKey: keys.imagePlan(image.caseId, image.id) }) })
  await waitFor(() => {
    assert.equal(planReads, 3)
    assert.equal(queryClient.getQueryState(keys.imagePlan(image.caseId, image.id)).fetchStatus, "fetching")
  })
  assert.ok(view.getByRole("region", { name: toolsCopy.measurements }))
  assert.equal(view.queryByText(messages.cases.workspace.calibration.remote.loading), null)
  await act(async () => losingRead.resolve(Response.json(uncalibrated)))
  await waitFor(() => assert.equal(queryClient.getQueryState(keys.imagePlan(image.caseId, image.id)).fetchStatus, "idle"))
  await waitFor(() => assert.equal(view.queryByRole("heading", { name: toolsCopy.title, exact: true }), null))
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "false")
  assert.equal(view.queryByLabelText(messages.cases.workspace.calibration.savedScale), null)
})

test("a remounted workspace shows a cached saved scale while its fresh plan read is pending", async () => {
  const server = backend(), queryClient = client()
  const saved = f.publicPlan(f.persist({ base_revision: 0, document: { ...f.initial.document, calibration: f.circle } }))
  server.persisted = saved
  let planReads = 0, deferNextRead = false
  const refresh = deferred()
  globalThis.fetch = (url, init) => {
    if (url.endsWith("/plan")) {
      planReads++
      if (deferNextRead) { deferNextRead = false; return refresh.promise }
    }
    return server.fetch(url, init)
  }
  let view = render(h(Workspace, { queryClient }))
  await openImageOptions(view)
  await waitFor(() => assert.equal(queryClient.getQueryState(keys.imagePlan(image.caseId, image.id)).fetchStatus, "idle"))
  assert.ok(view.getByLabelText(messages.cases.workspace.calibration.savedScale))
  view.unmount()

  deferNextRead = true
  view = render(h(Workspace, { queryClient }))
  await waitFor(() => {
    assert.equal(planReads, 2)
    assert.equal(queryClient.getQueryState(keys.imagePlan(image.caseId, image.id)).fetchStatus, "fetching")
  })
  await openImageOptions(view)
  assert.ok(view.getByLabelText(messages.cases.workspace.calibration.savedScale))
  assert.equal(view.queryByText(messages.cases.workspace.calibration.remote.loading), null)
  assert.equal(view.getByRole("button", { name: imageCopy.recalibrate, exact: true }).disabled, true)
  await act(async () => refresh.resolve(Response.json(saved)))
  await waitFor(() => assert.equal(queryClient.getQueryState(keys.imagePlan(image.caseId, image.id)).fetchStatus, "idle"))
  assert.ok(view.getByLabelText(messages.cases.workspace.calibration.savedScale))
  assert.equal(view.getByRole("button", { name: imageCopy.recalibrate, exact: true }).disabled, false)
})

test("browser focus leaves a fresh preview and Tools alone, while near-expiry preview is renewed", async () => {
  const server = backend(), queryClient = client()
  server.persisted = f.publicPlan(f.persist({ base_revision: 0, document: { ...f.initial.document, calibration: f.circle } }))
  let planReads = 0, previewReads = 0
  globalThis.fetch = async (url, init) => {
    if (url.endsWith("/plan")) planReads++
    const response = await server.fetch(url, init)
    if (url.endsWith("/preview")) {
      previewReads++
      if (previewReads > 1) return Response.json({ ...await response.json(), url: `https://storage.example/preview-${previewReads}.png` })
    }
    return response
  }
  const cycleFocus = async () => act(async () => {
    focusManager.setFocused(false)
    await new Promise(resolve => setTimeout(resolve, 0))
    focusManager.setFocused(true)
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  const view = render(h(Workspace, { queryClient }))
  try {
    await openImageOptions(view)
    await waitFor(() => assert.equal(queryClient.getQueryState(keys.imagePlan(image.caseId, image.id)).fetchStatus, "idle"))
    fireEvent.click(view.getByRole("button", { name: toolsCopy.title, exact: true }))
    await openToolsMeasurements(view)
    const startingCounts = { planReads, previewReads }

    await cycleFocus()
    assert.deepEqual({ planReads, previewReads }, startingCounts)
    assert.ok(view.getByRole("region", { name: toolsCopy.measurements }))
    assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "true")

    const previewKey = keys.preview(image.caseId, image.id)
    const preview = queryClient.getQueryData(previewKey)
    act(() => queryClient.setQueryData(previewKey, { ...preview, expiresAt: new Date(Date.now() + 8_000).toISOString() }))
    await cycleFocus()
    await waitFor(() => assert.equal(previewReads, startingCounts.previewReads + 1))
    await waitFor(() => assert.ok(view.getByRole("img").src.endsWith(`preview-${previewReads}.png`)))
    assert.equal(planReads, startingCounts.planReads)
    fireEvent.load(view.getByRole("img"))
    await waitFor(() => assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).disabled, false))
    fireEvent.click(view.getByRole("button", { name: toolsCopy.title, exact: true }))
    await openToolsMeasurements(view)
  } finally { focusManager.setFocused(undefined) }
})

test("Tools starts first-time guidance and its confirmed calibration autosaves one initial distance", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient, introduction: true }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  const tools = await view.findByRole("button", { name: toolsCopy.title, exact: true })
  await waitFor(() => assert.equal(tools.disabled, false))
  fireEvent.click(tools)

  const copy = messages.cases.workspace.calibration.introduction
  const dialog = await view.findByRole("dialog", { name: copy.title })
  assert.ok(dialog.textContent.includes(copy.description))
  assert.equal(view.getByRole("button", { name: imageCopy.title, exact: true }).getAttribute("aria-pressed"), "true")
  assert.equal(view.container.querySelector("[data-calibration-viewport] svg line"), null)
  fireEvent.click(view.getByRole("button", { name: copy.confirm }))
  await waitFor(() => assert.equal(view.queryByRole("dialog", { name: copy.title }), null))

  fireEvent.change(await referenceInput(view, "Comprimento real"), { target: { value: "25" } })
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  view.getByRole("img").parentElement.getBoundingClientRect = () => ({ left: 100, top: 50, width: 1000, height: 500, right: 1100, bottom: 550 })
  fireEvent.pointerDown(viewport, { button: 0, clientX: 200, clientY: 150 })
  fireEvent.pointerMove(viewport, { clientX: 600, clientY: 150 })
  fireEvent.pointerUp(viewport, { clientX: 600, clientY: 150 })
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save }))
  const distanceKey = keys.imageDistanceDraft(image.caseId, image.id)
  await waitFor(() => assert.equal(queryClient.getQueryData(distanceKey)?.kind, "distance-create"))
  const distanceId = queryClient.getQueryData(distanceKey).id
  assert.equal(queryClient.getQueryData(distanceKey).untouched, undefined)
  assert.ok(queryClient.getQueryData(distanceKey).autosave)
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "true")
  await openToolsMeasurements(view)
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "true")
  assert.ok(server.persisted.document.calibration.result)
  await waitFor(() => assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1), { timeout: 2500 })
  assert.ok(server.persisted.document.objects.some(object => object.type === "LINE" && object.id === distanceId))
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
})

test("Tools stays visible during recalibration and its click does not discard the active calibration draft", async () => {
  const server = backend(), queryClient = client()
  server.persisted = f.publicPlan(f.persist({ base_revision: 0, document: { ...f.initial.document, calibration: f.circle } }))
  const saved = structuredClone(server.persisted)
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await openImageOptions(view)
  assert.ok(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  await openCalibration(view, { confirmRecalibration: false })
  assert.ok(view.getByRole("dialog", { name: messages.cases.workspace.calibration.introduction.title }))
  assert.ok(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  await acknowledgeRecalibration(view)
  assert.equal(view.getByRole("button", { name: "Confirmar calibração" }).disabled, true)
  const diameter = await referenceInput(view, "Diâmetro real")
  fireEvent.change(diameter, { target: { value: "35" } })
  const draft = structuredClone(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)))
  fireEvent.click(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  assert.ok(view.getByRole("heading", { name: messages.cases.workspace.calibration.title, exact: true }))
  assert.equal(view.queryByRole("heading", { name: toolsCopy.title, exact: true }), null)
  assert.equal((await referenceInput(view, "Diâmetro real")).value, "35")
  assert.deepEqual(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), draft)
  assert.ok(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.cancelEditing, exact: true }))
  assert.ok(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  assert.deepEqual(server.persisted, saved)
  assert.equal(server.calls.some(call => call.method === "PUT" || call.method === "PATCH"), false)
})

test("switching from Tools to an uncalibrated image closes its content and Tools starts that image's calibration", async () => {
  const server = backend(), queryClient = client(), other = { ...image, id: "00000000-0000-4000-8000-000000000994" }
  server.persisted = f.publicPlan(f.persist({ base_revision: 0, document: { ...f.initial.document, calibration: f.circle } }))
  globalThis.fetch = (url, init) => url.includes(other.id) && url.endsWith("/plan")
    ? Promise.resolve(Response.json({ ...initial, imageId: other.id })) : server.fetch(url, init)
  const view = render(h(Workspace, { queryClient }))
  await openImageOptions(view)
  fireEvent.click(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  assert.ok(view.getByRole("heading", { name: toolsCopy.title, exact: true }))
  view.rerender(h(Workspace, { queryClient, selected: other }))
  assert.equal(view.queryByRole("heading", { name: toolsCopy.title, exact: true }), null)
  await openImageOptions(view)
  assert.ok(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  assert.ok(view.getByRole("button", { name: imageCopy.calibrate, exact: true }))
  assert.equal(view.queryByLabelText(messages.cases.workspace.calibration.savedScale), null)
  fireEvent.click(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  assert.ok(view.getByRole("heading", { name: messages.cases.workspace.calibration.title, exact: true }))
  assert.equal(view.queryByRole("heading", { name: toolsCopy.title, exact: true }), null)
  assert.ok(view.getByRole("slider", { name: "Comprimento real" }))
  assert.ok(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  assert.equal(server.calls.some(call => call.method === "PUT" || call.method === "PATCH"), false)
})

test("losing the confirmed scale or decoded preview closes Tools content but keeps its rail button", async () => {
  const server = backend(), queryClient = client()
  server.persisted = f.publicPlan(f.persist({ base_revision: 0, document: { ...f.initial.document, calibration: f.circle } }))
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await openImageOptions(view)
  fireEvent.click(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  act(() => queryClient.setQueryData(keys.imagePlan(image.caseId, image.id), current => ({ ...current,
    revision: current.revision + 1, document: { ...current.document, calibration: null } })))
  await view.findByRole("button", { name: imageCopy.calibrate, exact: true })
  assert.ok(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  assert.equal(view.queryByRole("heading", { name: toolsCopy.title, exact: true }), null)
  act(() => queryClient.setQueryData(keys.imagePlan(image.caseId, image.id), server.persisted))
  await view.findByRole("button", { name: toolsCopy.title, exact: true })
  assert.ok(view.getByRole("heading", { name: imageCopy.title, exact: true }))
  fireEvent.click(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  fireEvent.error(view.getByRole("img"))
  await waitFor(() => assert.equal(view.queryByRole("heading", { name: toolsCopy.title, exact: true }), null))
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).disabled, true)
  assert.equal(server.calls.some(call => call.method === "PUT" || call.method === "PATCH"), false)
})

test("Tools stays in the rail when calibration is unavailable, locked or unresolved", async () => {
  const saved = f.publicPlan(f.persist({ base_revision: 0, document: { ...f.initial.document, calibration: f.circle } }))
  const scenarios = [
    { selected: { ...image, widthPx: null } },
    { selected: { ...image, kind: "DICOM", pixelSpacingMm: [0.2, 0.3] } },
    { caseLocked: true },
    { deletion: { phase: "uncertain" } },
    { receipt: { phase: "uncertain", draft: { baseRevision: saved.revision, calibration: f.line } } },
    { receipt: { phase: "conflict", currentRevision: saved.revision + 1 } },
    { draft: { baseRevision: saved.revision, kind: "line", reference: "invalid", unit: "mm", geometry: null } },
    { readError: true },
  ]
  for (const scenario of scenarios) {
    const server = backend(), queryClient = client()
    server.persisted = saved
    queryClient.setQueryData(keys.imagePlan(image.caseId, image.id), saved)
    if (scenario.receipt) queryClient.setQueryData(keys.imagePlanSave(image.caseId, image.id), scenario.receipt)
    if (scenario.draft) queryClient.setQueryData(keys.imageCalibrationDraft(image.caseId, image.id), scenario.draft)
    if (scenario.deletion) queryClient.setQueryData(keys.imageDeletion(image.caseId, image.id), scenario.deletion)
    globalThis.fetch = (url, init) => scenario.readError && url.endsWith("/plan")
      ? Promise.resolve(Response.json({ error: { code: "SERVICE_UNAVAILABLE" } }, { status: 503 })) : server.fetch(url, init)
    const view = render(h(Workspace, { queryClient, selected: scenario.selected ?? image, caseLocked: scenario.caseLocked }))
    await waitFor(() => assert.equal(queryClient.getQueryState(keys.imagePlan(image.caseId, image.id)).fetchStatus, "idle"))
    await waitFor(() => assert.ok(view.queryByRole("img")))
    fireEvent.load(view.getByRole("img"))
    fireEvent.click(view.getByRole("button", { name: imageCopy.title, exact: true }))
    assert.ok(view.getByRole("button", { name: toolsCopy.title, exact: true }))
    assert.equal(view.queryByRole("heading", { name: toolsCopy.title, exact: true }), null)
    view.unmount()
  }
})

test("the first calibration entry explains the workflow and confirms only an unsaved line with no assumed measurement", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient, introduction: true }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await openCalibration(view)
  const copy = messages.cases.workspace.calibration.introduction
  const dialog = await view.findByRole("dialog", { name: copy.title })
  assert.ok(dialog.textContent.includes(copy.description))
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  assert.equal(dialog.closest("section"), viewport.closest("section"))
  assert.equal(dialog.getAttribute("aria-modal"), null)
  assert.ok(viewport.parentElement.hasAttribute("inert"))
  assert.notEqual(document.body.style.pointerEvents, "none")
  const zoomIn = view.getByRole("button", { name: messages.cases.workspace.viewer.zoomIn })
  assert.equal(zoomIn.disabled, true)
  fireEvent.click(zoomIn)
  fireEvent.pointerDown(viewport, { button: 0, clientX: 200, clientY: 200 })
  fireEvent.pointerMove(viewport, { clientX: 400, clientY: 300 })
  fireEvent.pointerUp(viewport, { clientX: 400, clientY: 300 })
  fireEvent.keyDown(viewport, { key: "ArrowRight" })
  assert.ok(view.getByText("100%"))
  fireEvent.pointerDown(view.getByRole("heading", { name: messages.cases.workspace.calibration.title, exact: true }))
  assert.ok(view.queryByRole("dialog", { name: copy.title }))
  assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), null)
  assert.equal(view.container.querySelector("[data-calibration-viewport] svg line"), null)
  const confirm = view.getByRole("button", { name: copy.confirm })
  assert.equal(document.activeElement, confirm)
  fireEvent.click(confirm)
  await waitFor(() => assert.equal(view.queryByRole("dialog"), null))
  assert.equal(viewport.parentElement.hasAttribute("inert"), false)
  assert.equal(zoomIn.disabled, false)
  const line = viewport.querySelector("svg line")
  assert.equal(line.getAttribute("x1"), "800")
  assert.equal(line.getAttribute("x2"), "1200")
  assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)).reference, "")
  assert.equal(view.getByRole("slider", { name: "Comprimento real" }).value, "0")
  assert.equal(view.getByRole("button", { name: "Confirmar calibração" }).disabled, true)
  assert.equal(queryClient.getQueryData(keys.imageCalibrationIntroduction(image.caseId, image.id)), true)
  await waitFor(() => assert.ok(document.activeElement === viewport))
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 0)
})

test("switching panels cancels the local guidance without accepting it or leaving the viewer blocked", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient, introduction: true }))
  await openCalibration(view)
  const copy = messages.cases.workspace.calibration.introduction
  await view.findByRole("dialog", { name: copy.title })
  fireEvent.click(view.getByRole("button", { name: imageCopy.title, exact: true }))
  assert.ok(view.queryByRole("dialog", { name: copy.title }))
  assert.equal(view.getByRole("button", { name: messages.cases.workspace.viewer.zoomIn }).disabled, true)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.images.title, exact: true }))
  await waitFor(() => assert.equal(view.queryByRole("dialog"), null))
  assert.equal(queryClient.getQueryData(keys.imageCalibrationIntroduction(image.caseId, image.id)), false)
  assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), null)
  assert.equal(view.getByRole("button", { name: messages.cases.workspace.viewer.zoomIn }).disabled, false)
  await openCalibration(view)
  await view.findByRole("dialog", { name: copy.title })
  assert.equal(server.calls.some(call => call.method === "PUT" || call.method === "PATCH"), false)
})

test("canceling guidance leaves no draft; accepting it is remembered per image and organization session without undoing later discard", async () => {
  const server = backend(), queryClient = client()
  const other = { ...image, id: "00000000-0000-4000-8000-000000000995" }
  globalThis.fetch = (url, init) => url.includes(other.id) && url.endsWith("/plan")
    ? Promise.resolve(Response.json({ ...initial, imageId: other.id })) : server.fetch(url, init)
  const copy = messages.cases.workspace.calibration.introduction
  const view = render(h(Workspace, { queryClient, introduction: true }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await openCalibration(view)
  fireEvent.keyDown(await view.findByRole("dialog", { name: copy.title }), { key: "Escape" })
  await waitFor(() => assert.equal(view.queryByRole("dialog"), null))
  assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), null)
  assert.equal(queryClient.getQueryData(keys.imageCalibrationIntroduction(image.caseId, image.id)), false)
  await openCalibration(view)
  fireEvent.click(await view.findByRole("button", { name: copy.confirm }))
  await waitFor(() => assert.equal(view.queryByRole("dialog"), null))
  fireEvent.click(view.getByRole("button", { name: "Descartar ajustes" }))
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.images.title, exact: true }))
  await openCalibration(view)
  assert.equal(view.queryByRole("dialog"), null)
  assert.equal(view.container.querySelector("[data-calibration-viewport] svg line"), null)
  view.unmount()
  const reopened = render(h(Workspace, { queryClient, introduction: true }))
  await waitFor(() => assert.ok(reopened.queryByRole("img")))
  fireEvent.load(reopened.getByRole("img"))
  await openCalibration(reopened)
  assert.equal(reopened.queryByRole("dialog"), null)
  reopened.rerender(h(Workspace, { queryClient, selected: other, introduction: true }))
  await waitFor(() => assert.ok(reopened.queryByRole("img")))
  fireEvent.load(reopened.getByRole("img"))
  await openCalibration(reopened)
  await reopened.findByRole("dialog", { name: copy.title })
  reopened.unmount()
  const otherOrganization = render(h(Workspace, { queryClient: client(), introduction: true }))
  await waitFor(() => assert.ok(otherOrganization.queryByRole("img")))
  fireEvent.load(otherOrganization.getByRole("img"))
  await openCalibration(otherOrganization)
  await otherOrganization.findByRole("dialog", { name: copy.title })
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 0)
})

test("a saved calibration explains recalibration before retaining its circle, geometry and measurement", async () => {
  const server = backend(), queryClient = client()
  server.persisted = f.publicPlan(f.persist({ base_revision: 0, document: { ...f.initial.document, calibration: f.circle } }))
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient, introduction: true }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await openCalibration(view, { confirmRecalibration: false })
  const copy = messages.cases.workspace.calibration.introduction
  assert.ok((await view.findByRole("dialog", { name: copy.title })).textContent.includes(copy.recalibrationDescription))
  await acknowledgeRecalibration(view)
  await view.findByRole("button", { name: "Confirmar calibração" })
  assert.equal(view.queryByRole("dialog"), null)
  assert.equal(view.getByRole("button", { name: "Círculo", exact: true }).getAttribute("aria-pressed"), "true")
  assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), null)
  assert.ok(view.container.querySelector("[data-calibration-viewport] [data-calibration-diameter]"))
  assert.ok(view.container.querySelector("[data-calibration-viewport] [data-calibration-circle]"))
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 0)
})

test("every explicit recalibration warns before editing, preserves the saved scale on cancel and saves without a distance handoff", async () => {
  const server = backend(), queryClient = client()
  server.persisted = f.publicPlan(f.persist({ base_revision: 0, document: { ...f.initial.document, calibration: f.circle } }))
  const previous = structuredClone(server.persisted)
  queryClient.setQueryData(keys.imageCalibrationIntroduction(image.caseId, image.id), true)
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient, introduction: true }))
  await openImageOptions(view)
  fireEvent.change(view.getByRole("slider", { name: imageCopy.contrast }), { target: { value: "80" } })
  const copy = messages.cases.workspace.calibration.introduction
  await openCalibration(view, { confirmRecalibration: false })
  const popup = await view.findByRole("dialog", { name: copy.title })
  assert.ok(popup.textContent.includes(copy.recalibrationDescription))
  assert.equal(view.getByRole("button", { name: "Círculo", exact: true }).matches(":disabled"), true)
  assert.equal(view.getByRole("button", { name: "Confirmar calibração" }).disabled, true)
  fireEvent.click(view.getByRole("button", { name: "Confirmar calibração" }))
  assert.equal(server.calls.some(call => call.method === "PUT"), false)
  fireEvent.keyDown(popup, { key: "Escape" })
  await openImageOptions(view)
  assert.deepEqual(server.persisted, previous)
  assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), null)

  await openCalibration(view, { confirmRecalibration: false })
  await view.findByRole("dialog", { name: copy.title })
  await acknowledgeRecalibration(view)
  assert.equal(view.getByRole("button", { name: "Círculo", exact: true }).matches(":disabled"), false)
  assert.equal(view.queryByLabelText(messages.cases.workspace.calibration.savedScale), null)
  assert.equal(view.queryByText(messages.cases.workspace.calibration.remote.states.saved), null)
  fireEvent.change(await referenceInput(view, "Diâmetro real"), { target: { value: "25" } })
  assert.equal(view.queryByText(messages.cases.workspace.calibration.remote.states.editing), null)
  fireEvent.click(view.getByRole("button", { name: "Confirmar calibração" }))
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "saved"))
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)), null)
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "false")
  await openImageOptions(view)
  assert.equal(server.persisted.document.calibration.known_diameter_mm, 25)
  const { calibration: beforeCalibration, objects: beforeObjects, ...beforeOther } = previous.document
  const { calibration: afterCalibration, objects: afterObjects, ...afterOther } = server.persisted.document
  assert.deepEqual(afterOther, beforeOther)
  assert.deepEqual(beforeObjects, [])
  assert.deepEqual(afterObjects, beforeObjects)
  assert.equal(view.getByRole("slider", { name: imageCopy.contrast }).value, "80")
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
  await openCalibration(view, { confirmRecalibration: false })
  await view.findByRole("dialog", { name: copy.title })
})

test("an existing image draft bypasses guidance and preserves its circle and invalid text", async () => {
  const server = backend(), queryClient = client()
  const draft = { baseRevision: initial.revision, kind: "circle", reference: "2,,", unit: "cm",
    geometry: { kind: "REFERENCE_CIRCLE", center: { x: 0.3, y: 0.4 }, edge: { x: 0.35, y: 0.4 } } }
  queryClient.setQueryData(keys.imageCalibrationDraft(image.caseId, image.id), draft)
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient, introduction: true }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await openCalibration(view)
  assert.equal(view.queryByRole("dialog"), null)
  assert.equal(view.getByRole("button", { name: "Círculo", exact: true }).getAttribute("aria-pressed"), "true")
  assert.equal((await referenceInput(view, "Diâmetro real")).value, "2,,")
  assert.deepEqual(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), draft)
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 0)
})

test("the introduction waits for a usable plan before allowing the initial marker", async () => {
  const server = backend(), queryClient = client(), plan = deferred()
  globalThis.fetch = (url, init) => url.endsWith("/plan") ? plan.promise : server.fetch(url, init)
  const view = render(h(Workspace, { queryClient, introduction: true }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await openCalibration(view)
  assert.equal(view.queryByRole("dialog"), null)
  assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), null)
  await act(async () => plan.resolve(Response.json(initial)))
  assert.equal(view.queryByRole("dialog"), null)
  await openCalibration(view)
  await view.findByRole("dialog", { name: messages.cases.workspace.calibration.introduction.title })
  assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), null)
})

test("zoom, pan and viewport resizing preserve original-matrix geometry and scale for line/circle in landscape, portrait and square images", async t => {
  for (const matrix of [{ widthPx: 2011, heightPx: 1003, previewWidthPx: 1600, previewHeightPx: 798 },
    { widthPx: 1003, heightPx: 2011, previewWidthPx: 798, previewHeightPx: 1600 },
    { widthPx: 1573, heightPx: 1573, previewWidthPx: 800, previewHeightPx: 800 }]) {
    for (const kind of ["line", "circle"]) await t.test(`${kind} ${matrix.widthPx}x${matrix.heightPx}`, async () => {
      const selected = { ...image, ...matrix }, server = backend(selected), queryClient = client()
      globalThis.fetch = server.fetch
      const view = render(h(Workspace, { queryClient, selected }))
      await waitFor(() => assert.ok(view.queryByRole("img")))
      fireEvent.load(view.getByRole("img"))
      await openCalibration(view)
      if (kind === "circle") fireEvent.click(await view.findByRole("button", { name: messages.cases.workspace.calibration.circle, exact: true }))
      const label = messages.cases.workspace.calibration.remote[kind === "line" ? "length" : "diameter"]
      fireEvent.change(await referenceInput(view, label), { target: { value: "25" } })
      fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.place }))
      const expected = structuredClone(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)))
      const viewport = view.container.querySelector("[data-calibration-viewport]"), raster = view.getByRole("img").parentElement
      const svg = raster.querySelector("svg")
      assert.equal(svg.getAttribute("viewBox"), `0 0 ${matrix.widthPx} ${matrix.heightPx}`)
      assert.ok(Math.abs(parseFloat(raster.style.width) / parseFloat(raster.style.height) - matrix.widthPx / matrix.heightPx) < 1e-12)
      for (let index = 0; index < 3; index++) fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.viewer.zoomIn }))
      fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.viewer.pan, exact: true }))
      fireEvent.pointerDown(viewport, { button: 0, clientX: 300, clientY: 200 })
      fireEvent.pointerMove(viewport, { clientX: 390, clientY: 245 })
      fireEvent.pointerUp(viewport, { clientX: 390, clientY: 245 })
      assert.ok(raster.style.transform.includes("translate(90px, 45px) scale(1.75)"))
      act(() => { for (const observer of resizeObservers) observer.resize(320, 568) })
      assert.ok(Math.abs(parseFloat(raster.style.width) / parseFloat(raster.style.height) - matrix.widthPx / matrix.heightPx) < 1e-12)
      assert.deepEqual(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), expected)
      fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.viewer.reload }))
      assert.ok(raster.style.transform.includes("translate(0px, 0px) scale(1)"))
      fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save }))
      await savedImageOptions(view)
      assert.ok(view.getByLabelText(messages.cases.workspace.calibration.savedScale))
      const result = server.persisted.document.calibration.result
      const expectedPixels = kind === "line" ? matrix.widthPx * 0.2 : Math.min(matrix.widthPx, matrix.heightPx) * 0.2
      assert.ok(Math.abs(result.reference_length_px - expectedPixels) < 1e-8)
      assert.ok(Math.abs(result.mm_per_pixel - 25 / expectedPixels) < 1e-12)
      assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
      view.unmount()
    })
  }
})

test("circle and diameter stay linked through hover, zoom, endpoint drag, save and reopening against the plan API", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await editingWorkspace(view)
  act(() => { for (const observer of resizeObservers) observer.resize(1048, 548) })
  const viewport = view.container.querySelector("[data-calibration-viewport]"), raster = view.getByRole("img").parentElement
  let scale = 0.5
  raster.getBoundingClientRect = () => ({ left: scale === 0.5 ? 100 : -400, top: scale === 0.5 ? 50 : -250,
    width: 2000 * scale, height: 1000 * scale })
  const pointer = (type, x, y) => {
    const rect = raster.getBoundingClientRect()
    fireEvent[type](viewport, { button: 0, clientX: rect.left + x * scale, clientY: rect.top + y * scale })
  }
  const original = structuredClone(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)))
  const startHandle = viewport.querySelector('[data-calibration-handle="start"]')
  const normalRadius = Number(startHandle.getAttribute("r"))
  pointer("pointerMove", 800, 500)
  assert.equal(Number(startHandle.getAttribute("r")), normalRadius * 1.75)
  assert.deepEqual(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), original)
  fireEvent.pointerLeave(viewport)
  assert.equal(Number(startHandle.getAttribute("r")), normalRadius)
  fireEvent.click(view.getByRole("button", { name: "Círculo", exact: true }))
  const circle = viewport.querySelector("[data-calibration-circle]"), diameter = viewport.querySelector("[data-calibration-diameter]")
  assert.equal(circle.getAttribute("stroke"), "var(--radiograph-mark-interest)")
  assert.equal(circle.getAttribute("cx"), "1000")
  assert.ok(Math.abs(Number(circle.getAttribute("r")) - 200) < 1e-9)
  assert.equal(diameter.getAttribute("x1"), "800")
  assert.equal(diameter.getAttribute("x2"), "1200")
  for (let index = 0; index < 4; index++) fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.viewer.zoomIn }))
  scale = 1
  const endHandle = viewport.querySelector('[data-calibration-handle="end"]')
  assert.equal(Number(endHandle.getAttribute("r")), 4)
  pointer("pointerMove", 1200, 500)
  assert.equal(Number(endHandle.getAttribute("r")), 7)
  assert.ok(Math.abs(Number(viewport.querySelector("[data-calibration-circle]").getAttribute("r")) - 200) < 1e-9)
  assert.equal(server.calls.some(call => call.method === "PUT"), false)
  pointer("pointerDown", 1200, 500)
  pointer("pointerMove", 1400, 600)
  assert.equal(viewport.querySelector("[data-calibration-circle]").getAttribute("cx"), "1100")
  assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)).geometry.center.x, 0.5)
  pointer("pointerUp", 1400, 600)
  assert.equal(viewport.querySelector("[data-calibration-diameter]").getAttribute("x1"), "800")
  assert.equal(viewport.querySelector("[data-calibration-diameter]").getAttribute("x2"), "1400")
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save }))
  await savedImageOptions(view)
  const sent = server.calls.find(call => call.method === "PUT").body.calibration
  assert.deepEqual(sent, { kind: "REFERENCE_CIRCLE", center: { x: 0.55, y: 0.55 }, edge: { x: 0.7, y: 0.6 }, known_diameter_mm: 25 })
  assert.ok(Math.abs(server.persisted.document.calibration.result.reference_length_px - Math.hypot(600, 100)) < 1e-9)
  await openCalibration(view)
  assert.equal(viewport.querySelector("[data-calibration-circle]").getAttribute("cx"), "1100")
  assert.equal(viewport.querySelector("[data-calibration-diameter]").getAttribute("x2"), "1400")
  assert.equal(view.getByRole("button", { name: "Confirmar calibração" }).disabled, true)
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
})

test("drawing a circle across its diameter stores half the span as radius without doubling the API reference length", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await openCalibration(view)
  fireEvent.click(view.getByRole("button", { name: "Círculo", exact: true }))
  fireEvent.change(await referenceInput(view, "Diâmetro real"), { target: { value: "20" } })
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  view.getByRole("img").parentElement.getBoundingClientRect = () => ({ left: 100, top: 50, width: 1000, height: 500 })
  fireEvent.pointerDown(viewport, { button: 0, clientX: 300, clientY: 200 })
  fireEvent.pointerMove(viewport, { clientX: 700, clientY: 400 })
  assert.equal(viewport.querySelector("[data-calibration-circle]").getAttribute("cx"), "800")
  assert.equal(viewport.querySelector("[data-calibration-diameter]").getAttribute("x1"), "400")
  fireEvent.pointerUp(viewport, { clientX: 700, clientY: 400 })
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save }))
  await savedImageOptions(view)
  const sent = server.calls.find(call => call.method === "PUT").body.calibration
  assert.deepEqual(sent, { kind: "REFERENCE_CIRCLE", center: { x: 0.4, y: 0.5 }, edge: { x: 0.6, y: 0.7 }, known_diameter_mm: 20 })
  assert.ok(Math.abs(server.persisted.document.calibration.result.reference_length_px - Math.hypot(800, 400)) < 1e-9)
})

test("the first diameter handle and circle body move one linked reference, which is hidden after saving", async () => {
  const server = backend(), queryClient = client()
  server.persisted = { ...initial, revision: 1, updatedAt: "2026-10-27T15:00:00Z", document: { ...initial.document,
    calibration: { kind: "REFERENCE_CIRCLE", center: { x: 0.5, y: 0.5 }, edge: { x: 0.6, y: 0.5 }, known_diameter_mm: 20,
      result: { calibration_id: "b".repeat(64), reference_length_px: 400, mm_per_pixel: 0.05 } } } }
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await openCalibration(view)
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  view.getByRole("img").parentElement.getBoundingClientRect = () => ({ left: 100, top: 50, width: 1000, height: 500 })
  fireEvent.pointerDown(viewport, { button: 0, clientX: 500, clientY: 300 })
  fireEvent.pointerMove(viewport, { clientX: 400, clientY: 250 })
  fireEvent.pointerUp(viewport, { clientX: 400, clientY: 250 })
  assert.equal(viewport.querySelector("[data-calibration-circle]").getAttribute("cx"), "900")
  assert.equal(viewport.querySelector("[data-calibration-diameter]").getAttribute("x2"), "1200")
  fireEvent.pointerDown(viewport, { button: 0, clientX: 550, clientY: 275 })
  fireEvent.pointerMove(viewport, { clientX: 600, clientY: 250 })
  fireEvent.pointerUp(viewport, { clientX: 600, clientY: 250 })
  assert.equal(viewport.querySelector("[data-calibration-circle]").getAttribute("cx"), "1000")
  assert.equal(viewport.querySelector("[data-calibration-diameter]").getAttribute("x1"), "700")
  assert.equal(viewport.querySelector("[data-calibration-diameter]").getAttribute("x2"), "1300")
  fireEvent.click(view.getByRole("button", { name: "Confirmar calibração" }))
  await savedImageOptions(view)
  assert.equal(viewport.querySelector("[data-calibration-circle]"), null)
  assert.equal(viewport.querySelector("[data-calibration-handle]"), null)
  assert.equal(viewport.querySelector("[data-calibration-diameter]"), null)
  const sent = server.calls.find(call => call.method === "PUT").body.calibration
  assert.deepEqual(sent.center, { x: 0.5, y: 0.4 })
  assert.deepEqual(sent.edge, { x: 0.65, y: 0.45 })
  assert.equal(sent.known_diameter_mm, 20)
})

test("saved calibration never enables editing or future measurements for an unready image, missing matrix, unsupported DICOM or pending deletion", async () => {
  const persisted = f.publicPlan(f.persist({ base_revision: 0, document: { ...f.initial.document, calibration: f.line } }))
  const scenarios = [
    { selected: { ...image, status: "PROCESSING" } }, { selected: { ...image, widthPx: null } },
    { selected: { ...image, kind: "DICOM", pixelSpacingMm: [0.2, 0.4] } },
    { selected: { ...image, kind: "DICOM", imagerPixelSpacingMm: [0.4, 0.2] } },
    { selected: image, previewReady: false }, { selected: image, caseLocked: true },
    { selected: image, imageDeletion: { phase: "uncertain" } },
  ]
  for (const scenario of scenarios) {
    const queryClient = client()
    queryClient.setQueryData(keys.imagePlan(image.caseId, image.id), persisted)
    if (scenario.imageDeletion) queryClient.setQueryData(keys.imageDeletion(image.caseId, image.id), scenario.imageDeletion)
    globalThis.fetch = async (_, init) => { assert.notEqual(init.method, "PUT"); return Response.json(persisted) }
    const hook = renderHook(() => useImageCalibration(scenario.selected, scenario.previewReady ?? true, scenario.caseLocked ?? false), { wrapper: wrapper(queryClient) })
    await waitFor(() => assert.equal(hook.result.current.planQuery.isFetching, false))
    assert.equal(hook.result.current.canEdit, false)
    assert.equal(hook.result.current.canSave, false)
    assert.equal(hook.result.current.measurementEligible, false)
    act(() => { hook.result.current.placeMarker(); hook.result.current.changeReference("90") })
    assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), null)
    assert.equal(hook.result.current.command(), null)
    hook.unmount()
  }
})

test("raw invalid drafts survive remounts, stay scoped to their case and organization, and resume against the latest revision", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const hook = renderHook(() => useImageCalibration(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.canEdit, true))
  act(() => { hook.result.current.placeMarker(); hook.result.current.changeUnit("cm"); hook.result.current.changeReference("1,,2") })
  const expected = structuredClone(hook.result.current.editor)
  assert.equal(hook.result.current.state, "editing")
  assert.equal(hook.result.current.measurementEligible, false)
  hook.unmount()
  server.persisted = f.publicPlan(f.persist({ base_revision: 2, document: { ...f.initial.document, calibration: f.circle } }))
  const reopened = renderHook(() => useImageCalibration(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(reopened.result.current.state, "conflict"))
  assert.deepEqual(reopened.result.current.editor, expected)
  assert.equal(reopened.result.current.canSave, false)
  const differentCase = renderHook(() => useImageCalibration({ ...image, caseId: "00000000-0000-4000-8000-000000000999" }, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(differentCase.result.current.canEdit, true))
  assert.equal(differentCase.result.current.editor.reference, "20")
  const differentOrganization = renderHook(() => useImageCalibration(image, true, false), { wrapper: wrapper(client()) })
  await waitFor(() => assert.equal(differentOrganization.result.current.canEdit, true))
  assert.equal(differentOrganization.result.current.editor.reference, "20")
  act(() => reopened.result.current.discard())
  await waitFor(() => assert.equal(reopened.result.current.state, "saved"))
  assert.equal(reopened.result.current.measurementEligible, true)
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 0)
})

test("measurement eligibility requires the current persisted result and excludes every incomplete or unresolved state", () => {
  const plan = f.publicPlan(f.persist({ base_revision: 2, document: { ...f.initial.document, calibration: f.circle } }))
  const args = { plan, imageId: image.id, receipt: { phase: "idle" }, dirty: false, needsRebase: false, pending: false, readError: false, available: true }
  assert.deepEqual(calibrationProductState(args), { state: "saved", measurementEligible: true })
  for (const override of [{ dirty: true }, { needsRebase: true }, { readError: true }, { available: false }, { imageId: "different-image" },
    { plan: { ...plan, document: { ...plan.document, calibration: { ...plan.document.calibration, result: null } } } },
    ...["saving", "checking", "uncertain", "conflict", "error"].map(phase => ({ receipt: { phase } }))]) {
    assert.equal(calibrationProductState({ ...args, ...override }).measurementEligible, false)
  }
  assert.equal(calibrationProductState({ ...args, plan: undefined, pending: true }).state, "loading")
  assert.equal(calibrationProductState({ ...args, plan: initial }).state, "uncalibrated")
})

test("canceling navigation preserves the draft; confirming discard clears it before navigating", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  let navigated = 0
  const view = render(h(Workspace, { queryClient, navigate: () => { navigated++; assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), null) } }))
  await editingWorkspace(view)
  const before = queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id))
  const leaving = new window.Event("beforeunload", { cancelable: true })
  window.dispatchEvent(leaving)
  assert.equal(leaving.defaultPrevented, true)
  fireEvent.click(view.getByRole("button", { name: "Navigate" }))
  const dialog = await view.findByRole("alertdialog")
  assert.equal(navigated, 0)
  fireEvent.click(view.getAllByRole("button", { name: messages.common.unsavedChanges.continueEditing, exact: true }).at(-1))
  await waitFor(() => assert.equal(view.queryByRole("alertdialog"), null))
  assert.deepEqual(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), before)
  fireEvent.click(view.getByRole("button", { name: "Navigate" }))
  await view.findByRole("alertdialog")
  assert.ok(dialog)
  fireEvent.click(view.getByRole("button", { name: messages.common.unsavedChanges.discard, exact: true }))
  await waitFor(() => assert.equal(navigated, 1))
  const clean = new window.Event("beforeunload", { cancelable: true }); window.dispatchEvent(clean)
  assert.equal(clean.defaultPrevented, false)
})

test("a save starting while the discard dialog is open vetoes navigation and keeps its draft until acknowledged", async () => {
  const server = backend(), queryClient = client(), began = deferred(), barrier = deferred()
  const notices = []; toast.info = (title, options) => notices.push({ title, description: options.description })
  globalThis.fetch = async (url, init) => { if (init.method === "PUT") { began.resolve(); await barrier.promise } return server.fetch(url, init) }
  let navigated = 0
  const view = render(h(Workspace, { queryClient, navigate: () => { navigated++ } }))
  await editingWorkspace(view)
  fireEvent.click(view.getByRole("button", { name: "Navigate" }))
  await view.findByRole("alertdialog")
  let saving
  await act(async () => { saving = requestCalibrationSave(queryClient, { caseId: image.caseId, imageId: image.id },
    { baseRevision: initial.revision, calibration: { kind: "REFERENCE_LINE", start: { x: 0.4, y: 0.5 }, end: { x: 0.6, y: 0.5 }, known_length_mm: 25 } }); await began.promise })
  fireEvent.click(view.getByRole("button", { name: messages.common.unsavedChanges.discard, exact: true }))
  await waitFor(() => assert.equal(view.queryByRole("alertdialog"), null))
  assert.equal(navigated, 0)
  assert.ok(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)))
  assert.deepEqual(notices, [{ title: messages.cases.workspace.calibration.remote.navigationBlockedTitle, description: messages.cases.workspace.calibration.remote.navigationBlockedDescription }])
  fireEvent.click(view.getByRole("button", { name: "Navigate" }))
  assert.equal(navigated, 0)
  await act(async () => { barrier.resolve(); await saving })
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), null))
  fireEvent.click(view.getByRole("button", { name: "Navigate" }))
  assert.equal(navigated, 1)
})

test("image and case deletion refuse dirty drafts before any request, including drafts whose view is unmounted", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const hook = renderHook(() => useImageCalibration(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.canEdit, true))
  act(() => hook.result.current.changeReference("invalid"))
  hook.unmount()
  const noRequest = { fetchImpl: async () => assert.fail("dirty calibration must block deletion before HTTP") }
  assert.deepEqual(await requestCaseDeletion(queryClient, image.caseId, noRequest), { phase: "error", message: "blocked" })
  assert.deepEqual(await requestImageDeletion(queryClient, { caseId: image.caseId, imageId: image.id, uploadId: "upload" }, noRequest), { phase: "error", message: "blocked" })
  assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)).reference, "invalid")
})

test("a persisted save clears its matching draft even after the view unmounts", async () => {
  const server = backend(), queryClient = client(), began = deferred(), barrier = deferred()
  globalThis.fetch = async (url, init) => { if (init.method === "PUT") { began.resolve(); await barrier.promise } return server.fetch(url, init) }
  const hook = renderHook(() => useImageCalibration(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.canEdit, true))
  act(() => { hook.result.current.placeMarker(); hook.result.current.changeReference("25") })
  let saving
  await act(async () => { saving = hook.result.current.save.mutateAsync({ input: hook.result.current.command() }); await began.promise })
  hook.unmount()
  barrier.resolve(); await saving
  assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), null)
  const reopened = renderHook(() => useImageCalibration(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(reopened.result.current.state, "saved"))
  assert.equal(reopened.result.current.measurementEligible, true)
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
})

test("an uncertain save blocks leaving and discarding, then checking shows success once without another PUT", async () => {
  const server = backend(), queryClient = client(), notices = []
  let unreadable = false
  toast.success = (title, options) => notices.push(["success", title, options.description]); toast.error = (title, options) => notices.push(["error", title, options.description])
  globalThis.fetch = async (url, init) => {
    if (init.method === "PUT") { unreadable = true; await server.fetch(url, init); throw new TypeError("response lost") }
    if (url.endsWith("/plan") && unreadable) throw new TypeError("read unavailable")
    return server.fetch(url, init)
  }
  let navigated = 0
  const view = render(h(Workspace, { queryClient, navigate: () => { navigated++ } }))
  await editingWorkspace(view)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save }))
  await waitFor(() => assert.ok(view.queryByRole("button", { name: messages.cases.workspace.calibration.remote.check })))
  assert.ok(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  assert.equal(view.getByRole("button", { name: messages.cases.workspace.calibration.reset }).disabled, true)
  fireEvent.click(view.getByRole("button", { name: "Navigate" }))
  assert.equal(navigated, 0)
  assert.equal(view.queryByRole("alertdialog"), null)
  assert.equal(notices.some(([kind]) => kind === "success"), false)
  unreadable = false
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.check }))
  await waitFor(() => assert.deepEqual(notices.filter(([kind]) => kind === "success"), [["success", messages.cases.workspace.calibration.savedTitle, messages.cases.workspace.calibration.savedDescription]]))
  assert.ok(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
  fireEvent.click(view.getByRole("button", { name: "Caso", exact: true }))
  await openCalibration(view)
  assert.equal(notices.filter(([kind]) => kind === "success").length, 1)
})

test("a failed initial read shows a red Calibrate tooltip and retries from that same action without writes", async () => {
  const server = backend(), queryClient = client(), errors = [], errorIds = []
  toast.error = (title, options) => { errors.push({ title, description: options.description }); errorIds.push(options.id) }
  let fail = true, planReads = 0
  globalThis.fetch = (url, init) => {
    if (url.endsWith("/plan")) {
      planReads++
      if (fail) return Promise.resolve(Response.json({ error: { code: "SERVICE_UNAVAILABLE" } }, { status: 503 }))
    }
    return server.fetch(url, init)
  }
  const view = render(h(Workspace, { queryClient }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await waitFor(() => assert.equal(queryClient.getQueryState(keys.imagePlan(image.caseId, image.id)).status, "error"))
  await openImageOptions(view)

  const errorCopy = messages.cases.workspace.image.calibrationReadError
  const calibrate = view.getByRole("button", { name: messages.cases.workspace.image.calibrate, exact: true })
  assert.ok(calibrate.className.includes("text-destructive"))
  const descriptionId = calibrate.getAttribute("aria-describedby")
  assert.ok(descriptionId)
  assert.equal(document.getElementById(descriptionId).textContent, errorCopy)
  assert.ok(document.getElementById(descriptionId).className.includes("sr-only"))
  assert.equal(view.queryByRole("alert"), null)
  assert.equal(view.queryByRole("button", { name: messages.cases.workspace.calibration.remote.retry }), null)
  assert.equal(errors.length, 1)
  fireEvent.focus(calibrate)
  assert.equal((await view.findByRole("tooltip")).textContent, errorCopy)
  fireEvent.blur(calibrate)

  fireEvent.click(calibrate)
  await waitFor(() => {
    assert.equal(planReads, 2)
    assert.equal(queryClient.getQueryState(keys.imagePlan(image.caseId, image.id)).fetchStatus, "idle")
  })
  assert.ok(view.getByRole("button", { name: messages.cases.workspace.image.calibrate, exact: true }))
  assert.equal(view.queryByRole("slider", { name: "Comprimento real" }), null)
  assert.equal(view.queryByRole("heading", { name: messages.cases.workspace.calibration.title, exact: true }), null)
  assert.equal(view.queryByRole("alert"), null)
  assert.equal(server.calls.some(call => call.method === "PUT" || call.method === "PATCH"), false)

  fail = false
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.image.calibrate, exact: true }))
  await waitFor(() => assert.equal(planReads, 3))
  await waitFor(() => assert.ok(view.getByRole("slider", { name: "Comprimento real" })))
  assert.equal(view.queryByRole("button", { name: messages.cases.workspace.calibration.remote.retry }), null)
  assert.equal(server.calls.some(call => call.method === "PUT" || call.method === "PATCH"), false)
  assert.deepEqual(errors, Array(2).fill({ title: messages.cases.workspace.calibration.remote.readErrorTitle,
    description: messages.cases.workspace.calibration.remote.readErrorDescription }))
  assert.deepEqual(errorIds, Array(2).fill(`calibration-read-error:${image.caseId}:${image.id}`))
})

test("leaving Image while its Calibrate retry is pending prevents a late response from opening the editor", async () => {
  const server = backend(), queryClient = client(), recovery = deferred()
  let planReads = 0
  globalThis.fetch = (url, init) => {
    if (url.endsWith("/plan")) {
      planReads++
      if (planReads === 1) return Promise.resolve(Response.json({ error: { code: "SERVICE_UNAVAILABLE" } }, { status: 503 }))
      if (planReads === 2) return recovery.promise
    }
    return server.fetch(url, init)
  }
  const view = render(h(Workspace, { queryClient }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await waitFor(() => assert.equal(queryClient.getQueryState(keys.imagePlan(image.caseId, image.id)).status, "error"))
  await openImageOptions(view)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.image.calibrate, exact: true }))
  await waitFor(() => assert.equal(planReads, 2))
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.sidebar.title, exact: true }))
  assert.equal(view.getByRole("button", { name: messages.cases.workspace.sidebar.title, exact: true }).getAttribute("aria-pressed"), "true")

  await act(async () => recovery.resolve(Response.json(server.persisted)))
  await waitFor(() => assert.equal(queryClient.getQueryState(keys.imagePlan(image.caseId, image.id)).fetchStatus, "idle"))
  assert.equal(view.queryByRole("slider", { name: "Comprimento real" }), null)
  assert.equal(view.queryByRole("heading", { name: messages.cases.workspace.calibration.title, exact: true }), null)
  assert.equal(server.calls.some(call => call.method === "PUT" || call.method === "PATCH"), false)
})

test("discarding a conflict reloads a known newer revision when reconciliation failed; stale saved scales stay ineligible", async () => {
  const server = backend(), queryClient = client()
  server.persisted = f.publicPlan(f.persist({ base_revision: 2, document: { ...f.initial.document, calibration: f.circle } }))
  let unreadable = false
  globalThis.fetch = async (url, init) => {
    if (init.method === "PUT") {
      server.persisted = f.publicPlan(f.persist({ base_revision: 3, document: { ...f.initial.document, calibration: f.line } }))
      unreadable = true
      return Response.json({ error: { code: "PLAN_REVISION_CONFLICT", uncertain: false, currentRevision: 4 } }, { status: 409 })
    }
    if (unreadable) throw new TypeError("read unavailable")
    return server.fetch(url, init)
  }
  const hook = renderHook(() => useImageCalibration(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.measurementEligible, true))
  act(() => hook.result.current.changeReference("25"))
  await act(async () => { await hook.result.current.save.mutateAsync({ input: hook.result.current.command() }) })
  await waitFor(() => assert.equal(hook.result.current.state, "conflict"))
  assert.equal(hook.result.current.plan.revision, 3)
  act(() => hook.result.current.discard())
  await waitFor(() => assert.equal(hook.result.current.planQuery.isError, true))
  assert.equal(hook.result.current.measurementEligible, false)
  assert.equal(hook.result.current.canEdit, false)
  unreadable = false
  act(() => hook.result.current.refresh())
  await waitFor(() => assert.equal(hook.result.current.state, "saved"))
  assert.equal(hook.result.current.plan.revision, 4)
  assert.equal(hook.result.current.editor.kind, "line")
  assert.equal(hook.result.current.measurementEligible, true)
})

test("the image trash action asks to discard calibration before opening its own destructive confirmation", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  let deleted = false
  const view = render(h(Workspace, { queryClient, actions: h(CaseImageDeleteAction, { image, onDeleted: () => { deleted = true } }) }))
  await editingWorkspace(view)
  fireEvent.click(view.getByRole("button", { name: messages.cases.imageDeletion.namedAction.replace("{name}", image.originalFilename) }))
  await view.findByRole("alertdialog", { name: messages.common.unsavedChanges.title })
  assert.equal(view.queryByRole("alertdialog", { name: messages.cases.imageDeletion.title }), null)
  fireEvent.click(view.getByRole("button", { name: messages.common.unsavedChanges.discard, exact: true }))
  await view.findByRole("alertdialog", { name: messages.cases.imageDeletion.title })
  assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), null)
  assert.equal(deleted, false)
  assert.equal(server.calls.some(call => call.method === "DELETE"), false)
})

test("the shared guard discards current registrations rather than an old form and handles multiple unsaved forms", async () => {
  const first = { dirty: true, discarded: 0 }, second = { dirty: true, discarded: 0 }, replacement = { dirty: true, discarded: 0 }
  let navigated = 0
  function Form({ record, label }) {
    const { registerUnsavedChangesHandler } = useUnsavedChangesGuard()
    React.useEffect(() => registerUnsavedChangesHandler({ hasUnsavedChanges: () => record.dirty,
      discardChanges: () => { record.dirty = false; record.discarded++ },
      getUnsavedChanges: () => [{ field: label, label, previousValue: "before", value: "after" }],
    }), [record, label, registerUnsavedChangesHandler])
    return null
  }
  const tree = current => h(NextIntlClientProvider, { locale: "pt-BR", timeZone: "UTC", messages }, h(UnsavedChangesGuard, null,
    h(Form, { record: current, label: "first" }), h(Form, { record: second, label: "second" }), h(NavigationProbe, { navigate: () => { navigated++ } })))
  const view = render(tree(first))
  fireEvent.click(view.getByRole("button", { name: "Navigate" }))
  await view.findByRole("alertdialog")
  view.rerender(tree(replacement))
  fireEvent.click(view.getByRole("button", { name: messages.common.unsavedChanges.discard, exact: true }))
  assert.equal(first.discarded, 0)
  assert.equal(replacement.discarded, 1)
  assert.equal(second.discarded, 1)
  assert.equal(navigated, 1)
})

test("image options wait for decoding; saving calibration hides the reference and reopens the saved scale", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  const ruler = view.getByRole("button", { name: messages.cases.workspace.image.title, exact: true })
  assert.equal(ruler.disabled, true)
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await waitFor(() => assert.equal(ruler.disabled, false))
  fireEvent.click(ruler)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.image.calibrate }))
  const reference = await referenceInput(view, "Comprimento real")
  fireEvent.change(reference, { target: { value: "2,5" } })
  await chooseUnit(view, "cm")
  // Changing units preserves the physical size; explicitly enter 2.5 cm afterwards.
  fireEvent.change(reference, { target: { value: "2,5" } })
  fireEvent.click(view.getByRole("button", { name: "Posicionar referência" }))
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  fireEvent.keyDown(viewport, { key: "ArrowRight", shiftKey: true })
  assert.equal(viewport.querySelector("svg line")?.getAttribute("x1"), "810")
  fireEvent.click(view.getByRole("button", { name: "Confirmar calibração" }))
  await savedImageOptions(view)
  assert.ok(view.getByLabelText(messages.cases.workspace.calibration.savedScale))
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
  const sent = server.calls.find(call => call.method === "PUT").body
  assert.equal(sent.calibration.known_length_mm, 25)
  assert.equal(sent.calibration.start.x, 0.405)
  assert.equal(sent.calibration.result, undefined)
  fireEvent.click(view.getByRole("button", { name: "Caso", exact: true }))
  assert.equal(viewport.querySelector("[data-calibration-handle]"), null, "the calibration reference is hidden")
  assert.ok(!viewport.querySelector("[data-distance-id] line"), "the saved distance stays hidden in case information")
  assert.equal(view.queryByRole("button", { name: "Marcar referência" }), null)
  view.unmount()
  queryClient.clear()
  const reopened = render(h(Workspace, { queryClient }))
  await waitFor(() => assert.ok(reopened.queryByRole("img")))
  fireEvent.load(reopened.getByRole("img"))
  await openCalibration(reopened)
  await waitFor(() => assert.ok(reopened.container.querySelector("[data-calibration-viewport] svg line")), "recalibration restores the persisted reference")
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
})

test("the ruler is the default control and saves centimetres as millimetres without requiring typing", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await openCalibration(view)
  const ruler = await view.findByRole("slider", { name: "Comprimento real" })
  assert.equal(view.queryByRole("textbox"), null)
  assert.equal(view.queryByText(messages.cases.workspace.calibration.description), null)
  assert.equal(view.container.querySelector("details"), null)
  assert.equal(view.queryByRole("tooltip"), null)
  fireEvent.click(view.getByRole("button", { name: "Posicionar referência" }))
  assert.equal(view.queryByRole("alert"), null, "placing a marker before choosing a size is an incomplete draft, not an error")
  fireEvent.change(ruler, { target: { value: "2.5" } })
  fireEvent.click(view.getByRole("button", { name: "Confirmar calibração" }))
  await savedImageOptions(view)
  assert.equal(server.persisted.document.calibration.known_length_mm, 25)
  await openCalibration(view)
  fireEvent.click(view.getByRole("button", { name: "Outro valor" }))
  assert.equal(view.getByRole("textbox", { name: "Comprimento real" }).value, "25")
  await chooseUnit(view, "cm")
  fireEvent.click(view.getByRole("button", { name: "Outro valor" }))
  assert.equal(view.getByRole("button", { name: "Confirmar calibração" }).disabled, true, "opening or closing typing does not dirty a saved calibration")
  fireEvent.change(view.getByRole("slider", { name: "Comprimento real" }), { target: { value: "3" } })
  fireEvent.click(view.getByRole("button", { name: "Confirmar calibração" }))
  await waitFor(() => assert.equal(server.persisted.document.calibration.known_length_mm, 30))
})

test("a typed size beyond the ruler range reopens exactly and collapsing the input preserves it", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await openCalibration(view)
  fireEvent.change(await referenceInput(view, "Comprimento real"), { target: { value: "123,456" } })
  fireEvent.click(view.getByRole("button", { name: "Posicionar referência" }))
  fireEvent.click(view.getByRole("button", { name: "Outro valor" }))
  fireEvent.click(view.getByRole("button", { name: "Confirmar calibração" }))
  await savedImageOptions(view)
  assert.equal(server.persisted.document.calibration.known_length_mm, 123.456)
  view.unmount(); queryClient.clear()
  const reopened = render(h(Workspace, { queryClient }))
  await waitFor(() => assert.ok(reopened.queryByRole("img")))
  fireEvent.load(reopened.getByRole("img"))
  await openCalibration(reopened)
  assert.equal((await reopened.findByRole("textbox", { name: "Comprimento real" })).value, "123.456")
  assert.equal(reopened.getByRole("button", { name: "Confirmar calibração" }).disabled, true)
})

test("calibration explanations open as tooltips by keyboard or tap without changing the draft", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await openCalibration(view)
  const help = await view.findByRole("button", { name: "Como ajustar" })
  assert.equal(view.queryByRole("tooltip"), null)
  act(() => help.focus())
  assert.ok((await view.findByRole("tooltip")).textContent.includes(messages.cases.workspace.calibration.lineHint))
  fireEvent.keyDown(help, { key: "Escape" })
  await waitFor(() => assert.equal(view.queryByRole("tooltip"), null))
  act(() => help.blur())
  fireEvent.click(help)
  assert.ok((await view.findByRole("tooltip")).textContent.includes(messages.cases.workspace.calibration.remote.keyboard))
  fireEvent.click(help)
  await waitFor(() => assert.equal(view.queryByRole("tooltip"), null))
  fireEvent.click(view.getByRole("button", { name: "Sobre a medida real" }))
  assert.ok((await view.findByRole("tooltip")).textContent.includes(messages.cases.workspace.calibration.remote.sizeHelp))
  fireEvent.keyDown(document, { key: "Escape" })
  await waitFor(() => assert.equal(view.queryByRole("tooltip"), null))
  assert.equal(view.queryByRole("button", { name: "Sobre a calibração" }), null)
  assert.equal(view.getByRole("slider", { name: "Comprimento real" }).value, "0")
  assert.equal(view.getByRole("button", { name: "Descartar ajustes" }).disabled, false, "an unchanged calibration form can still be cancelled")
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 0)
})

test("circle editing, invalid input, discard and preview renewal preserve the correct image draft", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await openCalibration(view)
  const shape = await view.findByRole("button", { name: "Círculo", exact: true })
  fireEvent.click(shape)
  const reference = await referenceInput(view, "Diâmetro real")
  fireEvent.change(reference, { target: { value: "10001" } })
  fireEvent.click(view.getByRole("button", { name: "Posicionar referência" }))
  assert.equal(view.getByRole("button", { name: "Confirmar calibração" }).disabled, true)
  assert.equal(reference.getAttribute("aria-invalid"), "true")
  fireEvent.change(reference, { target: { value: "20" } })
  act(() => { queryClient.setQueryData(keys.preview(image.caseId, image.id), current => ({ ...current, url: "https://storage.example/renewed.png" })) })
  assert.equal(reference.value, "20")
  await waitFor(() => assert.equal(view.getByRole("img").src, "https://storage.example/renewed.png"))
  fireEvent.load(view.getByRole("img"))
  await waitFor(() => assert.equal(view.getByRole("button", { name: "Confirmar calibração" }).disabled, false))
  fireEvent.click(view.getByRole("button", { name: "Descartar ajustes" }))
  assert.ok(view.getByRole("button", { name: messages.cases.workspace.image.calibrate }))
  await openCalibration(view)
  assert.equal((await referenceInput(view, "Comprimento real")).value, "")
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 0)
})

test("an unconfirmed save keeps its draft and a check reads the persisted result without replaying PUT", async () => {
  const server = backend(), queryClient = client()
  let unreadable = false
  globalThis.fetch = async (url, init) => {
    if (init.method === "PUT") { unreadable = true; await server.fetch(url, init); throw new TypeError("response lost") }
    if (unreadable) throw new TypeError("read unavailable")
    return server.fetch(url, init)
  }
  const hook = renderHook(() => useImageCalibration(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.canEdit, true))
  act(() => hook.result.current.placeMarker())
  act(() => hook.result.current.changeReference("25"))
  const command = hook.result.current.command()
  await act(async () => { await hook.result.current.save.mutateAsync({ input: command }) })
  await waitFor(() => assert.equal(hook.result.current.receipt.phase, "uncertain"))
  assert.equal(hook.result.current.editor.reference, "25")
  assert.equal(hook.result.current.canEdit, false)
  unreadable = false
  act(() => hook.result.current.check())
  await waitFor(() => assert.equal(hook.result.current.receipt.phase, "saved"))
  assert.equal(hook.result.current.hasChanges, false)
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
})

test("revision conflict retains the draft and disables save until explicitly discarding to load the latest plan", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = async (url, init) => {
    if (init.method === "PUT") {
      server.persisted = f.publicPlan(f.persist({ base_revision: 2, document: { ...f.initial.document, calibration: f.circle } }))
      return Response.json({ error: { code: "PLAN_REVISION_CONFLICT", uncertain: false } }, { status: 409 })
    }
    return server.fetch(url, init)
  }
  const hook = renderHook(() => useImageCalibration(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.canEdit, true))
  act(() => hook.result.current.placeMarker())
  act(() => hook.result.current.changeReference("25"))
  await act(async () => { await hook.result.current.save.mutateAsync({ input: hook.result.current.command() }) })
  await waitFor(() => assert.equal(hook.result.current.receipt.phase, "conflict"))
  assert.equal(hook.result.current.editor.reference, "25")
  assert.equal(hook.result.current.canSave, false)
  act(() => hook.result.current.discard())
  await waitFor(() => assert.equal(hook.result.current.hasChanges, false))
  assert.equal(hook.result.current.editor.kind, "circle")
  assert.equal(hook.result.current.editor.baseRevision, 3)
})

test("saving locks edits immediately and ignores simultaneous changes until the persisted acknowledgement arrives", async () => {
  const server = backend(), queryClient = client(), began = deferred(), barrier = deferred()
  globalThis.fetch = async (url, init) => {
    if (init.method === "PUT") { began.resolve(); await barrier.promise }
    return server.fetch(url, init)
  }
  const hook = renderHook(() => useImageCalibration(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.canEdit, true))
  act(() => hook.result.current.placeMarker())
  act(() => hook.result.current.changeReference("25"))
  let saving
  await act(async () => { saving = hook.result.current.save.mutateAsync({ input: hook.result.current.command() }); await began.promise })
  await waitFor(() => assert.equal(hook.result.current.locked, true))
  act(() => hook.result.current.changeReference("99"))
  assert.equal(hook.result.current.editor.reference, "25")
  await act(async () => { barrier.resolve(); await saving })
  assert.equal(hook.result.current.hasChanges, false)
  assert.equal(hook.result.current.plan.document.calibration.known_length_mm, 25)
})

test("pointer gestures map the displayed rectangle to the original image and cannot edit saved markers in other panels", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await openCalibration(view)
  const input = await referenceInput(view, "Comprimento real")
  fireEvent.change(input, { target: { value: "50" } })
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  view.getByRole("img").parentElement.getBoundingClientRect = () => ({ left: 100, top: 50, width: 1000, height: 500, right: 1100, bottom: 550 })
  fireEvent.pointerDown(viewport, { button: 0, clientX: 200, clientY: 150 })
  fireEvent.pointerMove(viewport, { clientX: 600, clientY: 350 })
  fireEvent.pointerUp(viewport, { clientX: 600, clientY: 350 })
  fireEvent.click(view.getByRole("button", { name: "Confirmar calibração" }))
  await savedImageOptions(view)
  const sent = server.calls.find(call => call.method === "PUT").body.calibration
  assert.deepEqual(sent.start, { x: 0.1, y: 0.2 })
  assert.deepEqual(sent.end, { x: 0.5, y: 0.6 })
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.images.title, exact: true }))
  assert.ok(!viewport.querySelector("[data-distance-id] line"))
  assert.equal(viewport.querySelector("[data-distance-draft]"), null)
  const savedGeometry = structuredClone(server.persisted.document.objects)
  fireEvent.pointerDown(viewport, { button: 0, clientX: 200, clientY: 150 })
  fireEvent.pointerUp(viewport, { clientX: 800, clientY: 400 })
  assert.ok(!viewport.querySelector("[data-distance-id] line"))
  assert.deepEqual(server.persisted.document.objects, savedGeometry)
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
})

test("a circle saves its center and edge using the actual diameter and reopens as a circle", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await openCalibration(view)
  fireEvent.click(await view.findByRole("button", { name: "Círculo", exact: true }))
  fireEvent.change(await referenceInput(view, "Diâmetro real"), { target: { value: "20" } })
  fireEvent.click(view.getByRole("button", { name: "Posicionar referência" }))
  fireEvent.click(view.getByRole("button", { name: "Confirmar calibração" }))
  await savedImageOptions(view)
  assert.ok(Math.abs(server.persisted.document.calibration.result.reference_length_px - 200) < 1e-9)
  assert.ok(Math.abs(server.persisted.document.calibration.result.mm_per_pixel - 0.1) < 1e-12)
  assert.equal(server.persisted.document.calibration.known_diameter_mm, 20)
  view.unmount(); queryClient.clear()
  const reopened = render(h(Workspace, { queryClient }))
  await waitFor(() => assert.ok(reopened.queryByRole("img")))
  fireEvent.load(reopened.getByRole("img"))
  await openCalibration(reopened)
  assert.equal((await reopened.findByRole("button", { name: "Círculo", exact: true })).getAttribute("aria-pressed"), "true")
  assert.equal((await referenceInput(reopened, "Diâmetro real")).value, "20")
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
})

test("a different image never inherits the previous image's draft or original dimensions", async () => {
  const server = backend(), queryClient = client()
  const other = { ...image, id: "00000000-0000-4000-8000-000000000999", widthPx: 1000, heightPx: 2000, previewWidthPx: 800, previewHeightPx: 1600 }
  const otherServer = backend(other)
  globalThis.fetch = async (url, init) => url.includes(other.id) && url.endsWith("/plan")
    ? Response.json({ ...initial, imageId: other.id }) : url.includes(other.id) ? otherServer.fetch(url, init) : server.fetch(url, init)
  const view = render(h(Workspace, { queryClient }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await openCalibration(view)
  fireEvent.change(await referenceInput(view, "Comprimento real"), { target: { value: "25" } })
  fireEvent.click(view.getByRole("button", { name: "Posicionar referência" }))
  view.rerender(h(Workspace, { queryClient, selected: other }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await openCalibration(view)
  const input = await referenceInput(view, "Comprimento real")
  assert.equal(input.value, "")
  assert.equal(view.container.querySelector("[data-calibration-viewport] svg line"), null)
  assert.equal(view.getByRole("button", { name: "Confirmar calibração" }).disabled, true)
})

test("switching from drawing to pan cancels an in-progress gesture before pointer release", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await openCalibration(view)
  fireEvent.change(await referenceInput(view, "Comprimento real"), { target: { value: "50" } })
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  view.getByRole("img").parentElement.getBoundingClientRect = () => ({ left: 100, top: 50, width: 1000, height: 500, right: 1100, bottom: 550 })
  fireEvent.pointerDown(viewport, { button: 0, clientX: 200, clientY: 150 })
  fireEvent.pointerMove(viewport, { clientX: 600, clientY: 350 })
  assert.ok(viewport.querySelector("svg line"))
  fireEvent.click(view.getByRole("button", { name: "Mover imagem", exact: true }))
  fireEvent.pointerUp(viewport, { clientX: 600, clientY: 350 })
  assert.equal(viewport.querySelector("svg line"), null)
  assert.equal(view.getByRole("button", { name: "Confirmar calibração" }).disabled, true)
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 0)
})

test("updates batched in one event compose the geometry, value and unit instead of replacing each other", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const hook = renderHook(() => useImageCalibration(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.canEdit, true))
  act(() => {
    hook.result.current.placeMarker()
    hook.result.current.changeReference("25")
    hook.result.current.changeUnit("cm")
  })
  assert.equal(hook.result.current.editor.reference, "2.5")
  assert.equal(hook.result.current.editor.unit, "cm")
  assert.equal(hook.result.current.command().calibration.known_length_mm, 25)
  assert.ok(hook.result.current.marker)
  act(() => hook.result.current.discard())
  act(() => {
    hook.result.current.changeKind("circle")
    hook.result.current.placeMarker()
    hook.result.current.changeReference("20")
  })
  assert.equal(hook.result.current.command().calibration.kind, "REFERENCE_CIRCLE")
})

test("retrying a failed image with the same preview URL waits for decoding again before enabling calibration", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  const ruler = view.getByRole("button", { name: messages.cases.workspace.image.title, exact: true })
  fireEvent.load(view.getByRole("img"))
  await waitFor(() => assert.equal(ruler.disabled, false))
  fireEvent.error(view.getByRole("img"))
  const retry = await view.findByRole("button", { name: messages.cases.workspace.preview.refresh })
  assert.equal(ruler.disabled, true)
  fireEvent.click(retry)
  await waitFor(() => assert.ok(view.queryByRole("img")))
  assert.equal(ruler.disabled, true, "a successful metadata retry cannot stand in for image decoding")
  fireEvent.load(view.getByRole("img"))
  await waitFor(() => assert.equal(ruler.disabled, false))
})

test("a second touch cannot replace or finish the pointer that is drawing a reference", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await openCalibration(view)
  fireEvent.change(await referenceInput(view, "Comprimento real"), { target: { value: "50" } })
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  view.getByRole("img").parentElement.getBoundingClientRect = () => ({ left: 100, top: 50, width: 1000, height: 500, right: 1100, bottom: 550 })
  function pointer(type, id, primary, x, y) {
    const event = new dom.window.MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y })
    Object.defineProperties(event, { pointerId: { value: id }, isPrimary: { value: primary } })
    fireEvent(viewport, event)
  }
  pointer("pointerdown", 1, true, 200, 150)
  pointer("pointerdown", 2, false, 400, 300)
  pointer("pointermove", 1, true, 600, 350)
  pointer("pointerup", 2, false, 800, 400)
  assert.equal(view.getByRole("button", { name: "Confirmar calibração" }).disabled, true)
  pointer("pointerup", 1, true, 600, 350)
  fireEvent.click(view.getByRole("button", { name: "Confirmar calibração" }))
  await savedImageOptions(view)
  const calibration = server.calls.find(call => call.method === "PUT").body.calibration
  assert.deepEqual(calibration.start, { x: 0.1, y: 0.2 })
  assert.deepEqual(calibration.end, { x: 0.5, y: 0.6 })
})

test("a partially visible saved circle can be moved, resized by keyboard and saved without a geometry jump", async () => {
  const server = backend(), queryClient = client()
  server.persisted = { ...initial, revision: 1, updatedAt: "2026-10-26T15:00:00Z", document: { ...initial.document,
    calibration: { kind: "REFERENCE_CIRCLE", center: { x: 0.02, y: 0.5 }, edge: { x: 0.07, y: 0.5 }, known_diameter_mm: 20,
      result: { calibration_id: "b".repeat(64), reference_length_px: 200, mm_per_pixel: 0.1 } } } }
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await openCalibration(view)
  await view.findByRole("slider", { name: "Diâmetro real" })
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  await ready(view)
  const scope = runtime.getScope(viewport.querySelector("canvas"))
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.line, exact: true }))
  assert.ok(view.getByText(messages.cases.workspace.calibration.remote.linePlacementRequired))
  assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)).kind, "circle")
  assert.ok(Math.abs(runtime.item(view, "calibration-circle").radius - 100) < 1e-9)
  const from = scope.view.projectToView({ x: 40, y: 500 }), to = scope.view.projectToView({ x: 41, y: 499 })
  fireEvent.pointerDown(viewport, { button: 0, clientX: from.x, clientY: from.y })
  fireEvent.pointerUp(viewport, { clientX: to.x, clientY: to.y })
  assert.ok(Math.abs(runtime.item(view, "calibration-circle").position.x - 41) < 1e-9)
  assert.ok(Math.abs(runtime.item(view, "calibration-circle").radius - 100) < 1e-9)
  assert.equal(view.queryByText(messages.cases.workspace.calibration.remote.linePlacementRequired), null)
  const opposite = runtime.item(view, "start").position.clone()
  fireEvent.keyDown(viewport, { key: "ArrowRight", altKey: true }); fireEvent.keyUp(window, { key: "ArrowRight" })
  assert.ok(runtime.item(view, "start").position.getDistance(opposite) < 1e-9)
  const draft = queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)).geometry
  assert.ok(draft.center.x > 41 / 2000)
  assert.ok(Math.abs(draft.center.y - 0.499) < 1e-12)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.update }))
  await waitFor(() => assert.equal(server.calls.filter(call => call.method === "PUT").length, 1))
  const sent = server.calls.find(call => call.method === "PUT").body.calibration
  assert.deepEqual({ kind: sent.kind, center: sent.center, edge: sent.edge }, draft)
  assert.equal(sent.known_diameter_mm, 20)
  await waitFor(() => assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "true"))
  assert.equal(server.persisted.document.objects.length, 0)
  assert.equal(runtime.item(view, "calibration-circle").visible, false)
})

test("losing pointer capture cancels an unfinished reference instead of committing it on a late release", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await openCalibration(view)
  fireEvent.change(await referenceInput(view, "Comprimento real"), { target: { value: "50" } })
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  view.getByRole("img").parentElement.getBoundingClientRect = () => ({ left: 100, top: 50, width: 1000, height: 500, right: 1100, bottom: 550 })
  fireEvent.pointerDown(viewport, { button: 0, clientX: 200, clientY: 150 })
  fireEvent.pointerMove(viewport, { clientX: 600, clientY: 350 })
  assert.ok(viewport.querySelector("svg line"))
  fireEvent.lostPointerCapture(viewport)
  fireEvent.pointerUp(viewport, { clientX: 600, clientY: 350 })
  assert.equal(viewport.querySelector("svg line"), null)
  assert.equal(view.getByRole("button", { name: "Confirmar calibração" }).disabled, true)
})

const distanceId = "00000000-0000-4000-8000-000000000abc"
const distanceGeometry = { start: { x: 0.1, y: 0.2 }, end: { x: 0.7, y: 0.8 } }
function distancePlan() {
  return f.publicPlan(f.persist({ base_revision: 2, document: { ...f.initial.document, calibration: f.circle,
    objects: [{ id: distanceId, type: "LINE", start: { x: 0.2, y: 0.3 }, end: { x: 0.8, y: 0.3 }, label: "Existing distance" }] } }))
}

test("distance creation without a readable viewer placement is unavailable and allocates nothing", async () => {
  const server = backend(), queryClient = client()
  server.persisted = distancePlan(); globalThis.fetch = server.fetch
  let reads = 0
  const hook = renderHook(() => useImageDistance(image, true, false, false, () => { reads++; return null }), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.canCreate, true))
  const key = keys.imageDistanceDraft(image.caseId, image.id), objects = structuredClone(server.persisted.document.objects)
  const attempt = captureRandomUUID(() => {
    let result
    act(() => { result = hook.result.current.beginCreate("Unavailable distance") })
    return result
  })
  assert.deepEqual(attempt.value, { status: "unavailable" })
  assert.equal(attempt.calls(), 0)
  assert.equal(reads, 1)
  assert.equal(hook.result.current.editor, null)
  assert.equal(hook.result.current.selectedId, null)
  assert.equal(queryClient.getQueryData(key), null)
  assert.deepEqual(server.persisted.document.objects, objects)
  assert.equal(server.calls.filter(call => call.method !== "GET").length, 0)
})

test("an external placement candidate preserves a clean editor, selection, plan and write state", async () => {
  const server = backend(), queryClient = client()
  server.persisted = distancePlan(); globalThis.fetch = server.fetch
  const external = distancePlacementFixture(image, { bounds: { x: 0, y: 0, width: 4000, height: 2000 } })
  const hook = renderHook(() => useImageDistance(image, true, false, false, () => external), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.canEdit, true))
  act(() => assert.equal(hook.result.current.select(distanceId), true))
  act(() => assert.equal(hook.result.current.beginUpdate(distanceId), true))
  const key = keys.imageDistanceDraft(image.caseId, image.id), beforeEditor = structuredClone(queryClient.getQueryData(key))
  const beforeObjects = structuredClone(server.persisted.document.objects)
  const attempt = captureRandomUUID(() => {
    let result
    act(() => { result = hook.result.current.beginCreate("External distance") })
    return result
  })
  assert.equal(attempt.value.status, "integration-required")
  assert.ok(attempt.value.geometry)
  assert.ok(attempt.value.source)
  assert.equal(attempt.calls(), 0)
  assert.deepEqual(queryClient.getQueryData(key), beforeEditor)
  assert.equal(hook.result.current.editor.id, distanceId)
  assert.equal(hook.result.current.selectedId, distanceId)
  assert.equal(hook.result.current.editor.autosave, undefined)
  assert.deepEqual(server.persisted.document.objects, beforeObjects)
  assert.equal(server.calls.filter(call => call.method !== "GET").length, 0)
})

test("distance creation uses current source-pixel view bounds for its local center and length", async () => {
  const server = backend(), queryClient = client()
  server.persisted = f.publicPlan(f.persist({ base_revision: 2, document: { ...f.initial.document, calibration: f.circle, objects: [] } }))
  globalThis.fetch = server.fetch
  let view = distancePlacementFixture(image)
  const hook = renderHook(() => useImageDistance(image, true, false, false, () => view), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.canCreate, true))
  const toPixels = geometry => ({ start: { x: geometry.start.x * image.widthPx, y: geometry.start.y * image.heightPx },
    end: { x: geometry.end.x * image.widthPx, y: geometry.end.y * image.heightPx } })
  act(() => assert.equal(hook.result.current.beginCreate("First placement").status, "created"))
  const first = toPixels(hook.result.current.editor.geometry)
  assert.deepEqual({ x: (first.start.x + first.end.x) / 2, y: (first.start.y + first.end.y) / 2 }, { x: 1000, y: 500 })
  assert.ok(Math.abs(Math.hypot(first.end.x - first.start.x, first.end.y - first.start.y) - 1000 / 3) < 1e-8)
  act(() => assert.equal(hook.result.current.discard(), true))
  view = distancePlacementFixture(image, { bounds: { x: 300, y: 100, width: 600, height: 300 } })
  act(() => assert.equal(hook.result.current.beginCreate("Second placement").status, "created"))
  const second = toPixels(hook.result.current.editor.geometry)
  assert.deepEqual({ x: (second.start.x + second.end.x) / 2, y: (second.start.y + second.end.y) / 2 }, { x: 600, y: 250 })
  assert.ok(Math.abs(Math.hypot(second.end.x - second.start.x, second.end.y - second.start.y) - 100) < 1e-8)
  assert.equal(server.calls.filter(call => call.method !== "GET").length, 0)
})

test("workspace explains an external placement once and keeps the selected saved line without a write or retry", async () => {
  const server = backend(), queryClient = client(), notices = []
  server.persisted = distancePlan(); globalThis.fetch = server.fetch
  toast.info = (title, options) => notices.push({ title, ...options })
  const view = render(h(Workspace, { queryClient }))
  await openSavedDistances(view); await ready(view)
  const key = keys.imageDistanceDraft(image.caseId, image.id)
  await waitFor(() => assert.equal(queryClient.getQueryData(key)?.kind, "distance-update"))
  const original = structuredClone(server.persisted), editor = structuredClone(queryClient.getQueryData(key))
  const scope = runtime.getScope(view.container.querySelector("canvas"))
  const externalHalfLength = image.heightPx * 0.75
  for (let index = 0; index < 120 && Math.min(scope.view.bounds.width, scope.view.bounds.height) / 6 <= externalHalfLength; index++) {
    fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.viewer.zoomOut }))
    await frame()
  }
  assert.ok(Math.min(scope.view.bounds.width, scope.view.bounds.height) / 6 > externalHalfLength)
  const button = view.getByRole("button", { name: messages.cases.workspace.distance.new, exact: true })
  assert.equal(button.disabled, false)
  const attempt = captureRandomUUID(() => fireEvent.click(button))
  assert.equal(attempt.calls(), 0)
  assert.deepEqual(notices, [{ title: messages.cases.workspace.distance.placement.externalTitle,
    description: messages.cases.workspace.distance.placement.externalDescription }])
  assert.deepEqual(queryClient.getQueryData(key), editor)
  assert.deepEqual(server.persisted, original)
  assert.equal(server.calls.filter(call => call.method !== "GET").length, 0)
  await frame()
  assert.deepEqual(queryClient.getQueryData(key), editor, "no pending creation retries on a later frame")
  assert.equal(notices.length, 1)
})

for (const scenario of ["compatible", "external", "unavailable"]) test(`stage 5 workspace: placing a recovered draft is ${scenario} through the existing scene and autosave`, async () => {
  const { placeDistanceInView, lastDistanceInProject } = await import("../src/features/cases/lib/distance-creation-placement.ts")
  const server = backend(), queryClient = client(), notices = distanceNotices()
  server.persisted = savedDistancesPlan(); globalThis.fetch = distanceResultBackend(server)
  const key = keys.imageDistanceDraft(image.caseId, image.id), id = "00000000-0000-4000-8000-000000000199"
  queryClient.setQueryData(key, { kind: "distance-create", id, baseRevision: server.persisted.revision,
    label: "Recovered distance", geometry: null, sessionId: "recovered-session", localSequence: 0 })
  const original = structuredClone(server.persisted), read = PaperMarkerScene.prototype.distancePlacementView
  let captured = null
  PaperMarkerScene.prototype.distancePlacementView = function (...args) {
    const current = read.apply(this, args)
    captured = current
    return scenario === "unavailable" ? null : current
  }
  try {
    const view = render(h(Workspace, { queryClient }))
    await openSavedDistances(view); await ready(view)
    const surface = view.container.querySelector("[data-calibration-viewport]"), canvas = surface.querySelector("canvas")
    if (scenario === "external") {
      const scope = runtime.getScope(canvas)
      for (let index = 0; index < 120 && Math.min(scope.view.bounds.width, scope.view.bounds.height) / 6 <= image.heightPx; index++) {
        fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.viewer.zoomOut })); await frame()
      }
    } else if (scenario === "compatible") {
      for (let index = 0; index < 3; index++) fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.viewer.zoomIn }))
      const dial = view.getByRole("slider", { name: messages.cases.workspace.viewer.rotate })
      fireEvent.keyDown(dial, { key: "ArrowRight" }); fireEvent.keyUp(window, { key: "ArrowRight" }); await frame()
    }
    const before = structuredClone(queryClient.getQueryData(key)), camera = runtime.matrix(view)
    const attempt = captureRandomUUID(() => fireEvent.click(view.getByRole("button", { name: distanceCopy.place, exact: true })))
    assert.equal(attempt.calls(), 0)
    assert.equal(surface.querySelector("canvas"), canvas)
    assert.equal(runtime.matrix(view), camera, "positioning must not fit or replace the camera")
    if (scenario === "compatible") {
      const expected = placeDistanceInView(captured, lastDistanceInProject(original.document.objects))
      assert.equal(expected.status, "ready")
      const placed = queryClient.getQueryData(key)
      assert.deepEqual(placed.geometry, expected.geometry)
      assert.equal(placed.id, id); assert.equal(placed.label, before.label); assert.equal(placed.sessionId, before.sessionId)
      assert.ok(placed.autosave)
      await waitFor(() => assert.equal(server.persisted.document.objects.length, original.document.objects.length + 1), { timeout: 2500 })
      assert.equal(server.persisted.document.objects.at(-1).id, id)
      assert.deepEqual(server.persisted.document.objects.slice(0, -1), original.document.objects)
      const writes = server.calls.filter(call => call.method === "PATCH")
      assert.equal(writes.length, 1); assert.equal(writes[0].body.kind, "distance-create")
      assert.deepEqual(writes[0].body.start, expected.geometry.start); assert.deepEqual(writes[0].body.end, expected.geometry.end)
      assert.equal(server.persisted.document.objects.at(-1).measurement.values.length, 42.987654)
    } else {
      if (scenario === "external") {
        assert.equal(placeDistanceInView(captured, lastDistanceInProject(original.document.objects)).status, "integration-required")
        assert.deepEqual(notices, [{ kind: "info", title: distanceCopy.placement.externalTitle,
          description: distanceCopy.placement.externalRepositionDescription }])
      } else assert.deepEqual(notices, [])
      await frame()
      assert.deepEqual(queryClient.getQueryData(key), before)
      assert.deepEqual(server.persisted, original)
      assert.equal(server.calls.some(call => call.method === "PATCH"), false)
    }
  } finally { PaperMarkerScene.prototype.distancePlacementView = read }
})

test("the last persisted LINE, including a hidden one, sets new placement after reopening", async () => {
  const server = backend(), queryClient = client()
  server.persisted = distancePlan()
  const first = { ...server.persisted.document.objects[0], start: { x: 0.2, y: 0.2 }, end: { x: 0.2, y: 0.7 }, visible: true }
  const hiddenId = "00000000-0000-4000-8000-000000000abd"
  const hiddenLast = { ...first, id: hiddenId, start: { x: 0.1, y: 0.5 }, end: { x: 0.8, y: 0.5 }, visible: false }
  server.persisted.document.objects = [first, hiddenLast]
  globalThis.fetch = server.fetch
  const hook = renderHook(() => useImageDistance(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.canCreate, true))
  act(() => assert.equal(hook.result.current.select(first.id), true))
  act(() => assert.equal(hook.result.current.beginCreate("Placed after hidden line").status, "created"))
  const draftGeometry = structuredClone(hook.result.current.editor.geometry)
  const pixels = { start: { x: draftGeometry.start.x * image.widthPx, y: draftGeometry.start.y * image.heightPx },
    end: { x: draftGeometry.end.x * image.widthPx, y: draftGeometry.end.y * image.heightPx } }
  const placementAngle = Math.atan2(-(pixels.end.x - pixels.start.x), pixels.end.y - pixels.start.y) * 180 / Math.PI
  assert.ok(Math.abs(placementAngle - 5) < 1e-8)
  hook.unmount()
  const reopened = renderHook(() => useImageDistance(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.deepEqual(reopened.result.current.editor?.geometry, draftGeometry))
  assert.equal(reopened.result.current.editor.referenceId, first.id)
  assert.deepEqual(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)).geometry, draftGeometry)
  reopened.unmount()
  const freshClient = client()
  const reloaded = renderHook(() => useImageDistance(image, true, false), { wrapper: wrapper(freshClient) })
  await waitFor(() => assert.equal(reloaded.result.current.canCreate, true))
  act(() => assert.equal(reloaded.result.current.beginCreate("Created after a fresh GET").status, "created"))
  assert.deepEqual(reloaded.result.current.editor.geometry, draftGeometry)
  assert.notEqual(reloaded.result.current.editor.id, queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)).id)
  assert.deepEqual(server.persisted.document.objects.map(object => object.id), [first.id, hiddenId])
  assert.equal(server.calls.filter(call => call.method !== "GET").length, 0)
})

test("distance selection is clean, a creation keeps its UUID through edits and cancel is entirely local", async () => {
  const server = backend(), queryClient = client()
  server.persisted = distancePlan(); globalThis.fetch = server.fetch
  const savedObjects = structuredClone(server.persisted.document.objects)
  const hook = renderHook(() => useImageDistance(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.canEdit, true))
  act(() => assert.equal(hook.result.current.select(distanceId), true))
  assert.equal(hook.result.current.selectedId, distanceId)
  assert.equal(hook.result.current.editor, null)
  assert.equal(hasImagePlanDraft(queryClient, image.caseId, image.id), false)
  act(() => assert.equal(hook.result.current.beginCreate("Distância 1").status, "created"))
  const id = hook.result.current.editor.id
  assert.match(id, /^[0-9a-f-]{36}$/)
  assert.ok(server.persisted.document.objects.every(object => object.id !== id))
  assert.deepEqual(server.persisted.document.objects, savedObjects)
  assert.ok(hook.result.current.editor.geometry)
  assert.equal(hook.result.current.canSave, true)
  act(() => assert.equal(hook.result.current.changeGeometry(distanceGeometry), true))
  assert.equal(hook.result.current.editor.id, id)
  assert.equal(hook.result.current.command().id, id)
  assert.equal(hook.result.current.canSave, true)
  act(() => {
    assert.equal(hook.result.current.beginCreate("Distância 2").status, "blocked")
    assert.equal(hook.result.current.select(distanceId), false)
    assert.equal(hook.result.current.beginDelete(distanceId), false)
    assert.equal(hook.result.current.changeGeometry({ ...distanceGeometry, end: { x: 0.9, y: 0.8 } }), true)
  })
  assert.equal(hook.result.current.editor.id, id)
  act(() => assert.equal(hook.result.current.discard(), true))
  assert.equal(hook.result.current.editor, null)
  assert.equal(hasImagePlanDraft(queryClient, image.caseId, image.id), false)
  assert.equal(server.calls.filter(call => call.method !== "GET").length, 0)
})

test("distance drafts survive remount, remain isolated from another organization and cannot be recreated by stale callbacks after clear", async () => {
  const server = backend(), queryClient = client()
  server.persisted = distancePlan(); globalThis.fetch = server.fetch
  const first = renderHook(() => useImageDistance(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(first.result.current.canEdit, true))
  act(() => { first.result.current.beginCreate("Distância 1"); first.result.current.changeGeometry({ start: distanceGeometry.start, end: distanceGeometry.start }) })
  const draft = queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id))
  assert.equal(first.result.current.command(), null)
  const detached = first.result.current
  first.unmount()
  assert.equal(detached.changeGeometry(distanceGeometry), false)
  assert.equal(detached.discard(), false)
  assert.deepEqual(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)), draft)
  const reopened = renderHook(() => useImageDistance(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(reopened.result.current.canEdit, true))
  assert.deepEqual(reopened.result.current.editor, draft)
  assert.equal(reopened.result.current.hasChanges, true)
  assert.equal(reopened.result.current.canSave, false)
  const separate = renderHook(() => useImageDistance(image, true, false), { wrapper: wrapper(client()) })
  await waitFor(() => assert.equal(separate.result.current.canEdit, true))
  assert.equal(separate.result.current.editor, null)
  const stale = reopened.result.current
  reopened.unmount(); queryClient.clear()
  assert.equal(stale.beginCreate("Stale edit").status, "blocked")
  assert.equal(stale.changeGeometry(distanceGeometry), false)
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)), undefined)
})

test("distance save acknowledges and clears only its draft while selection remains separate from unsaved state", async () => {
  const server = backend(), queryClient = client()
  server.persisted = distancePlan(); globalThis.fetch = server.fetch
  const hook = renderHook(() => useImageDistance(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.canEdit, true))
  act(() => { hook.result.current.beginCreate("Distância 1"); hook.result.current.changeGeometry(distanceGeometry) })
  const input = hook.result.current.command()
  await act(async () => { assert.equal((await hook.result.current.save.mutateAsync({ input })).phase, "saved") })
  await waitFor(() => assert.equal(hook.result.current.editor, null))
  assert.equal(hook.result.current.selectedId, input.id)
  assert.equal(hook.result.current.hasChanges, false)
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)), null)
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 0)
})

test("distance and calibration react to each other's drafts; a newer plan never rebases distance geometry silently", async () => {
  const server = backend(), queryClient = client()
  server.persisted = distancePlan(); globalThis.fetch = server.fetch
  const hook = renderHook(() => ({ calibration: useImageCalibration(image, true, false), distance: useImageDistance(image, true, false) }), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.distance.canEdit, true))
  act(() => { hook.result.current.distance.beginUpdate(distanceId); hook.result.current.distance.changeGeometry(distanceGeometry) })
  await waitFor(() => assert.equal(hook.result.current.calibration.canEdit, false))
  assert.equal(hook.result.current.calibration.measurementEligible, true)
  act(() => hook.result.current.calibration.changeReference("100"))
  assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), null)
  const before = structuredClone(hook.result.current.distance.editor)
  act(() => { queryClient.setQueryData(keys.imagePlan(image.caseId, image.id), { ...server.persisted, revision: server.persisted.revision + 1 }) })
  await waitFor(() => assert.equal(hook.result.current.distance.needsRebase, true))
  assert.deepEqual(hook.result.current.distance.editor, before)
  assert.equal(hook.result.current.distance.command(), null)
  act(() => hook.result.current.distance.discard())
  await waitFor(() => assert.equal(hook.result.current.calibration.canEdit, true))
  act(() => hook.result.current.calibration.changeReference("25"))
  await waitFor(() => assert.equal(hook.result.current.distance.canEdit, false))
  act(() => assert.equal(hook.result.current.distance.beginCreate("Blocked").status, "blocked"))
  assert.equal(server.calls.filter(call => call.method !== "GET").length, 0)
})

test("distance draft blocks leaving/recalibrating; cancel preserves it and confirmed discard clears it before navigation", async () => {
  const server = backend(), queryClient = client(); let navigated = 0
  server.persisted = distancePlan(); globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient, navigate: () => {
    navigated++; assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)), null)
  } }))
  await openImageOptions(view)
  const command = { kind: "distance-create", baseRevision: server.persisted.revision, id: "00000000-0000-4000-8000-000000000def", ...distanceGeometry, label: "Distância 1" }
  act(() => queryClient.setQueryData(keys.imageDistanceDraft(image.caseId, image.id), distanceEditorFromCommand(command)))
  fireEvent.click(view.getByRole("button", { name: imageCopy.recalibrate, exact: true }))
  assert.equal(view.queryByRole("slider", { name: "Diâmetro real" }), null)
  const leaving = new window.Event("beforeunload", { cancelable: true }); window.dispatchEvent(leaving)
  assert.equal(leaving.defaultPrevented, true)
  fireEvent.click(view.getByRole("button", { name: "Navigate" }))
  const dialog = await view.findByRole("alertdialog")
  assert.ok(dialog.textContent.includes(messages.cases.workspace.distance.title))
  fireEvent.click(view.getAllByRole("button", { name: messages.common.unsavedChanges.continueEditing, exact: true }).at(-1))
  await waitFor(() => assert.equal(view.queryByRole("alertdialog"), null))
  assert.equal(hasImagePlanDraft(queryClient, image.caseId, image.id), true)
  fireEvent.click(view.getByRole("button", { name: "Navigate" }))
  await view.findByRole("alertdialog")
  fireEvent.click(view.getByRole("button", { name: messages.common.unsavedChanges.discard, exact: true }))
  await waitFor(() => assert.equal(navigated, 1))
  const clean = new window.Event("beforeunload", { cancelable: true }); window.dispatchEvent(clean)
  assert.equal(clean.defaultPrevented, false)
  assert.equal(server.calls.filter(call => call.method !== "GET").length, 0)
})

test("Tools keeps its panel and owns blocked navigation during a distance save, uncertainty and successful read-only recovery", async () => {
  const server = backend(), queryClient = client(), entered = deferred(), barrier = deferred(); let navigated = 0
  server.persisted = distancePlan()
  globalThis.fetch = async (url, init = {}) => {
    if (init.method === "PATCH") { server.calls.push({ method: "PATCH" }); entered.resolve(); await barrier.promise; throw new TypeError("lost response") }
    return server.fetch(url, init)
  }
  const notices = []; toast.info = (...args) => notices.push(args)
  const view = render(h(Workspace, { queryClient, navigate: () => navigated++ }))
  await openImageOptions(view)
  fireEvent.click(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  const command = { kind: "distance-update", baseRevision: server.persisted.revision, id: distanceId, ...distanceGeometry }
  act(() => queryClient.setQueryData(keys.imageDistanceDraft(image.caseId, image.id), distanceEditorFromCommand(command)))
  let pending
  act(() => { pending = requestPlanEditSave(queryClient, { caseId: image.caseId, imageId: image.id }, command) })
  await entered.promise
  await waitFor(() => assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "true"))
  assert.equal(view.getByRole("button", { name: toolsCopy.back, exact: true }).disabled, true)
  fireEvent.click(view.getByRole("button", { name: "Navigate" }))
  assert.equal(navigated, 0); assert.equal(view.queryByRole("alertdialog"), null)
  assert.equal(notices.at(-1)[0], messages.cases.workspace.distance.navigationBlockedTitle)
  await act(async () => { barrier.resolve(); assert.equal((await pending).phase, "uncertain") })
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "true")
  assert.equal(view.getByRole("button", { name: toolsCopy.back, exact: true }).disabled, true)
  fireEvent.click(view.getByRole("button", { name: imageCopy.title, exact: true }))
  fireEvent.click(view.getByRole("button", { name: "Navigate" }))
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "true")
  server.persisted = { ...server.persisted, revision: server.persisted.revision + 1, document: applyPlanCommand(server.persisted.document, command) }
  await act(async () => { assert.equal((await checkImagePlanSave(queryClient, { caseId: image.caseId, imageId: image.id }, command)).phase, "saved") })
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)), null)
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "true")
  fireEvent.click(view.getByRole("button", { name: "Navigate" }))
  assert.equal(navigated, 1)
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
})


function editorViewer(props) {
  return h(NextIntlClientProvider, { locale: "pt-BR", timeZone: "UTC", messages }, h(CaseImageViewer, {
    brightness: 100, contrast: 100, inverted: false, name: "Original image", coordinateSpace: "image-edges",
    rendering: { url: "https://storage.example/preview.png", widthPx: 1000, heightPx: 500 }, ...props,
  }))
}
function viewerPointer(viewport, type, x, y, { pointerId = 7, pointerType = "mouse", isPrimary = true } = {}) {
  const event = new dom.window.MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y })
  Object.defineProperties(event, { pointerId: { value: pointerId }, pointerType: { value: pointerType }, isPrimary: { value: isPrimary } })
  fireEvent(viewport, event)
}
function viewerRect(view) {
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  const image = view.container.querySelector("[data-image-mirrored]")
  image.getBoundingClientRect = () => ({ left: 100, top: 100, right: 600, bottom: 350, width: 500, height: 250 })
  return { viewport, image }
}

test("viewer editor seam routes local distance geometry through the scene and mirrors keyboard movement", async () => {
  const geometry = { start: { x: 0.2, y: 0.2 }, end: { x: 0.6, y: 0.6 } }, changes = [], tools = []
  const editor = { kind: "distance", id: "line-a", intent: "update", editable: true, tool: "mark", geometry,
    onGeometryChange: value => changes.push(value), onToolChange: value => tools.push(value) }
  const data = { distances: selectSavedDistances(savedDistancesPlan()), selectedId: null, intersections: [], emphasizeActive: false }
  const view = render(editorViewer({ editor, distanceOverlay: data }))
  await ready(view)
  const viewport = view.container.querySelector("[data-calibration-viewport]"), scope = runtime.getScope(viewport.querySelector("canvas"))
  assert.equal(viewport.querySelectorAll("img, svg").length, 0)
  assert.equal(runtime.item(view, "saved-distances").children.length, 2)
  const at = scope.view.projectToView({ x: 400, y: 200 })
  viewerPointer(viewport, "pointerdown", at.x, at.y)
  viewerPointer(viewport, "pointermove", at.x + 19.04, at.y + 9.52)
  assert.equal(changes.length, 0)
  viewerPointer(viewport, "pointerup", at.x + 19.04, at.y + 9.52)
  assert.equal(changes.length, 1)
  assert.ok(Math.abs(changes[0].start.x - 0.22) < 1e-10)
  assert.ok(Math.abs(changes[0].start.y - 0.22) < 1e-10)
  view.rerender(editorViewer({ editor, distanceOverlay: data, mirrored: true }))
  await ready(view)
  fireEvent.keyDown(viewport, { key: "ArrowRight", shiftKey: true })
  fireEvent.keyUp(viewport, { key: "ArrowRight" })
  assert.equal(changes.length, 2)
  assert.ok(Math.abs(changes[1].start.x - 0.19) < 1e-10)
  assert.ok(Math.abs(changes[1].end.x - 0.59) < 1e-10)
  assert.ok(scope.view.matrix.a < 0)
  assert.equal(tools.length, 0)
})

test("viewer editor seam cancels capture on target or mode changes and Escape without committing another editor", () => {
  const changes = [], tools = [], captures = new Set()
  const distance = { kind: "distance", id: "line-a", editable: true, tool: "mark", geometry: null,
    onGeometryChange: value => changes.push(value), onToolChange: value => tools.push(value) }
  const view = render(editorViewer({ editor: distance }))
  const { viewport } = viewerRect(view)
  viewport.setPointerCapture = id => captures.add(id)
  viewport.hasPointerCapture = id => captures.has(id)
  viewport.releasePointerCapture = id => captures.delete(id)
  const begin = () => { viewerPointer(viewport, "pointerdown", 150, 125); viewerPointer(viewport, "pointermove", 350, 225); assert.equal(captures.has(7), true) }
  begin()
  view.rerender(editorViewer({ editor: { ...distance, id: "line-b" } }))
  assert.equal(captures.size, 0)
  viewerPointer(viewport, "pointerup", 350, 225)
  assert.equal(changes.length, 0)
  begin()
  fireEvent.keyDown(viewport, { key: "Escape" })
  assert.equal(captures.size, 0)
  viewerPointer(viewport, "pointerup", 350, 225)
  assert.deepEqual(tools, [])
  assert.equal(changes.length, 0)
  begin()
  view.rerender(editorViewer({ editor: { kind: "calibration", editable: true, tool: "mark", marker: null, markerKind: "circle",
    onMarkerChange: value => changes.push(value), onToolChange() {} } }))
  assert.equal(captures.size, 0)
  viewerPointer(viewport, "pointerup", 350, 225)
  assert.equal(changes.length, 0)
  begin()
  view.unmount()
  assert.equal(captures.size, 0)
})

test("viewer editor seam keeps typed passive graphics, pan, zoom, reload and fullscreen without an active editor", async () => {
  const viewer = messages.cases.workspace.viewer
  const data = { distances: selectSavedDistances(savedDistancesPlan()), selectedId: null, intersections: [], emphasizeActive: false }
  const view = render(editorViewer({ editor: { kind: "none" }, distanceOverlay: data }))
  await ready(view)
  const viewport = view.container.querySelector("[data-calibration-viewport]"), scope = runtime.getScope(viewport.querySelector("canvas"))
  assert.equal(view.queryByRole("button", { name: viewer.mark }), null)
  const initialScale = scope.view.matrix.a
  fireEvent.click(view.getByRole("button", { name: viewer.zoomIn }))
  await frame()
  assert.ok(scope.view.matrix.a > initialScale)
  const before = scope.view.matrix.tx
  viewerPointer(viewport, "pointerdown", 900, 600)
  viewerPointer(viewport, "pointermove", 906, 600)
  viewerPointer(viewport, "pointermove", 926, 610)
  viewerPointer(viewport, "pointerup", 926, 610)
  await frame()
  assert.ok(Math.abs(scope.view.matrix.tx - before - 20) < 1e-8)
  assert.equal(runtime.item(view, "saved-distances").children.length, 2)
  assert.equal(viewport.querySelectorAll("img, svg").length, 0)
  fireEvent.click(view.getByRole("button", { name: viewer.reload }))
  await ready(view); await frame()
  assert.equal(scope.projects.length, 0)
  assert.equal(runtime.getScope(viewport.querySelector("canvas")).view.matrix.a, initialScale)
  const section = viewport.closest("section")
  const descriptor = Object.getOwnPropertyDescriptor(document, "fullscreenElement")
  const originalExit = document.exitFullscreen
  let fullscreen = null
  Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => fullscreen })
  section.requestFullscreen = async () => { fullscreen = section; document.dispatchEvent(new dom.window.Event("fullscreenchange")) }
  document.exitFullscreen = async () => { fullscreen = null; document.dispatchEvent(new dom.window.Event("fullscreenchange")) }
  try {
    fireEvent.click(view.getByRole("button", { name: viewer.fullscreen }))
    assert.equal(document.fullscreenElement, section)
    fireEvent.click(view.getByRole("button", { name: viewer.exitFullscreen }))
    assert.equal(document.fullscreenElement, null)
  } finally {
    if (descriptor) Object.defineProperty(document, "fullscreenElement", descriptor)
    else delete document.fullscreenElement
    document.exitFullscreen = originalExit
  }
})


// Synthetic distance results following the API shape. No local clinical calculation.
function savedDistancesPlan() {
  const saved = f.publicPlan(f.persist({ base_revision: 0, document: { ...f.initial.document, calibration: f.line } }))
  const line = { id: "00000000-0000-4000-8000-000000000920", type: "LINE", start: { x: 0.1234, y: 0.2345 }, end: { x: 0.6789, y: 0.7891 }, label: "Saved distance",
    measurement: { status: "CALCULATED", calibration_id: saved.document.calibration.result.calibration_id, values: { length: 123.456789 }, units: { length: "mm" } } }
  const missing = { ...structuredClone(line), id: "00000000-0000-4000-8000-000000000921", label: null, measurement: null }
  const other = { id: "00000000-0000-4000-8000-000000000922", type: "ANGLE", start: { x: 0.1, y: 0.1 }, vertex: { x: 0.5, y: 0.5 }, end: { x: 0.9, y: 0.9 }, label: "Not a distance" }
  saved.document.objects = [line, other, missing]
  return saved
}
async function openDistanceTool(view) {
  await openToolsMeasurements(view)
  const distance = view.getByRole("button", { name: messages.cases.workspace.measurementMenu.measurement, exact: true })
  if (distance.getAttribute("aria-pressed") !== "true") fireEvent.click(distance)
  return view.findByRole("list", { name: messages.cases.workspace.distance.list })
}
async function openSavedDistances(view) {
  await openImageOptions(view)
  await waitFor(() => assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).disabled, false))
  return openDistanceTool(view)
}

test("unified measurement modes retain the same clinical line, crossings and sidebar selection", async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan()
  const entries = server.persisted.document.objects.filter(object => object.type === "LINE")
  entries[0].start = { x: 0.2, y: 0.5 }; entries[0].end = { x: 0.8, y: 0.5 }
  entries[1].start = { x: 0.5, y: 0.2 }; entries[1].end = { x: 0.5, y: 0.8 }
  server.persisted.document.objects = entries
  const original = structuredClone(entries), selectedId = entries[0].id
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await openSavedDistances(view)
  await ready(view)
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  const at = runtime.getScope(viewport.querySelector("canvas")).view.projectToView({ x: 600, y: 500 })
  const rect = viewport.getBoundingClientRect()
  viewerPointer(viewport, "pointerdown", rect.left + at.x, rect.top + at.y)
  viewerPointer(viewport, "pointerup", rect.left + at.x, rect.top + at.y)
  const modeButton = mode => view.getByRole("button", { name: distanceCopy.measureModes[mode], exact: true })
  await waitFor(() => assert.equal(modeButton("radius").disabled, false))
  const menuCopy = messages.cases.workspace.measurementMenu
  const measurement = view.getByRole("button", { name: menuCopy.measurement, exact: true })
  for (const [mode, radius] of [["radius", 1200], ["diameter", 600], ["length", null]]) {
    fireEvent.click(modeButton(mode))
    await frame()
    assert.equal(modeButton(mode).getAttribute("aria-pressed"), "true")
    assert.equal(measurement.getAttribute("aria-pressed"), "true")
    assert.ok(view.getByRole("heading", { name: menuCopy.measurement }))
    assert.equal(view.queryByTitle(distanceCopy.quadrants.choose), null)
    assert.ok(view.getByRole("button", { name: distanceCopy.new }))
    const circle = runtime.item(view, `distance:${selectedId}`).children[0]
    assert.equal(circle.visible, radius !== null)
    if (radius !== null) assert.ok(Math.abs(circle.radius - radius) < 1e-8)
    fireEvent.click(measurement)
    assert.equal(modeButton(mode).getAttribute("aria-pressed"), "true", "reopening Measurement preserves its mode")
    assert.equal(view.container.querySelector(`[data-distance-row="${selectedId}"]`).tagName, "OUTPUT")
  }
  assert.deepEqual(server.persisted.document.objects, original)
  assert.equal(server.calls.some(call => /^(distance|circle|angle)-/.test(call.body?.kind ?? "")), false)
  assert.equal(view.queryByRole("button", { name: messages.cases.workspace.tools.catalog.circle, exact: true }), null)
})

test("line angle lock stays per line and image, survives remounts and never sends an unsupported backend field", async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan()
  const entries = server.persisted.document.objects.filter(object => object.type === "LINE")
  entries[0].start = { x: .2, y: .5 }; entries[0].end = { x: .8, y: .5 }
  entries[1].start = { x: .5, y: .1 }; entries[1].end = { x: .5, y: .9 }
  server.persisted.document.objects = entries
  const original = structuredClone(server.persisted)
  const other = { ...image, id: "00000000-0000-4000-8000-000000000998" }
  globalThis.fetch = (url, init) => url.includes(other.id) && url.endsWith("/plan")
    ? Promise.resolve(Response.json({ ...server.persisted, imageId: other.id })) : server.fetch(url, init)
  let view = render(h(Workspace, { queryClient }))
  await openSavedDistances(view); await ready(view)
  const tap = (x, y) => {
    const viewport = view.container.querySelector("[data-calibration-viewport]"), scope = runtime.getScope(viewport.querySelector("canvas"))
    const at = scope.view.projectToView({ x, y }), rect = viewport.getBoundingClientRect()
    viewerPointer(viewport, "pointerdown", rect.left + at.x, rect.top + at.y)
    viewerPointer(viewport, "pointerup", rect.left + at.x, rect.top + at.y)
  }
  tap(600, 500)
  await waitFor(() => assert.ok(view.getByRole("button", { name: distanceCopy.angleLock.lock })))
  fireEvent.click(view.getByRole("button", { name: distanceCopy.angleLock.lock }))
  assert.equal(view.getByRole("button", { name: distanceCopy.angleLock.unlock }).getAttribute("aria-pressed"), "true")
  await frame()
  assert.ok(runtime.item(view, "lineEndSemiCircle:start").visible)
  assert.equal(runtime.item(view, "start").strokeColor, null)
  // A perpendicular endpoint key produces no clinical edit; the projected result is the same point.
  fireEvent.keyDown(view.getByRole("button", { name: distanceCopy.targets.end, exact: true }), { key: "ArrowUp" })
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id))?.autosave, undefined)
  tap(1000, 300)
  await waitFor(() => assert.ok(view.getByRole("button", { name: distanceCopy.angleLock.lock })))
  fireEvent.click(view.getByRole("button", { name: distanceCopy.angleLock.lock }))
  assert.deepEqual(queryClient.getQueryData(keys.imageDisplaySettings(image.caseId, image.id)).lockedLineAngles, entries.map(item => item.id))
  tap(1000, 500)
  await waitFor(() => assert.ok(view.container.querySelector("[data-distance-crossing-controls]")))
  await frame()
  assert.ok(runtime.item(view, `distance:${entries[0].id}:semicircle:start`).visible,
    "a locked crossing partner renders semicircles when both lines are highlighted")
  fireEvent.click(view.getByRole("button", { name: distanceCopy.quadrants.back }))
  fireEvent.click(view.getByRole("button", { name: distanceCopy.measureModes.radius, exact: true }))
  assert.ok(view.getByRole("button", { name: distanceCopy.angleLock.unlock }))
  view.unmount()
  view = render(h(Workspace, { queryClient }))
  await openSavedDistances(view); await ready(view)
  assert.ok(view.getByRole("button", { name: distanceCopy.angleLock.unlock }))
  fireEvent.click(view.getByRole("button", { name: distanceCopy.angleLock.unlock }))
  assert.ok(view.getByRole("button", { name: distanceCopy.angleLock.lock }))
  view.rerender(h(Workspace, { queryClient, selected: other }))
  await openSavedDistances(view); await ready(view)
  assert.equal(queryClient.getQueryData(keys.imageDisplaySettings(image.caseId, other.id))?.lockedLineAngles, undefined)
  await frame(); tap(600, 500)
  await waitFor(() => assert.ok(view.getByRole("button", { name: distanceCopy.angleLock.lock })))
  view.unmount()
  view = render(h(Workspace, { queryClient: client() }))
  await openSavedDistances(view); await ready(view)
  await frame(); tap(600, 500)
  await waitFor(() => assert.ok(view.getByRole("button", { name: distanceCopy.angleLock.lock })))
  assert.deepEqual(server.persisted, original)
  assert.equal(server.calls.some(call => call.method === "PATCH"), false)
})

test("canvas crossings select only their own pair, expand independently and retain the existing quadrant writer", async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan()
  const entries = server.persisted.document.objects.filter(object => object.type === "LINE")
  entries[0].start = { x: 0.2, y: 0.5 }; entries[0].end = { x: 0.8, y: 0.5 }
  entries[1].start = { x: 0.5, y: 0.15 }; entries[1].end = { x: 0.5, y: 0.85 }
  const third = { ...structuredClone(entries[1]), id: "00000000-0000-4000-8000-000000000099",
    start: { x: 0.55, y: 0.15 }, end: { x: 0.55, y: 0.85 } }
  server.persisted.document.objects = [...entries, third]
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await openSavedDistances(view); await ready(view)
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  const scope = runtime.getScope(viewport.querySelector("canvas"))
  const tap = (x, y) => {
    const at = scope.view.projectToView({ x, y }), rect = viewport.getBoundingClientRect()
    viewerPointer(viewport, "pointerdown", rect.left + at.x, rect.top + at.y)
    viewerPointer(viewport, "pointerup", rect.left + at.x, rect.top + at.y)
  }
  const pair = other => [entries[0].id, other.id].sort().join(":")
  const region = other => runtime.item(view, `intersection-region:${pair(other)}`)
  const screenRadius = other => region(other).radius * scope.view.zoom
  await waitFor(() => assert.ok(region(entries[1]) && region(third)))
  await frame()
  assert.equal(view.queryByText(distanceCopy.comparisonLabel), null, "the measurement panel has no global crossing list")
  tap(1000, 500)
  await waitFor(() => assert.ok(view.getByRole("group", { name: /cruzamento entre as linhas 1 e 2/ })))
  assert.ok(Math.abs(screenRadius(entries[1]) - 60) < 1e-8)
  assert.ok(Math.abs(screenRadius(third) - 20) < 1e-8)
  assert.equal(view.queryByRole("button", { name: distanceCopy.new }), null)
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 0, "selection cannot save a quadrant")
  tap(1100, 500)
  await waitFor(() => assert.ok(view.getByRole("group", { name: /cruzamento entre as linhas 1 e 3/ })))
  assert.equal(view.queryByRole("group", { name: /cruzamento entre as linhas 1 e 2/ }), null)
  assert.ok(Math.abs(screenRadius(entries[1]) - 20) < 1e-8)
  assert.ok(Math.abs(screenRadius(third) - 60) < 1e-8)
  assert.equal(view.getByRole("button", { name: /^Quadrante 2:/ }).disabled, false,
    JSON.stringify(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id))))
  fireEvent.pointerLeave(viewport)
  fireEvent.click(view.getByRole("button", { name: /^Quadrante 2:/ }))
  await waitFor(() => assert.equal(server.calls.filter(call => call.body?.kind === "distance-update").length, 1))
  const command = server.calls.find(call => call.body?.kind === "distance-update").body
  assert.equal(command.id, entries[0].id)
  assert.deepEqual(command.selectedQuads, [{ otherLineId: third.id, selected: 2 }])
  assert.deepEqual(command.start, entries[0].start)
  assert.deepEqual(command.end, entries[0].end)
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id))?.baseRevision, server.persisted.revision))
  assert.ok(view.getByRole("group", { name: /cruzamento entre as linhas 1 e 3/ }))
  fireEvent.click(view.getByRole("button", { name: distanceCopy.quadrants.back }))
  assert.ok(view.getByRole("button", { name: distanceCopy.new }))
  assert.ok(Math.abs(screenRadius(third) - 20) < 1e-8)
  tap(1000, 500)
  await waitFor(() => assert.ok(view.container.querySelector("[data-distance-crossing-controls]")))
  tap(600, 500)
  await waitFor(() => assert.equal(view.container.querySelector("[data-distance-crossing-controls]"), null))
  tap(1000, 500)
  await waitFor(() => assert.ok(view.container.querySelector("[data-distance-crossing-controls]")))
  const draftBeforeDismiss = structuredClone(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)))
  const writesBeforeDismiss = server.calls.filter(call => call.method === "PATCH").length
  tap(1750, 900)
  await waitFor(() => assert.equal(view.container.querySelector("[data-distance-crossing-controls]"), null))
  assert.equal(view.getByRole("button", { name: messages.cases.workspace.measurementMenu.measurement, exact: true }).getAttribute("aria-pressed"), "true",
    "closing a crossing cannot deactivate Measurement")
  assert.ok(view.container.querySelector("[data-distance-controls]"), "the main measurement panel returns")
  assert.equal(view.container.querySelector("[data-distance-row]")?.getAttribute("data-distance-row"), entries[0].id,
    "the selected line remains available in the measurement panel")
  assert.deepEqual(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)), draftBeforeDismiss)
  for (const line of [...entries, third]) assert.ok(runtime.item(view, `distance:${line.id}`)?.visible, "all saved marks stay visible")
  assert.ok(Math.abs(screenRadius(entries[1]) - 20) < 1e-8)
  assert.ok(Math.abs(screenRadius(third) - 20) < 1e-8)
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, writesBeforeDismiss)
})

test("canvas crossings respect locked lines and dismiss a pair removed from the current plan", async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan()
  const entries = server.persisted.document.objects.filter(object => object.type === "LINE")
  entries[0].start = { x: .2, y: .5 }; entries[0].end = { x: .8, y: .5 }
  entries[1].start = { x: .5, y: .1 }; entries[1].end = { x: .5, y: .9 }; entries[1].locked = true
  server.persisted.document.objects = entries
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await openSavedDistances(view); await ready(view)
  const viewport = view.container.querySelector("[data-calibration-viewport]"), scope = runtime.getScope(viewport.querySelector("canvas"))
  await waitFor(() => assert.ok(scope.project.getItems({ name: /^intersection:/ }).length))
  await frame()
  const at = scope.view.projectToView({ x: 1000, y: 500 }), rect = viewport.getBoundingClientRect()
  viewerPointer(viewport, "pointerdown", rect.left + at.x, rect.top + at.y)
  viewerPointer(viewport, "pointerup", rect.left + at.x, rect.top + at.y)
  await waitFor(() => assert.ok(view.container.querySelector("[data-distance-crossing-controls]")))
  assert.equal(view.getAllByRole("button", { name: /^Quadrante [1-4]:/ }).every(button => button.disabled), true)
  fireEvent.click(view.getByRole("button", { name: /^Quadrante 2:/ }))
  assert.equal(server.calls.some(call => call.method === "PATCH"), false)
  act(() => queryClient.setQueryData(keys.imagePlan(image.caseId, image.id), {
    ...server.persisted, document: { ...server.persisted.document, objects: [entries[0]] },
  }))
  await waitFor(() => assert.equal(view.container.querySelector("[data-distance-crossing-controls]"), null))
  assert.equal(scope.project.getItems({ name: /^intersection:/ }).length, 0)
})

test("distance marks require Tools and an active Distance; hiding preserves saved data and a dirty edit", async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan(); globalThis.fetch = server.fetch
  const before = structuredClone(server.persisted)
  const view = render(h(Workspace, { queryClient }))
  await openImageOptions(view)
  const hidden = () => {
    assert.ok(!view.container.querySelector("[data-distance-overlay]"))
    assert.ok(!view.container.querySelector("[data-distance-draft]"))
    assert.ok(!view.container.querySelector("[data-distance-controls]"))
  }
  hidden()
  for (const name of [messages.cases.workspace.sidebar.title, messages.cases.workspace.images.title, toolsCopy.title]) {
    fireEvent.click(view.getByRole("button", { name, exact: true })); hidden()
  }
  const list = await openDistanceTool(view)
  const tool = view.getByRole("button", { name: messages.cases.workspace.distance.title, exact: true })
  assert.equal(tool.getAttribute("aria-pressed"), "true")
  assert.ok(view.container.querySelector("[data-distance-controls]").contains(list))
  const row = list.querySelector("button")
  assert.equal(row.querySelector('[id$="-value"]').textContent, "123,46 mm")
  assert.ok(row.querySelector('[id$="-name"]').classList.contains("sr-only"))
  fireEvent.click(row)
  assert.ok(view.container.querySelector("[data-distance-overlay]"))
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.distance.edit, exact: true }))
  const key = keys.imageDistanceDraft(image.caseId, image.id)
  const id = queryClient.getQueryData(key).id
  fireEvent.keyDown(view.getByRole("button", { name: messages.cases.workspace.distance.targets.end, exact: true }), { key: "ArrowRight" })
  const draft = structuredClone(queryClient.getQueryData(key))
  assert.equal(hasImagePlanDraft(queryClient, image.caseId, image.id), true)
  for (const name of [messages.cases.workspace.sidebar.title, messages.cases.workspace.images.title, imageCopy.title]) {
    fireEvent.click(view.getByRole("button", { name, exact: true }))
    hidden()
    fireEvent.keyDown(view.container.querySelector("[data-calibration-viewport]"), { key: "ArrowRight" })
    assert.deepEqual(queryClient.getQueryData(key), draft)
  }
  fireEvent.click(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  assert.ok(view.container.querySelector("[data-distance-draft]"))
  assert.equal(view.queryByRole("region", { name: toolsCopy.measurements }), null)
  assert.deepEqual(queryClient.getQueryData(key), draft)
  assert.equal(draft.id, id)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.distance.cancelEditing }))
  hidden()
  assert.equal(queryClient.getQueryData(key), null)
  assert.deepEqual(server.persisted, before)
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
})

test("the Measurements back button hides viewer marks, preserves a dirty distance draft, and resumes it on return", async () => {
  const server = backend(), queryClient = client()
  server.persisted = editableDistancesPlan(); globalThis.fetch = server.fetch
  const before = structuredClone(server.persisted), view = render(h(Workspace, { queryClient }))
  await editFirstDistance(view)
  const key = keys.imageDistanceDraft(image.caseId, image.id)
  fireEvent.keyDown(view.getByRole("button", { name: distanceCopy.targets.end, exact: true }), { key: "ArrowRight", shiftKey: true })
  const draft = structuredClone(queryClient.getQueryData(key))
  assert.ok(view.container.querySelector("[data-distance-controls]"))
  assert.ok(view.container.querySelector("[data-distance-preview]"))

  fireEvent.click(view.getByRole("button", { name: toolsCopy.back, exact: true }))
  await view.findByRole("heading", { name: toolsCopy.title, exact: true })
  assert.ok(!view.container.querySelector("[data-distance-controls]"))
  assert.ok(!view.container.querySelector("[data-distance-overlay]"))
  assert.ok(!view.container.querySelector("[data-distance-draft]"))
  assert.deepEqual(queryClient.getQueryData(key), draft)
  assert.equal(hasImagePlanDraft(queryClient, image.caseId, image.id), true)

  fireEvent.click(view.getByRole("button", { name: toolsCopy.measurements, exact: true }))
  await view.findByRole("region", { name: toolsCopy.measurements, exact: true })
  assert.ok(view.container.querySelector("[data-distance-controls]"))
  assert.ok(view.container.querySelector("[data-distance-preview]"))
  assert.deepEqual(queryClient.getQueryData(key), draft)
  fireEvent.click(view.getByRole("button", { name: distanceCopy.cancelEditing, exact: true }))
  await waitFor(() => assert.ok(!view.container.querySelector("[data-distance-controls]")))
  assert.ok(!view.container.querySelector("[data-distance-overlay]"))
  assert.equal(queryClient.getQueryData(key), null)
  assert.equal(hasImagePlanDraft(queryClient, image.caseId, image.id), false)
  assert.deepEqual(server.persisted, before)
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
})

test("saved distances restore from the plan API, preserve unavailable lines and select accessibly without drafts or writes", async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan()
  const before = structuredClone(server.persisted)
  globalThis.fetch = server.fetch
  let view = render(h(Workspace, { queryClient }))
  let list = await openSavedDistances(view)
  assert.equal(list.children.length, 2)
  assert.equal(list.querySelector('[id$="-value"]').textContent, "123,46 mm")
  assert.ok(list.textContent.includes(messages.cases.workspace.distance.defaultName.replace("{index}", "2")))
  assert.ok(list.textContent.includes(messages.cases.workspace.distance.unavailable))
  assert.equal(view.queryByText("Not a distance"), null)
  const buttons = list.querySelectorAll("[data-distance-row]")
  assert.equal(buttons[0].getAttribute("aria-pressed"), "false")
  assert.ok(view.container.querySelector("[data-distance-overlay]"))
  assert.equal(view.container.querySelectorAll("[data-distance-selected=true]").length, 0)
  buttons[0].focus()
  assert.ok(document.activeElement === buttons[0])
  fireEvent.click(buttons[0])
  assert.equal(buttons[0].getAttribute("aria-pressed"), "true")
  const overlay = view.container.querySelector("[data-distance-overlay]")
  assert.equal(overlay.children.length, 2)
  assert.equal(overlay.children[1].getAttribute("data-distance-selected"), "true")
  assert.equal(overlay.children[1].querySelectorAll("rect").length, 2)
  assert.equal(overlay.children[0].querySelectorAll("circle").length, 2)
  assert.ok(!hasImagePlanDraft(queryClient, image.caseId, image.id))
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
  assert.deepEqual(server.persisted, before)
  view.unmount(); queryClient.clear()
  const freshClient = client()
  view = render(h(Workspace, { queryClient: freshClient }))
  list = await openSavedDistances(view)
  assert.match(list.textContent, /123,46 mm/)
  assert.equal(server.calls.filter(call => call.url.endsWith("/plan")).length, 2)
  assert.equal(view.container.querySelectorAll("[data-distance-id]").length, 2)
  assert.equal(view.container.querySelectorAll("[data-distance-selected=true]").length, 0)
  assert.deepEqual(server.persisted, before)
})

test("saved distances keep original-matrix geometry, fixed visual size and readable mirrored text through zoom, pan and resize", async () => {
  const selected = { ...image, widthPx: 2011, heightPx: 1003, previewWidthPx: 1600, previewHeightPx: 798 }
  const server = backend(selected), queryClient = client()
  server.persisted = savedDistancesPlan()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient, selected }))
  const list = await openSavedDistances(view)
  fireEvent.click(list.querySelector("button"))
  let group = view.container.querySelector("[data-distance-selected=true]")
  let segment = group.querySelector("line")
  const labelAngle = () => Number(group.querySelector("text").parentElement.getAttribute("transform").match(/rotate\(([^)]+)\)/)[1])
  const originalAngle = labelAngle()
  const line = server.persisted.document.objects[0]
  const endpoints = ["x1", "y1", "x2", "y2"].map(name => Number(segment.getAttribute(name)))
  assert.deepEqual(endpoints, [line.start.x * selected.widthPx, line.start.y * selected.heightPx, line.end.x * selected.widthPx, line.end.y * selected.heightPx])
  let scale = Math.min((1000 - 48) / selected.widthPx, (700 - 48) / selected.heightPx)
  const assertScreenSize = () => {
    assert.ok(Math.abs(Number(group.querySelector("text").getAttribute("font-size")) * scale - 11) < 1e-10)
    assert.ok(Math.abs(Number(group.querySelector("rect").getAttribute("width")) * scale - 8) < 1e-10)
    const strokes = [...group.querySelectorAll("line")].map(line => Number(line.getAttribute("stroke-width")) * scale)
    assert.equal(strokes.length, 1)
    assert.ok(Math.abs(strokes[0] - 2) < 1e-10)
    assert.deepEqual(["x1", "y1", "x2", "y2"].map(name => Number(segment.getAttribute(name))), endpoints)
  }
  assertScreenSize()
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.viewer.zoomIn }))
  scale *= 1.25; assertScreenSize()
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  viewerPointer(viewport, "pointerdown", 300, 200); viewerPointer(viewport, "pointermove", 350, 230); viewerPointer(viewport, "pointerup", 350, 230)
  assertScreenSize()
  assert.ok(view.getByRole("img").parentElement.style.transform.includes("translate(50px, 30px)"))
  fireEvent.click(view.getByRole("button", { name: imageCopy.title, exact: true }))
  fireEvent.click(view.getByRole("button", { name: imageCopy.mirror }))
  assert.ok(!view.container.querySelector("[data-distance-overlay]"))
  fireEvent.click(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  group = view.container.querySelector("[data-distance-selected=true]")
  segment = group.querySelector("line")
  assert.ok(group.querySelector("text").parentElement.getAttribute("transform").includes("scale(-1 1)"))
  assert.ok(Math.abs(labelAngle() + originalAngle) < 1e-10)
  assert.ok(view.getByRole("img").parentElement.style.transform.includes("scaleX(-1)"))
  assertScreenSize()
  act(() => { for (const observer of resizeObservers) observer.resize(800, 600) })
  scale = Math.min((800 - 48) / selected.widthPx, (600 - 48) / selected.heightPx) * 1.25
  assertScreenSize()
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
})

test("distance labels follow the line with readable mirrored angles, cyan marks and no outlines", async () => {
  const cases = [
    { start: { x: 0.25, y: 0.5 }, end: { x: 0.75, y: 0.5 }, angle: 0 },
    { start: { x: 0.5, y: 0.25 }, end: { x: 0.5, y: 0.75 }, angle: -90 },
    { start: { x: 0.25, y: 0.25 }, end: { x: 0.375, y: 0.5 }, angle: 45 },
    { start: { x: 0.25, y: 0.5 }, end: { x: 0.375, y: 0.25 }, angle: -45 },
    { start: { x: 0.25, y: 0.25 }, end: { x: 0.5, y: 0.5 }, angle: 26.56505117707799 },
    { start: { x: 0, y: 0.25 }, end: { x: 0, y: 0.75 }, angle: -90, offset: [18, -10] },
    { start: { x: 1, y: 0.25 }, end: { x: 1, y: 0.75 }, angle: -90, offset: [-10, 18] },
    { start: { x: 0.25, y: 0 }, end: { x: 0.75, y: 0 }, angle: 0, offset: [18, 18] },
    { start: { x: 0.25, y: 1 }, end: { x: 0.75, y: 1 }, angle: 0, offset: [-10, -10] },
  ]
  for (const item of cases) for (const mirrored of [false, true]) for (const reversed of [false, true]) {
    const plan = savedDistancesPlan(), line = plan.document.objects[0]
    line.start = reversed ? item.end : item.start; line.end = reversed ? item.start : item.end
    const scene = new PaperMarkerScene({ width: 1000, height: 500 })
    try {
      const dimensions = { widthPx: 2000, heightPx: 1000, scale: 0.5, mirrored }
      const layout = layoutDistanceOverlay({ distances: selectSavedDistances(plan).slice(0, 1), selectedId: line.id,
        intersections: [], emphasizeActive: false }, dimensions, { length: value => `${new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value)} mm`, angle: String, unavailable: "—" })
      scene.update({ view: { ...dimensions, width: 1000, height: 500, pan: { x: 0, y: 0 } }, marker: null, editable: false,
        activePart: null, color: "#00d9ff", circleColor: "#d6c66b", circleStrokeWidth: 1.25,
        distances: { layout, style: { measurement: "#00d9ff", anatomy: "#00e676", interest: "#d6c66b", comparison: "#f59e0b", circleStrokeWidth: 1.25, fontFamily: "sans-serif" } } })
      const group = scene.scope.project.getItem({ name: `distance:${line.id}` })
      const segment = group.children.find(child => child.className === "Path"), label = group.children.find(child => child.className === "PointText")
      const expected = mirrored && item.angle !== -90 ? -item.angle : item.angle
      const angle = Math.atan2(label.matrix.b, mirrored ? -label.matrix.a : label.matrix.a) * 180 / Math.PI
      assert.ok(Math.abs(angle - expected) < 1e-10, `${angle} != ${expected}`)
      assert.equal(Math.sign(label.matrix.a * label.matrix.d - label.matrix.b * label.matrix.c), mirrored ? -1 : 1)
      assert.equal(group.children.filter(child => child.className === "Path").length, 1)
      assert.equal(segment.strokeColor.toCSS(true), "#00d9ff")
      assert.equal(label.fillColor.toCSS(true), "#00d9ff")
      assert.equal(label.strokeColor, null)
      assert.equal(label.content, "123,5 mm")
      assert.deepEqual([segment.firstSegment.point.x, segment.firstSegment.point.y, segment.lastSegment.point.x, segment.lastSegment.point.y],
        [line.start.x * 2000, line.start.y * 1000, line.end.x * 2000, line.end.y * 1000])
    } finally { scene.remove() }
  }
})

test("saved distances hide during recalibration, return on cancel, and only show new official results after the plan refreshes", async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  fireEvent.click((await openSavedDistances(view)).querySelector("button"))
  assert.equal(view.container.querySelectorAll("[data-distance-id]").length, 2)
  await openCalibration(view)
  assert.equal(view.container.querySelector("[data-distance-overlay]"), null)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.reset, exact: true }))
  await view.findByRole("slider", { name: imageCopy.brightness })
  assert.equal(view.container.querySelectorAll("[data-distance-id]").length, 0)
  const updated = structuredClone(server.persisted)
  updated.revision++
  updated.document.calibration.result.calibration_id = "d".repeat(64)
  server.persisted = updated
  await act(async () => { await queryClient.refetchQueries({ queryKey: keys.imagePlan(image.caseId, image.id) }) })
  let list = await openSavedDistances(view)
  assert.ok(list.textContent.includes(messages.cases.workspace.distance.unavailableReasons.outdated))
  assert.equal(list.textContent.includes("123,46 mm"), false)
  assert.equal(view.container.querySelector("[data-distance-id] text").textContent, messages.cases.workspace.distance.unavailable)
  updated.revision++
  updated.document.objects[0].measurement = { status: "CALCULATED", calibration_id: "d".repeat(64), values: { length: 42.987654 }, units: { length: "mm" } }
  server.persisted = structuredClone(updated)
  await act(async () => { await queryClient.refetchQueries({ queryKey: keys.imagePlan(image.caseId, image.id) }) })
  list = view.getByRole("list", { name: messages.cases.workspace.distance.list })
  await waitFor(() => assert.match(view.getByRole("list", { name: messages.cases.workspace.distance.list }).textContent, /42,99 mm/))
  assert.equal(list.textContent.includes("123,46 mm"), false)
  assert.equal(view.container.querySelector(`[data-distance-id="${updated.document.objects[0].id}"] text`).textContent, "42,99 mm")
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
})


test("saved distances remain selectable during a background read, withhold cached values after failure and recover from GET", async () => {
  const server = backend(), queryClient = client(), pending = deferred()
  server.persisted = savedDistancesPlan()
  let nextRead = null
  globalThis.fetch = (url, init) => {
    if (url.endsWith("/plan") && nextRead) { const value = nextRead; nextRead = null; return value.promise }
    return server.fetch(url, init)
  }
  const view = render(h(Workspace, { queryClient }))
  let list = await openSavedDistances(view)
  nextRead = pending
  let refresh
  act(() => { refresh = queryClient.refetchQueries({ queryKey: keys.imagePlan(image.caseId, image.id) }) })
  await waitFor(() => assert.equal(queryClient.getQueryState(keys.imagePlan(image.caseId, image.id)).fetchStatus, "fetching"))
  const button = list.querySelector("button")
  assert.equal(button.disabled, false)
  fireEvent.click(button)
  assert.equal(button.getAttribute("aria-pressed"), "true")
  assert.equal(hasImagePlanDraft(queryClient, image.caseId, image.id), false)
  await act(async () => { pending.resolve(Response.json({ error: { code: "SERVICE_UNAVAILABLE", uncertain: false } }, { status: 502 })); await refresh })
  await waitFor(() => assert.equal(view.container.querySelector("[data-distance-id] text").textContent, messages.cases.workspace.distance.unavailable))
  assert.equal(view.container.querySelectorAll("[data-distance-id]").length, 2)
  assert.equal(queryClient.getQueryData(keys.imagePlan(image.caseId, image.id)).document.objects[0].measurement.values.length, 123.456789)
  await act(async () => { await queryClient.refetchQueries({ queryKey: keys.imagePlan(image.caseId, image.id) }) })
  list = await openSavedDistances(view)
  assert.match(list.textContent, /123,46 mm/)
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
})


test("saved distances use the recalibration acknowledgement's official results without local rounding or another clinical write", async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan()
  globalThis.fetch = async (url, init) => {
    const response = await server.fetch(url, init)
    if (init?.method !== "PUT") return response
    const body = await response.json()
    body.document.objects[0].measurement = { status: "CALCULATED", calibration_id: body.document.calibration.result.calibration_id,
      values: { length: 77.1234567 }, units: { length: "mm" } }
    server.persisted = body
    return Response.json(body)
  }
  const view = render(h(Workspace, { queryClient }))
  await openSavedDistances(view)
  await openCalibration(view)
  fireEvent.change(await referenceInput(view, "Comprimento real"), { target: { value: "35" } })
  fireEvent.click(view.getByRole("button", { name: "Atualizar calibra\u00e7\u00e3o", exact: true }))
  await savedImageOptions(view)
  assert.ok(!view.container.querySelector("[data-distance-overlay]"))
  const list = await openSavedDistances(view)
  fireEvent.click(list.querySelector("button"))
  await frame()
  const group = runtime.item(view, `distance:${server.persisted.document.objects[0].id}`)
  assert.equal(group.children.find(child => child.className === "PointText").content, "77,1 mm")
  assert.match(list.textContent, /77,1 mm/)
  assert.equal(list.textContent.includes("123,46 mm"), false)
  assert.equal(server.persisted.document.objects[0].measurement.values.length, 77.1234567)
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 0)
  assert.equal(queryClient.getQueryData(keys.imagePlan(image.caseId, image.id)).document.objects[0].measurement.values.length, 77.1234567)
})

test("saved distances use English labels and unit formatting consistently in the list and scene", async () => {
  const en = { cases: JSON.parse(readFileSync(new URL("../src/i18n/messages/en/cases.json", import.meta.url), "utf8")) }
  const saved = savedDistancesPlan()
  saved.document.objects[0].label = null
  saved.document.objects[0].measurement.values.length = 1234.56789
  const distances = selectSavedDistances(saved), selectedId = distances[0].line.id
  const view = render(h(NextIntlClientProvider, { locale: "en", timeZone: "UTC", messages: en },
    h(CaseImageToolsPanel, { measurements: true, onMeasurements() {}, openDisabled: false, onOpen() {}, readError: false,
      canRetryRead: false, onRetryRead() {}, loading: false, distanceActive: true }),
    h(CaseImageDistanceValues, { distances, selectedId, selectionDisabled: false, onSelect() {}, intersections: [], showLineNames: true }),
    h(CaseImageViewer, { name: "local", brightness: 100, contrast: 100, inverted: false, rendering: { url: "data:image/png;base64,", widthPx: 2000, heightPx: 1000 },
      editor: { kind: "none" }, distanceOverlay: { distances, selectedId, intersections: [], emphasizeActive: false } })))
  await ready(view)
  const button = view.getByRole("button", { name: /Line 1.*1,234.6 mm/ })
  assert.equal(button.getAttribute("aria-pressed"), "true")
  const group = runtime.item(view, `distance:${selectedId}`)
  assert.equal(group.children.find(child => child.className === "PointText").content, "1,234.6 mm")
  fireEvent.click(view.getByRole("button", { name: en.cases.workspace.distance.expandLengths }))
  assert.ok(view.getByRole("button", { name: /Line 2.*—/ }))
})


const distanceCopy = messages.cases.workspace.distance
// Legacy unsaved creations remain recoverable, but the catalog no longer creates them.
async function restoreDistanceCreationDraft(view, queryClient) {
  await openSavedDistances(view)
  const hook = renderHook(() => useImageDistance(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.canCreate, true))
  act(() => { assert.equal(hook.result.current.beginCreate(index => distanceCopy.defaultName.replace("{index}", String(index))).status, "created") })
  hook.unmount()
  fireEvent.click(await view.findByRole("button", { name: distanceCopy.draw, exact: true }))
  await view.findByText(distanceCopy.notSaved)
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  view.getByRole("img").parentElement.getBoundingClientRect = () => ({ left: 100, top: 100, right: 1100, bottom: 600, width: 1000, height: 500 })
  // A restored legacy draft does not enter through the catalog's focus action.
  act(() => viewport.focus())
  assert.ok(document.activeElement === viewport)
  return viewport
}

test("distance creation starts one named unsaved draft, blocks leaving and cancels locally without touching saved lines", async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan()
  server.persisted.document.objects[0].label = distanceCopy.defaultName.replace("{index}", "1")
  const before = structuredClone(server.persisted)
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await restoreDistanceCreationDraft(view, queryClient)
  const key = keys.imageDistanceDraft(image.caseId, image.id)
  const draft = queryClient.getQueryData(key)
  assert.equal(draft.kind, "distance-create")
  assert.match(draft.id, /^[a-f0-9-]{36}$/)
  assert.equal(draft.label, distanceCopy.defaultName.replace("{index}", "3"))
  assert.equal(draft.geometry, null)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.measurementMenu.measurement, exact: true }))
  assert.equal(queryClient.getQueryData(key).id, draft.id)
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "true")
  const event = new dom.window.Event("beforeunload", { cancelable: true })
  window.dispatchEvent(event)
  assert.equal(event.defaultPrevented, true)
  assert.equal(view.container.querySelectorAll("[data-distance-id]").length, 2)
  fireEvent.click(view.getByRole("button", { name: distanceCopy.cancelEditing }))
  assert.equal(queryClient.getQueryData(key), null)
  assert.equal(view.queryByText(distanceCopy.notSaved), null)
  await waitFor(() => assert.ok(document.activeElement === view.getByRole("button", { name: messages.cases.workspace.measurementMenu.measurement, exact: true })))
  assert.equal(hasImagePlanDraft(queryClient, image.caseId, image.id), false)
  assert.deepEqual(server.persisted, before)
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
})

for (const method of ["mouse", "touch", "keyboard"]) test(`distance creation by ${method} produces the same source geometry and retains its ID while adjusting locally`, async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  const viewport = await restoreDistanceCreationDraft(view, queryClient)
  const key = keys.imageDistanceDraft(image.caseId, image.id)
  const id = queryClient.getQueryData(key).id
  const reads = server.calls.length
  if (method === "keyboard") {
    const place = view.getByRole("button", { name: distanceCopy.place })
    act(() => place.focus())
    fireEvent.click(place, { detail: 0 })
    await waitFor(() => assert.ok(document.activeElement === viewport))
  } else {
    const options = { pointerType: method }
    viewerPointer(viewport, "pointerdown", 500, 350, options)
    viewerPointer(viewport, "pointermove", 700, 350, options)
    assert.equal(queryClient.getQueryData(key).geometry, null)
    if (method === "touch") {
      viewerPointer(viewport, "pointerdown", 900, 500, { pointerType: "touch", pointerId: 8, isPrimary: false })
      viewerPointer(viewport, "pointerup", 900, 500, { pointerType: "touch", pointerId: 8, isPrimary: false })
      assert.equal(queryClient.getQueryData(key).geometry, null)
    }
    viewerPointer(viewport, "pointerup", 700, 350, options)
  }
  assert.deepEqual(queryClient.getQueryData(key).geometry, { start: { x: 0.4, y: 0.5 }, end: { x: 0.6, y: 0.5 } })
  const drawn = view.container.querySelector("[data-distance-draft] line")
  assert.equal(Number(drawn.getAttribute("x1")), 800)
  assert.equal(Number(drawn.getAttribute("x2")), 1200)
  assert.ok(drawn.hasAttribute("stroke-dasharray"))
  assert.equal(queryClient.getQueryData(key).id, id)
  assert.equal(view.queryByRole("button", { name: messages.cases.workspace.viewer.mark }), null)
  assert.equal(view.getByRole("button", { name: distanceCopy.draw }).getAttribute("aria-pressed"), "true")
  fireEvent.keyDown(viewport, { key: "ArrowRight", shiftKey: true })
  fireEvent.keyDown(viewport, { key: "ArrowUp", shiftKey: true, altKey: true })
  const geometry = queryClient.getQueryData(key).geometry
  assert.deepEqual(geometry, { start: { x: 0.405, y: 0.5 }, end: { x: 0.605, y: 0.49 } })
  assert.equal(queryClient.getQueryData(key).id, id)
  assert.equal(view.getByText(distanceCopy.notSaved).getAttribute("role"), "status")
  assert.equal(server.calls.length, reads)
})

test("distance creation ignores outside starts, clicks and degenerate drags, and clamps to both inclusive image edges", async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  const viewport = await restoreDistanceCreationDraft(view, queryClient), key = keys.imageDistanceDraft(image.caseId, image.id)
  viewerPointer(viewport, "pointerdown", 99, 350)
  viewerPointer(viewport, "pointermove", 700, 350)
  viewerPointer(viewport, "pointerup", 700, 350)
  assert.equal(queryClient.getQueryData(key).geometry, null)
  for (const delta of [0, 0.1, 1, 2, 3.9]) {
    viewerPointer(viewport, "pointerdown", 400, 300)
    viewerPointer(viewport, "pointerup", 400 + delta, 300)
    assert.equal(queryClient.getQueryData(key).geometry, null)
  }
  assert.equal(view.container.querySelector("[data-distance-draft]"), null)
  viewerPointer(viewport, "pointerdown", 400, 300)
  viewerPointer(viewport, "pointerup", 404, 300)
  assert.deepEqual(queryClient.getQueryData(key).geometry, { start: { x: 0.3, y: 0.4 }, end: { x: 0.304, y: 0.4 } })
  viewerPointer(viewport, "pointerdown", 100, 100)
  viewerPointer(viewport, "pointermove", 1200, 700)
  viewerPointer(viewport, "pointerup", 1200, 700)
  assert.deepEqual(queryClient.getQueryData(key).geometry, { start: { x: 0, y: 0 }, end: { x: 1, y: 1 } })
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
})

test("distance creation Escape, pointercancel and lost capture restore the last local geometry and keep drawing active", async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  const viewport = await restoreDistanceCreationDraft(view, queryClient), key = keys.imageDistanceDraft(image.caseId, image.id)
  fireEvent.click(view.getByRole("button", { name: distanceCopy.place }))
  const before = structuredClone(queryClient.getQueryData(key)), captures = new Set()
  viewport.setPointerCapture = id => captures.add(id)
  viewport.hasPointerCapture = id => captures.has(id)
  viewport.releasePointerCapture = id => captures.delete(id)
  for (const cancel of ["Escape", "pointercancel", "lostpointercapture"]) {
    viewerPointer(viewport, "pointerdown", 250, 150)
    viewerPointer(viewport, "pointermove", 800, 500)
    assert.equal(captures.has(7), true)
    fireEvent.keyDown(viewport, { key: "ArrowRight" })
    assert.deepEqual(queryClient.getQueryData(key), before)
    if (cancel === "Escape") fireEvent.keyDown(viewport, { key: "Escape" })
    else viewerPointer(viewport, cancel, 800, 500)
    viewerPointer(viewport, "pointerup", 800, 500)
    assert.deepEqual(queryClient.getQueryData(key), before)
    assert.equal(captures.size, 0)
    assert.equal(view.getByRole("button", { name: distanceCopy.draw }).getAttribute("aria-pressed"), "true")
  }
  assert.equal(Number(view.container.querySelector("[data-distance-draft] line").getAttribute("x1")), 800)
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
})

test("distance creation remains local across panels and remount; stale revisions freeze drawing until explicit cancel", async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan()
  globalThis.fetch = server.fetch
  let view = render(h(Workspace, { queryClient }))
  const viewport = await restoreDistanceCreationDraft(view, queryClient), key = keys.imageDistanceDraft(image.caseId, image.id)
  fireEvent.click(view.getByRole("button", { name: distanceCopy.place }))
  const before = structuredClone(queryClient.getQueryData(key))
  fireEvent.click(view.getByRole("button", { name: imageCopy.title, exact: true }))
  assert.equal(view.queryByRole("button", { name: distanceCopy.draw }), null)
  fireEvent.keyDown(viewport, { key: "ArrowLeft" })
  assert.deepEqual(queryClient.getQueryData(key), before)
  assert.equal(view.getByRole("button", { name: imageCopy.recalibrate, exact: true }).disabled, true)
  view.unmount()
  view = render(h(Workspace, { queryClient }))
  await openSavedDistances(view)
  assert.deepEqual(queryClient.getQueryData(key), before)
  assert.ok(view.getByText(distanceCopy.notSaved))
  assert.ok(view.container.querySelector("[data-distance-draft]"))
  const newer = { ...server.persisted, revision: server.persisted.revision + 1 }
  server.persisted = newer
  await act(async () => { await queryClient.refetchQueries({ queryKey: keys.imagePlan(image.caseId, image.id) }) })
  await view.findByText(distanceCopy.planChanged)
  const nextViewport = view.container.querySelector("[data-calibration-viewport]")
  fireEvent.keyDown(nextViewport, { key: "ArrowRight" })
  assert.deepEqual(queryClient.getQueryData(key), before)
  assert.equal(view.queryByRole("button", { name: distanceCopy.draw }), null)
  fireEvent.click(view.getByRole("button", { name: distanceCopy.loadSaved }))
  assert.equal(queryClient.getQueryData(key), null)
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
})


test("distance creation stale actions cannot revive cancelled recovery drafts, target a newer ID or bypass a live lock", async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan(); globalThis.fetch = server.fetch
  const hook = renderHook(() => useImageDistance(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.canCreate, true))
  const stale = hook.result.current
  act(() => assert.equal(stale.beginCreate("New distance").status, "created"))
  const firstId = hook.result.current.editor.id
  act(() => { assert.equal(stale.discard(), true); assert.equal(stale.beginCreate("Other distance").status, "created") })
  const key = keys.imageDistanceDraft(image.caseId, image.id), receiptKey = keys.imagePlanSave(image.caseId, image.id)
  const current = structuredClone(queryClient.getQueryData(key))
  assert.notEqual(current.id, firstId)
  assert.equal(stale.changeGeometry(distanceGeometry, firstId), false)
  assert.deepEqual(queryClient.getQueryData(key), current)
  const command = hook.result.current.command()
  act(() => {
    queryClient.setQueryData(receiptKey, { phase: "saving", edit: command })
    assert.equal(stale.changeGeometry(distanceGeometry, current.id), false)
    assert.equal(stale.discard(), false)
  })
  assert.deepEqual(queryClient.getQueryData(key), current)
  act(() => {
    queryClient.setQueryData(receiptKey, { phase: "error", edit: command, code: "SERVICE_UNAVAILABLE" })
    queryClient.setQueryData(key, null)
  })
  await waitFor(() => assert.equal(hook.result.current.receipt.phase, "error"))
  const recoveryCallbacks = hook.result.current
  act(() => assert.equal(recoveryCallbacks.discard(), true))
  assert.equal(recoveryCallbacks.changeGeometry(distanceGeometry, current.id), false)
  assert.equal(queryClient.getQueryData(key), null)
  act(() => {
    queryClient.setQueryData(keys.caseDeletion(image.caseId), { phase: "uncertain" })
    assert.equal(stale.beginCreate("Blocked distance").status, "blocked")
  })
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
})

test("distance creation capacity counts all plan objects and refuses before allocating a draft", async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan()
  const angle = server.persisted.document.objects[1]
  server.persisted.document.objects = Array.from({ length: 500 }, (_, index) => ({ ...angle, id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}` }))
  globalThis.fetch = server.fetch
  const hook = renderHook(() => useImageDistance(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.canEdit, true))
  assert.equal(hook.result.current.canCreate, false)
  act(() => assert.equal(hook.result.current.beginCreate("Over capacity").status, "blocked"))
  assert.equal(hook.result.current.editor, null)
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
})

test("distance creation gesture owner prevents committing to a replacement editor or changed geometry before passive effects run", async () => {
  const changes = [], captures = new Set()
  function Replacement({ id, geometry = null }) {
    React.useLayoutEffect(() => {
      if (id === "line-b" || geometry) {
        const event = new dom.window.MouseEvent("pointerup", { bubbles: true, button: 0, clientX: 350, clientY: 225 })
        Object.defineProperties(event, { pointerId: { value: 7 }, isPrimary: { value: true } })
        document.querySelector("[data-calibration-viewport]").dispatchEvent(event)
      }
    }, [id, geometry])
    return editorViewer({ editor: { kind: "distance", id, editable: true, tool: "mark", geometry,
      onGeometryChange: geometry => changes.push({ id, geometry }), onToolChange() {} } })
  }
  const view = render(h(Replacement, { id: "line-a" }))
  const { viewport } = viewerRect(view)
  viewport.setPointerCapture = id => captures.add(id)
  viewport.hasPointerCapture = id => captures.has(id)
  viewport.releasePointerCapture = id => captures.delete(id)
  viewerPointer(viewport, "pointerdown", 150, 125)
  viewerPointer(viewport, "pointermove", 350, 225)
  await act(async () => { view.rerender(h(Replacement, { id: "line-b" })) })
  assert.deepEqual(changes, [])
  assert.equal(captures.size, 0)
  viewerPointer(viewport, "pointerdown", 150, 125)
  viewerPointer(viewport, "pointerup", 350, 225)
  assert.deepEqual(changes, [{ id: "line-b", geometry: { start: { x: 0.1, y: 0.1 }, end: { x: 0.5, y: 0.5 } } }])
  viewerPointer(viewport, "pointerdown", 150, 125)
  viewerPointer(viewport, "pointermove", 350, 225)
  await act(async () => { view.rerender(h(Replacement, { id: "line-b", geometry: { start: { x: 0.4, y: 0.5 }, end: { x: 0.6, y: 0.5 } } })) })
  assert.equal(changes.length, 1)
  assert.equal(captures.size, 0)
  assert.equal(Number(view.container.querySelector("[data-distance-draft] line").getAttribute("x1")), 400)
})


function editableDistancesPlan() {
  const plan = savedDistancesPlan()
  plan.document.objects[0].start = { x: 0.2, y: 0.2 }; plan.document.objects[0].end = { x: 0.6, y: 0.6 }
  plan.document.objects[2].start = { x: 0.8, y: 0.1 }; plan.document.objects[2].end = { x: 0.8, y: 0.9 }
  return plan
}
function distanceRect(view, rect = { left: 100, top: 100, right: 1100, bottom: 600, width: 1000, height: 500 }) {
  view.getByRole("img").parentElement.getBoundingClientRect = () => rect
  return view.container.querySelector("[data-calibration-viewport]")
}
async function editFirstDistance(view) {
  const list = await openSavedDistances(view)
  if (!view.queryByRole("button", { name: distanceCopy.cancelEditing, exact: true })) {
    fireEvent.click(list.querySelector("button"))
    const edit = view.queryByRole("button", { name: distanceCopy.edit, exact: true })
    if (edit) fireEvent.click(edit)
  }
  const viewport = distanceRect(view)
  await waitFor(() => assert.ok(document.activeElement === viewport))
  return viewport
}
const closePoint = (actual, expected) => { assert.ok(Math.abs(actual.x - expected.x) < 1e-12); assert.ok(Math.abs(actual.y - expected.y) < 1e-12) }

test("distance editing selects from the list and adjusts both endpoints entirely by keyboard, with local cancel", async () => {
  const server = backend(), queryClient = client()
  server.persisted = editableDistancesPlan(); globalThis.fetch = server.fetch
  const before = structuredClone(server.persisted), view = render(h(Workspace, { queryClient }))
  const viewport = await editFirstDistance(view), key = keys.imageDistanceDraft(image.caseId, image.id)
  assert.equal(hasImagePlanDraft(queryClient, image.caseId, image.id), false)
  assert.ok(view.getByText(distanceCopy.editingSaved))
  assert.equal(view.container.querySelectorAll("[data-distance-id]").length, 2)
  const editingOverlay = view.container.querySelector(`[data-distance-id="${before.document.objects[0].id}"]`)
  assert.ok(!editingOverlay.querySelector("line"))
  assert.equal(editingOverlay.querySelector("text").textContent, "123,46 mm")
  const start = view.getByRole("button", { name: distanceCopy.targets.start, exact: true })
  act(() => start.focus())
  fireEvent.keyDown(start, { key: "ArrowRight", shiftKey: true })
  const end = view.getByRole("button", { name: distanceCopy.targets.end, exact: true })
  act(() => end.focus())
  fireEvent.keyDown(end, { key: "ArrowUp", shiftKey: true })
  closePoint(queryClient.getQueryData(key).geometry.start, { x: 0.205, y: 0.2 })
  closePoint(queryClient.getQueryData(key).geometry.end, { x: 0.6, y: 0.59 })
  assert.equal(end.getAttribute("aria-pressed"), "true")
  assert.equal(hasImagePlanDraft(queryClient, image.caseId, image.id), true)
  const list = view.getByRole("list", { name: distanceCopy.list })
  assert.ok(list.textContent.includes(distanceCopy.previewValue))
  assert.equal(list.textContent.includes("123,46 mm"), false)
  assert.deepEqual(server.persisted, before)
  fireEvent.click(view.getByRole("button", { name: distanceCopy.cancelEditing }))
  assert.equal(queryClient.getQueryData(key), null)
  assert.equal(view.container.querySelector("[data-distance-draft]"), null)
  assert.equal(view.container.querySelectorAll("[data-distance-id]").length, 0)
  closePoint(server.persisted.document.objects[0].start, { x: 0.2, y: 0.2 })
  fireEvent.keyDown(viewport, { key: "ArrowLeft" })
  assert.equal(queryClient.getQueryData(key), null)
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
})

test("distance editing selects a canvas line on tap, retains pan for dragging, and moves the whole selected segment within bounds", async () => {
  const server = backend(), queryClient = client()
  server.persisted = editableDistancesPlan(); globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  fireEvent.click((await openSavedDistances(view)).querySelector("button"))
  const viewport = distanceRect(view), key = keys.imageDistanceDraft(image.caseId, image.id)
  viewerPointer(viewport, "pointerdown", 500, 300)
  viewerPointer(viewport, "pointerup", 500, 300)
  assert.ok(view.getByRole("button", { name: distanceCopy.edit }))
  assert.equal(queryClient.getQueryData(key), null)
  fireEvent.click(view.getByRole("button", { name: distanceCopy.edit }))
  viewerPointer(viewport, "pointerdown", 500, 300)
  viewerPointer(viewport, "pointermove", 550, 350)
  assert.equal(hasImagePlanDraft(queryClient, image.caseId, image.id), false)
  viewerPointer(viewport, "pointerup", 550, 350)
  closePoint(queryClient.getQueryData(key).geometry.start, { x: 0.25, y: 0.3 })
  closePoint(queryClient.getQueryData(key).geometry.end, { x: 0.65, y: 0.7 })
  viewerPointer(viewport, "pointerdown", 550, 350)
  viewerPointer(viewport, "pointerup", 2000, -500)
  closePoint(queryClient.getQueryData(key).geometry.start, { x: 0.6, y: 0 })
  closePoint(queryClient.getQueryData(key).geometry.end, { x: 1, y: 0.4 })
  assert.equal(view.getByRole("button", { name: distanceCopy.targets.body, exact: true }).getAttribute("aria-pressed"), "true")
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
})

test("distance editing touch handles adjust either endpoint and keep a captured target when crossing another line", async () => {
  const server = backend(), queryClient = client()
  server.persisted = editableDistancesPlan(); globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient })), viewport = await editFirstDistance(view)
  const key = keys.imageDistanceDraft(image.caseId, image.id), id = queryClient.getQueryData(key).id
  viewerPointer(viewport, "pointerdown", 300, 200, { pointerType: "touch" })
  viewerPointer(viewport, "pointerup", 350, 225, { pointerType: "touch" })
  closePoint(queryClient.getQueryData(key).geometry.start, { x: 0.25, y: 0.25 })
  closePoint(queryClient.getQueryData(key).geometry.end, { x: 0.6, y: 0.6 })
  assert.equal(view.getByRole("button", { name: distanceCopy.targets.start, exact: true }).getAttribute("aria-pressed"), "true")
  viewerPointer(viewport, "pointerdown", 700, 400, { pointerType: "touch" })
  viewerPointer(viewport, "pointermove", 900, 350, { pointerType: "touch" })
  viewerPointer(viewport, "pointerup", 650, 350, { pointerType: "touch" })
  closePoint(queryClient.getQueryData(key).geometry.end, { x: 0.55, y: 0.5 })
  assert.equal(queryClient.getQueryData(key).id, id)
  assert.equal(view.getByRole("button", { name: distanceCopy.targets.end, exact: true }).getAttribute("aria-pressed"), "true")
  viewerPointer(viewport, "pointerdown", 500, 287.5, { pointerType: "touch" })
  viewerPointer(viewport, "pointerup", 510, 297.5, { pointerType: "touch" })
  assert.equal(view.getByRole("button", { name: distanceCopy.targets.body, exact: true }).getAttribute("aria-pressed"), "true")
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
})

test("distance editing list resolves overlapping lines and dirty geometry blocks switching by list or canvas", async () => {
  const server = backend(), queryClient = client()
  server.persisted = editableDistancesPlan()
  server.persisted.document.objects[2].start = { x: 0.2, y: 0.2 }; server.persisted.document.objects[2].end = { x: 0.6, y: 0.6 }
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient })), list = await openSavedDistances(view)
  fireEvent.click(list.querySelectorAll("[data-distance-row]")[1])
  assert.equal(view.container.querySelector("[data-distance-overlay]").lastElementChild.dataset.distanceSelected, "true")
  fireEvent.click(view.getByRole("button", { name: distanceCopy.edit }))
  const viewport = distanceRect(view), key = keys.imageDistanceDraft(image.caseId, image.id)
  const id = queryClient.getQueryData(key).id
  assert.equal(id, server.persisted.document.objects[2].id)
  viewerPointer(viewport, "pointerdown", 500, 300)
  viewerPointer(viewport, "pointerup", 550, 350)
  assert.equal(queryClient.getQueryData(key).id, id)
  assert.equal(list.querySelectorAll("[data-distance-row]")[0].disabled, true)
  fireEvent.click(list.querySelectorAll("[data-distance-row]")[0])
  viewerPointer(viewport, "pointerdown", 300, 200)
  viewerPointer(viewport, "pointerup", 300, 200)
  assert.equal(queryClient.getQueryData(key).id, id)
  assert.ok(view.getByText(distanceCopy.finishEditing))
  fireEvent.click(view.getByRole("button", { name: distanceCopy.cancelEditing }))
  fireEvent.click((await openDistanceTool(view)).querySelector("button"))
  assert.ok(view.getByRole("button", { name: distanceCopy.edit }))
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
})

test("distance editing ignores blank-image redraws and read-only panels, and preserves its draft on Escape", async () => {
  const server = backend(), queryClient = client()
  server.persisted = editableDistancesPlan(); globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient })), viewport = await editFirstDistance(view)
  const key = keys.imageDistanceDraft(image.caseId, image.id), before = structuredClone(queryClient.getQueryData(key))
  viewerPointer(viewport, "pointerdown", 500, 300); viewerPointer(viewport, "pointerup", 501, 300)
  assert.deepEqual(queryClient.getQueryData(key), before)
  assert.equal(hasImagePlanDraft(queryClient, image.caseId, image.id), false)
  viewerPointer(viewport, "pointerdown", 100, 100); viewerPointer(viewport, "pointerup", 500, 500)
  assert.deepEqual(queryClient.getQueryData(key), before)
  viewerPointer(viewport, "pointerdown", 300, 200); viewerPointer(viewport, "pointermove", 350, 225)
  fireEvent.keyDown(viewport, { key: "Escape" }); viewerPointer(viewport, "pointerup", 350, 225)
  assert.deepEqual(queryClient.getQueryData(key), before)
  fireEvent.click(view.getByRole("button", { name: imageCopy.title, exact: true }))
  fireEvent.keyDown(viewport, { key: "ArrowRight" })
  assert.deepEqual(queryClient.getQueryData(key), before)
  assert.equal(view.container.querySelector("[data-distance-draft]"), null)
  assert.equal(view.container.querySelectorAll("[data-distance-id]").length, 0)
  await openCalibration(view)
  assert.equal(queryClient.getQueryData(key), null)
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
})

test("distance editing uses source coordinates through mirrored zoom and pan, including keyboard and pointer endpoint adjustment", async () => {
  const server = backend(), queryClient = client()
  server.persisted = editableDistancesPlan(); globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await editFirstDistance(view)
  fireEvent.click(view.getByRole("button", { name: imageCopy.title, exact: true }))
  fireEvent.click(view.getByRole("button", { name: imageCopy.mirror }))
  fireEvent.click(view.getByRole("button", { name: toolsCopy.title, exact: true }))
  const start = view.getByRole("button", { name: distanceCopy.targets.start, exact: true })
  fireEvent.keyDown(start, { key: "ArrowRight", shiftKey: true })
  const key = keys.imageDistanceDraft(image.caseId, image.id)
  closePoint(queryClient.getQueryData(key).geometry.start, { x: 0.195, y: 0.2 })
  for (let i = 0; i < 4; i++) fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.viewer.zoomIn }))
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.viewer.pan }))
  const viewport = distanceRect(view, { left: 80, top: 60, right: 2080, bottom: 1060, width: 2000, height: 1000 })
  viewerPointer(viewport, "pointerdown", 500, 300); viewerPointer(viewport, "pointermove", 550, 320); viewerPointer(viewport, "pointerup", 550, 320)
  fireEvent.click(view.getByRole("button", { name: distanceCopy.adjust }))
  viewerPointer(viewport, "pointerdown", 1690, 260); viewerPointer(viewport, "pointerup", 1650, 280)
  closePoint(queryClient.getQueryData(key).geometry.start, { x: 0.215, y: 0.22 })
  closePoint(queryClient.getQueryData(key).geometry.end, { x: 0.6, y: 0.6 })
  assert.ok(view.getByRole("img").parentElement.style.transform.includes("scaleX(-1)"))
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
})

test("distance editing preserves hidden and locked guards and freezes on a newer plan revision", async () => {
  const server = backend(), queryClient = client()
  server.persisted = editableDistancesPlan(); server.persisted.document.objects[2].locked = true
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient })), list = await openSavedDistances(view)
  fireEvent.click(list.querySelectorAll("[data-distance-row]")[1])
  assert.equal(view.getByRole("button", { name: distanceCopy.edit }).disabled, true)
  assert.ok(view.getAllByText(distanceCopy.locked).length > 0)
  fireEvent.click(list.querySelector("button")); fireEvent.click(view.getByRole("button", { name: distanceCopy.edit }))
  const key = keys.imageDistanceDraft(image.caseId, image.id), before = structuredClone(queryClient.getQueryData(key))
  server.persisted = { ...server.persisted, revision: server.persisted.revision + 1 }
  await act(async () => { await queryClient.refetchQueries({ queryKey: keys.imagePlan(image.caseId, image.id) }) })
  await view.findByText(distanceCopy.planChanged)
  fireEvent.keyDown(view.getByRole("button", { name: distanceCopy.targets.start, exact: true }), { key: "ArrowRight" })
  assert.deepEqual(queryClient.getQueryData(key), before)
  fireEvent.click(view.getByRole("button", { name: distanceCopy.loadSaved }))
  assert.equal(queryClient.getQueryData(key), null)
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
})

// Synthetic official results deliberately differ from any client-side estimate.
function distanceResultBackend(server, length = 42.987654) {
  return async (url, init) => {
    const response = await server.fetch(url, init)
    if (init?.method !== "PATCH" || !response.ok) return response
    const body = await response.json(), input = JSON.parse(init.body)
    const line = body.document.objects.find(object => object.id === input.id)
    if (line) line.measurement = { status: "CALCULATED", calibration_id: body.document.calibration.result.calibration_id,
      values: { length }, units: { length: "mm" } }
    server.persisted = body
    return Response.json(body)
  }
}

function distanceNotices() {
  const notices = []
  toast.success = (title, options) => { notices.push({ kind: "success", title, ...options }); return 1 }
  toast.error = (title, options) => { notices.push({ kind: "error", title, ...options }); return 1 }
  toast.info = (title, options) => { notices.push({ kind: "info", title, ...options }); return 1 }
  return notices
}

test("distance saving completes create, reopen, edit and update with official values and preserved objects", async () => {
  const server = backend(), queryClient = client(), notices = distanceNotices()
  server.persisted = savedDistancesPlan(); globalThis.fetch = distanceResultBackend(server)
  let view = render(h(Workspace, { queryClient }))
  await restoreDistanceCreationDraft(view, queryClient)
  assert.equal(view.getByRole("button", { name: distanceCopy.save, exact: true }).disabled, true)
  fireEvent.click(view.getByRole("button", { name: distanceCopy.place }))
  const draftKey = keys.imageDistanceDraft(image.caseId, image.id), draft = structuredClone(queryClient.getQueryData(draftKey))
  const before = structuredClone(server.persisted)
  fireEvent.click(view.getByRole("button", { name: distanceCopy.save, exact: true }))
  await waitFor(() => assert.equal(notices.length, 1))
  const row = view.container.querySelector(`[data-distance-row="${draft.id}"]`)
  assert.equal(row.getAttribute("aria-pressed"), "true")
  assert.match(row.textContent, /42,99 mm/)
  await waitFor(() => assert.ok(document.activeElement === row))
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "true")
  assert.equal(view.container.querySelector("[data-calibration-viewport]").classList.contains("cursor-grab"), true)
  assert.equal(queryClient.getQueryData(draftKey), null)
  assert.equal(hasImagePlanDraft(queryClient, image.caseId, image.id), false)
  assert.equal(notices[0].title, distanceCopy.savedTitle)
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
  const created = server.persisted.document.objects.find(object => object.id === draft.id)
  closePoint(created.start, draft.geometry.start); closePoint(created.end, draft.geometry.end)
  assert.deepEqual(server.persisted.document.objects.slice(0, 3), before.document.objects)

  view.unmount()
  const reopenedClient = client()
  view = render(h(Workspace, { queryClient: reopenedClient }))
  await openSavedDistances(view)
  fireEvent.click(view.container.querySelector(`[data-distance-row="${draft.id}"]`))
  fireEvent.click(view.getByRole("button", { name: distanceCopy.edit }))
  const update = view.getByRole("button", { name: distanceCopy.update, exact: true })
  assert.equal(update.disabled, true)
  fireEvent.keyDown(view.getByRole("button", { name: distanceCopy.targets.end, exact: true }), { key: "ArrowRight", shiftKey: true })
  const edited = structuredClone(reopenedClient.getQueryData(draftKey)), orderedIds = server.persisted.document.objects.map(object => object.id)
  assert.equal(view.container.querySelector(`[data-distance-row="${draft.id}"]`).textContent.includes("42,99 mm"), false)
  fireEvent.click(update)
  await waitFor(() => assert.equal(notices.length, 2))
  const confirmed = server.persisted.document.objects.find(object => object.id === draft.id)
  closePoint(confirmed.end, edited.geometry.end)
  assert.equal(confirmed.id, created.id); assert.equal(confirmed.label, created.label)
  assert.equal(confirmed.visible, true); assert.equal(confirmed.locked, false)
  assert.deepEqual(server.persisted.document.objects.map(object => object.id), orderedIds)
  assert.deepEqual(server.persisted.document.objects.slice(0, 3), before.document.objects)
  const writes = server.calls.filter(call => call.method === "PATCH")
  assert.deepEqual(writes.map(call => call.body.kind), ["distance-create", "distance-update"])
  assert.equal(writes[1].body.baseRevision, before.revision + 1)
  assert.equal(writes.some(call => "measurement" in call.body), false)
  assert.equal(server.calls.some(call => call.method === "PUT"), false)
  await waitFor(() => assert.ok(document.activeElement === view.container.querySelector(`[data-distance-row="${draft.id}"]`)))
})

test("distance saving double click sends one write and one notice, locks controls and waits for confirmation", async () => {
  const server = backend(), queryClient = client(), notices = distanceNotices(), barrier = deferred(), entered = deferred()
  server.persisted = savedDistancesPlan()
  const official = distanceResultBackend(server)
  globalThis.fetch = async (url, init) => {
    if (init?.method === "PATCH") { entered.resolve(); await barrier.promise }
    return official(url, init)
  }
  const view = render(h(Workspace, { queryClient }))
  const viewport = await restoreDistanceCreationDraft(view, queryClient)
  fireEvent.click(view.getByRole("button", { name: distanceCopy.place }))
  const draftKey = keys.imageDistanceDraft(image.caseId, image.id), before = structuredClone(queryClient.getQueryData(draftKey))
  const button = view.getByRole("button", { name: distanceCopy.save, exact: true })
  act(() => { fireEvent.click(button); fireEvent.click(button) })
  await entered.promise
  const busy = await view.findByRole("button", { name: distanceCopy.saving, exact: true })
  assert.equal(busy.disabled, true)
  assert.equal(busy.getAttribute("aria-busy"), "true")
  assert.equal(view.getByRole("button", { name: distanceCopy.cancelEditing }).disabled, true)
  const activeTool = view.getByRole("button", { name: messages.cases.workspace.measurementMenu.measurement, exact: true })
  assert.equal(activeTool.disabled, false)
  assert.equal(activeTool.getAttribute("aria-pressed"), "true")
  fireEvent.click(activeTool)
  fireEvent.keyDown(viewport, { key: "ArrowRight" })
  assert.deepEqual(queryClient.getQueryData(draftKey), before)
  assert.equal(view.container.textContent.includes("42,99 mm"), false)
  assert.equal(notices.length, 0)
  await act(async () => { barrier.resolve() })
  await waitFor(() => assert.equal(notices.length, 1))
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
  assert.equal(notices[0].kind, "success")
})

test("distance saving definitive failure preserves the editable draft and requires an explicit retry", async () => {
  const server = backend(), queryClient = client(), notices = distanceNotices()
  server.persisted = savedDistancesPlan()
  let reject = true
  globalThis.fetch = async (url, init) => {
    if (init?.method === "PATCH" && reject) {
      server.calls.push({ url, method: init.method, body: JSON.parse(init.body) })
      return Response.json({ error: { code: "CLINICAL_VALIDATION_INVALID", uncertain: false } }, { status: 422 })
    }
    return server.fetch(url, init)
  }
  const view = render(h(Workspace, { queryClient }))
  await restoreDistanceCreationDraft(view, queryClient); fireEvent.click(view.getByRole("button", { name: distanceCopy.place }))
  const key = keys.imageDistanceDraft(image.caseId, image.id), before = structuredClone(queryClient.getQueryData(key)), reads = server.calls.length
  fireEvent.click(view.getByRole("button", { name: distanceCopy.save, exact: true }))
  await waitFor(() => assert.equal(notices.length, 1))
  assert.equal(notices[0].title, distanceCopy.notAllowedTitle)
  assert.deepEqual(queryClient.getQueryData(key), before)
  assert.equal(view.getByRole("button", { name: distanceCopy.save, exact: true }).disabled, false)
  assert.equal(server.calls.length, reads + 1)
  fireEvent.keyDown(view.getByRole("button", { name: distanceCopy.targets.end, exact: true }), { key: "ArrowDown" })
  assert.notDeepEqual(queryClient.getQueryData(key).geometry, before.geometry)
  assert.equal(server.calls.length, reads + 1)
  reject = false
  fireEvent.click(view.getByRole("button", { name: distanceCopy.save, exact: true }))
  await waitFor(() => assert.equal(notices.length, 2))
  assert.equal(notices[1].title, distanceCopy.savedTitle)
  // Missing derived data is a confirmed geometry save, never a reason to replay.
  const row = view.container.querySelector(`[data-distance-row="${before.id}"]`)
  assert.match(row.textContent, new RegExp(distanceCopy.unavailable))
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 2)
  assert.equal(queryClient.getQueryData(key), null)
})

for (const newerConflict of [false, true]) test(`distance saving lost acknowledgement checks by GET only and resolves to ${newerConflict ? "conflict" : "saved"}`, async () => {
  const server = backend(), queryClient = client(), notices = distanceNotices()
  server.persisted = savedDistancesPlan()
  const old = structuredClone(server.persisted), official = distanceResultBackend(server)
  let written = false, verify = false
  globalThis.fetch = async (url, init) => {
    if (url.endsWith("/plan") && written && !verify) {
      server.calls.push({ url, method: "GET" }); return Response.json(old)
    }
    const response = await official(url, init)
    if (init?.method === "PATCH") { written = true; throw new TypeError("synthetic lost response") }
    return response
  }
  const view = render(h(Workspace, { queryClient }))
  await restoreDistanceCreationDraft(view, queryClient); fireEvent.click(view.getByRole("button", { name: distanceCopy.place }))
  const key = keys.imageDistanceDraft(image.caseId, image.id), draft = structuredClone(queryClient.getQueryData(key))
  fireEvent.click(view.getByRole("button", { name: distanceCopy.save, exact: true }))
  await view.findByText(distanceCopy.uncertainDescription)
  await waitFor(() => assert.equal(notices.length, 1))
  assert.equal(notices[0].title, distanceCopy.uncertainTitle)
  assert.equal(view.getByRole("button", { name: distanceCopy.cancelEditing }).disabled, true)
  assert.deepEqual(queryClient.getQueryData(key), draft)
  if (newerConflict) server.persisted = { ...old, revision: old.revision + 2 }
  verify = true
  const reads = server.calls.filter(call => call.method === "GET" && call.url.endsWith("/plan")).length
  fireEvent.click(view.getByRole("button", { name: distanceCopy.checkSave }))
  await waitFor(() => assert.equal(notices.length, 2))
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
  assert.equal(server.calls.filter(call => call.method === "GET" && call.url.endsWith("/plan")).length, reads + 1)
  if (newerConflict) {
    assert.equal(notices[1].title, distanceCopy.conflictTitle)
    assert.deepEqual(queryClient.getQueryData(key), draft)
    assert.equal(view.getByRole("button", { name: distanceCopy.save, exact: true }).disabled, true)
    fireEvent.click(view.getByRole("button", { name: distanceCopy.loadSaved }))
    assert.equal(queryClient.getQueryData(key), null)
    assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "idle")
    assert.equal(server.persisted.document.objects.some(object => object.id === draft.id), false)
  } else {
    assert.equal(notices[1].title, distanceCopy.savedTitle)
    assert.equal(queryClient.getQueryData(key), null)
    assert.equal(view.container.querySelector(`[data-distance-row="${draft.id}"]`).getAttribute("aria-pressed"), "true")
  }
})

for (const failRecovery of [false, true]) test(`distance saving conflict loads the current plan and preserves Tools when recovery ${failRecovery ? "fails before retry" : "succeeds"}`, async () => {
  const server = backend(), queryClient = client(), notices = distanceNotices(), barrier = deferred()
  server.persisted = savedDistancesPlan()
  let failRead = false, restoring = false, recoveryRejected = failRecovery
  globalThis.fetch = async (url, init) => {
    if (init?.method === "PATCH") {
      server.calls.push({ url, method: "PATCH", body: JSON.parse(init.body) })
      server.persisted = { ...server.persisted, revision: server.persisted.revision + 1 }
      failRead = true
      return Response.json({ error: { code: "PLAN_REVISION_CONFLICT", uncertain: false, currentRevision: server.persisted.revision } }, { status: 409 })
    }
    if (url.endsWith("/plan") && failRead) {
      server.calls.push({ url, method: "GET" })
      return Response.json({ error: { code: "SERVICE_UNAVAILABLE" } }, { status: 503 })
    }
    if (url.endsWith("/plan") && restoring) {
      await barrier.promise
      if (recoveryRejected) {
        server.calls.push({ url, method: "GET" })
        return Response.json({ error: { code: "SERVICE_UNAVAILABLE" } }, { status: 503 })
      }
    }
    return server.fetch(url, init)
  }
  const view = render(h(Workspace, { queryClient }))
  await editFirstDistance(view)
  fireEvent.keyDown(view.getByRole("button", { name: distanceCopy.targets.start, exact: true }), { key: "ArrowUp" })
  const key = keys.imageDistanceDraft(image.caseId, image.id), draft = structuredClone(queryClient.getQueryData(key))
  fireEvent.click(view.getByRole("button", { name: distanceCopy.update, exact: true }))
  await view.findByText(distanceCopy.planChanged)
  assert.deepEqual(queryClient.getQueryData(key), draft)
  assert.equal(view.getByRole("button", { name: distanceCopy.update, exact: true }).disabled, true)
  await waitFor(() => assert.equal(notices.length, 1))
  failRead = false; restoring = true
  const reads = server.calls.filter(call => call.url.endsWith("/plan") && call.method === "GET").length
  fireEvent.click(view.getByRole("button", { name: distanceCopy.loadSaved }))
  await view.findByText(distanceCopy.loadingSaved)
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "true")
  assert.equal(view.queryByText(distanceCopy.empty), null)
  await waitFor(() => assert.ok(document.activeElement === view.getByRole("button", { name: toolsCopy.title, exact: true })))
  await act(async () => { barrier.resolve() })
  if (failRecovery) {
    const retry = await view.findByRole("button", { name: distanceCopy.readAgain })
    assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "true")
    assert.equal(view.queryByText(distanceCopy.empty), null)
    await waitFor(() => assert.ok(document.activeElement === retry))
    await waitFor(() => assert.equal(notices.length, 2))
    assert.equal(notices[1].title, distanceCopy.readErrorTitle)
    recoveryRejected = false
    fireEvent.click(retry)
  }
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlan(image.caseId, image.id))?.revision, server.persisted.revision))
  assert.equal(queryClient.getQueryData(key), null)
  assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "idle")
  assert.equal(server.calls.filter(call => call.url.endsWith("/plan") && call.method === "GET").length, reads + (failRecovery ? 2 : 1))
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "true")
  await waitFor(() => assert.ok(document.activeElement === view.getByRole("button", { name: messages.cases.workspace.measurementMenu.measurement, exact: true })))
})

test("distance saving background read failure keeps Tools and the draft, with one Sonner and an accessible GET action", async () => {
  const server = backend(), queryClient = client(), notices = distanceNotices(), barrier = deferred()
  server.persisted = savedDistancesPlan()
  let background = false, failed = true
  globalThis.fetch = async (url, init) => {
    if (background && url.endsWith("/plan")) {
      await barrier.promise
      if (failed) {
        server.calls.push({ url, method: "GET" })
        return Response.json({ error: { code: "SERVICE_UNAVAILABLE" } }, { status: 503 })
      }
    }
    return server.fetch(url, init)
  }
  const view = render(h(Workspace, { queryClient }))
  await restoreDistanceCreationDraft(view, queryClient); fireEvent.click(view.getByRole("button", { name: distanceCopy.place }))
  const key = keys.imageDistanceDraft(image.caseId, image.id), before = structuredClone(queryClient.getQueryData(key))
  background = true
  let reading
  act(() => { reading = queryClient.refetchQueries({ queryKey: keys.imagePlan(image.caseId, image.id), exact: true }) })
  assert.equal(view.queryByText(messages.cases.workspace.calibration.remote.loading), null)
  assert.ok(view.getByText(distanceCopy.notSaved))
  await act(async () => { barrier.resolve(); await reading })
  const action = await view.findByRole("button", { name: distanceCopy.readAgain, exact: true })
  assert.ok(action.classList.contains("text-[var(--color-coral-500)]"))
  assert.ok(action.getAttribute("aria-describedby"))
  assert.equal(view.queryByRole("button", { name: messages.cases.workspace.calibration.remote.retry }), null)
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "true")
  await waitFor(() => assert.equal(notices.length, 1))
  assert.equal(notices[0].title, distanceCopy.readErrorTitle)
  assert.deepEqual(queryClient.getQueryData(key), before)
  const reads = server.calls.length
  failed = false
  fireEvent.click(action)
  await view.findByRole("button", { name: distanceCopy.save, exact: true })
  assert.equal(server.calls.length, reads + 1)
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
  assert.deepEqual(queryClient.getQueryData(key), before)
  assert.equal(notices.length, 1)
  fireEvent.click(view.getByRole("button", { name: distanceCopy.save, exact: true }))
  await waitFor(() => assert.equal(notices.length, 2))
  assert.equal(notices[1].title, distanceCopy.savedTitle)
})

test("distance saving read recovery also keeps a cached saved selection in Tools without creating an editor", async () => {
  const server = backend(), queryClient = client(), notices = distanceNotices()
  server.persisted = savedDistancesPlan(); let failed = false
  globalThis.fetch = async (url, init) => {
    if (url.endsWith("/plan") && failed) return Response.json({ error: { code: "SERVICE_UNAVAILABLE" } }, { status: 503 })
    return server.fetch(url, init)
  }
  const view = render(h(Workspace, { queryClient })), list = await openSavedDistances(view)
  fireEvent.click(list.querySelector("button"))
  failed = true
  await act(async () => { await queryClient.refetchQueries({ queryKey: keys.imagePlan(image.caseId, image.id), exact: true }) })
  const retry = await view.findByRole("button", { name: distanceCopy.readAgain })
  assert.ok(view.getByRole("list", { name: distanceCopy.list }))
  assert.equal(list.querySelector("button").getAttribute("aria-pressed"), "true")
  assert.equal(view.getByRole("button", { name: distanceCopy.edit }).disabled, true)
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)), null)
  assert.equal(notices.length, 1)
  failed = false; fireEvent.click(retry)
  await waitFor(() => assert.equal(view.getByRole("button", { name: distanceCopy.edit }).disabled, false))
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
  assert.equal(notices.length, 1)
})

test("distance saving completion after unmount updates cache without stale UI feedback", async () => {
  const server = backend(), queryClient = client(), notices = distanceNotices(), barrier = deferred(), entered = deferred()
  server.persisted = savedDistancesPlan()
  globalThis.fetch = async (url, init) => {
    if (init?.method === "PATCH") { entered.resolve(); await barrier.promise }
    return server.fetch(url, init)
  }
  const view = render(h(Workspace, { queryClient }))
  await restoreDistanceCreationDraft(view, queryClient); fireEvent.click(view.getByRole("button", { name: distanceCopy.place }))
  const key = keys.imageDistanceDraft(image.caseId, image.id), id = queryClient.getQueryData(key).id
  fireEvent.click(view.getByRole("button", { name: distanceCopy.save, exact: true }))
  await entered.promise
  view.unmount()
  await act(async () => { barrier.resolve() })
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "saved"))
  assert.equal(queryClient.getQueryData(key), null)
  assert.equal(notices.length, 0)
  const reopened = render(h(Workspace, { queryClient }))
  await openSavedDistances(reopened)
  assert.ok(reopened.container.querySelector(`[data-distance-row="${id}"]`))
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
})

test("distance saving stale click cannot replay after a conflict is published before React renders it", async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan(); globalThis.fetch = server.fetch
  const hook = renderHook(() => useImageDistance(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.canCreate, true))
  act(() => hook.result.current.beginCreate("Distance 3"))
  const stale = hook.result.current, input = stale.command()
  assert.ok(input)
  let submitted
  act(() => {
    queryClient.setQueryData(keys.imagePlanSave(image.caseId, image.id), { phase: "conflict", edit: input, currentRevision: input.baseRevision + 1 })
    submitted = stale.submit()
  })
  assert.equal(await submitted, null)
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
  assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "conflict")
})

test("distance saving blocks discard and edits immediately before the writer publishes its lock", async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan(); globalThis.fetch = server.fetch
  const hook = renderHook(() => useImageDistance(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.canCreate, true))
  act(() => hook.result.current.beginCreate("Distance 3"))
  const current = hook.result.current, key = keys.imageDistanceDraft(image.caseId, image.id), before = structuredClone(queryClient.getQueryData(key))
  await act(async () => {
    const submitted = current.submit()
    assert.equal(current.discard(), false)
    assert.deepEqual(current.placeLine(before.id), { status: "blocked" })
    assert.equal(current.changeGeometry(distanceGeometry), false)
    assert.equal(current.select(null), false)
    assert.deepEqual(queryClient.getQueryData(key), before)
    assert.equal((await submitted).phase, "saved")
  })
  assert.equal(queryClient.getQueryData(key), null)
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
})

test("distance saving toolbar uses English actions, accessible tips and restrained pending announcements", async () => {
  const en = { cases: JSON.parse(readFileSync(new URL("../src/i18n/messages/en/cases.json", import.meta.url), "utf8")) }
  const props = { name: "Distance 1", hasGeometry: true, editable: true, editing: true, children: null, selection: null, cancelDisabled: false, needsRebase: false,
    onPlace() {}, onCancel() {}, intent: "update", dirty: true, target: "end", onTargetChange() {}, onNudge() {},
    receipt: { phase: "idle" }, pending: false, canSave: true, canCheck: true, readError: false, canRetryRead: true,
    onSave() {}, onCheck() {}, onRetryRead() {} }
  const content = value => h(NextIntlClientProvider, { locale: "en", timeZone: "UTC", messages: en },
    h(CaseImageDistanceToolbar, value, h(CaseImageDistanceActions, value)))
  const view = render(content(props))
  assert.ok(view.getByRole("button", { name: "Update", exact: true }))
  assert.ok(view.getByRole("button", { name: "Cancel distance editing" }))
  const updateButton = view.getByRole("button", { name: "Update", exact: true })
  fireEvent.focus(updateButton)
  assert.equal((await view.findByRole("tooltip")).textContent, en.cases.workspace.distance.update)
  assert.equal(document.getElementById(updateButton.getAttribute("aria-describedby")).textContent, en.cases.workspace.distance.controlTips.update)
  fireEvent.keyDown(document.activeElement, { key: "Escape" })
  view.rerender(content({ ...props, receipt: { phase: "checking" }, pending: true, editable: false, cancelDisabled: true }))
  assert.equal(view.getByRole("button", { name: "Checking…" }).disabled, true)
  assert.equal(view.getByRole("region", { name: en.cases.workspace.distance.editActions }).getAttribute("aria-busy"), "true")
  assert.equal(view.container.querySelectorAll('[aria-live="polite"]').length, 1)
  view.rerender(content({ ...props, readError: true }))
  assert.ok(view.getByRole("button", { name: "Check plan" }).getAttribute("aria-describedby"))
})

test("measurement tooltips wait on hover and open immediately on keyboard focus inside the viewer", async () => {
  const { angle, distance } = messages.cases.workspace
  const view = render(h(NextIntlClientProvider, { locale: "pt-BR", timeZone: "UTC", messages },
    h("section", { "data-image-viewer": true },
      h(CaseImageDistanceToolbar, { name: "Distância", hasGeometry: true, editable: true, editing: true, target: "body" }),
      h(CaseImageAngleValueControl, { enabled: true, open: false, currentDegrees: 90, onOpenChange() {}, onApply: () => true }))))
  const viewer = view.container.querySelector("[data-image-viewer]")
  const angleButton = view.getByRole("button", { name: angle.valueControl.title, exact: true })
  const hoverStarted = performance.now()
  fireEvent.pointerMove(angleButton, { pointerType: "mouse" })
  assert.equal(view.queryByRole("tooltip"), null)
  const hoverTip = await view.findByRole("tooltip")
  assert.ok(performance.now() - hoverStarted >= 425)
  assert.equal(hoverTip.textContent, angle.valueControl.tip)
  assert.ok(viewer.contains(hoverTip.closest("[data-slot=tooltip-content]")))
  assert.equal(angleButton.getAttribute("data-state"), "delayed-open")
  fireEvent.keyDown(angleButton, { key: "Escape" })
  const distanceButton = view.getByRole("button", { name: distance.targets.body, exact: true })
  act(() => distanceButton.focus())
  assert.equal(view.getByRole("tooltip").textContent, distance.move)
  assert.equal(distanceButton.parentElement.getAttribute("data-state"), "instant-open")
  assert.equal(document.getElementById(distanceButton.getAttribute("aria-describedby")).textContent, distance.controlTips.body)
})

test("distance toolbar lives over the viewer outside its gesture surface; the catalog remains read-only for future tools", async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan(); globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await openSavedDistances(view)
  const create = view.getByRole("button", { name: messages.cases.workspace.measurementMenu.measurement, exact: true })
  assert.equal(create.getAttribute("data-variant"), "ghost")
  for (const name of [toolsCopy.catalog.angle, toolsCopy.catalog.circle, toolsCopy.catalog.additional]) {
    const option = view.getByRole("button", { name, exact: true })
    assert.equal(option.disabled, true)
    assert.ok(option.querySelector("svg"))
    fireEvent.click(option)
  }
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)), null)
  // Ambiguous legacy plans require an explicit saved selection.
  fireEvent.click(view.container.querySelector("[data-distance-row]"))
  fireEvent.click(create)
  const controls = view.container.querySelector("[data-distance-controls]"), viewer = view.container.querySelector("[data-image-viewer]")
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  assert.ok(viewer.contains(controls))
  assert.equal(viewport.contains(controls), false)
  assert.equal(view.container.querySelector("aside").contains(controls), false)
  assert.equal(create.disabled, false)
  assert.equal(create.getAttribute("aria-pressed"), "true")
  assert.ok(create.classList.contains("bg-[var(--button-ghost-background-hover)]"))
  assert.ok(controls.classList.contains("bg-[var(--color-obsidian)]"))
  assert.ok(controls.parentElement.parentElement.classList.contains("left-3"))
  assert.ok(controls.parentElement.parentElement.classList.contains("items-center"))
  assert.ok(controls.querySelector("h3").parentElement.classList.contains("sr-only"))
  const save = view.getByRole("button", { name: distanceCopy.update, exact: true })
  const cancel = view.getByRole("button", { name: distanceCopy.cancelEditing })
  assert.ok(save.classList.contains("text-[var(--color-sage-500)]")); assert.ok(cancel.classList.contains("text-[var(--color-coral-500)]"))
  assert.equal(save.textContent, ""); assert.equal(cancel.textContent, "")
  await waitFor(() => assert.ok(document.activeElement === viewport))
  const before = structuredClone(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)))
  const start = view.getByRole("button", { name: distanceCopy.targets.start, exact: true })
  act(() => start.focus())
  assert.equal((await view.findByRole("tooltip")).textContent, distanceCopy.targets.start)
  assert.equal(document.getElementById(start.getAttribute("aria-describedby")).textContent, distanceCopy.controlTips.start)
  assert.ok(viewer.contains(view.getByRole("tooltip").closest("[data-slot=tooltip-content]")))
  fireEvent.keyDown(start, { key: "ArrowRight" })
  const after = queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id))
  closePoint(after.geometry.start, { x: before.geometry.start.x + 1 / image.widthPx, y: before.geometry.start.y })
  closePoint(after.geometry.end, before.geometry.end)
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
})

test("distance toolbar preserves cancellation and its draft when the preview fails", async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan(); globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await restoreDistanceCreationDraft(view, queryClient)
  fireEvent.click(view.getByRole("button", { name: distanceCopy.place }))
  const key = keys.imageDistanceDraft(image.caseId, image.id), before = structuredClone(queryClient.getQueryData(key))
  fireEvent.error(view.getByRole("img"))
  await view.findByText(messages.cases.workspace.preview.error)
  assert.ok(view.container.querySelector("[data-image-viewer] [data-distance-controls]"))
  assert.equal(view.getByRole("button", { name: distanceCopy.save, exact: true }).disabled, true)
  assert.deepEqual(queryClient.getQueryData(key), before)
  const cancel = view.getByRole("button", { name: distanceCopy.cancelEditing })
  assert.equal(cancel.disabled, false)
  fireEvent.click(cancel)
  assert.equal(queryClient.getQueryData(key), null)
  assert.equal(view.container.querySelector("[data-distance-controls]"), null)
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
})

test("distance layers hide only the canvas value, keep dynamic values in the panel and survive a workspace remount", async () => {
  const server = backend(), queryClient = client()
  server.persisted = editableDistancesPlan(); globalThis.fetch = server.fetch
  const before = structuredClone(server.persisted)
  let view = render(h(Workspace, { queryClient }))
  await editFirstDistance(view)
  const id = before.document.objects[0].id
  const row = () => view.container.querySelector(`[data-distance-row="${id}"]`)
  assert.equal(row().classList.contains("bg-muted"), false)
  assert.equal(row().querySelector('[id$="-value"]').textContent, "123,46 mm")
  const hide = view.getByRole("button", { name: distanceCopy.hideValue, exact: true })
  assert.equal(hide.getAttribute("aria-pressed"), "true")
  fireEvent.click(hide)
  assert.ok(!view.container.querySelector(`[data-distance-id="${id}"] text`))
  assert.ok(view.container.querySelector("[data-distance-draft] line"))
  assert.equal(row().querySelector('[id$="-value"]').textContent, "123,46 mm")
  fireEvent.keyDown(view.getByRole("button", { name: distanceCopy.targets.end, exact: true }), { key: "ArrowRight", shiftKey: true })
  const draft = structuredClone(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)))
  const value = row().querySelector('[id$="-value"]').textContent
  assert.notEqual(value, "123,46 mm"); assert.notEqual(value, "—")
  assert.ok(!view.container.querySelector(`[data-distance-id="${id}"] text`))
  view.unmount()
  view = render(h(Workspace, { queryClient }))
  await openSavedDistances(view)
  assert.ok(view.getByRole("button", { name: distanceCopy.showValue, exact: true }))
  assert.ok(!view.container.querySelector(`[data-distance-id="${id}"] text`))
  assert.deepEqual(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)), draft)
  fireEvent.click(view.getByRole("button", { name: distanceCopy.showValue, exact: true }))
  assert.equal(view.container.querySelector(`[data-distance-id="${id}"] text`).textContent, value)
  assert.equal(row().querySelector('[id$="-value"]').textContent, value)
  assert.deepEqual(server.persisted, before)
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
  view.unmount()
  view = render(h(Workspace, { queryClient: client() }))
  fireEvent.click((await openSavedDistances(view)).querySelector("[data-distance-row]"))
  assert.ok(view.getByRole("button", { name: distanceCopy.hideValue, exact: true }))
  assert.ok(view.container.querySelector(`[data-distance-id="${id}"] text`))
})

async function openDistanceDeletion(view) {
  fireEvent.click(view.getByRole("button", { name: distanceCopy.deleteAction, exact: true }))
  return within(await view.findByRole("alertdialog", { name: distanceCopy.deleteTitle }))
}

test("distance deletion cancels without losing edits, then removes only its saved LINE after one confirmed command", async () => {
  const server = backend(), queryClient = client(), notices = distanceNotices(), entered = deferred(), barrier = deferred()
  server.persisted = editableDistancesPlan()
  const before = structuredClone(server.persisted), id = before.document.objects[0].id
  let writes = 0
  globalThis.fetch = async (url, init) => {
    if (init?.method === "PATCH") { writes++; entered.resolve(); await barrier.promise }
    return server.fetch(url, init)
  }
  const view = render(h(Workspace, { queryClient }))
  try {
    await editFirstDistance(view)
    fireEvent.keyDown(view.getByRole("button", { name: distanceCopy.targets.start, exact: true }), { key: "ArrowRight" })
    const key = keys.imageDistanceDraft(image.caseId, image.id), draft = structuredClone(queryClient.getQueryData(key))
    let dialog = await openDistanceDeletion(view)
    assert.ok(dialog.getByText(distanceCopy.deleteUnsavedDescription))
    fireEvent.click(dialog.getByRole("button", { name: distanceCopy.cancelDeletion, exact: true }))
    assert.ok(!view.queryByRole("alertdialog"))
    assert.deepEqual(queryClient.getQueryData(key), draft)
    assert.equal(writes, 0)
    dialog = await openDistanceDeletion(view)
    const confirm = dialog.getByRole("button", { name: distanceCopy.deleteAction, exact: true })
    act(() => { fireEvent.click(confirm); fireEvent.click(confirm) })
    await entered.promise
    assert.equal(writes, 1)
    assert.equal(queryClient.getQueryData(key).kind, "distance-delete")
    assert.ok(view.container.querySelector(`[data-distance-id="${id}"] line`))
    assert.equal(dialog.getByRole("button", { name: distanceCopy.cancelDeletion, exact: true }).disabled, true)
    const unload = new dom.window.Event("beforeunload", { cancelable: true }); window.dispatchEvent(unload)
    assert.equal(unload.defaultPrevented, true)
    await act(async () => { barrier.resolve() })
    await waitFor(() => assert.ok(!view.queryByRole("alertdialog")))
    assert.deepEqual(server.persisted.document.objects, before.document.objects.filter(object => object.id !== id))
    assert.deepEqual(server.persisted.document.calibration, before.document.calibration)
    assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
    assert.deepEqual(server.calls.find(call => call.method === "PATCH").body, { kind: "distance-delete", baseRevision: before.revision, id })
    assert.ok(!view.container.querySelector(`[data-distance-id="${id}"]`))
    assert.equal(queryClient.getQueryData(key), null)
    assert.equal(notices.filter(item => item.title === distanceCopy.deletedTitle).length, 1)
  } finally { barrier.resolve() }
})

test("distance deletion restores an uncertain command after remount and only checks by GET", async () => {
  const server = backend(), queryClient = client(), notices = distanceNotices()
  server.persisted = editableDistancesPlan()
  const id = server.persisted.document.objects[0].id
  let written = false, confirmRead = false
  globalThis.fetch = async (url, init) => {
    if (written && !confirmRead && url.endsWith("/plan") && init?.method !== "PATCH") throw new TypeError("synthetic read unavailable")
    const response = await server.fetch(url, init)
    if (init?.method === "PATCH") { written = true; throw new TypeError("synthetic lost response") }
    return response
  }
  let view = render(h(Workspace, { queryClient }))
  await editFirstDistance(view)
  let dialog = await openDistanceDeletion(view)
  fireEvent.click(dialog.getByRole("button", { name: distanceCopy.deleteAction, exact: true }))
  await dialog.findByRole("button", { name: distanceCopy.checkDeletion, exact: true })
  assert.equal(dialog.getByRole("button", { name: distanceCopy.cancelDeletion, exact: true }).disabled, true)
  assert.ok(view.container.querySelector(`[data-distance-id="${id}"] line`))
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
  view.unmount()
  view = render(h(Workspace, { queryClient }))
  dialog = within(await view.findByRole("alertdialog", { name: distanceCopy.deleteTitle }))
  await waitFor(() => assert.ok(view.container.querySelector("img")))
  fireEvent.load(view.container.querySelector("img"))
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "true")
  confirmRead = true
  fireEvent.click(dialog.getByRole("button", { name: distanceCopy.checkDeletion, exact: true }))
  await waitFor(() => assert.ok(!view.queryByRole("alertdialog")))
  assert.ok(!view.container.querySelector(`[data-distance-id="${id}"]`))
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
  assert.equal(server.calls.at(-1).method, "GET")
  assert.ok(notices.some(item => item.kind === "info" && item.title === distanceCopy.alreadyRemovedTitle))
  assert.equal(notices.some(item => item.title === distanceCopy.deletedTitle), false)
})

for (const removed of [false, true]) test(`distance deletion handles a revision conflict when the LINE is ${removed ? "already removed" : "still present"}`, async () => {
  const server = backend(), queryClient = client(), notices = distanceNotices()
  server.persisted = editableDistancesPlan()
  const id = server.persisted.document.objects[0].id
  globalThis.fetch = async (url, init) => {
    if (init?.method === "PATCH") {
      server.calls.push({ url, method: "PATCH", body: JSON.parse(init.body) })
      server.persisted = { ...server.persisted, revision: server.persisted.revision + 1,
        document: { ...server.persisted.document, objects: server.persisted.document.objects.filter(object => !removed || object.id !== id) } }
      return Response.json({ error: { code: "PLAN_REVISION_CONFLICT", uncertain: false, currentRevision: server.persisted.revision } }, { status: 409 })
    }
    return server.fetch(url, init)
  }
  const view = render(h(Workspace, { queryClient }))
  await editFirstDistance(view)
  const dialog = await openDistanceDeletion(view)
  fireEvent.click(dialog.getByRole("button", { name: distanceCopy.deleteAction, exact: true }))
  if (removed) {
    await waitFor(() => assert.ok(!view.queryByRole("alertdialog")))
    assert.ok(notices.some(item => item.kind === "info" && item.title === distanceCopy.alreadyRemovedTitle))
  } else {
    fireEvent.click(await dialog.findByRole("button", { name: distanceCopy.loadSaved, exact: true }))
    await waitFor(() => assert.ok(!view.queryByRole("alertdialog")))
    assert.ok(server.persisted.document.objects.some(object => object.id === id))
  }
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
  assert.equal(notices.some(item => item.title === distanceCopy.deletedTitle), false)
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)), null)
})

for (const retry of [false, true]) test(`distance deletion keeps a definitive failure until explicit ${retry ? "retry" : "cancellation"}`, async () => {
  const server = backend(), queryClient = client(), notices = distanceNotices()
  server.persisted = editableDistancesPlan()
  const before = structuredClone(server.persisted), id = before.document.objects[0].id
  let refused = true
  globalThis.fetch = async (url, init) => {
    if (init?.method === "PATCH" && refused) {
      server.calls.push({ url, method: "PATCH", body: JSON.parse(init.body) })
      return Response.json({ error: { code: "SERVICE_UNAVAILABLE", uncertain: false } }, { status: 503 })
    }
    return server.fetch(url, init)
  }
  const view = render(h(Workspace, { queryClient }))
  await editFirstDistance(view)
  const dialog = await openDistanceDeletion(view)
  fireEvent.click(dialog.getByRole("button", { name: distanceCopy.deleteAction, exact: true }))
  await dialog.findByText(distanceCopy.deleteErrorDescription)
  await waitFor(() => assert.ok(notices.some(item => item.title === distanceCopy.deleteErrorTitle)))
  assert.deepEqual(server.persisted, before)
  assert.ok(view.container.querySelector(`[data-distance-id="${id}"] line`))
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
  if (retry) {
    refused = false
    fireEvent.click(dialog.getByRole("button", { name: distanceCopy.deleteAction, exact: true }))
    await waitFor(() => assert.ok(!view.queryByRole("alertdialog")))
    assert.ok(!server.persisted.document.objects.some(object => object.id === id))
    assert.equal(server.calls.filter(call => call.method === "PATCH").length, 2)
  } else {
    fireEvent.click(dialog.getByRole("button", { name: distanceCopy.cancelDeletion, exact: true }))
    assert.ok(!view.queryByRole("alertdialog"))
    assert.deepEqual(server.persisted, before)
    assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
  }
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)), null)
})

test("distance deletion observes a background removal before confirmation without issuing an empty write", async () => {
  const server = backend(), queryClient = client(), notices = distanceNotices()
  server.persisted = editableDistancesPlan(); globalThis.fetch = server.fetch
  const id = server.persisted.document.objects[0].id
  const view = render(h(Workspace, { queryClient }))
  await editFirstDistance(view)
  const dialog = await openDistanceDeletion(view)
  server.persisted = { ...server.persisted, revision: server.persisted.revision + 1,
    document: { ...server.persisted.document, objects: server.persisted.document.objects.filter(object => object.id !== id) } }
  await act(async () => { queryClient.setQueryData(keys.imagePlan(image.caseId, image.id), server.persisted) })
  fireEvent.click(dialog.getByRole("button", { name: distanceCopy.loadSaved, exact: true }))
  await waitFor(() => assert.ok(!view.queryByRole("alertdialog")))
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
  assert.ok(notices.some(item => item.kind === "info" && item.title === distanceCopy.alreadyRemovedTitle))
})

test("distance values follow pointer previews and keyboard edits in both surfaces; cancellation restores and save uses the API result", async () => {
  const server = backend(), queryClient = client(), notices = distanceNotices()
  const official = distanceResultBackend(server, 37.512345)
  globalThis.fetch = (url, init) => init?.method === "PATCH" ? official(url, init) : server.fetch(url, init)
  const view = render(h(Workspace, { queryClient }))
  await editingWorkspace(view)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save, exact: true }))
  await view.findByText(distanceCopy.editingSaved)
  const id = server.persisted.document.objects[0].id, key = keys.imageDistanceDraft(image.caseId, image.id)
  const calibration = structuredClone(server.persisted.document.calibration)
  const original = structuredClone(queryClient.getQueryData(key)), viewport = distanceRect(view)
  const values = (expected, preview = false) => {
    const overlay = view.container.querySelector(`[data-distance-id="${id}"]`)
    const row = view.container.querySelector(`[data-distance-row="${id}"]`)
    assert.equal(overlay.querySelector("text").textContent, expected)
    assert.equal(row.querySelector('[id$="-value"]').textContent, expected)
    assert.equal(overlay.hasAttribute("data-distance-preview"), preview)
    assert.equal(row.hasAttribute("data-distance-preview"), preview)
  }
  values("25,00 mm")
  for (const cancel of ["Escape", "pointercancel", "lostpointercapture"]) {
    viewerPointer(viewport, "pointerdown", 700, 350)
    viewerPointer(viewport, "pointermove", 900, 350)
    values("50,00 mm", true)
    assert.ok(view.container.querySelector(`[data-distance-id="${id}"] text`).parentElement.getAttribute("transform").startsWith("translate(1200 500)"))
    assert.deepEqual(queryClient.getQueryData(key), original)
    assert.equal(hasImagePlanDraft(queryClient, image.caseId, image.id), false)
    viewerPointer(viewport, "pointermove", 800, 350)
    values("37,50 mm", true)
    if (cancel === "Escape") fireEvent.keyDown(viewport, { key: "Escape" })
    else viewerPointer(viewport, cancel, 800, 350)
    viewerPointer(viewport, "pointerup", 900, 350)
    values("25,00 mm")
    assert.deepEqual(queryClient.getQueryData(key), original)
  }
  viewerPointer(viewport, "pointerdown", 700, 350)
  viewerPointer(viewport, "pointermove", 900, 350)
  values("50,00 mm", true)
  viewerPointer(viewport, "pointerup", 900, 350)
  await waitFor(() => values("50,00 mm", true))
  fireEvent.keyDown(view.getByRole("button", { name: distanceCopy.targets.end, exact: true }), { key: "ArrowRight", shiftKey: true })
  values("50,63 mm", true)
  assert.equal(server.persisted.document.objects[0].measurement.values.length, 25)
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
  assert.equal(server.calls.some(call => call.method === "PATCH"), false)
  fireEvent.click(view.getByRole("button", { name: distanceCopy.cancelEditing }))
  assert.ok(!view.container.querySelector("[data-distance-overlay]"))
  assert.ok(!view.container.querySelector(`[data-distance-row="${id}"]`))
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.measurementMenu.measurement, exact: true }))
  await view.findByText(distanceCopy.editingSaved)
  values("25,00 mm")
  viewerPointer(viewport, "pointerdown", 700, 350)
  viewerPointer(viewport, "pointermove", 900, 350)
  viewerPointer(viewport, "pointerup", 900, 350)
  await waitFor(() => values("50,00 mm", true))
  fireEvent.click(view.getByRole("button", { name: distanceCopy.update, exact: true }))
  await waitFor(() => assert.equal(notices.filter(item => item.kind === "success").length, 2))
  values("37,51 mm")
  const command = server.calls.find(call => call.method === "PATCH").body
  assert.deepEqual(Object.keys(command).sort(), ["baseRevision", "end", "id", "kind", "start"])
  assert.deepEqual(server.persisted.document.calibration, calibration)
  assert.equal(server.persisted.document.objects.length, 1)
  assert.equal(server.persisted.document.objects[0].id, id)
})

test("distance preview is unavailable after a newer plan revision and late pointer release cannot update its geometry", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await editingWorkspace(view)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save, exact: true }))
  await view.findByText(distanceCopy.editingSaved)
  const id = server.persisted.document.objects[0].id, key = keys.imageDistanceDraft(image.caseId, image.id)
  const original = structuredClone(queryClient.getQueryData(key)), viewport = distanceRect(view)
  viewerPointer(viewport, "pointerdown", 700, 350)
  viewerPointer(viewport, "pointermove", 900, 350)
  assert.equal(view.container.querySelector(`[data-distance-row="${id}"] [id$="-value"]`).textContent, "50,00 mm")
  await act(async () => { queryClient.setQueryData(keys.imagePlan(image.caseId, image.id), current => ({ ...current, revision: current.revision + 1 })) })
  assert.equal(view.container.querySelector(`[data-distance-row="${id}"] [id$="-value"]`).textContent, "—")
  assert.ok(!view.container.querySelector("[data-distance-preview]"))
  viewerPointer(viewport, "pointerup", 900, 350)
  assert.deepEqual(queryClient.getQueryData(key), original)
  assert.equal(server.calls.filter(call => call.method !== "GET").length, 1)
})

test("recalibration retry preserves independent LINE geometry after failure and remount", async () => {
  const server = backend(), queryClient = client()
  server.persisted = editableDistancesPlan()
  const before = structuredClone(server.persisted.document.objects)
  let reject = true
  globalThis.fetch = async (url, init) => {
    if (init?.method === "PUT" && reject) {
      server.calls.push({ url, method: "PUT", body: JSON.parse(init.body) })
      return Response.json({ error: { code: "SERVICE_UNAVAILABLE", uncertain: false, retryable: true } }, { status: 503 })
    }
    return server.fetch(url, init)
  }
  let hook = renderHook(() => useImageCalibration(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.canEdit, true))
  act(() => hook.result.current.changeReference("35"))
  const input = hook.result.current.command()
  assert.deepEqual(Object.keys(input).sort(), ["baseRevision", "calibration"])
  await act(async () => { assert.equal((await hook.result.current.save.mutateAsync({ input })).phase, "error") })
  assert.deepEqual(server.persisted.document.objects, before)
  hook.unmount()
  hook = renderHook(() => useImageCalibration(image, true, false), { wrapper: wrapper(queryClient) })
  await waitFor(() => assert.equal(hook.result.current.canSave, true))
  const recovered = hook.result.current.command()
  assert.deepEqual(recovered, input)
  reject = false
  await act(async () => { assert.equal((await hook.result.current.save.mutateAsync({ input: recovered })).phase, "saved") })
  assert.deepEqual(server.persisted.document.objects, before)
  assert.equal(server.persisted.document.calibration.known_length_mm, 35)
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 2)
  assert.equal(server.calls.some(call => call.method === "PATCH"), false)
})

for (const kind of ["line", "circle"]) test(`calibration ${kind} autosaves its initial distance and recalibration adds no distance write`, async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await editingWorkspace(view)
  if (kind === "circle") fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.circle, exact: true }))
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save, exact: true }))
  const key = keys.imageDistanceDraft(image.caseId, image.id)
  await waitFor(() => assert.equal(queryClient.getQueryData(key)?.kind, "distance-create"))
  const first = structuredClone(queryClient.getQueryData(key))
  assert.equal(first.untouched, undefined)
  await waitFor(() => assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1), { timeout: 2500 })
  assert.ok(server.persisted.document.objects.some(object => object.type === "LINE" && object.id === first.id))
  const objectsAfterInitialDistance = structuredClone(server.persisted.document.objects)
  await openCalibration(view)
  assert.equal(queryClient.getQueryData(key), null)
  fireEvent.change(await referenceInput(view, messages.cases.workspace.calibration.remote[kind === "line" ? "length" : "diameter"]), { target: { value: "35" } })
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.update, exact: true }))
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "saved"))
  assert.equal(queryClient.getQueryData(key), null)
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "false")
  assert.deepEqual(server.persisted.document.objects, objectsAfterInitialDistance)
  assert.equal(server.persisted.document.calibration.kind, kind === "line" ? "REFERENCE_LINE" : "REFERENCE_CIRCLE")
  const writes = server.calls.filter(call => call.method === "PUT")
  assert.equal(writes.length, 2)
  for (const call of writes) assert.deepEqual(Object.keys(call.body).sort(), ["baseRevision", "calibration"])
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
})

test("an initial measure request creates a distinct line even when uncalibrated legacy LINEs exist", async () => {
  const server = backend(), queryClient = client()
  const legacy = { id: distanceId, type: "LINE", visible: true, locked: false,
    start: { x: 0.1, y: 0.2 }, end: { x: 0.8, y: 0.2 }, label: "Legacy line" }
  server.persisted = { ...structuredClone(initial), revision: 2, updatedAt: "2026-12-01T15:00:00Z",
    document: { ...structuredClone(initial.document), objects: [structuredClone(legacy)] } }
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await editingWorkspace(view)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save, exact: true }))
  const key = keys.imageDistanceDraft(image.caseId, image.id)
  await waitFor(() => assert.equal(queryClient.getQueryData(key)?.kind, "distance-create"))
  const draft = queryClient.getQueryData(key)
  assert.notEqual(draft.id, legacy.id)
  assert.equal(draft.untouched, undefined)
  const id = draft.id
  const dx = (draft.geometry.end.x - draft.geometry.start.x) * image.widthPx
  const dy = (draft.geometry.end.y - draft.geometry.start.y) * image.heightPx
  assert.ok(Math.abs(Math.atan2(dy, dx) * 180 / Math.PI - 95) < 1e-8)
  await waitFor(() => assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1), { timeout: 2500 })
  assert.deepEqual(server.persisted.document.objects.map(object => object.id), [legacy.id, id])
  assert.deepEqual(server.persisted.document.objects[0], legacy)
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
})

test("an initial measure request survives a definitive calibration error and one explicit retry", async () => {
  const server = backend(), queryClient = client(), created = new Set()
  const key = keys.imageDistanceDraft(image.caseId, image.id)
  const unsubscribe = queryClient.getQueryCache().subscribe(event => {
    if (event.query.queryKey.every((part, index) => key[index] === part) && event.query.state.data?.kind === "distance-create") created.add(event.query.state.data.id)
  })
  let reject = true
  globalThis.fetch = async (url, init) => {
    if (init?.method === "PUT" && reject) {
      server.calls.push({ url, method: "PUT", body: JSON.parse(init.body) })
      return Response.json({ error: { code: "SERVICE_UNAVAILABLE", uncertain: false } }, { status: 503 })
    }
    return server.fetch(url, init)
  }
  try {
    const view = render(h(Workspace, { queryClient }))
    await editingWorkspace(view)
    fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save, exact: true }))
    await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "error"))
    assert.equal(queryClient.getQueryData(key) ?? null, null)
    reject = false
    const save = view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save, exact: true })
    await waitFor(() => assert.equal(save.disabled, false))
    act(() => { fireEvent.click(save); fireEvent.click(save) })
    await waitFor(() => assert.equal(queryClient.getQueryData(key)?.kind, "distance-create"))
    await waitFor(() => assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1), { timeout: 2500 })
    assert.equal(created.size, 1)
    assert.equal(server.calls.filter(call => call.method === "PUT").length, 2)
    assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
    assert.equal(server.persisted.document.objects.filter(object => object.type === "LINE").length, 1)
  } finally { unsubscribe() }
})

test("an initial uncertain calibration can be recovered after remount without restoring its measure request", async () => {
  const server = backend(), queryClient = client()
  let written = false, verify = false
  globalThis.fetch = async (url, init) => {
    if (written && !verify && url.endsWith("/plan") && init?.method !== "PUT") {
      server.calls.push({ url, method: "GET" }); return Response.json(initial)
    }
    const response = await server.fetch(url, init)
    if (init?.method === "PUT") { written = true; throw new TypeError("lost acknowledgement") }
    return response
  }
  let view = render(h(Workspace, { queryClient }))
  await editingWorkspace(view)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save, exact: true }))
  await view.findByText(messages.cases.workspace.calibration.remote.uncertain)
  view.unmount()
  view = render(h(Workspace, { queryClient }))
  await waitFor(() => assert.ok(view.queryByRole("img")))
  fireEvent.load(view.getByRole("img"))
  await waitFor(() => assert.equal(view.getByRole("button", { name: imageCopy.title, exact: true }).disabled, false))
  fireEvent.click(view.getByRole("button", { name: imageCopy.title, exact: true }))
  await view.findByText(messages.cases.workspace.calibration.remote.uncertain)
  verify = true
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.check, exact: true }))
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "saved"))
  await frame()
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)) ?? null, null)
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "false")
  assert.deepEqual(server.persisted.document.objects, [])
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 0)
})

test("an initial calibration conflict cancels measure creation across discard and a subsequent explicit recalibration", async () => {
  const server = backend(), queryClient = client()
  let conflict = true
  globalThis.fetch = async (url, init) => {
    if (init?.method === "PUT" && conflict) {
      conflict = false
      server.calls.push({ url, method: "PUT", body: JSON.parse(init.body) })
      server.persisted = f.publicPlan(f.persist({ base_revision: 0, document: { ...f.initial.document, calibration: f.circle } }))
      return Response.json({ error: { code: "PLAN_REVISION_CONFLICT", uncertain: false, currentRevision: server.persisted.revision } }, { status: 409 })
    }
    return server.fetch(url, init)
  }
  const view = render(h(Workspace, { queryClient }))
  await editingWorkspace(view)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save, exact: true }))
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "conflict"))
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)) ?? null, null)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.cancelEditing, exact: true }))
  await openCalibration(view)
  fireEvent.change(await referenceInput(view, "Diâmetro real"), { target: { value: "35" } })
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.update, exact: true }))
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "saved"))
  await frame()
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)) ?? null, null)
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "false")
  assert.deepEqual(server.persisted.document.objects, [])
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 2)
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 0)
})

for (const boundary of ["image", "query-client", "matrix"]) test(`a late initial calibration ACK cannot create a measure after changing ${boundary}`, async () => {
  const server = backend(), queryClient = client(), replacement = client(), gate = deferred(), entered = deferred()
  const other = { ...image, id: "00000000-0000-4000-8000-000000000998" }
  const otherServer = backend(other)
  globalThis.fetch = async (url, init) => {
    if (init?.method === "PUT") { entered.resolve(); await gate.promise }
    return url.includes(other.id) ? otherServer.fetch(url, init) : server.fetch(url, init)
  }
  const observer = new QueryObserver(queryClient, { queryKey: keys.imagePlan(image.caseId, image.id), enabled: false, gcTime: Infinity })
  const release = observer.subscribe(() => {})
  try {
    const view = render(h(Workspace, { queryClient }))
    await editingWorkspace(view)
    await act(async () => {
      fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save, exact: true }))
      await entered.promise
    })
    const targetClient = boundary === "query-client" ? replacement : queryClient
    const selected = boundary === "image" ? other : boundary === "matrix" ? { ...image, widthPx: 4000 } : image
    view.rerender(h(Workspace, { queryClient: targetClient, selected }))
    await act(async () => gate.resolve())
    await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "saved"))
    await frame()
    assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)) ?? null, null)
    assert.equal(targetClient.getQueryData(keys.imageDistanceDraft(selected.caseId, selected.id)) ?? null, null)
    assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "false")
    assert.deepEqual(server.persisted.document.objects, [])
    assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
    assert.equal(server.calls.filter(call => call.method === "PATCH").length, 0)
  } finally { release() }
})

test("leaving after the calibration ACK cancels a measure still waiting for scene readiness", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await editingWorkspace(view); await ready(view)
  const read = PaperMarkerScene.prototype.distancePlacementView
  let blocked = true
  PaperMarkerScene.prototype.distancePlacementView = function (...args) { return blocked ? null : read.apply(this, args) }
  try {
    fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save, exact: true }))
    await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "saved"))
    await frame()
    const key = keys.imageDistanceDraft(image.caseId, image.id)
    assert.equal(queryClient.getQueryData(key) ?? null, null)
    fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.sidebar.title, exact: true }))
    blocked = false
    fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.viewer.zoomIn }))
    await frame()
    assert.equal(queryClient.getQueryData(key) ?? null, null)
    assert.equal(view.getByRole("button", { name: messages.cases.workspace.sidebar.title, exact: true }).getAttribute("aria-pressed"), "true")
    assert.deepEqual(server.persisted.document.objects, [])
    assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
    assert.equal(server.calls.filter(call => call.method === "PATCH").length, 0)
  } finally { PaperMarkerScene.prototype.distancePlacementView = read }
})

test("stage 6: cancelling initial calibration clears its measure request even if a later read supplies an official scale", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await editingWorkspace(view); await ready(view)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.cancelEditing, exact: true }))
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)) ?? null, null))
  server.persisted = f.publicPlan(f.persist({ base_revision: 0, document: { ...f.initial.document, calibration: f.line } }))
  await act(async () => { await queryClient.refetchQueries({ queryKey: keys.imagePlan(image.caseId, image.id) }) })
  await frame(); await frame()
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)) ?? null, null)
  assert.deepEqual(server.persisted.document.objects, [])
  assert.equal(server.calls.some(call => call.method === "PATCH" || call.method === "PUT"), false)
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "false")
})

for (const cancel of [false, true]) test(`stage 6: pending initial measure ${cancel ? "cancels and releases" : "keeps priority over"} visual autosave between scale ACK and scene readiness`, async () => {
  const server = backend(), queryClient = client(), gate = deferred(), entered = deferred(), writes = []
  const official = distanceResultBackend(server)
  globalThis.fetch = async (url, init) => {
    if (init?.method === "PUT") { entered.resolve(); await gate.promise }
    if (init?.method === "PATCH") writes.push(JSON.parse(init.body))
    return official(url, init)
  }
  const view = render(h(Workspace, { queryClient }))
  await editingWorkspace(view); await ready(view)
  const dial = view.getByRole("slider", { name: messages.cases.workspace.viewer.rotate })
  fireEvent.keyDown(dial, { key: "ArrowRight" }); fireEvent.keyUp(window, { key: "ArrowRight" }); await frame()
  const read = PaperMarkerScene.prototype.distancePlacementView
  let blocked = true
  PaperMarkerScene.prototype.distancePlacementView = function (...args) { return blocked ? null : read.apply(this, args) }
  try {
    await act(async () => { fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save, exact: true })); await entered.promise })
    fireEvent(window, new dom.window.Event("blur"))
    await act(async () => { gate.resolve(); await gate.promise })
    await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "saved"))
    await frame(); await frame()
    const key = keys.imageDistanceDraft(image.caseId, image.id)
    assert.equal(queryClient.getQueryData(key) ?? null, null)
    assert.equal(writes.length, 0, "visual autosave cannot consume the revision reserved by the measure intent")
    if (cancel) fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.sidebar.title, exact: true }))
    blocked = false
    fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.viewer.zoomIn })); await frame()
    // The spy changes availability without the viewer's normal readiness
    // callback; deliver that render after making the real reader available.
    view.rerender(h(Workspace, { queryClient }))
    if (cancel) {
      await waitFor(() => assert.ok(writes.some(write => write.kind === "viewer-state-set")))
      assert.equal(queryClient.getQueryData(key) ?? null, null)
      assert.deepEqual(server.persisted.document.objects, [])
    } else {
      await waitFor(() => assert.equal(queryClient.getQueryData(key)?.kind, "distance-create"))
      const draft = structuredClone(queryClient.getQueryData(key))
      await waitFor(() => assert.ok(writes.some(write => write.kind === "viewer-state-set")), { timeout: 3000 })
      assert.deepEqual(writes.map(write => write.kind), ["distance-create", "viewer-state-set"])
      assert.equal(server.persisted.document.objects.length, 1)
      assert.equal(server.persisted.document.objects[0].id, draft.id)
      assert.deepEqual(server.persisted.document.objects[0].start, draft.geometry.start)
    }
    assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
  } finally { PaperMarkerScene.prototype.distancePlacementView = read }
})

test("line calibration handoff autosaves the initial distance and opening it does not create a duplicate", async () => {
  const server = backend(), queryClient = client()
  globalThis.fetch = distanceResultBackend(server, 37.512345)
  const view = render(h(Workspace, { queryClient }))
  await editingWorkspace(view)
  const action = view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save, exact: true })
  act(() => { fireEvent.click(action); fireEvent.click(action) })
  const key = keys.imageDistanceDraft(image.caseId, image.id)
  await waitFor(() => assert.equal(queryClient.getQueryData(key)?.kind, "distance-create"))
  const draft = structuredClone(queryClient.getQueryData(key)), calibration = structuredClone(server.persisted.document.calibration)
  assert.equal(draft.untouched, undefined)
  const distanceId = draft.id
  assert.deepEqual(server.persisted.document.objects, [])
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
  assert.equal(server.calls.some(call => call.method === "PATCH"), false)
  await waitFor(() => assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1), { timeout: 2500 })
  assert.equal(server.persisted.document.objects.length, 1)
  assert.equal(server.persisted.document.objects[0].id, distanceId)
  assert.equal(server.persisted.document.objects[0].measurement.values.length, 37.512345)
  assert.deepEqual(server.persisted.document.calibration, calibration)
  await openDistanceTool(view)
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
})

test("stage 4: New remains available during the initial autosave and rapid requests create separate lines through the shared writer", async () => {
  const server = backend(), queryClient = client(), gate = deferred(), writes = [], notices = distanceNotices()
  const official = distanceResultBackend(server)
  globalThis.fetch = async (url, init) => {
    if (init?.method === "PATCH") {
      writes.push(JSON.parse(init.body))
      if (writes.length === 1) await gate.promise
    }
    return official(url, init)
  }
  const view = render(h(Workspace, { queryClient }))
  await editingWorkspace(view)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save, exact: true }))
  const key = keys.imageDistanceDraft(image.caseId, image.id)
  await waitFor(() => assert.equal(queryClient.getQueryData(key)?.kind, "distance-create"))
  const first = structuredClone(queryClient.getQueryData(key))
  await openToolsMeasurements(view)
  await waitFor(() => assert.equal(writes.length, 1), { timeout: 2500 })
  const button = view.getByRole("button", { name: distanceCopy.new, exact: true })
  assert.equal(button.disabled, false)
  assert.notEqual(button.getAttribute("aria-disabled"), "true")
  act(() => { fireEvent.click(button); fireEvent.click(button) })
  assert.equal(queryClient.getQueryData(key).id, first.id)
  await act(async () => { gate.resolve(); await gate.promise })
  await waitFor(() => assert.equal(server.persisted.document.objects.length, 3), { timeout: 3000 })
  assert.equal(new Set(writes.map(write => write.id)).size, 3)
  assert.deepEqual(writes.map(write => write.kind), ["distance-create", "distance-create", "distance-create"])
  assert.deepEqual(writes.map(write => write.baseRevision), [1, 2, 3])
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
  await waitFor(() => assert.equal(queryClient.getQueryData(key).id, writes[2].id))
  assert.equal(view.container.querySelector("[data-distance-controls]") !== null, true)
  assert.deepEqual(server.persisted.document.objects[0].start, first.geometry.start)
  assert.deepEqual(server.persisted.document.objects[0].end, first.geometry.end)
  assert.equal(notices.filter(notice => notice.kind === "success").length, 1, "only the explicit calibration acknowledgement announces success")
})

test("line calibration handoff autosaves a regular draft only after GET confirms a lost acknowledgement", async () => {
  const server = backend(), queryClient = client()
  let written = false, verify = false
  globalThis.fetch = async (url, init) => {
    if (written && !verify && url.endsWith("/plan") && init?.method !== "PUT") {
      server.calls.push({ url, method: "GET" }); return Response.json(initial)
    }
    const response = await server.fetch(url, init)
    if (init?.method === "PUT") { written = true; throw new TypeError("synthetic lost acknowledgement") }
    return response
  }
  const view = render(h(Workspace, { queryClient }))
  await editingWorkspace(view)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.save, exact: true }))
  await view.findByText(messages.cases.workspace.calibration.remote.uncertain)
  const key = keys.imageDistanceDraft(image.caseId, image.id)
  assert.equal(queryClient.getQueryData(key) ?? null, null)
  assert.deepEqual(server.persisted.document.objects, [])
  verify = true
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.remote.check, exact: true }))
  await waitFor(() => assert.equal(queryClient.getQueryData(key)?.kind, "distance-create"))
  const distanceId = queryClient.getQueryData(key).id
  assert.equal(queryClient.getQueryData(key).untouched, undefined)
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "true")
  await waitFor(() => assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1), { timeout: 2500 })
  assert.ok(server.persisted.document.objects.some(object => object.type === "LINE" && object.id === distanceId))
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
})

test("explicit recalibration preserves ambiguous legacy distances without a Tools handoff", async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan(); globalThis.fetch = server.fetch
  const before = structuredClone(server.persisted.document.objects)
  const view = render(h(Workspace, { queryClient }))
  await openCalibration(view)
  fireEvent.change(await referenceInput(view, "Comprimento real"), { target: { value: "35" } })
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.update, exact: true }))
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "saved"))
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)), null)
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "false")
  assert.equal("initialDistance" in server.calls.find(call => call.method === "PUT").body, false)
  assert.deepEqual(server.persisted.document.objects, before)
  await openCalibration(view)
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.circle, exact: true }))
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.update, exact: true }))
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "saved"))
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)), null)
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "false")
  assert.ok(!view.container.querySelector("[data-calibration-circle]"))
  assert.equal(server.persisted.document.calibration.kind, "REFERENCE_CIRCLE")
  assert.deepEqual(server.persisted.document.objects, before)
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 2)
  assert.equal(server.calls.some(call => call.method === "PATCH"), false)
})

test("explicit recalibration of a full plan has no incidental distance or capacity warning", async () => {
  const server = backend(), queryClient = client(), notices = distanceNotices()
  const saved = savedDistancesPlan(), angle = saved.document.objects[1]
  saved.document.objects = Array.from({ length: 500 }, (_, i) => ({ ...angle, id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}` }))
  const before = structuredClone(saved.document.objects)
  server.persisted = saved; globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await openCalibration(view)
  fireEvent.change(await referenceInput(view, messages.cases.workspace.calibration.remote.length), { target: { value: "35" } })
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.update, exact: true }))
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "saved"))
  assert.equal(notices.some(item => item.title === messages.cases.workspace.calibration.remote.distanceLimitTitle), false)
  assert.equal(queryClient.getQueryData(keys.imageCalibrationDraft(image.caseId, image.id)), null)
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)) ?? null, null)
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "false")
  assert.equal(server.persisted.document.calibration.known_length_mm, 35)
  assert.deepEqual(server.persisted.document.objects, before)
  assert.equal(server.calls.filter(call => call.method === "PUT").length, 1)
  assert.equal(server.calls.some(call => call.method === "PATCH"), false)
})

test("explicit recalibration does not select matching saved distances or open their controls", async () => {
  const server = backend(), queryClient = client()
  server.persisted = savedDistancesPlan()
  for (const object of server.persisted.document.objects.filter(object => object.type === "LINE")) {
    object.start = { ...server.persisted.document.calibration.start }; object.end = { ...server.persisted.document.calibration.end }
  }
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await openCalibration(view)
  fireEvent.change(await referenceInput(view, "Comprimento real"), { target: { value: "35" } })
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.calibration.update, exact: true }))
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "saved"))
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)), null)
  assert.equal(view.getByRole("button", { name: toolsCopy.title, exact: true }).getAttribute("aria-pressed"), "false")
  assert.equal(view.container.querySelector("[data-distance-controls]"), null)
  assert.ok(!view.queryByRole("group", { name: distanceCopy.adjustTarget, exact: true }))
  assert.equal(queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id)), null)
  assert.equal(view.container.querySelectorAll("[data-distance-row][aria-pressed=true]").length, 0)
  assert.equal(server.persisted.document.objects.length, 3)
})


test("visual persistence: remote camera and filters hydrate once and explicit save survives a new viewer and viewport", async () => {
  const server = backend(), queryClient = client(), copy = messages.cases.workspace.viewer
  server.persisted = editableDistancesPlan()
  server.persisted.document.viewer_state = { version: 1, camera: { coordinate_space: "ORIGINAL_IMAGE_PIXELS", width_px: 2000, height_px: 1000,
    center: { x: 800, y: 600 }, scale: 0.5, reference_scale: 0.5, rotation_degrees: 90, mirrored: true },
    display: { brightness: 120, contrast: 80, inverted: false } }
  const clinical = structuredClone(server.persisted.document.objects)
  globalThis.fetch = server.fetch
  render(h(NextIntlClientProvider, { locale: "pt-BR", messages }, h(Toaster)))
  const view = render(h(React.StrictMode, null, h(Workspace, { queryClient })))
  await view.findByRole("slider", { name: copy.rotate }); await ready(view); await frame()
  fireEvent.click(view.getByRole("button", { name: imageCopy.title, exact: true })); await frame()
  const dial = view.getByRole("slider", { name: copy.rotate })
  assert.equal(dial.getAttribute("aria-valuenow"), "90")
  assert.equal(view.getByRole("slider", { name: imageCopy.brightness }).value, "120")
  const scope = runtime.getScope(view.container.querySelector("canvas"))
  const projected = scope.view.projectToView({ x: 1200, y: 650 })
  assert.ok(Math.abs(projected.x - 475) < 1e-8); assert.ok(Math.abs(projected.y - 150) < 1e-8)
  assert.equal(server.calls.filter(call => call.method !== "GET").length, 0)
  fireEvent.keyDown(dial, { key: "ArrowRight" }); fireEvent.keyUp(window, { key: "ArrowRight" }); await frame()
  const brightness = view.getByRole("slider", { name: imageCopy.brightness })
  fireEvent.pointerDown(brightness, { pointerId: 1 }); fireEvent.change(brightness, { target: { value: "145" } })
  fireEvent.pointerUp(brightness, { pointerId: 1 }); await frame()
  assert.equal(server.calls.filter(call => call.method !== "GET").length, 0)
  fireEvent.click(view.getByRole("button", { name: copy.visualState.save }))
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id))?.phase, "saved"))
  assert.equal(server.persisted.document.viewer_state.camera.rotation_degrees, 91)
  assert.equal(server.persisted.document.viewer_state.display.brightness, 145)
  assert.deepEqual(server.persisted.document.objects, clinical)
  assert.deepEqual(server.calls.filter(call => call.method !== "GET").map(call => call.body.kind), ["viewer-state-set"])
  const saved = structuredClone(server.persisted.document.viewer_state)
  view.unmount()
  const reopened = render(h(Workspace, { queryClient })); await ready(reopened); await frame()
  act(() => { for (const observer of resizeObservers) observer.resize(600, 400) }); await frame()
  const next = runtime.getScope(reopened.container.querySelector("canvas")), matrix = next.view.matrix
  assert.equal(reopened.getByRole("slider", { name: copy.rotate }).getAttribute("aria-valuenow"), "91")
  assert.ok(Math.abs(Math.hypot(matrix.a, matrix.b) - saved.camera.scale) < 1e-8)
  const center = next.view.viewToProject({ x: 300, y: 200 })
  assert.ok(Math.abs(center.x - saved.camera.center.x) < 1e-8); assert.ok(Math.abs(center.y - saved.camera.center.y) < 1e-8)
  assert.equal(server.calls.filter(call => call.method !== "GET").length, 1)
})

test("visual persistence: blur, five-minute tick and controlled navigation share the writer without a clinical draft", async () => {
  const server = backend(), queryClient = client(), copy = messages.cases.workspace.viewer
  server.persisted = editableDistancesPlan(); globalThis.fetch = server.fetch
  const oldSet = window.setInterval, oldClear = window.clearInterval
  let periodic, navigated = 0
  window.setInterval = (callback, delay, ...args) => { if (delay === 300_000) { periodic = callback; return 987654 }; return oldSet.call(window, callback, delay, ...args) }
  window.clearInterval = id => { if (id !== 987654) oldClear.call(window, id) }
  try {
    const view = render(h(Workspace, { queryClient, navigate: () => navigated++ }))
    await view.findByRole("slider", { name: copy.rotate }); await ready(view)
    const rotate = async () => {
      const dial = view.getByRole("slider", { name: copy.rotate })
      fireEvent.keyDown(dial, { key: "ArrowRight" }); fireEvent.keyUp(window, { key: "ArrowRight" }); await frame()
    }
    await rotate()
    assert.equal(hasImagePlanDraft(queryClient, image.caseId, image.id), false)
    fireEvent(window, new dom.window.Event("blur"))
    await waitFor(() => assert.equal(server.calls.filter(call => call.method !== "GET").length, 1))
    await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id))?.phase, "saved"))
    await rotate()
    assert.equal(typeof periodic, "function")
    fireEvent.click(view.getByRole("button", { name: imageCopy.title, exact: true })); await frame()
    const brightness = view.getByRole("slider", { name: imageCopy.brightness })
    fireEvent.pointerDown(brightness, { pointerId: 1 }); fireEvent.change(brightness, { target: { value: "130" } })
    await act(async () => periodic())
    assert.equal(server.calls.filter(call => call.method !== "GET").length, 1)
    fireEvent.pointerUp(brightness, { pointerId: 1 })
    await waitFor(() => assert.equal(server.calls.filter(call => call.method !== "GET").length, 2))
    await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id))?.phase, "saved"))
    await rotate()
    fireEvent.click(view.getByRole("button", { name: "Navigate" }))
    await waitFor(() => assert.equal(navigated, 1))
    assert.equal(server.calls.filter(call => call.method !== "GET").length, 3)
    assert.ok(server.calls.filter(call => call.method !== "GET").every(call => call.body.kind === "viewer-state-set"))
    view.unmount()
  } finally { window.setInterval = oldSet; window.clearInterval = oldClear }
})

test("navigation stage 10: camera navigation and official refresh never create a clinical draft or write", async () => {
  const server = backend(), queryClient = client()
  server.persisted = editableDistancesPlan()
  server.persisted.document.viewport = { zoom: 17, pan_x: 0.4, pan_y: -0.3 }
  globalThis.fetch = server.fetch
  const view = render(h(Workspace, { queryClient }))
  await openSavedDistances(view); await ready(view)
  const viewport = view.container.querySelector("[data-calibration-viewport]")
  const dial = view.getByRole("slider", { name: messages.cases.workspace.viewer.rotate })
  fireEvent.keyDown(dial, { key: "ArrowRight" }); fireEvent.keyUp(window, { key: "ArrowRight" })
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.viewer.zoomIn }))
  fireEvent.keyDown(viewport, { key: "ArrowRight" }); fireEvent.keyUp(window, { key: "ArrowRight" }); await frame()
  const camera = runtime.matrix(view)
  const list = view.getByRole("list", { name: distanceCopy.list })
  fireEvent.click(list.querySelector("button")); await frame()
  assert.equal(runtime.matrix(view), camera)
  const updated = structuredClone(server.persisted)
  updated.document.objects[0].measurement.values.length = 987.654321
  act(() => queryClient.setQueryData(keys.imagePlan(image.caseId, image.id), updated))
  await frame()
  assert.equal(runtime.matrix(view), camera)
  assert.equal(hasImagePlanDraft(queryClient, image.caseId, image.id), false)
  await waitFor(() => assert.match(view.container.textContent, /987,7\s*mm/))
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 650)) })
  assert.equal(server.calls.some(call => call.method !== "GET"), false)
  assert.deepEqual(server.persisted.document.viewport, { zoom: 17, pan_x: 0.4, pan_y: -0.3 })
})

test("navigation stage 10: pending autosave waits for a held keyboard preview and persists only its final geometry", async () => {
  const server = backend(), queryClient = client()
  server.persisted = editableDistancesPlan(); globalThis.fetch = distanceResultBackend(server)
  const view = render(h(Workspace, { queryClient }))
  const viewport = await editFirstDistance(view); await ready(view)
  fireEvent.pointerLeave(viewport)
  fireEvent.keyDown(viewport, { key: "ArrowRight" }); fireEvent.keyUp(window, { key: "ArrowRight" })
  const draftKey = keys.imageDistanceDraft(image.caseId, image.id)
  const first = structuredClone(queryClient.getQueryData(draftKey))
  fireEvent.keyDown(viewport, { key: "ArrowRight" })
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 650)) })
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 0)
  assert.deepEqual(queryClient.getQueryData(draftKey).geometry, first.geometry)
  fireEvent.keyUp(window, { key: "ArrowRight" })
  const latest = structuredClone(queryClient.getQueryData(draftKey).geometry), camera = runtime.matrix(view)
  assert.ok(latest.start.x > first.geometry.start.x)
  await waitFor(() => assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1), { timeout: 2500 })
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "saved"))
  const persisted = server.persisted.document.objects.find(object => object.id === first.id)
  closePoint(persisted.start, latest.start); closePoint(persisted.end, latest.end)
  assert.equal(runtime.matrix(view), camera)
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1)
})

for (const commitBeforeAck of [false, true]) test(`navigation stage 10: a delayed own acknowledgement preserves a newer ${commitBeforeAck ? "committed" : "captured"} edit and camera through the existing writer`, async () => {
  const server = backend(), queryClient = client(), gate = deferred()
  server.persisted = editableDistancesPlan()
  const official = distanceResultBackend(server), requests = []
  globalThis.fetch = async (url, init) => {
    if (init?.method === "PATCH") {
      requests.push(JSON.parse(init.body))
      if (requests.length === 1) await gate.promise
    }
    return official(url, init)
  }
  const view = render(h(Workspace, { queryClient }))
  const viewport = await editFirstDistance(view); await ready(view)
  fireEvent.pointerLeave(viewport)
  fireEvent.keyDown(viewport, { key: "ArrowRight" }); fireEvent.keyUp(window, { key: "ArrowRight" })
  await waitFor(() => assert.equal(requests.length, 1), { timeout: 2500 })
  const draftKey = keys.imageDistanceDraft(image.caseId, image.id), submitted = structuredClone(queryClient.getQueryData(draftKey))
  const scope = runtime.getScope(viewport.querySelector("canvas")), point = scope.view.projectToView({ x: submitted.geometry.start.x * 2000, y: submitted.geometry.start.y * 1000 })
  const rect = viewport.getBoundingClientRect()
  fireEvent.pointerDown(viewport, { button: 0, clientX: rect.left + point.x, clientY: rect.top + point.y })
  fireEvent.pointerMove(viewport, { clientX: rect.left + point.x + 8.25, clientY: rect.top + point.y + 4.5 }); await frame()
  const handle = runtime.item(view, "start"), preview = { x: handle.position.x, y: handle.position.y }
  if (commitBeforeAck) {
    fireEvent.pointerUp(viewport, { clientX: rect.left + point.x + 8.25, clientY: rect.top + point.y + 4.5 }); await frame()
    assert.equal(requests.length, 1)
    assert.ok(queryClient.getQueryData(draftKey).geometry.start.x > submitted.geometry.start.x,
      JSON.stringify({ submitted: submitted.geometry, current: queryClient.getQueryData(draftKey).geometry, preview }))
  }
  const dial = view.getByRole("slider", { name: messages.cases.workspace.viewer.rotate })
  const camera = runtime.matrix(view)
  await act(async () => { gate.resolve(); await gate.promise })
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlan(image.caseId, image.id)).revision, submitted.baseRevision + 1))
  await frame()
  assert.ok(Math.abs(handle.position.x - preview.x) < 1e-8)
  assert.ok(Math.abs(handle.position.y - preview.y) < 1e-8)
  assert.equal(runtime.matrix(view), camera)
  assert.equal(requests.length, 1)
  if (!commitBeforeAck) { fireEvent.pointerUp(viewport, { clientX: rect.left + point.x + 8.25, clientY: rect.top + point.y + 4.5 }); await frame() }
  const latest = structuredClone(queryClient.getQueryData(draftKey).geometry)
  assert.ok(latest.start.x > submitted.geometry.start.x, JSON.stringify({ submitted: submitted.geometry, latest, preview }))
  fireEvent.keyDown(dial, { key: "ArrowRight" }); fireEvent.keyUp(window, { key: "ArrowRight" }); await frame()
  const navigated = runtime.matrix(view)
  fireEvent.pointerLeave(viewport)
  await waitFor(() => assert.equal(requests.length, 2), { timeout: 2500 })
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "saved"))
  const persisted = server.persisted.document.objects.find(object => object.id === submitted.id)
  closePoint(persisted.start, latest.start); closePoint(persisted.end, latest.end)
  assert.equal(requests[1].baseRevision, requests[0].baseRevision + 1)
  assert.equal(runtime.matrix(view), navigated)
  assert.equal(server.persisted.document.objects[0].measurement.values.length, 42.987654)
})


test("navigation stage 10: angle accepts a newer local intent during its own autosave while real deletion still blocks stale callbacks", async () => {
  const { useImageAngle } = await import("../src/features/cases/hooks/use-image-angle.ts")
  const server = backend(), queryClient = client(), gate = deferred(), writes = []
  server.persisted = editableDistancesPlan()
  globalThis.fetch = async (url, init) => {
    if (init?.method === "PATCH") { writes.push(JSON.parse(init.body)); await gate.promise }
    return server.fetch(url, init)
  }
  const hook = renderHook(() => useImageAngle(image, true, false, { active: true, calibrationEditing: false }), { wrapper: ({ children }) => h(QueryClientProvider, { client: queryClient },
    h(NextIntlClientProvider, { locale: "pt-BR", timeZone: "UTC", messages }, children)) })
  await waitFor(() => assert.equal(hook.result.current.canEdit, true))
  const id = server.persisted.document.objects.find(object => object.type === "ANGLE").id
  act(() => assert.equal(hook.result.current.beginUpdate(id), true))
  const first = { start: { x: 0.2, y: 0.2 }, vertex: { x: 0.5, y: 0.6 }, end: { x: 0.8, y: 0.3 } }
  act(() => { assert.equal(hook.result.current.changeGeometry(first, id), true); hook.result.current.scheduleAutosave(0) })
  let saving
  act(() => { saving = hook.result.current.submit(false, true) })
  await waitFor(() => assert.equal(writes.length, 1))
  const latest = { ...first, start: { x: 0.23, y: 0.21 } }
  act(() => { assert.equal(hook.result.current.changeGeometry(latest, id), true); hook.result.current.scheduleAutosave(0) })
  const previous = hook.result.current.changeGeometry
  act(() => {
    queryClient.setQueryData(keys.imageDeletion(image.caseId, image.id), { phase: "uncertain" })
    assert.equal(previous({ ...latest, end: { x: 0.9, y: 0.4 } }, id), false)
  })
  act(() => queryClient.setQueryData(keys.imageDeletion(image.caseId, image.id), { phase: "idle" }))
  await act(async () => { gate.resolve(); await saving })
  const editor = queryClient.getQueryData(keys.imageAngleDraft(image.caseId, image.id))
  assert.deepEqual(editor.geometry, latest)
  assert.equal(editor.baseRevision, writes[0].baseRevision + 1)
  assert.equal(writes.length, 1)
  const official = queryClient.getQueryData(keys.imagePlan(image.caseId, image.id)).document.objects.find(object => object.id === id)
  assert.deepEqual(official.start, first.start)
  assert.equal(Boolean(editor.autosave.paused), false)
})


test("navigation stage 11: a large final body drag autosaves an update and keeps explicit deletion separate", async () => {
  const server = backend(), queryClient = client()
  server.persisted = editableDistancesPlan(); globalThis.fetch = distanceResultBackend(server)
  const view = render(h(Workspace, { queryClient })), surface = await editFirstDistance(view)
  await ready(view)
  const key = keys.imageDistanceDraft(image.caseId, image.id), before = structuredClone(queryClient.getQueryData(key))
  const scope = runtime.getScope(surface.querySelector("canvas")), rect = surface.getBoundingClientRect()
  const source = { x: (before.geometry.start.x + before.geometry.end.x) * 1000, y: (before.geometry.start.y + before.geometry.end.y) * 500 }
  const start = scope.view.projectToView(source)
  const delta = 180 * scope.view.zoom
  fireEvent.pointerDown(surface, { button: 0, clientX: rect.left + start.x, clientY: rect.top + start.y })
  fireEvent.pointerMove(surface, { clientX: rect.left + start.x + delta, clientY: rect.top + start.y }); await frame()
  fireEvent.pointerUp(surface, { clientX: rect.left + start.x + delta, clientY: rect.top + start.y }); await frame()
  const latest = queryClient.getQueryData(key)
  assert.equal(latest.id, before.id)
  assert.ok(latest.geometry.start.x > before.geometry.start.x)
  fireEvent.pointerLeave(surface)
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "saved"), { timeout: 2500 })
  const writes = server.calls.filter(call => call.method !== "GET")
  assert.equal(writes.length, 1)
  assert.equal(writes[0].body.kind, "distance-update")
  assert.ok(server.persisted.document.objects.some(object => object.id === before.id))
})


test("global history: workspace autosave and restored selection share the writer and fresh official results", async () => {
  const { workspaceHistory } = await import("../src/features/cases/lib/workspace-history.ts")
  const server = backend(), queryClient = client()
  const { ImagePlanSchema } = await import("../src/features/cases/schemas/image-plan.schema.ts")
  server.persisted = ImagePlanSchema.parse(editableDistancesPlan())
  const original = structuredClone(server.persisted.document.objects[0]), results = [42, 77, 88]
  globalThis.fetch = async (url, init) => {
    const response = await server.fetch(url, init)
    if (init?.method !== "PATCH" || !response.ok) return response
    const body = await response.json(), line = body.document.objects.find(object => object.id === original.id)
    line.measurement = { status: "CALCULATED", calibration_id: body.document.calibration.result.calibration_id,
      values: { length: results.shift() }, units: { length: "mm" } }
    server.persisted = body
    return Response.json(body)
  }
  const view = render(h(Workspace, { queryClient })), surface = await editFirstDistance(view)
  await ready(view)
  const history = workspaceHistory(queryClient, { caseId: image.caseId, imageId: image.id },
    JSON.stringify([image.widthPx, image.heightPx, image.kind, image.pixelSpacingMm, image.imagerPixelSpacingMm]))
  assert.equal(view.container.querySelectorAll("[data-viewer-history]").length, 0)
  assert.equal(history.getSnapshot().canUndo, false)
  fireEvent.keyDown(surface, { key: "ArrowRight" }); fireEvent.keyDown(surface, { key: "ArrowRight", repeat: true })
  fireEvent.keyUp(window, { key: "ArrowRight" }); await frame(); fireEvent.pointerLeave(surface)
  await waitFor(() => assert.equal(server.calls.filter(call => call.method === "PATCH").length, 1), { timeout: 2500 })
  await waitFor(() => assert.equal(history.getSnapshot().canUndo, true))
  const moved = structuredClone(server.persisted.document.objects.find(object => object.id === original.id)), camera = runtime.matrix(view)
  assert.notDeepEqual(moved.start, original.start)
  fireEvent.keyDown(surface, { key: "z", ctrlKey: true })
  await waitFor(() => assert.equal(history.getSnapshot().canRedo, true))
  closePoint(server.persisted.document.objects.find(object => object.id === original.id).start, original.start)
  assert.equal(server.persisted.document.objects.find(object => object.id === original.id).measurement.values.length, 77)
  assert.equal(history.getSnapshot().canUndo, false); assert.equal(runtime.matrix(view), camera)
  const editor = queryClient.getQueryData(keys.imageDistanceDraft(image.caseId, image.id))
  assert.equal(editor.id, original.id); assert.equal(editor.baseRevision, server.persisted.revision)
  fireEvent.keyDown(surface, { key: "y", ctrlKey: true })
  await waitFor(() => assert.equal(history.getSnapshot().canUndo, true))
  closePoint(server.persisted.document.objects.find(object => object.id === original.id).start, moved.start)
  assert.equal(server.persisted.document.objects.find(object => object.id === original.id).measurement.values.length, 88)
  const writes = server.calls.filter(call => call.method === "PATCH")
  assert.deepEqual(writes.map(call => call.body.kind), ["distance-update", "history-restore", "history-restore"])
  assert.deepEqual(writes.map(call => call.body.baseRevision), [writes[0].body.baseRevision, writes[0].body.baseRevision + 1, writes[0].body.baseRevision + 2])
  assert.equal(runtime.matrix(view), camera)
  fireEvent.click(view.getByRole("button", { name: imageCopy.title, exact: true }))
  const mirror = await view.findByRole("button", { name: imageCopy.mirror })
  fireEvent.click(mirror); await frame()
  assert.equal(mirror.getAttribute("aria-pressed"), "true"); assert.notEqual(runtime.matrix(view), camera)
  fireEvent.keyDown(surface, { key: "z", ctrlKey: true }); await waitFor(() => assert.equal(mirror.getAttribute("aria-pressed"), "false")); await frame()
  assert.equal(runtime.matrix(view), camera)
  fireEvent.keyDown(surface, { key: "y", ctrlKey: true }); await waitFor(() => assert.equal(mirror.getAttribute("aria-pressed"), "true")); await frame()
  const beforeResize = runtime.matrix(view).slice(7, -1).split(",").map(Number)
  act(() => { for (const observer of resizeObservers) observer.resize(1300, 800) }); await frame()
  fireEvent.keyDown(surface, { key: "z", ctrlKey: true }); await waitFor(() => assert.equal(mirror.getAttribute("aria-pressed"), "false")); await frame()
  const afterResize = runtime.matrix(view).slice(7, -1).split(",").map(Number)
  assert.equal(Math.abs(afterResize[0]), Math.abs(beforeResize[0]))
  assert.equal(Math.abs(afterResize[3]), Math.abs(beforeResize[3]))
  assert.equal(server.calls.filter(call => call.method === "PATCH").length, 3)
})


test("viewer reset: Reload persists the empty plan, clears drafts/history/display and reopens calibration at the initial camera", async () => {
  const { workspaceHistory } = await import("../src/features/cases/lib/workspace-history.ts")
  const server = backend(), queryClient = client()
  server.persisted = editableDistancesPlan(); globalThis.fetch = distanceResultBackend(server)
  const view = render(h(Workspace, { queryClient })), surface = await editFirstDistance(view); await ready(view)
  const key = keys.imageDistanceDraft(image.caseId, image.id), original = queryClient.getQueryData(key)
  const draft = { ...original, geometry: { ...original.geometry, start: { x: 0.23, y: 0.24 } },
    autosave: { sequence: 1, dueAt: 0, paused: true }, localSequence: 1 }
  act(() => queryClient.setQueryData(key, draft)); await frame()
  const dial = view.getByRole("slider", { name: messages.cases.workspace.viewer.rotate })
  fireEvent.keyDown(dial, { key: "ArrowRight" }); fireEvent.keyUp(window, { key: "ArrowRight" }); await frame()
  const canvas = surface.querySelector("canvas"), scope = runtime.getScope(canvas), camera = runtime.matrix(view), revision = server.persisted.revision
  fireEvent.click(view.getByRole("button", { name: messages.cases.workspace.viewer.reload }))
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id))?.phase, "saved"))
  await ready(view); await frame()
  assert.equal(surface.querySelector("canvas") === canvas, false); assert.equal(scope.projects.length, 0)
  assert.equal(view.container.querySelectorAll("canvas").length, 1); assert.notEqual(runtime.matrix(view), camera)
  assert.equal(view.getByRole("slider", { name: messages.cases.workspace.viewer.rotate }).getAttribute("aria-valuenow"), "0")
  assert.equal(queryClient.getQueryData(key), null)
  assert.equal(server.persisted.revision, revision + 1)
  assert.equal(server.persisted.document.calibration, null); assert.deepEqual(server.persisted.document.objects, [])
  const writes = server.calls.filter(call => call.method !== "GET")
  assert.deepEqual(writes.map(call => call.body), [{ kind: "plan-reset", baseRevision: revision }])
  assert.ok(view.getByRole("button", { name: imageCopy.calibrate, exact: true }))
  const history = workspaceHistory(queryClient, { caseId: image.caseId, imageId: image.id },
    JSON.stringify([image.widthPx, image.heightPx, image.kind, image.pixelSpacingMm, image.imagerPixelSpacingMm]))
  assert.equal(history.getSnapshot().canUndo, false); assert.equal(history.getSnapshot().canRedo, false)
  fireEvent.keyDown(surface, { key: "z", ctrlKey: true }); await frame()
  assert.equal(server.calls.filter(call => call.method !== "GET").length, 1)
  view.unmount()
  const next = render(h(Workspace, { queryClient })); await ready(next)
  assert.equal(queryClient.getQueryData(key), null)
  assert.equal(queryClient.getQueryData(keys.imagePlan(image.caseId, image.id)).document.calibration, null)
  assert.deepEqual(queryClient.getQueryData(keys.imagePlan(image.caseId, image.id)).document.objects, [])
})


test("viewer reset: pending and uncertain reload keep the canvas until GET confirms the reset without a second PATCH", async () => {
  const server = backend(), queryClient = client(), gate = deferred(), entered = deferred()
  server.persisted = editableDistancesPlan(); globalThis.fetch = distanceResultBackend(server)
  render(h(NextIntlClientProvider, { locale: "pt-BR", messages }, h(Toaster)))
  const view = render(h(Workspace, { queryClient })), surface = await editFirstDistance(view); await ready(view)
  const dial = view.getByRole("slider", { name: messages.cases.workspace.viewer.rotate })
  fireEvent.keyDown(dial, { key: "ArrowRight" }); fireEvent.keyUp(window, { key: "ArrowRight" }); await frame()
  const key = keys.imageDistanceDraft(image.caseId, image.id), before = structuredClone(queryClient.getQueryData(key))
  const canvas = surface.querySelector("canvas"), camera = runtime.matrix(view), requests = []
  let allowCheck = false
  globalThis.fetch = async (url, init) => {
    if (init?.method === "PATCH") {
      requests.push("PATCH"); entered.resolve(); await gate.promise
      await server.fetch(url, init); throw new TypeError("lost response after reset")
    }
    if (url.endsWith("/plan")) { requests.push("GET"); if (!allowCheck) throw new TypeError("offline") }
    return server.fetch(url, init)
  }
  const reload = view.getByRole("button", { name: messages.cases.workspace.viewer.reload })
  fireEvent.click(reload); await act(async () => { await entered.promise })
  assert.equal(reload.disabled, true); assert.equal(surface.querySelector("canvas") === canvas, true)
  await act(async () => { gate.resolve(); await new Promise(resolve => setTimeout(resolve, 0)) })
  const check = await view.findByRole("button", { name: messages.cases.workspace.viewer.history.check })
  assert.equal(surface.querySelector("canvas") === canvas, true); assert.equal(runtime.matrix(view), camera)
  assert.deepEqual(queryClient.getQueryData(key).geometry, before.geometry)
  act(() => { for (const observer of resizeObservers) observer.resize(0, 0) })
  allowCheck = true; fireEvent.click(check)
  await waitFor(() => assert.equal(queryClient.getQueryData(keys.imagePlanSave(image.caseId, image.id)).phase, "saved"))
  act(() => { for (const observer of resizeObservers) observer.resize(1000, 700) })
  await ready(view); await frame()
  assert.equal(view.getByRole("slider", { name: messages.cases.workspace.viewer.rotate }).getAttribute("aria-valuenow"), "0")
  assert.equal(surface.querySelector("canvas") === canvas, false)
  assert.equal(queryClient.getQueryData(key), null); assert.equal(server.persisted.document.calibration, null)
  assert.deepEqual(requests, ["PATCH", "GET", "GET"])
})
