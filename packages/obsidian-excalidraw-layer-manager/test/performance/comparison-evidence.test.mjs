import assert from "node:assert/strict"
import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { test } from "node:test"
import {
  authenticateComparisonHost,
  inspectComparisonCase,
} from "../../scripts/performance/comparison-evidence.js"
import { comparisonPlan } from "../../scripts/performance/comparison-manifest.js"
import { caseArtifact, fixture, hash } from "./comparison-fixture.mjs"

const exit = { code: 0, signal: null }
async function setup() {
  const f = await fixture(),
    c = comparisonPlan(f.manifest)[0]
  return { ...f, c, ...(await caseArtifact(f.root, f.manifest, c, f.receipt.sha256)) }
}
test("artifact inspection binds raw/envelope/result/host/cleanup/resource bytes", async () => {
  const f = await setup()
  const fact = await inspectComparisonCase(f.manifest, f.c, f.artifact, f.receipt.sha256, exit)
  assert.equal(fact.status, "passed")
  assert.equal(fact.rows.length, f.c.cycles * f.c.operations.length)
  assert.equal(fact.hostNonce, f.identity.owned.nonce)
})
for (const mutation of ["raw", "cleanup", "provenance", "count", "focus", "cross-subject"]) {
  test(`forged ${mutation} artifact never enters a timing summary`, async () => {
    const f = await setup()
    if (mutation === "raw")
      await writeFile(
        join(f.artifact, "raw-samples.jsonl"),
        JSON.stringify({ status: "failed", native: true }) + "\n",
      )
    if (mutation === "cleanup")
      await writeFile(
        join(f.artifact, "host-cleanup.json"),
        JSON.stringify({ status: "indeterminate" }),
      )
    if (mutation === "provenance") {
      const p = JSON.parse(await readFile(join(f.artifact, "case-provenance.json")))
      p.scriptHash = hash("f")
      await writeFile(join(f.artifact, "case-provenance.json"), JSON.stringify(p))
    }
    if (mutation === "count") {
      f.result.observed--
      await writeFile(join(f.artifact, "case-result.json"), JSON.stringify(f.result))
    }
    if (mutation === "focus")
      await writeFile(
        join(f.artifact, "focus.json"),
        JSON.stringify({ pid: 9, documentFocused: true, windowId: 42 }),
      )
    if (mutation === "cross-subject") {
      f.identity.owned.scriptHash = f.manifest.subjects.candidate.scriptHash
      await writeFile(join(f.artifact, "host-identity.json"), JSON.stringify(f.identity))
    }
    await assert.rejects(inspectComparisonCase(f.manifest, f.c, f.artifact, f.receipt.sha256, exit))
  })
}
test("failed settlement missing or contradictory telemetry cannot masquerade as censor/pass", async () => {
  const f = await setup()
  f.result.status = "failed"
  f.result.failure = "settlement timeout"
  f.result.observed = 0
  await writeFile(join(f.artifact, "case-result.json"), JSON.stringify(f.result))
  await writeFile(join(f.artifact, "envelopes.jsonl"), "")
  await writeFile(
    join(f.artifact, "raw-samples.jsonl"),
    JSON.stringify({ status: "failed", native: true, error: "settlement timeout" }) + "\n",
  )
  await assert.rejects(
    inspectComparisonCase(f.manifest, f.c, f.artifact, f.receipt.sha256, { code: 1, signal: null }),
    /focus/,
  )
})
test("zero-packet resource censor retains exact subject/host/provenance without claiming failed settlement telemetry", async () => {
  const f = await setup()
  Object.assign(f.result, {
    status: "failed",
    observed: 0,
    failure: "Error: sampled native resource limit",
    resourceFailure: "Error: sampled native resource limit",
  })
  await writeFile(join(f.artifact, "case-result.json"), JSON.stringify(f.result))
  await writeFile(join(f.artifact, "envelopes.jsonl"), "")
  await writeFile(join(f.artifact, "raw-samples.jsonl"), "")
  await writeFile(
    join(f.artifact, "resource-samples.jsonl"),
    JSON.stringify({ rssMiB: 8193, availableMiB: 8192 }) + "\n",
  )
  const fact = await inspectComparisonCase(f.manifest, f.c, f.artifact, f.receipt.sha256, {
    code: 1,
    signal: null,
  })
  assert.equal(fact.status, "resource-censored")
  assert.equal(fact.rows.length, 0)
  await writeFile(
    join(f.artifact, "raw-samples.jsonl"),
    JSON.stringify({ status: "failed", native: true }) + "\n",
  )
  await assert.rejects(
    inspectComparisonCase(f.manifest, f.c, f.artifact, f.receipt.sha256, { code: 1, signal: null }),
    /focus/,
  )
})
test("authenticated native host rejects viewport/version/identity/nonce drift", async () => {
  const f = await setup()
  await authenticateComparisonHost(f.manifest, f.c.subject, f.artifact)
  f.identity.environment.viewport = [800, 600, 1]
  await writeFile(join(f.artifact, "host-identity.json"), JSON.stringify(f.identity))
  await assert.rejects(
    authenticateComparisonHost(f.manifest, f.c.subject, f.artifact),
    /environment|host/,
  )
})
