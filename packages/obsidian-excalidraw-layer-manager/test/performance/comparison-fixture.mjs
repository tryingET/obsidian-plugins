import { copyFile, mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { join } from "node:path"
import {
  comparisonPlan,
  createComparison,
  verifyComparison,
} from "../../scripts/performance/comparison-manifest.js"
export const hash = (c) => c.repeat(64)
export function packet(operation = "open", index = 0, size = 1000, scale = 1) {
  return {
    status: "passed",
    native: true,
    operation,
    index,
    inputPhase: "post-requestAnimationFrame",
    timerQuantumMs: 0.01,
    focus: { input: true, completion: true, blurObserved: false, visibility: "visible" },
    lostFocus: false,
    checks: [
      "scene-exact",
      "rows-exact",
      "selection-exact",
      "runtime-fresh",
      "staging-preserved",
    ].map((id) => ({ id, actual: hash("a"), expected: hash("a") })),
    beforeHashes: { scene: hash("b"), rows: hash("a"), selection: hash("a") },
    counts: { scene: size, rows: size, selected: 0 },
    timing: {
      inputSync: 10 * scale,
      promiseComplete: 20 * scale,
      settlement: 50 * scale,
      renderOpportunities: [75 * scale, 100 * scale],
      renderOpportunity: 100 * scale,
    },
  }
}
export async function fixture() {
  const root = await mkdtemp(join(process.env.TMPDIR, "comparison-test-")),
    roots = {}
  for (const [subject, code] of [
    ["control", "globalThis.value=1"],
    ["candidate", "globalThis.value=2"],
  ]) {
    const repo = join(root, subject),
      pkg = join(repo, "packages/subject")
    await mkdir(join(pkg, "src"), { recursive: true })
    await writeFile(join(pkg, "src/main.ts"), code)
    await copyFile(
      new URL("../../../../package-lock.json", import.meta.url),
      join(repo, "package-lock.json"),
    )
    roots[subject] = pkg
  }
  const executable = join(root, "app/obsidian")
  await mkdir(join(root, "app/resources"), { recursive: true })
  await writeFile(executable, "fake unit-test binary; never executed")
  await writeFile(join(root, "app/resources/obsidian.asar"), "unit-test archive")
  const output = join(root, "manifest.json")
  const receipt = await createComparison(output, { ...roots, executable, task: 5622 })
  return { root, roots, output, receipt, manifest: await verifyComparison(output, receipt.sha256) }
}
export function envelopes(m, subject, role, scale = 1) {
  const spec = m.subjects[subject],
    rows = []
  for (const c of comparisonPlan(m).filter((c) => c.subject === subject && c.role === role)) {
    for (let index = 0; index < c.cycles; index++)
      for (const operation of c.operations)
        rows.push({
          role,
          sourceHash: spec.sourceHash,
          scriptHash: spec.scriptHash,
          lockHash: spec.sha256,
          cell: { size: c.size, shape: c.shape, seed: c.seed, operation },
          processPass: c.id,
          index,
          hostNonce: `fresh-synthetic-${c.id}`,
          packet: packet(operation, index, c.size, scale),
        })
  }
  return rows
}
export async function caseArtifact(root, m, c, comparisonHash, overrides = {}) {
  const artifact = join(root, c.id)
  await mkdir(artifact)
  const rows = envelopes(m, c.subject, c.role).filter((e) => e.processPass === c.id)
  const spec = m.subjects[c.subject],
    nonce = rows[0].hostNonce
  const owned = {
    pid: 1234,
    start: "12345",
    vault: join(artifact, "vault"),
    profile: join(artifact, "profile"),
    nonce,
    targetId: "fresh-target",
    scriptHash: spec.scriptHash,
  }
  const identity = {
    owned,
    observed: {
      vault: owned.vault,
      profile: owned.profile,
      nonce,
      scriptHash: owned.scriptHash,
      native: true,
      url: "app://obsidian.md/index.html",
    },
    page: { id: owned.targetId, type: "page", url: "app://obsidian.md/index.html" },
    executable: m.binary,
    environment: {
      viewport: [1440, 1000, 1],
      plugin: { version: "2.27.3" },
      visibility: "visible",
    },
  }
  const cleanup = { status: "stopped", remaining: [] }
  const result = {
    status: "passed",
    input: c,
    comparisonHash,
    sourceHash: spec.sourceHash,
    scriptHash: spec.scriptHash,
    lockHash: spec.sha256,
    expected: rows.length,
    observed: rows.length,
    failure: null,
    resourceFailure: null,
    cleanup,
    ...overrides,
  }
  const provenance = {
    input: result.input,
    comparisonHash,
    sourceHash: spec.sourceHash,
    scriptHash: spec.scriptHash,
    lockHash: spec.sha256,
    host: owned,
    resourcePolicy: m.protocol.resources,
  }
  const objects = {
    "case-result.json": result,
    "host-identity.json": identity,
    "host-cleanup.json": cleanup,
    "case-provenance.json": provenance,
    "focus.json": { pid: owned.pid, windowId: 42, documentFocused: true },
  }
  for (const [file, data] of Object.entries(objects))
    await writeFile(join(artifact, file), JSON.stringify(data))
  await writeFile(join(artifact, "envelopes.jsonl"), rows.map(JSON.stringify).join("\n") + "\n")
  await writeFile(
    join(artifact, "raw-samples.jsonl"),
    rows.map((e) => JSON.stringify(e.packet)).join("\n") + "\n",
  )
  await writeFile(
    join(artifact, "resource-samples.jsonl"),
    JSON.stringify({ rssMiB: 100, availableMiB: 8192 }) + "\n",
  )
  return { artifact, rows, result, identity, cleanup }
}
