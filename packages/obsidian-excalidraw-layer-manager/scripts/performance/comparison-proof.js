// Fresh proof tree, independently hash-pinned by caller. Never accepts AK5583 receipts/locks.
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { verifyDispatchHistory } from "./comparison-dispatch.js"
import { authenticateComparisonHost, readJson, readRows } from "./comparison-evidence.js"
import { equal } from "./comparison-manifest.js"
import { validateComparisonPacket } from "./comparison-packet.js"
import { assertKilledMutant, PREREQUISITE_KINDS } from "./comparison-prerequisite.js"
import { fileHash, treeInventory } from "./native-freeze.js"
import { RESOURCE_LIMITS } from "./native-safety.js"
import { validateSentinelReceipt } from "./native-sentinel-packet.js"
import { requiredCheckNames } from "./native-sentinels.js"
import { operationsForShape } from "./native-summary.js"

const scripts = dirname(fileURLToPath(import.meta.url))
export function validatePrerequisiteEntries(entries) {
  const required = ["control", "candidate"].flatMap((subject) =>
    PREREQUISITE_KINDS.map((kind) => ({ id: `${subject}-${kind}`, subject, kind })),
  )
  equal(
    entries.map(({ id, subject, kind }) => ({ id, subject, kind })),
    required,
    "missing/cross-subject prerequisite tuple mismatch",
  )
}
export function ownerArgs(m, output, _path, _hash, script, extra) {
  return [
    "run",
    "--label",
    "ak6425-native-comparison",
    "--task",
    String(m.task),
    "--",
    "node",
    join(scripts, script),
    output,
    ...extra,
  ]
}
export async function inspectPrerequisite(m, subject, kind, artifact, hash, exit) {
  const r = await readJson(join(artifact, "prerequisite-result.json")),
    host = await authenticateComparisonHost(m, subject, artifact),
    spec = m.subjects[subject]
  if (
    exit.code !== 0 ||
    exit.signal !== null ||
    r.schema !== "ak6425-prerequisite-result-v1" ||
    r.status !== "passed" ||
    r.subject !== subject ||
    r.kind !== kind ||
    r.comparisonHash !== hash ||
    r.lockHash !== spec.sha256 ||
    r.sourceHash !== spec.sourceHash ||
    r.scriptHash !== spec.scriptHash ||
    r.failure !== null ||
    r.resourceFailure !== null
  )
    throw Error("prerequisite closeout/subject/observed exit differs")
  equal(r.host, host, "prerequisite host provenance differs")
  const cleanup = await readJson(join(artifact, "host-cleanup.json"))
  equal(r.cleanup, cleanup, "prerequisite cleanup differs")
  if (cleanup.status !== "stopped" || !Array.isArray(cleanup.remaining) || cleanup.remaining.length)
    throw Error("prerequisite cleanup indeterminate")
  const snapshots = await readRows(join(artifact, "resource-samples.jsonl"))
  if (
    !snapshots.length ||
    snapshots.some(
      (s) =>
        !Number.isFinite(s.rssMiB) ||
        s.rssMiB <= 0 ||
        s.rssMiB >= RESOURCE_LIMITS.rssMiB ||
        !Number.isFinite(s.availableMiB) ||
        s.availableMiB < RESOURCE_LIMITS.availableMiB,
    )
  )
    throw Error("prerequisite resource failure or missing telemetry")
  if (kind === "sentinels")
    validateSentinelReceipt(
      await readJson(join(artifact, "sentinel-result.json")),
      requiredCheckNames,
    )
  else {
    const raw = await readRows(join(artifact, "raw-samples.jsonl"))
    if (kind === "pilot") {
      const operations = operationsForShape("ten")
      if (raw.length !== operations.length) throw Error("incomplete native pilot inventory")
      raw.forEach((p, i) => {
        validateComparisonPacket(p)
        if (p.operation !== operations[i] || p.index !== i || p.counts.scene !== 1000)
          throw Error("pilot packet sequence/count differs")
      })
    } else {
      if (raw.length !== 2) throw Error("incomplete mutant inventory")
      validateComparisonPacket(raw[0])
      if (
        raw[0].operation !== "open" ||
        raw[0].index !== 0 ||
        raw[0].counts.scene !== 1000 ||
        raw[1].index !== 1 ||
        raw[1].operation !== (kind === "stale-cache" ? "external" : "rename")
      )
        throw Error("mutant sequence differs")
      equal(
        raw[1],
        await readJson(join(artifact, "mutant-sample.json")),
        "mutant raw corroboration differs",
      )
      assertKilledMutant(kind, raw[1])
    }
  }
  return host.nonce
}
export async function verifyComparisonPrerequisites(root, trustedHash, m, manifestHash) {
  const path = join(root, "prerequisite-index.json")
  equal(await fileHash(path), trustedHash, "trusted prerequisite index hash mismatch")
  const index = await readJson(path)
  if (
    index.schema !== "ak6425-prerequisites-v1" ||
    index.status !== "passed" ||
    index.comparisonId !== m.id ||
    index.manifestHash !== manifestHash ||
    index.root !== root
  )
    throw Error("fresh comparison prerequisite lineage required")
  const inventory = await treeInventory(root)
  delete inventory["prerequisite-index.json"]
  equal(inventory, index.inventory, "prerequisite artifact/exit/driver tree drift")
  validatePrerequisiteEntries(index.entries)
  const nonces = new Set()
  for (const e of index.entries) {
    const artifact = join(root, e.id),
      receipt = await readJson(join(root, `${e.id}-exit.json`))
    const expectedArgs = ownerArgs(
      m,
      artifact,
      m.path,
      manifestHash,
      "comparison-prerequisite.js",
      [m.path, manifestHash, e.subject, e.kind, e.dispatchPath, e.dispatchHash],
    )
    equal(e.dispatchPath, join(root, `${e.id}-dispatch.json`), "prerequisite dispatch path differs")
    equal(receipt.argv, expectedArgs, "prerequisite owner argv differs")
    await verifyDispatchHistory(
      e.dispatchPath,
      e.dispatchHash,
      m,
      manifestHash,
      { kind: "prerequisite", subject: e.subject, input: { kind: e.kind }, output: artifact },
      receipt,
    )
    if (receipt.command !== "heavy-job" || !Number.isSafeInteger(receipt.pid) || receipt.pid <= 0)
      throw Error("controller observed owner exit required")
    const nonce = await inspectPrerequisite(m, e.subject, e.kind, artifact, manifestHash, receipt)
    equal(e.hostNonce, nonce, "prerequisite index nonce differs")
    if (nonces.has(nonce)) throw Error("native prerequisite host reused")
    nonces.add(nonce)
  }
  return [...nonces]
}
