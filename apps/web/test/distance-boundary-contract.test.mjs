import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { registerHooks } from "node:module"
import test from "node:test"
import { QueryClient } from "@tanstack/react-query"
import { imagePlanFixture } from "./fixtures/image-plan.mjs"

registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "server-only") return { shortCircuit: true, url: "data:text/javascript," }
  if (specifier === "paper/dist/paper-core") return nextResolve(`${specifier}.js`, context)
  if (context.parentURL?.includes("/node_modules/")) return nextResolve(specifier, context)
  return nextResolve(specifier.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(specifier) ? `${specifier}.ts` : specifier, context)
} })

const { imagePointToNormalized, imagePointToPixels } = await import("../src/features/cases/lib/image-point-space.ts")
const { PaperMarkerScene } = await import("../src/features/cases/lib/paper-marker-scene.ts")
const { createViewerCamera, reduceViewerCamera } = await import("../src/features/cases/lib/viewer-camera.ts")
const { ViewerCameraPresentation } = await import("../src/features/cases/lib/viewer-camera-presentation.ts")
const { distanceCommandFromEditor } = await import("../src/features/cases/lib/distance-editor.ts")
const { requestPlanEditSave } = await import("../src/features/cases/lib/image-plan-saving.ts")
const { fetchImagePlan, saveImagePlanEdit } = await import("../src/features/cases/services/image-plan-api.ts")
const { getImagePlanForBff, saveImagePlanEditForBff } = await import("../src/lib/server/image-plan-bff.ts")
const { casesQueryKeys: keys } = await import("../src/features/cases/hooks/cases-query-keys.ts")

const evidence = JSON.parse(readFileSync(new URL("../../../docs/testing/distance-creation-boundary-evidence-2026-12-01.json", import.meta.url), "utf8"))
const snapshotBytes = readFileSync(new URL("../../../docs/openapi/clinical-api.openapi.json", import.meta.url))
const contract = JSON.parse(snapshotBytes)
const f = imagePlanFixture(), identity = { caseId: f.caseId, imageId: f.identity.imageId }
const id = "00000000-0000-4000-8000-000000000abc"
const dimensions = { widthPx: 2048, heightPx: 1024 }
const source = { start: { x: -128.25, y: -64.5 }, end: { x: 2304.75, y: 1152.25 } }
const normalized = Object.fromEntries(Object.entries(source).map(([key, point]) => [key, imagePointToNormalized(point, dimensions)]))
const create = { kind: "distance-create", baseRevision: 0, id, label: "Boundary evidence", ...normalized }
const forbidden = () => assert.fail("An incompatible boundary must not call upstream or transport")
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) <= 1e-10 * Math.max(1, Math.abs(expected)))

test("the public contract capture pins the existing LINE point restriction without widening shared PlanPoint", () => {
  assert.equal(createHash("sha256").update(snapshotBytes).digest("hex"), evidence.openApiSha256)
  assert.equal(snapshotBytes.length, evidence.openApiByteLength)
  assert.equal(contract.info.version, evidence.apiVersion)
  assert.equal(contract.info["x-git-commit"], evidence.advertisedBackendRevision)
  assert.deepEqual(contract.components.schemas.PlanPoint, evidence.pointSchema)
  for (const axis of ["x", "y"]) {
    assert.equal(evidence.pointSchema.properties[axis].minimum, 0)
    assert.equal(evidence.pointSchema.properties[axis].maximum, 1)
  }
  for (const endpoint of ["start", "end"]) {
    assert.deepEqual(contract.components.schemas.PlanLine.properties[endpoint], evidence.linePointReferences[endpoint])
    assert.equal(evidence.linePointReferences[endpoint].$ref, "#/components/schemas/PlanPoint")
  }
})

test("original-pixel conversion preserves external geometry exactly rather than clipping it to the image", () => {
  assert.ok(normalized.start.x < 0 && normalized.start.y < 0)
  assert.ok(normalized.end.x > 1 && normalized.end.y > 1)
  for (const endpoint of ["start", "end"]) assert.deepEqual(imagePointToPixels(normalized[endpoint], dimensions), source[endpoint])
})

test("actual view bounds can require external points even after fit, as well as after zoom out or pan", () => {
  const viewport = { width: 600, height: 400 }
  const cases = [
    { image: { widthPx: 2048, heightPx: 256 }, change: { type: "fit" } },
    { image: dimensions, change: { type: "zoom", referenceZoom: 0.2 } },
    { image: dimensions, change: { type: "pan", delta: { x: 0, y: 800 } } },
  ]
  for (const { image, change } of cases) {
    const scene = new PaperMarkerScene(viewport)
    const presentation = new ViewerCameraPresentation(() => 1, () => {})
    try {
      scene.bindCamera(presentation)
      presentation.set(reduceViewerCamera(createViewerCamera(image, viewport), change)); presentation.settle()
      const { bounds } = scene.scope.view
      // Reference formula only as a contract counterexample; no production placement is installed here.
      const halfLength = Math.min(bounds.width, bounds.height) / 6
      const candidate = {
        start: imagePointToNormalized({ x: bounds.center.x, y: bounds.center.y - halfLength }, image),
        end: imagePointToNormalized({ x: bounds.center.x, y: bounds.center.y + halfLength }, image),
      }
      assert.ok(candidate.start.y < 0 || candidate.end.y > 1, JSON.stringify({ change, candidate }))
      assert.equal(distanceCommandFromEditor({ kind: "distance-create", baseRevision: 0, id, label: null, geometry: candidate }), null)
    } finally { scene.remove(); presentation.dispose() }
  }
})

test("the existing Paper scene retains external endpoints through the shared camera and precision handles", () => {
  const viewport = { width: 600, height: 400 }
  const scene = new PaperMarkerScene(viewport)
  const presentation = new ViewerCameraPresentation(() => 1, () => {})
  try {
    scene.bindCamera(presentation)
    for (const mirrored of [false, true]) for (const rotation of [0, 37, 90]) {
      let camera = createViewerCamera(dimensions, viewport, { mirrored })
      camera = reduceViewerCamera(camera, { type: "rotate", degrees: rotation })
      camera = reduceViewerCamera(camera, { type: "pan", delta: { x: 73, y: -31 } })
      scene.update({ view: { ...dimensions, ...viewport, scale: camera.scale, pan: { x: 0, y: 0 }, mirrored },
        marker: { kind: "line", ...source }, editable: true, activePart: null,
        color: "#00d9ff", circleColor: "#d6c66b", circleStrokeWidth: 1.25 })
      presentation.set(camera); presentation.settle()
      scene.togglePrecision("start")
      const line = scene.scope.project.getItem({ name: "reference-line" })
      for (const [endpoint, segment] of [["start", line.firstSegment], ["end", line.lastSegment]]) {
        assert.equal(segment.point.x, source[endpoint].x)
        assert.equal(segment.point.y, source[endpoint].y)
        const roundTrip = scene.scope.view.viewToProject(scene.scope.view.projectToView(segment.point))
        near(roundTrip.x, source[endpoint].x); near(roundTrip.y, source[endpoint].y)
      }
    }
  } finally { scene.remove(); presentation.dispose() }
})

test("external create/update candidates are refused before browser HTTP, writer state changes or BFF reads", async () => {
  const client = new QueryClient()
  const planKey = keys.imagePlan(identity.caseId, identity.imageId)
  const draftKey = keys.imageDistanceDraft(identity.caseId, identity.imageId)
  const receiptKey = keys.imagePlanSave(identity.caseId, identity.imageId)
  const saved = f.publicPlan(f.initial)
  const existingDraft = { kind: "distance-update", baseRevision: 0, id, geometry: { start: { x: 0, y: 0 }, end: { x: 1, y: 1 } } }
  try {
    client.setQueryData(planKey, saved); client.setQueryData(draftKey, existingDraft)
    for (const kind of ["distance-create", "distance-update"]) {
      for (const endpoint of ["start", "end"]) for (const axis of ["x", "y"]) {
        for (const value of [-Number.EPSILON, 1 + Number.EPSILON, -0.25, 1.25]) {
          const geometry = { start: { x: 0.25, y: 0.25 }, end: { x: 0.75, y: 0.75 } }
          geometry[endpoint][axis] = value
          const input = { kind, baseRevision: 0, id, ...geometry, ...(kind === "distance-create" ? { label: null } : {}) }
          const before = structuredClone(input)
          assert.equal(distanceCommandFromEditor({ kind, baseRevision: 0, id, label: null, geometry }), null)
          await assert.rejects(saveImagePlanEdit(identity.caseId, identity.imageId, input, { fetchImpl: forbidden }),
            error => error.code === "VALIDATION_ERROR" && !error.uncertain)
          assert.deepEqual(await requestPlanEditSave(client, identity, input, { fetchImpl: forbidden }), { phase: "error", code: "VALIDATION_ERROR" })
          const rejected = await saveImagePlanEditForBff(identity.caseId, identity.imageId, input, forbidden, forbidden, forbidden)
          assert.equal(rejected.status, 400); assert.equal(rejected.body.error.code, "VALIDATION_ERROR")
          assert.deepEqual(input, before)
          assert.equal(client.getQueryData(planKey), saved)
          assert.equal(client.getQueryData(draftKey), existingDraft)
          assert.equal(client.getQueryData(receiptKey), undefined)
        }
      }
    }
  } finally { client.clear() }
})

test("a backend-only relaxation would still make external LINE plans unreadable by the current BFF and browser", async () => {
  const upstream = structuredClone(f.initial)
  upstream.document.objects.push({ id, type: "LINE", ...normalized })
  const before = structuredClone(upstream)
  const result = await getImagePlanForBff(identity.caseId, identity.imageId,
    async () => ({ status: 200, data: f.readyImage }), async () => ({ status: 200, data: upstream }))
  assert.equal(result.status, 502); assert.equal(result.body.error.code, "INVALID_RESPONSE")
  const publicResponse = f.publicPlan(upstream)
  await assert.rejects(fetchImagePlan(identity.caseId, identity.imageId, { fetchImpl: async () => Response.json(publicResponse) }),
    error => error.code === "INVALID_RESPONSE" && !error.uncertain)
  assert.deepEqual(upstream, before)
})

test("inclusive edges and source subpixels remain admitted without recentering or shortening", () => {
  for (const geometry of [
    { start: { x: 0, y: 0 }, end: { x: 1, y: 1 } },
    { start: { x: 0.123456789123, y: Number.EPSILON }, end: { x: 1 - Number.EPSILON, y: 0.987654321987 } },
  ]) {
    assert.deepEqual(distanceCommandFromEditor({ kind: "distance-create", baseRevision: 0, id, label: create.label, geometry }),
      { ...create, ...geometry })
  }
})
