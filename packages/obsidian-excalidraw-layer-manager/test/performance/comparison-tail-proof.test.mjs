import assert from "node:assert/strict"
import { test } from "node:test"
import { assertKilledMutant } from "../../scripts/performance/comparison-prerequisite.js"

function failed(tails) {
  return {
    status: "failed",
    native: true,
    operation: "rename",
    index: 1,
    focus: { input: true, completion: true, blurObserved: false, visibility: "visible" },
    lostFocus: false,
    elapsed: 1501,
    effect: "indeterminate",
    counts: { beforeScene: 1000, actualScene: 1000, actualRows: 100 },
    error: "Error: settlement timeout",
    tails,
  }
}
test("inspection falsifier: no-op cannot be certified by missing/invalid actual or expected tail", () => {
  for (const tails of [
    { expected: "new" },
    { actual: "old" },
    { actual: null, expected: "new" },
    { actual: "", expected: "new" },
  ])
    assert.throws(() => assertKilledMutant("no-op", failed(tails)), /tail/)
})
test("inspection falsifier: stale-cache needs complete actual/runtime/expected labels", () => {
  for (const tails of [
    { runtime: "old" },
    { actual: "new", expected: "new" },
    { actual: "new", expected: "new", runtime: 2 },
  ])
    assert.throws(() => assertKilledMutant("stale-cache", failed(tails)), /tail/)
})
