import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { registerHooks } from "node:module"
import test, { after, afterEach } from "node:test"
import ts from "typescript"
import { JSDOM } from "jsdom"
import { imagePlanFixture } from "./fixtures/image-plan.mjs"

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost:3000" })
for (const name of ["window", "document", "navigator", "HTMLElement", "HTMLInputElement", "Element", "Node", "NodeFilter", "CustomEvent", "MutationObserver", "getComputedStyle"])
  Object.defineProperty(globalThis, name, { configurable: true, value: name === "getComputedStyle" ? dom.window[name].bind(dom.window) : dom.window[name] })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.requestAnimationFrame = callback => setTimeout(callback, 0)
globalThis.cancelAnimationFrame = clearTimeout
dom.window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })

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
  if (url.startsWith("file:") && url.endsWith(".module.css") && !url.includes("/node_modules/")) {
    const css = readFileSync(new URL(url), "utf8")
    const classNames = [...css.matchAll(/\.([A-Za-z_][\w-]*)/g)].map(match => match[1])
    const classes = Object.fromEntries(classNames.map(name => [name, name]))
    return {
      format: "module",
      shortCircuit: true,
      source: `const style = document.createElement("style"); style.textContent = ${JSON.stringify(css)}; document.head.append(style); export default ${JSON.stringify(classes)};`,
    }
  }
  if (url.startsWith("file:") && url.endsWith(".tsx") && !url.includes("/node_modules/")) return {
    format: "module", shortCircuit: true, source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText,
  }
  return nextLoad(url, context)
} })

const React = await import("react")
const { render, waitFor, cleanup, act, fireEvent } = await import("@testing-library/react")
const { NextIntlClientProvider } = await import("next-intl")
const { Toaster } = await import("../src/components/ui/sonner.tsx")
const { default: iconStyles } = await import("../src/components/ui/sonner.module.css")
const { toast } = await import("../src/lib/notifications.ts")
const { ViewerNotifications } = await import("../src/features/cases/components/viewer-notifications.tsx")
const { ViewerRecoveryMenu } = await import("../src/features/cases/components/viewer-recovery-menu.tsx")
const { useViewerNotification } = await import("../src/features/cases/hooks/use-viewer-notification.tsx")
const { QueryClient, onlineManager } = await import("@tanstack/react-query")
const { workspaceViewerState } = await import("../src/features/cases/lib/workspace-viewer-state.ts")
const { casesQueryKeys: keys } = await import("../src/features/cases/hooks/cases-query-keys.ts")
const { applyPlanCommand } = await import("../src/features/cases/schemas/image-plan-command.schema.ts")
const cases = JSON.parse(readFileSync(new URL("../src/i18n/messages/pt-BR/cases.json", import.meta.url), "utf8"))
const clients = [], originalFetch = globalThis.fetch
const h = React.createElement

function viewerSetup() {
  const f = imagePlanFixture(), identity = { caseId: f.caseId, imageId: f.identity.imageId }
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } }); clients.push(client)
  let plan = { imageId: identity.imageId, revision: 7, updatedAt: "2026-11-30T15:00:00Z",
    document: { schema_version: 1, calibration: null, objects: [], viewer_state: null } }
  const planKey = keys.imagePlan(identity.caseId, identity.imageId), calls = []
  client.setQueryData(planKey, plan)
  const visual = workspaceViewerState(client, identity, "test-matrix", { widthPx: 2000, heightPx: 1000 })
  visual.activate(true)
  const change = () => {
    client.setQueryData(keys.imageDisplaySettings(identity.caseId, identity.imageId), { brightness: 140, contrast: 100, inverted: false })
    visual.captureDisplay()
  }
  const server = async (_url, init) => {
    calls.push(init.method)
    if (init.method === "PATCH") {
      const command = JSON.parse(init.body)
      assert.equal(command.baseRevision, plan.revision)
      plan = { ...plan, revision: plan.revision + 1, document: applyPlanCommand(plan.document, command) }
    }
    return Response.json(plan)
  }
  globalThis.fetch = server
  return { client, identity, planKey, visual, change, server, calls, plan: () => plan,
    populate: () => { plan = { ...plan, document: { ...plan.document, calibration: f.line } }; client.setQueryData(planKey, plan) } }
}

function NoticeTree(props) {
  return h(NextIntlClientProvider, { locale: "pt-BR", messages: { common, cases } },
    h(React.StrictMode, null, h(Toaster), h(ViewerNotifications, props), h(ViewerRecoveryMenu, props)))
}

async function openRecovery(view) {
  const trigger = await view.findByRole("button", { name: cases.workspace.viewer.recoveryMenu })
  fireEvent.keyDown(trigger, { key: "ArrowDown" })
  return view.findByRole("menu", { name: cases.workspace.viewer.recoveryMenu })
}

function assertInformationalToasts() {
  for (const notice of document.querySelectorAll("[data-sonner-toast]")) {
    assert.equal(notice.querySelector("button, a, [role=button], [data-notification-actions]"), null)
  }
}

test("Portuguese viewer notification copy keeps accents and distinguishes every waiting reason", () => {
  assert.equal(cases.workspace.viewer.recoveryMenu, "Recupera\u00e7\u00e3o do quadro")
  assert.equal(cases.workspace.viewer.visualState.title, "Visualiza\u00e7\u00e3o da imagem")
  const reasons = Object.values(cases.workspace.viewer.visualState.waitingReasons)
  assert.equal(new Set(reasons).size, 5)
  assert.equal(reasons.some(text => text.includes("?") || text.includes("\ufffd")), false)
})
const common = JSON.parse(readFileSync(new URL("../src/i18n/messages/pt-BR/common.json", import.meta.url), "utf8"))
const iconCss = readFileSync(new URL("../src/components/ui/sonner.module.css", import.meta.url), "utf8")
const iconRules = new Map([...iconCss.matchAll(/\.([A-Za-z_][\w-]*)\s*\{([^}]*)\}/g)].map(([, name, declarations]) => [name, declarations]))
const iconClassesByKind = {
  success: iconStyles.iconSuccess,
  error: iconStyles.iconError,
  warning: iconStyles.iconWarning,
  info: iconStyles.iconInfo,
  loading: iconStyles.iconLoading,
}

afterEach(() => {
  cleanup(); act(() => toast.dismiss()); document.documentElement.classList.remove("dark")
  clients.splice(0).forEach(client => client.clear()); globalThis.fetch = originalFetch; onlineManager.setOnline(true)
  Object.defineProperty(document, "fullscreenElement", { configurable: true, value: null })
})
after(() => dom.window.close())

test("every notification status renders an icon, a title and a separate description in both themes", async () => {
  // Toasts use the same white surface in both themes, so keep the palette's
  // contrasting shades instead of the lighter feedback colors for dark surfaces.
  const palette = { success: "sage-700", error: "coral-700", warning: "amber-500", info: "steel-700" }
  for (const kind of ["success", "error", "warning", "info"]) {
    const declarations = iconRules.get(iconClassesByKind[kind])
    assert.match(declarations, new RegExp(`color:\\s*var\\(--color-${palette[kind]}\\)`))
  }
  assert.match(iconRules.get(iconClassesByKind.loading), /color:\s*var\(--color-pewter\)/)

  for (const dark of [false, true]) {
    document.documentElement.classList.toggle("dark", dark)
    const view = render(React.createElement(NextIntlClientProvider, { locale: "pt-BR", timeZone: "UTC", messages: { common } }, React.createElement(Toaster)))
    for (const kind of ["success", "error", "warning", "info", "loading"]) {
      const id = `${dark ? "dark" : "light"}-${kind}`
      act(() => toast[kind](`Title ${kind}`, { description: `Description ${kind}`, duration: Infinity, testId: id }))
      const notification = await view.findByTestId(id)
      const icon = notification.querySelector("[data-icon]")
      const graphic = icon?.querySelector("svg")
      const content = notification.querySelector("[data-content]")
      const title = notification.querySelector("[data-title]")
      const description = notification.querySelector("[data-description]")

      assert.ok(graphic, `${kind} has a status icon`)
      assert.ok(graphic.classList.contains(iconStyles.statusIcon), `${kind} uses the shared icon dimensions`)
      assert.ok(graphic.classList.contains(iconClassesByKind[kind]), `${kind} uses its semantic icon color rule`)
      assert.equal(icon.nextElementSibling, content, "the icon and content share the top row")
      assert.equal(getComputedStyle(notification).display, "flex", "Sonner lays the toast out as a row")
      assert.equal(getComputedStyle(notification).alignItems, "flex-start", "the icon follows the first line rather than the entire text block")
      assert.equal(getComputedStyle(icon).alignItems, "center")
      assert.equal(getComputedStyle(icon).marginTop, "0px", "alignment does not depend on an offset")
      assert.equal(getComputedStyle(icon).width, "14px")
      assert.equal(getComputedStyle(icon).height, getComputedStyle(title).lineHeight, "the icon box and title line have the same height")
      assert.equal(getComputedStyle(icon).height, "20px")
      assert.equal(getComputedStyle(graphic).width, "14px")
      assert.equal(getComputedStyle(graphic).height, "14px")
      if (kind !== "loading") {
        assert.ok(graphic.querySelector('circle[fill="currentColor"], path[fill="currentColor"]'), `${kind} has a solid colored body`)
        assert.ok(graphic.querySelector(`.${iconStyles.iconMark}`), `${kind} keeps its identifying mark distinct from the body`)
      }
      assert.equal(getComputedStyle(content).display, "flex")
      assert.equal(getComputedStyle(content).flexDirection, "column", "the description sits below the title")
      assert.equal(title.textContent, `Title ${kind}`)
      assert.equal(description.textContent, `Description ${kind}`)
      assert.equal(title.parentElement, content)
      assert.equal(description.parentElement, content)
      assert.equal(description.previousElementSibling, title)
    }
    await waitFor(() => assert.equal(view.container.querySelector("[data-sonner-toaster]").getAttribute("data-sonner-theme"), dark ? "dark" : "light"))
    act(() => toast.dismiss())
    view.unmount()
  }
})

test("history recovery retains failed actions and removes notifications when its owner changes", async () => {
  const copy = cases.workspace.viewer.history, listeners = new Set(), calls = []
  let state = { reason: "error", canCheck: false, canRetry: true, canDiscard: true }
  const controller = { subscribe: notify => { listeners.add(notify); return () => listeners.delete(notify) }, getSnapshot: () => state,
    recover: checking => { calls.push(checking); return false }, discard: () => {
      state = { ...state, canRetry: false, canDiscard: false }; listeners.forEach(notify => notify()); return true
    } }
  const view = render(h(NoticeTree, { history: controller }))
  await openRecovery(view)
  fireEvent.click(view.getByRole("menuitem", { name: copy.retry }))
  assert.deepEqual(calls, [false])
  assert.ok(view.getByText(copy.error), "a refused action cannot dismiss the only recovery controls")
  assertInformationalToasts()
  await openRecovery(view)
  fireEvent.click(view.getByRole("menuitem", { name: copy.discard }))
  await waitFor(() => assert.equal(view.queryByText(copy.error) === null, true))
  view.rerender(h(NoticeTree, {}))
  assert.equal(listeners.size, 0)
})

test("viewer notices expose no command callbacks and cleanup only dismisses their own toast", async () => {
  const options = [], dismissed = [], original = toast.error, originalDismiss = toast.dismiss
  toast.error = (title, option) => { options.push(option); return option.id }
  toast.dismiss = id => { dismissed.push(id) }
  function Probe({ owner, notice }) { useViewerNotification(owner, notice); return null }
  const first = {}, second = {}, notice = label => ({ kind: "error", title: "Error", description: label })
  try {
    const view = render(h(Probe, { owner: first, notice: notice("first") }))
    const ownId = options.at(-1).id
    view.rerender(h(Probe, { owner: second, notice: notice("second") }))
    assert.equal(options.at(-1).description, "second")
    assert.ok(options.every(option => !option.action && !option.cancel && !option.onDismiss && !option.onAutoClose))
    view.unmount()
    assert.ok(dismissed.length >= 2); assert.ok(dismissed.every(id => id === ownId))
  } finally { toast.error = original; toast.dismiss = originalDismiss }
})

test("all shared notification methods strip legacy actions, close buttons and lifecycle commands", async () => {
  const { toast: sonner } = await import("sonner"), originals = {}, captured = [], calls = []
  const methods = ["success", "error", "warning", "info", "loading"]
  try {
    for (const kind of methods) { originals[kind] = sonner[kind]; sonner[kind] = (title, options) => { captured.push(options); return "test" } }
    for (const kind of methods) toast[kind]("Information", { description: "Details", closeButton: true,
      action: { label: "Retry", onClick: () => calls.push("action") }, cancel: { label: "Discard", onClick: () => calls.push("cancel") },
      onDismiss: () => calls.push("dismiss"), onAutoClose: () => calls.push("close") })
    assert.equal(captured.length, methods.length)
    for (const options of captured) {
      assert.equal(options.action, undefined); assert.equal(options.cancel, undefined); assert.equal(options.closeButton, false)
      assert.equal(options.onDismiss, undefined); assert.equal(options.onAutoClose, undefined)
      assert.equal(options.description, "Details")
    }
    assert.deepEqual(calls, [])
  } finally { for (const kind of methods) if (originals[kind]) sonner[kind] = originals[kind] }
})
