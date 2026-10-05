import assert from "node:assert/strict"
import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { test } from "node:test"
import {
  runComparison,
  verifyNativeAdmission,
} from "../../scripts/performance/comparison-controller.js"
import { bytesHash } from "../../scripts/performance/native-freeze.js"
import { fixture } from "./comparison-fixture.mjs"

async function admission(f, change = {}) {
  const now = Date.now()
  const data = {
    schema: "ak6425-native-admission-v1",
    comparisonId: f.manifest.id,
    manifestHash: f.receipt.sha256,
    task: f.manifest.task,
    operatorAuthorization: "SYNTHETIC TEST ONLY",
    authentication: "resolved",
    focus: "exclusive",
    heavyJob: "owner-admitted",
    clockOrigin: new Date(now - 1000).toISOString(),
    deadline: new Date(now + 60000).toISOString(),
    ...change,
  }
  const path = join(f.root, "admission.json"),
    bytes = JSON.stringify(data)
  await writeFile(path, bytes)
  return { path, sha256: bytesHash(bytes) }
}
test("native admission missing, cross-comparison, unresolved auth/focus or widened clock rejects before effects", async () => {
  const f = await fixture()
  for (const change of [
    { authentication: "pending" },
    { focus: "unknown" },
    { comparisonId: "another" },
    { task: 5583 },
    { deadline: new Date(Date.now() + 7 * 3600000).toISOString() },
    { clockOrigin: new Date(Date.now() + 5000).toISOString() },
  ]) {
    const a = await admission(f, change)
    await assert.rejects(verifyNativeAdmission(f.manifest, f.receipt.sha256, a.path, a.sha256))
  }
  const a = await admission(f)
  await verifyNativeAdmission(f.manifest, f.receipt.sha256, a.path, a.sha256)
})
test("operational failure stops after one dispatch and retains every pending cell, no retry", async () => {
  const f = await fixture(),
    a = await admission(f),
    output = join(f.root, "run")
  let calls = 0
  const hooks = {
    verifyPrerequisites: async () => [],
    dispatch: async () => {
      calls++
      return { code: 1, signal: null }
    },
    inspect: async () => ({
      status: "operational-failure",
      hostNonce: "synthetic-failed-host-0001",
      failure: "settlement timeout",
      rows: [],
    }),
  }
  const result = await runComparison(
    {
      manifestPath: f.output,
      trustedHash: f.receipt.sha256,
      output,
      admissionPath: a.path,
      admissionHash: a.sha256,
      prerequisiteRoot: "synthetic",
      prerequisiteHash: "synthetic",
    },
    hooks,
  )
  assert.equal(calls, 1)
  assert.equal(result.status, "failed")
  assert.equal(result.cases.filter((c) => c.status === "operational-failure").length, 1)
  assert.equal(result.cases.filter((c) => c.status === "pending").length, 116)
  assert.equal(result.summary, null)
  const saved = JSON.parse(await readFile(join(output, "comparison-index.json")))
  assert.equal(saved.cases.length, 117)
  await assert.rejects(
    runComparison(
      {
        manifestPath: f.output,
        trustedHash: f.receipt.sha256,
        output: join(f.root, "retry"),
        admissionPath: a.path,
        admissionHash: a.sha256,
      },
      hooks,
    ),
    /exist|consum/,
  )
})
test("owner dispatch denial/integrity drift is retained, not resource censoring", async () => {
  const f = await fixture(),
    a = await admission(f)
  let calls = 0
  const hooks = {
    verifyPrerequisites: async () => [],
    dispatch: async () => {
      calls++
      throw Error("owner admission denied")
    },
    inspect: async () => {
      throw Error("must not inspect")
    },
  }
  const result = await runComparison(
    {
      manifestPath: f.output,
      trustedHash: f.receipt.sha256,
      output: join(f.root, "denied"),
      admissionPath: a.path,
      admissionHash: a.sha256,
    },
    hooks,
  )
  assert.equal(calls, 1)
  assert.equal(result.cases[0].status, "operational-failure")
  assert.match(result.failure, /admission denied/)
})
