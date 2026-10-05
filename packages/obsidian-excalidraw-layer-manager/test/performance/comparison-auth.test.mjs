import assert from "node:assert/strict"
import { copyFile, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { test } from "node:test"
import {
  comparisonPlan,
  createComparison,
  reserveComparison,
  validateComparisonEnvelopes,
  verifyComparison,
} from "../../scripts/performance/comparison-manifest.js"
import { summarizeComparison } from "../../scripts/performance/comparison-summary.js"
import { envelopes, fixture, hash } from "./comparison-fixture.mjs"

test("fresh separate subject locks bind source/build plus identical evaluator/protocol", async () => {
  const f = await fixture(),
    m = f.manifest
  assert.equal(m.schema, "ak6425-native-comparison-v1")
  assert.notEqual(m.subjects.control.sha256, m.subjects.candidate.sha256)
  assert.notEqual(m.subjects.control.sourceHash, m.subjects.candidate.sourceHash)
  assert.notEqual(m.subjects.control.scriptHash, m.subjects.candidate.scriptHash)
  assert.equal(m.protocol.cycles - m.protocol.warmups, 10)
  assert.equal(m.workloads.length, 9)
  assert.equal(comparisonPlan(m).length, 117)
  await assert.rejects(
    createComparison(f.output, { ...f.roots, executable: m.binary, task: 5622 }),
    /exist/,
  )
  const before = await readFile(f.output)
  await reserveComparison(f.output, f.receipt.sha256)
  assert.deepEqual(await readFile(f.output), before)
  await assert.rejects(reserveComparison(f.output, f.receipt.sha256), /consum|exist/)
  const copied = join(f.root, "copied.json")
  await copyFile(f.output, copied)
  await assert.rejects(verifyComparison(copied, f.receipt.sha256), /path/)
})
test("forged hashes, changed evaluator, subject source drift, consumed locks and protocol widening reject", async () => {
  const f = await fixture()
  await assert.rejects(verifyComparison(f.output, hash("f")), /hash/)
  await writeFile(join(f.roots.candidate, "src/main.ts"), "globalThis.value=3")
  await assert.rejects(verifyComparison(f.output, f.receipt.sha256), /source|subject/)
  const g = await fixture()
  await writeFile(`${g.manifest.subjects.control.path}.comparison-use.json`, "{}")
  await assert.rejects(reserveComparison(g.output, g.receipt.sha256), /consum|exist/)
  const h = await fixture()
  const altered = structuredClone(h.manifest)
  altered.shared.identities.evaluator["native-page.js"] = hash("f")
  const bytes = JSON.stringify(altered)
  await writeFile(h.output, bytes)
  const { bytesHash } = await import("../../scripts/performance/native-freeze.js")
  await assert.rejects(verifyComparison(h.output, bytesHash(bytes)), /evaluator|shared|tree/)
  altered.shared = h.manifest.shared
  altered.protocol.cycles = 10
  const widened = JSON.stringify(altered)
  await writeFile(h.output, widened)
  await assert.rejects(verifyComparison(h.output, bytesHash(widened)), /protocol/)
})
test("exact bounded cells and separate subject provenance reject forgery/cross-subject/missing packets", async () => {
  const { manifest: m } = await fixture(),
    rows = envelopes(m, "candidate", "candidate")
  validateComparisonEnvelopes(m, "candidate", "candidate", rows)
  assert.throws(
    () => validateComparisonEnvelopes(m, "control", "baseline", rows),
    /subject|role|provenance/,
  )
  assert.throws(
    () => validateComparisonEnvelopes(m, "candidate", "candidate", rows.slice(1)),
    /missing|incomplete/,
  )
  for (const change of [
    { sourceHash: hash("f") },
    { scriptHash: hash("f") },
    { lockHash: m.subjects.control.sha256 },
  ]) {
    assert.throws(
      () =>
        validateComparisonEnvelopes(m, "candidate", "candidate", [
          { ...rows[0], ...change },
          ...rows.slice(1),
        ]),
      /provenance/,
    )
  }
  const extra = structuredClone(rows)
  extra[0].cell.size = 50000
  assert.throws(
    () => validateComparisonEnvelopes(m, "candidate", "candidate", extra),
    /cell|bounded/,
  )
  const repeated = structuredClone(rows)
  repeated[1] = repeated[0]
  assert.throws(
    () => validateComparisonEnvelopes(m, "candidate", "candidate", repeated),
    /duplicate|sequence/,
  )
})
test("bounded comparison preserves budgets, host independence, holdout incompleteness and no overall win", async () => {
  const { manifest: m } = await fixture()
  const b = envelopes(m, "control", "baseline"),
    calibration = envelopes(m, "control", "calibration")
  const c = envelopes(m, "candidate", "candidate", 0.75)
  const holdouts = {
    control: envelopes(m, "control", "holdout"),
    candidate: envelopes(m, "candidate", "holdout"),
  }
  const summary = summarizeComparison(m, b, calibration, c, holdouts)
  assert.equal(summary.status, "confirmation-required")
  assert.equal(summary.holdoutTimingConfirmed, false)
  assert.equal(summary.workloadCount, 9)
  assert.throws(
    () =>
      summarizeComparison(m, b, calibration, envelopes(m, "candidate", "candidate", 1.2), holdouts),
    /budget/,
  )
  assert.throws(
    () => summarizeComparison(m, b, calibration, c, { ...holdouts, candidate: [] }),
    /incomplete|missing/,
  )
  const reused = structuredClone(c)
  reused[0].hostNonce = b[0].hostNonce
  assert.throws(() => summarizeComparison(m, b, calibration, reused, holdouts), /nonce/)
})
