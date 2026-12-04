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

registerHooks({ resolve(specifier, context, nextResolve) {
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
  if (url.endsWith(".module.css")) return { format: "module", shortCircuit: true, source: "export default new Proxy({}, { get: (_, name) => name })" }
  if (url.startsWith("file:") && url.endsWith(".tsx") && !url.includes("/node_modules/")) return {
    format: "module", shortCircuit: true, source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText,
  }
  return nextLoad(url, context)
} })

const React = await import("react")
const { render, fireEvent, cleanup, waitFor } = await import("@testing-library/react")
const { NextIntlClientProvider } = await import("next-intl")
const { CaseImageDistanceToolbar } = await import("../src/features/cases/components/case-image-distance-toolbar.tsx")
const { CaseImageDistanceValues } = await import("../src/features/cases/components/case-image-distance-values.tsx")
const { CaseImageDistanceCrossingToolbar } = await import("../src/features/cases/components/case-image-distance-crossing-toolbar.tsx")
const { CaseImageToolsPanel } = await import("../src/features/cases/components/case-image-tools-panel.tsx")
const h = React.createElement
const cases = JSON.parse(readFileSync(new URL("../src/i18n/messages/pt-BR/cases.json", import.meta.url), "utf8"))
const copy = cases.workspace.distance, menu = cases.workspace.measurementMenu
const firstId = "00000000-0000-4000-8000-000000000001", secondId = "00000000-0000-4000-8000-000000000002"
const distances = [firstId, secondId].map(id => ({ line: { id, type: "LINE", label: null, visible: true, locked: false,
  start: { x: 0.2, y: 0.2 }, end: { x: 0.8, y: 0.8 } }, result: { status: "available", lengthMm: 30.5 } }))
const intersection = { firstId, secondId, quadrant: 1, degrees: 85,
  sectors: [85, 95, 85, 95].map(degrees => ({ start: 0, sweep: degrees * Math.PI / 180 })) }
const wrapper = ({ children }) => h(NextIntlClientProvider, { locale: "pt-BR", messages: { cases } }, children)

function Harness({ canChange = true, pairExists = true, selectedId = firstId, locked = false, calls = [], initialMeasure = "length" }) {
  const [quadrant, setQuadrant] = React.useState(1)
  const [measure, setMeasure] = React.useState(initialMeasure)
  const [crossing, setCrossing] = React.useState(null)
  const canvas = React.useRef(null)
  React.useEffect(() => { setCrossing(null) }, [pairExists, selectedId])
  const back = () => { setCrossing(null); canvas.current?.focus() }
  const entries = distances.map(item => ({ ...item, line: { ...item.line, locked } }))
  return h(React.Fragment, null,
    h("button", { id: "canvas-crossing", ref: canvas, onClick: () => setCrossing(pairExists ? true : null) }, "Canvas crossing"),
    crossing && pairExists ? h(CaseImageDistanceCrossingToolbar, {
      intersection: { ...intersection, quadrant }, first: 1, second: 2, disabled: !canChange || locked,
      onBack: back, onChange: value => { calls.push([firstId, secondId, value]); setQuadrant(value) },
    }) : h(CaseImageDistanceToolbar, { name: "Distance A", hasGeometry: true, editable: canChange, editing: true,
    dirty: false, target: "start", onPlace: () => calls.push("place"), onTargetChange: () => calls.push("target"), onNudge() {},
    measure, canChangeMeasure: canChange, onMeasureChange(value) { calls.push(["measure", value]); setMeasure(value) }, creating: false, canStartNew: true,
    onNew: () => calls.push("new"), selection: { id: selectedId, locked, valueVisible: true, canEdit: true, canDelete: true,
      onEdit: () => calls.push("edit"), onToggleValue: () => calls.push("visibility"), onDelete: () => calls.push("delete") } },
    h(CaseImageDistanceValues, { distances: entries, selectedId,
      showLineNames: true, measures: { [selectedId]: measure } })))
}

afterEach(cleanup)
after(() => dom.window.close())

function openQuadrants(view) {
  const trigger = view.getByRole("button", { name: "Canvas crossing" })
  fireEvent.click(trigger)
  return trigger.id
}

test("quadrants occupy the complete measurement panel and hide unrelated actions", () => {
  const calls = [], view = render(h(Harness, { calls }), { wrapper })
  assert.ok(view.getByRole("button", { name: copy.new }))
  openQuadrants(view)
  assert.ok(view.getByRole("heading", { name: copy.quadrants.title }))
  assert.ok(view.getByRole("group", { name: /linhas 1 e 2/ }))
  assert.equal(view.queryByRole("button", { name: copy.new }) === null, true)
  assert.equal(view.queryByRole("button", { name: copy.deleteAction }) === null, true)
  assert.equal(view.queryByRole("button", { name: copy.targets.start }) === null, true)
  assert.equal(view.queryByRole("group", { name: menu.display }) === null, true)
  assert.equal(view.queryByRole("list", { name: copy.list }) === null, true)
  const options = view.getAllByRole("button", { name: /^Quadrante [1-4]:/ })
  assert.deepEqual(options.map(button => button.textContent), ["1", "2", "3", "4"])
  assert.ok(view.getByText(cases.workspace.angle.title, { exact: true }))
  assert.equal(document.activeElement, view.getByRole("button", { name: copy.quadrants.back }))
  assert.deepEqual(calls, [], "opening a view is not a measurement edit")
})

test("quadrant selection stays open for comparison and back restores the focused trigger and selected measurement", () => {
  const calls = [], view = render(h(Harness, { calls }), { wrapper })
  const triggerId = openQuadrants(view)
  fireEvent.click(view.getByRole("button", { name: /^Quadrante 4:/ }))
  assert.deepEqual(calls, [[firstId, secondId, 4]])
  assert.equal(view.getByRole("button", { name: /^Quadrante 4:/ }).getAttribute("aria-pressed"), "true")
  assert.equal(view.getByRole("button", { name: /^Quadrante 1:/ }).getAttribute("aria-pressed"), "false")
  assert.ok(view.getByRole("heading", { name: copy.quadrants.title }))
  fireEvent.click(view.getByRole("button", { name: copy.quadrants.back }))
  assert.equal(document.activeElement.id, triggerId)
  assert.equal(view.queryByRole("button", { name: copy.expandLengths }), null)
  assert.equal(view.container.querySelectorAll("[data-distance-row]").length, 1)
  assert.equal(view.container.querySelector("[data-distance-row]").getAttribute("data-distance-row"), firstId)
  assert.deepEqual(calls, [[firstId, secondId, 4]], "back cannot replay a selection or discard the adjustment")
})

test("Escape returns within the panel without propagating a viewer cancellation", () => {
  const calls = [], view = render(h(Harness, { calls }), { wrapper })
  const triggerId = openQuadrants(view)
  const escape = new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })
  fireEvent(view.getByRole("button", { name: /^Quadrante 2:/ }), escape)
  assert.equal(escape.defaultPrevented, true)
  assert.equal(document.activeElement.id, triggerId)
  assert.ok(view.getByRole("heading", { name: menu.measurement }))
  assert.deepEqual(calls, [])
})

test("pending saves keep the quadrant view with disabled options and restore it after acknowledgement", () => {
  const calls = [], view = render(h(Harness, { calls }), { wrapper })
  openQuadrants(view)
  fireEvent.click(view.getByRole("button", { name: /^Quadrante 2:/ }))
  view.rerender(h(Harness, { calls, canChange: false }))
  assert.ok(view.getByRole("heading", { name: copy.quadrants.title }))
  assert.equal(view.getAllByRole("button", { name: /^Quadrante [1-4]:/ }).every(button => button.disabled), true)
  fireEvent.click(view.getByRole("button", { name: /^Quadrante 3:/ }))
  assert.equal(calls.length, 1)
  view.rerender(h(Harness, { calls }))
  assert.equal(view.getByRole("button", { name: /^Quadrante 2:/ }).getAttribute("aria-pressed"), "true")
  assert.equal(view.getByRole("button", { name: copy.quadrants.back }).disabled, false)
})

test("a vanished crossing or replacement selection exits its view without invoking the old pair", async () => {
  const calls = [], view = render(h(Harness, { calls }), { wrapper })
  openQuadrants(view)
  view.rerender(h(Harness, { calls, pairExists: false }))
  await waitFor(() => assert.ok(view.getByRole("heading", { name: menu.measurement })))
  view.rerender(h(Harness, { calls }))
  openQuadrants(view)
  view.rerender(h(Harness, { calls, selectedId: "replacement-line" }))
  await waitFor(() => assert.ok(view.getByRole("heading", { name: menu.measurement })))
  assert.deepEqual(calls, [])
})

test("locked crossings open their contextual angle with editing disabled", () => {
  const calls = [], view = render(h(Harness, { calls, locked: true }), { wrapper })
  openQuadrants(view)
  assert.ok(view.getByRole("heading", { name: copy.quadrants.title }))
  assert.equal(view.getAllByRole("button", { name: /^Quadrante [1-4]:/ }).every(button => button.disabled), true)
  fireEvent.click(view.getByRole("button", { name: /^Quadrante 2:/ }))
  assert.deepEqual(calls, [])
})

test("measurement modes share their panel, selection, crossings and new action", () => {
  const calls = [], view = render(h(Harness, { calls }), { wrapper })
  const card = view.container.querySelector("[data-distance-controls]")
  const modes = view.getByRole("group", { name: copy.measureMode })
  assert.ok(modes.compareDocumentPosition(view.getByRole("list", { name: copy.list })) & Node.DOCUMENT_POSITION_FOLLOWING)
  for (const measure of ["radius", "diameter", "length"]) {
    fireEvent.click(view.getByRole("button", { name: copy.measureModes[measure], exact: true }))
    assert.equal(view.getByRole("button", { name: copy.measureModes[measure], exact: true }).getAttribute("aria-pressed"), "true")
    assert.ok(view.getByRole("heading", { name: menu.measurement }))
    assert.ok(view.getByRole("button", { name: copy.new }))
    assert.equal(view.queryByTitle(copy.quadrants.choose), null)
    assert.equal(view.queryByText("Cruzamentos"), null)
    assert.equal(view.container.querySelector("[data-distance-controls]"), card)
    assert.equal(view.container.querySelector(`[data-distance-row="${firstId}"]`).tagName, "OUTPUT")
  }
  assert.deepEqual(calls, [["measure", "radius"], ["measure", "diameter"], ["measure", "length"]])
})

test("a circular mode keeps quadrant navigation and restores its mode after going back", () => {
  const calls = [], view = render(h(Harness, { calls, initialMeasure: "diameter" }), { wrapper })
  openQuadrants(view)
  assert.equal(view.queryByRole("group", { name: copy.measureMode }), null)
  fireEvent.click(view.getByRole("button", { name: /^Quadrante 2:/ }))
  fireEvent.click(view.getByRole("button", { name: copy.quadrants.back }))
  assert.equal(view.getByRole("button", { name: copy.measureModes.diameter, exact: true }).getAttribute("aria-pressed"), "true")
  assert.ok(view.getByRole("button", { name: copy.new }))
  assert.deepEqual(calls, [[firstId, secondId, 2]])
})

test("unavailable measurement modes cannot dispatch a presentation change", () => {
  const calls = [], view = render(h(Harness, { calls, canChange: false }), { wrapper })
  for (const measure of ["length", "radius", "diameter"]) {
    const button = view.getByRole("button", { name: copy.measureModes[measure], exact: true })
    assert.equal(button.disabled, true)
    fireEvent.click(button)
  }
  assert.deepEqual(calls, [])
})

test("the measurement value follows the canvas selection without a line picker or fallback selection", () => {
  const view = render(h(Harness), { wrapper })
  assert.equal(view.queryByRole("button", { name: copy.expandLengths }), null)
  assert.equal(view.container.querySelectorAll("[data-distance-row]").length, 1)
  assert.ok(view.container.querySelector(`[data-distance-row="${firstId}"]`))
  view.rerender(h(Harness, { selectedId: secondId }))
  assert.equal(view.container.querySelector(`[data-distance-row="${firstId}"]`), null)
  assert.ok(view.container.querySelector(`[data-distance-row="${secondId}"]`))
  view.rerender(h(Harness, { selectedId: null }))
  assert.equal(view.container.querySelectorAll("[data-distance-row]").length, 0)
})

test("the catalog separates Measurement and Angle while retaining access to saved circles", () => {
  const calls = [], props = { openDisabled: false, onOpen: () => calls.push("measurement"), readError: false,
    canRetryRead: false, onRetryRead() {}, loading: false, distanceActive: true,
    angleEntry: { disabled: false, onOpen: () => calls.push("angle") } }
  const view = render(h(CaseImageToolsPanel, props), { wrapper })
  assert.equal(view.getByRole("button", { name: menu.measurement, exact: true }).getAttribute("aria-pressed"), "true")
  assert.equal(view.queryByRole("button", { name: cases.workspace.tools.catalog.circle, exact: true }), null)
  assert.equal(view.queryByRole("button", { name: cases.workspace.tools.savedCircles }), null)
  fireEvent.click(view.getByRole("button", { name: menu.measurement, exact: true }))
  fireEvent.click(view.getByRole("button", { name: cases.workspace.tools.catalog.angle, exact: true }))
  view.rerender(h(CaseImageToolsPanel, { ...props, distanceActive: false,
    savedCircleEntry: { active: true, disabled: false, onOpen: () => calls.push("saved-circle") } }))
  const saved = view.getByRole("button", { name: cases.workspace.tools.savedCircles })
  assert.equal(saved.getAttribute("aria-pressed"), "true")
  fireEvent.click(saved)
  assert.deepEqual(calls, ["measurement", "angle", "saved-circle"])
})
