import assert from "node:assert/strict"
import test from "node:test"

import { createViewerJpeg, viewerJpegFilename } from "../src/features/cases/lib/viewer-image-download.ts"

function fixture({ contextAvailable = true, error, blob = new Blob(["jpeg"], { type: "image/jpeg" }) } = {}) {
  const operations = [], context = {
    fillRect(...args) { operations.push(["background", this.fillStyle, ...args]) },
    drawImage(...args) { if (error) throw error; operations.push(["source", ...args]) },
  }
  const canvas = { width: 0, height: 0, getContext: () => contextAvailable ? context : null,
    toBlob(callback, type, quality) { operations.push(["encode", type, quality]); callback(blob) } }
  const source = { width: 1600, height: 900, ownerDocument: { createElement: () => canvas } }
  return { canvas, source, operations, blob }
}

test("JPG export snapshots the displayed canvas at its resolution over an opaque background", async () => {
  const env = fixture()
  assert.equal(await createViewerJpeg(env.source, "#ffffff"), env.blob)
  assert.deepEqual(env.operations, [["background", "#ffffff", 0, 0, 1600, 900], ["source", env.source, 0, 0], ["encode", "image/jpeg", 0.95]])
  assert.equal(env.source.width, 1600); assert.equal(env.source.height, 900)
  assert.equal(env.canvas.width, 0); assert.equal(env.canvas.height, 0)
})

test("JPG export reports unavailable canvas, pixel access and encoding failures", async () => {
  const empty = fixture(); empty.source.width = 0
  await assert.rejects(createViewerJpeg(empty.source, "#000000"), /VIEWER_IMAGE_UNAVAILABLE/)
  for (const options of [{ contextAvailable: false }, { blob: null }, { blob: new Blob([], { type: "image/png" }) }, { error: new Error("SecurityError") }]) {
    const env = fixture(options)
    await assert.rejects(createViewerJpeg(env.source, "#000000"))
    assert.equal(env.canvas.width, 0); assert.equal(env.canvas.height, 0)
  }
})

test("JPG filenames retain the image name and remove unsupported path characters", () => {
  assert.equal(viewerJpegFilename("Joelho esquerdo.dcm"), "Joelho esquerdo.jpg")
  assert.equal(viewerJpegFilename("a/b:c.png"), "a_b_c.jpg")
  assert.equal(viewerJpegFilename("   "), "radiografia.jpg")
  assert.equal(viewerJpegFilename("x".repeat(250)).length, 184)
})
