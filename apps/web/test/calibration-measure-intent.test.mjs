import assert from "node:assert/strict"
import test from "node:test"

import { CalibrationMeasureIntent } from "../src/features/cases/lib/calibration-measure-intent.ts"

test("a request exists before calibration and duplicate requests share one token for that entry", () => {
  const intent = new CalibrationMeasureIntent()
  assert.equal(intent.awaitingScale(1), null)
  const token = intent.request(1)
  assert.equal(intent.awaitingScale(1), token)
  assert.equal(intent.request(1), token)
  assert.equal(intent.awaitingScale(2), null)
  assert.equal(Object.isFrozen(token), true)
})

test("only the exact pending request can confirm a valid revision and be consumed once", () => {
  const intent = new CalibrationMeasureIntent(), token = intent.request(3)
  assert.equal(intent.consume(token, 8), false, "calibration has not been confirmed")
  assert.equal(intent.confirm({ entry: 3 }, 8), false, "entry alone cannot impersonate a request")
  for (const revision of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) assert.equal(intent.confirm(token, revision), false)
  assert.equal(intent.confirm(token, 8), true)
  assert.equal(intent.awaitingScale(3), null)
  assert.equal(intent.confirm(token, 9), false, "a later ACK cannot rewrite the placement revision")
  assert.equal(intent.isConfirmed(token, 9), false)
  assert.equal(intent.consume(token, 9), false)
  assert.equal(intent.isConfirmed(token, 8), true)
  assert.equal(intent.consume(token, 8), true)
  assert.equal(intent.consume(token, 8), false)
  assert.equal(intent.confirm(token, 8), false)
})

test("cancellation before or after confirmation invalidates late ACKs and pending placement", () => {
  for (const confirmed of [false, true]) {
    const intent = new CalibrationMeasureIntent(), token = intent.request(1)
    if (confirmed) assert.equal(intent.confirm(token, 2), true)
    intent.cancel()
    assert.equal(intent.awaitingScale(1), null)
    assert.equal(intent.confirm(token, 2), false)
    assert.equal(intent.consume(token, 2), false)
    const next = intent.request(2)
    assert.notEqual(next, token)
    assert.equal(intent.confirm(token, 3), false)
    assert.equal(intent.awaitingScale(2), next)
  }
})

test("an explicit new entry supersedes the previous request without allowing it to consume the new one", () => {
  const intent = new CalibrationMeasureIntent()
  const previous = intent.request(1), next = intent.request(2)
  assert.notEqual(previous, next)
  assert.equal(intent.confirm(previous, 3), false)
  assert.equal(intent.confirm(next, 3), true)
  assert.equal(intent.consume(previous, 3), false)
  assert.equal(intent.consume(next, 3), true)
})

test("a different workspace lifetime or context cannot restore the old request from a saved calibration", () => {
  const first = new CalibrationMeasureIntent(), token = first.request(1)
  const replacement = new CalibrationMeasureIntent()
  assert.equal(replacement.awaitingScale(1), null)
  assert.equal(replacement.confirm(token, 4), false)
  assert.equal(replacement.consume(token, 4), false)
  first.cancel()
  assert.equal(first.confirm(token, 4), false)
})

test("a pending scale/fit request holds visual writes until it is consumed or cancelled exactly once", () => {
  const events = []
  const intent = new CalibrationMeasureIntent(() => { events.push("hold"); return () => events.push("release") })
  const first = intent.request(1)
  assert.equal(intent.request(1), first)
  assert.equal(intent.confirm(first, 2), true)
  assert.equal(intent.consume(first, 3), false)
  assert.deepEqual(events, ["hold"])
  assert.equal(intent.consume(first, 2), true)
  intent.cancel()
  assert.deepEqual(events, ["hold", "release"])
  const second = intent.request(2), third = intent.request(3)
  assert.equal(intent.confirm(second, 4), false)
  assert.notEqual(second, third)
  intent.cancel(); intent.cancel()
  assert.deepEqual(events, ["hold", "release", "hold", "release", "hold", "release"])
})
