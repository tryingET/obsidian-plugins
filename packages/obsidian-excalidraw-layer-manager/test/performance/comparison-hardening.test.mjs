import assert from "node:assert/strict"
import { test } from "node:test"
import {
  assertKilledMutant,
  PREREQUISITE_KINDS,
} from "../../scripts/performance/comparison-prerequisite.js"
import * as proof from "../../scripts/performance/comparison-proof.js"
import { packet } from "./comparison-fixture.mjs"

for (const kind of ["no-op", "dropped-row", "stale-cache", "check-bypass"]) {
  test(`consistent native diagnostic ${kind} is killed, but missing/contradictory/unstable focus is invalid proof`, () => {
    const sample =
      kind === "check-bypass"
        ? { ...packet("rename", 1), checks: [] }
        : {
            status: "failed",
            native: true,
            operation: kind === "stale-cache" ? "external" : "rename",
            index: 1,
            focus: { input: true, completion: true, blurObserved: false, visibility: "visible" },
            lostFocus: false,
            elapsed: 1501,
            effect: "indeterminate",
            counts: { beforeScene: 1000, actualScene: 1000, actualRows: 100 },
            error: kind === "dropped-row" ? "Error: rows-exact" : "Error: settlement timeout",
            tails:
              kind === "no-op"
                ? { actual: "old", expected: "new" }
                : { actual: "new", expected: "new", runtime: "old" },
          }
    assertKilledMutant(kind, sample)
    assert.throws(() => assertKilledMutant(kind, { ...sample, focus: undefined }), /focus/)
    assert.throws(() => assertKilledMutant(kind, { ...sample, lostFocus: true }), /focus/)
    assert.throws(
      () => assertKilledMutant(kind, { ...sample, focus: { ...sample.focus, completion: false } }),
      /focus/,
    )
    assert.throws(() => assertKilledMutant(kind, { ...sample, native: false }))
  })
}

for (const kind of ["no-op", "dropped-row", "stale-cache", "check-bypass"]) {
  test(`inspection falsifier: ${kind} cannot be certified by non-native/bogus/missing-focus packets`, () => {
    const defect =
      kind === "check-bypass"
        ? { status: "passed", checks: [] }
        : {
            status: "bogus",
            error: kind === "dropped-row" ? "rows-exact" : "settlement timeout",
            tails:
              kind === "no-op"
                ? { actual: "old", expected: "new" }
                : { actual: "new", expected: "new", runtime: "old" },
          }
    assert.throws(() => assertKilledMutant(kind, { ...packet(), ...defect, native: false }))
    assert.throws(() => assertKilledMutant(kind, { ...packet(), ...defect, focus: undefined }))
  })
}
test("inspection falsifier: prerequisite IDs bind exact subject/kind tuples", () => {
  const entries = ["control", "candidate"].flatMap((subject) =>
    PREREQUISITE_KINDS.map((kind) => ({ id: `${subject}-${kind}`, subject, kind })),
  )
  proof.validatePrerequisiteEntries(entries)
  assert.throws(() =>
    proof.validatePrerequisiteEntries(
      entries.map((e) => ({ ...e, subject: "control", kind: "pilot" })),
    ),
  )
})
