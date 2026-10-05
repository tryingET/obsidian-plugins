import assert from "node:assert/strict"
import { test } from "node:test"
import {
  validateComparisonPacket,
  validateFailureFocus,
} from "../../scripts/performance/comparison-packet.js"
import { runNativeOperation } from "../../scripts/performance/native-page.js"

import { hash, packet } from "./comparison-fixture.mjs"

test("comparison focus declarations cannot contradict or omit telemetry", () => {
  validateComparisonPacket(packet())
  for (const change of [
    { focus: undefined },
    { lostFocus: undefined },
    { lostFocus: true },
    { focus: { ...packet().focus, completion: false } },
    { focus: { ...packet().focus, blurObserved: true } },
    { focus: { ...packet().focus, visibility: "hidden" } },
  ])
    assert.throws(() => validateComparisonPacket({ ...packet(), ...change }), /focus/i)
  const failed = {
    status: "failed",
    native: true,
    focus: { input: true, completion: false, blurObserved: true, visibility: "visible" },
    lostFocus: true,
  }
  validateFailureFocus(failed)
  assert.throws(() => validateFailureFocus({ ...failed, lostFocus: false }), /focus/i)
  assert.throws(() => validateFailureFocus({ status: "failed", native: true }), /focus/i)
})
test("no-op, dropped row, stale cache and bypass remain rejected", () => {
  for (const id of ["scene-exact", "rows-exact", "runtime-fresh"]) {
    const p = packet()
    p.checks.find((c) => c.id === id).actual = hash("c")
    assert.throws(() => validateComparisonPacket(p), /semantic/)
  }
  const p = packet()
  p.beforeHashes.scene = hash("a")
  assert.throws(() => validateComparisonPacket(p), /no-op/)
  assert.throws(() => validateComparisonPacket({ ...packet(), checks: [] }), /checks/)
})
test("actual settlement catch retains initial/completion focus and transient blur", async () => {
  const names = [
    "__AK5583",
    "document",
    "window",
    "requestAnimationFrame",
    "cancelAnimationFrame",
    "PerformanceObserver",
    "require",
  ]
  const descriptors = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name))
  let blur,
    focused = true,
    raw
  const scene = [
    { id: "e", x: 0, version: 1, versionNonce: 1, customData: { lmx: { label: "old" } } },
  ]
  Object.assign(globalThis, {
    document: { hasFocus: () => focused, visibilityState: "visible" },
    window: {
      addEventListener: (_, fn) => {
        blur = fn
      },
      removeEventListener() {},
    },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    PerformanceObserver: { supportedEntryTypes: [] },
    require: () => ({
      appendFileSync: (_, bytes) => {
        raw = JSON.parse(bytes)
      },
    }),
    __AK5583: {
      effect: "settled",
      api: { getSceneElements: () => scene, updateScene() {} },
      runtime: () => null,
      digest: () => hash("a"),
      equal() {},
      dto() {},
      sceneProjection: (v) => v,
      expectedRows: () => [],
      selected: () => [],
      selectedRows: () => [],
      rowProof: () => [],
      rowElements: () => [],
      expanded: [],
      ea: { elementsDict: {} },
      frame: async () => {},
      config: { output: "/synthetic-only", timerQuantumMs: 0.01 },
      samples: [],
      settleUntilStable: async () => {
        blur()
        focused = false
        throw Error("settlement timeout")
      },
    },
  })
  try {
    const result = await runNativeOperation("external-closed", 0)
    assert.equal(result.status, "failed")
    assert.equal(result.focus.input, true)
    assert.equal(result.focus.completion, false)
    assert.equal(result.focus.blurObserved, true)
    assert.equal(result.lostFocus, true)
    assert.deepEqual(raw, JSON.parse(JSON.stringify(result)))
    validateFailureFocus(result)
  } finally {
    names.forEach((name, i) => {
      if (descriptors[i]) Object.defineProperty(globalThis, name, descriptors[i])
      else delete globalThis[name]
    })
  }
})
