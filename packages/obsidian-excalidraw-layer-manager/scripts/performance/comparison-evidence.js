// Independent artifact corroboration; same-user packets alone are not native effect proof.
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { equal } from "./comparison-manifest.js"
import { validateComparisonPacket, validateFailureFocus } from "./comparison-packet.js"
import { RESOURCE_LIMITS } from "./native-safety.js"
import { isResourceCensor } from "./workload-policy.js"
export const readJson = async (path) => JSON.parse(await readFile(path, "utf8"))
export async function readRows(path, allowAbsent = false) {
  try {
    const text = (await readFile(path, "utf8")).trim()
    return text ? text.split("\n").map(JSON.parse) : []
  } catch (e) {
    if (allowAbsent && e.code === "ENOENT") return []
    throw e
  }
}
export async function authenticateComparisonHost(m, subject, artifact) {
  const identity = await readJson(join(artifact, "host-identity.json")),
    h = identity.owned,
    o = identity.observed
  const focus = await readJson(join(artifact, "focus.json"))
  if (
    !h ||
    h.scriptHash !== m.subjects[subject].scriptHash ||
    typeof h.nonce !== "string" ||
    h.nonce.length < 16 ||
    !Number.isSafeInteger(h.pid) ||
    h.pid <= 0 ||
    !/^\d+$/.test(h.start ?? "") ||
    !h.vault?.startsWith("/") ||
    !h.profile?.startsWith("/") ||
    h.vault === h.profile ||
    ["vault", "profile", "nonce", "scriptHash"].some((k) => o?.[k] !== h[k]) ||
    identity.page?.id !== h.targetId ||
    identity.page?.type !== "page" ||
    identity.page?.url !== "app://obsidian.md/index.html" ||
    o?.native !== true ||
    o.url !== "app://obsidian.md/index.html" ||
    identity.executable !== m.binary ||
    identity.environment?.plugin?.version !== "2.27.3" ||
    identity.environment.visibility !== "visible" ||
    JSON.stringify(identity.environment.viewport) !== "[1440,1000,1]" ||
    focus.pid !== h.pid ||
    !Number.isSafeInteger(focus.windowId) ||
    focus.windowId <= 0 ||
    focus.documentFocused !== true
  )
    throw Error("native host/environment/focus proof differs")
  return h
}
export async function inspectComparisonCase(m, c, artifact, comparisonHash, exit) {
  const result = await readJson(join(artifact, "case-result.json")),
    host = await authenticateComparisonHost(m, c.subject, artifact)
  const cleanup = await readJson(join(artifact, "host-cleanup.json")),
    provenance = await readJson(join(artifact, "case-provenance.json"))
  const snapshots = await readRows(join(artifact, "resource-samples.jsonl")),
    spec = m.subjects[c.subject]
  const censored = isResourceCensor(result, exit, snapshots)
  const rows = await readRows(join(artifact, "envelopes.jsonl"), censored && result.observed === 0)
  const raw = await readRows(join(artifact, "raw-samples.jsonl"), censored && result.observed === 0)
  const { previousSizes, pilotPassed, ...declared } = result.input ?? {}
  equal(declared, c, "case input declaration differs")
  for (const key of ["comparisonHash", "sourceHash", "scriptHash", "lockHash"]) {
    const expected =
      key === "comparisonHash" ? comparisonHash : key === "lockHash" ? spec.sha256 : spec[key]
    equal(result[key], expected, `case ${key} differs`)
    equal(provenance[key], expected, `case provenance ${key} differs`)
  }
  equal(provenance.input, result.input, "case provenance input differs")
  equal(provenance.host, host, "case provenance host differs")
  equal(provenance.resourcePolicy, RESOURCE_LIMITS, "case resource policy differs")
  equal(result.cleanup, cleanup, "separate host cleanup differs")
  if (cleanup.status !== "stopped" || !Array.isArray(cleanup.remaining) || cleanup.remaining.length)
    throw Error("owned cleanup indeterminate")
  const expected = c.cycles * c.operations.length
  if (result.expected !== expected || result.observed !== rows.length || rows.length > expected)
    throw Error("case sample count differs")
  for (const [i, e] of rows.entries()) {
    const index = Math.floor(i / c.operations.length),
      operation = c.operations[i % c.operations.length]
    if (
      e.role !== c.role ||
      e.processPass !== c.id ||
      e.index !== index ||
      e.hostNonce !== host.nonce ||
      e.sourceHash !== spec.sourceHash ||
      e.scriptHash !== spec.scriptHash ||
      e.lockHash !== spec.sha256 ||
      e.cell?.size !== c.size ||
      e.cell.shape !== c.shape ||
      e.cell.seed !== c.seed ||
      e.cell.operation !== operation ||
      e.packet?.operation !== operation ||
      e.packet.index !== index ||
      e.packet.counts?.scene !== c.size
    )
      throw Error("native packet sequence/subject/case provenance differs")
    validateComparisonPacket(e.packet)
  }
  const successfulRaw = raw.filter((p) => p.status === "passed")
  equal(
    successfulRaw,
    rows.map((e) => e.packet),
    "raw sample/envelope bytes differ",
  )
  const failures = raw.filter((p) => p.status !== "passed")
  for (const p of failures) validateFailureFocus(p)
  if (failures.length > 1 || (failures.length && raw.at(-1) !== failures[0]))
    throw Error("contradictory raw failure inventory")
  if (censored && failures.length) throw Error("resource censor has extra failed semantic packet")
  if (
    !snapshots.length ||
    snapshots.some(
      (s) =>
        !Number.isFinite(s.rssMiB) ||
        s.rssMiB <= 0 ||
        !Number.isFinite(s.availableMiB) ||
        s.availableMiB < 0,
    )
  )
    throw Error("finite native resource samples required")
  const passed =
    exit.code === 0 &&
    exit.signal === null &&
    result.status === "passed" &&
    result.failure === null &&
    result.resourceFailure === null &&
    rows.length === expected &&
    failures.length === 0 &&
    snapshots.every(
      (s) => s.rssMiB < RESOURCE_LIMITS.rssMiB && s.availableMiB >= RESOURCE_LIMITS.availableMiB,
    )
  if (!passed && !censored) {
    if (exit.code === 0 || result.status === "passed")
      throw Error("contradictory pass/failure exit")
    return {
      status: "operational-failure",
      hostNonce: host.nonce,
      rows: [],
      failure: result.failure,
      rawFailures: failures,
      cleanup,
    }
  }
  return {
    status: passed ? "passed" : "resource-censored",
    hostNonce: host.nonce,
    rows: passed ? rows : [],
    samples: rows.length,
    failure: result.failure,
    cleanup,
    peakRssMiB: Math.max(...snapshots.map((s) => s.rssMiB)),
  }
}
