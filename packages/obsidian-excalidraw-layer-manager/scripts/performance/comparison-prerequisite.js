// Fresh per-subject sentinel/pilot/mutant proof. Dispatch only via admitted heavy-job owner.
import { appendFile, cp, mkdir, mkdtemp, readdir } from "node:fs/promises"
import { join, resolve } from "node:path"
import { consumeDispatchReceipt, deadlineGuard } from "./comparison-dispatch.js"
import { buildComparisonSubject, equal, verifyComparison } from "./comparison-manifest.js"
import {
  validateComparisonMetadata,
  validateComparisonPacket,
  validateFailureFocus,
} from "./comparison-packet.js"
import {
  expectedFrontOrder,
  expectedRows,
  makeDescriptors,
  sceneProjection,
} from "./native-fixture.js"
import { json, launchHost, resources } from "./native-host.js"
import { prepareNativeCase, runNativeOperation } from "./native-page.js"
import { admitSize } from "./native-safety.js"
import { validateSentinelReceipt } from "./native-sentinel-packet.js"
import { buildNativeSentinelExpression, requiredCheckNames } from "./native-sentinels.js"
import { settleUntilStable } from "./native-settlement.js"
import { operationsForShape } from "./native-summary.js"

export const PREREQUISITE_KINDS = [
  "sentinels",
  "pilot",
  "no-op",
  "dropped-row",
  "stale-cache",
  "check-bypass",
]
export function assertKilledMutant(kind, sample) {
  if (!["no-op", "dropped-row", "stale-cache", "check-bypass"].includes(kind))
    throw Error("unknown mutant")
  let rejection
  if (kind === "check-bypass") {
    validateComparisonMetadata(sample)
    if (sample.counts.scene !== 1000) throw Error("mutant scene count differs")
  } else {
    validateFailureFocus(sample)
    if (
      !Number.isFinite(sample.elapsed) ||
      sample.elapsed < 0 ||
      sample.effect !== "indeterminate" ||
      sample.counts?.beforeScene !== 1000 ||
      sample.counts.actualScene !== 1000 ||
      !Number.isSafeInteger(sample.counts.actualRows) ||
      sample.counts.actualRows < 0
    )
      throw Error("mutant failure telemetry missing")
  }
  try {
    validateComparisonPacket(sample)
  } catch (e) {
    rejection = String(e)
  }
  if (sample.status === "failed") {
    validateFailureFocus(sample)
    if (
      !sample.focus.input ||
      !sample.focus.completion ||
      sample.lostFocus ||
      sample.focus.visibility !== "visible"
    )
      throw Error("mutant proof disturbed by focus")
  }
  if (kind === "no-op" || kind === "stale-cache") {
    for (const name of kind === "stale-cache"
      ? ["actual", "expected", "runtime"]
      : ["actual", "expected"])
      if (typeof sample.tails?.[name] !== "string" || !sample.tails[name].trim())
        throw Error(`complete mutant tail label required: ${name}`)
  }
  const exact =
    kind === "check-bypass"
      ? sample.status === "passed" &&
        sample.checks.length === 0 &&
        rejection?.includes("mandatory checks")
      : kind === "dropped-row"
        ? sample.error?.includes("rows-exact")
        : sample.error?.includes("settlement timeout") &&
          (kind === "no-op"
            ? sample.tails.actual !== sample.tails.expected
            : sample.tails.actual === sample.tails.expected &&
              sample.tails.runtime !== sample.tails.expected)
  if (!rejection || !exact) throw Error("mutant survived or unrelated failure")
}
const [outputArg, manifestPath, trustedHash, subject, kind, dispatchPath, dispatchHash] =
  process.argv.slice(2)
// Importable pure mutant guard, but CLI dispatch requires the real owner scratch context.
if (process.argv[1] && resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  if (
    !outputArg ||
    !manifestPath ||
    !trustedHash ||
    !dispatchPath ||
    !dispatchHash ||
    !["control", "candidate"].includes(subject) ||
    !PREREQUISITE_KINDS.includes(kind) ||
    !process.env.AI_SOCIETY_SCRATCH_RUN
  )
    throw Error("Use admitted comparison-controller.js prerequisites through heavy-job")
  const m = await verifyComparison(manifestPath, trustedHash),
    spec = m.subjects[subject]
  const output = resolve(outputArg)
  const invocation = await consumeDispatchReceipt(dispatchPath, dispatchHash, m, trustedHash, {
    kind: "prerequisite",
    subject,
    input: { kind },
    output,
  })
  await mkdir(output)
  const root = await mkdtemp(join(process.env.TMPDIR, "ak6425-prerequisite-"))
  let host,
    cleanup,
    failure = null,
    monitor,
    guard,
    resourceFailure = null,
    busy = false
  const startupAbort = new AbortController()
  const interrupted = (reason = "interrupted") => {
    resourceFailure = `${reason}; no retry`
    startupAbort.abort(reason)
    if (host) void host.stop()
  }
  process.on("SIGINT", interrupted)
  process.on("SIGTERM", interrupted)
  try {
    guard = deadlineGuard(invocation.deadline, () => interrupted("deadline-expired"))
    guard.assert()
    const script = await buildComparisonSubject(spec.root)
    if (resourceFailure) throw Error(resourceFailure)
    host = await launchHost(root, m.binary, script, guard.assert, startupAbort.signal)
    guard.assert()
    equal(host.owned.scriptHash, spec.scriptHash, "prerequisite installed subject differs")
    const check = async () => {
      if (busy || resourceFailure) return
      busy = true
      try {
        guard.assert()
        const s = { at: new Date().toISOString(), ...(await resources(host.owned.pid)) }
        await appendFile(join(root, "resource-samples.jsonl"), JSON.stringify(s) + "\n")
        admitSize(1000, { ...s, completedSizes: [], pilotPassed: false, effect: "settled" })
      } catch (e) {
        resourceFailure = String(e)
        await host.stop()
      } finally {
        busy = false
      }
    }
    monitor = setInterval(() => void check(), 1000)
    await check()
    if (resourceFailure) throw Error(resourceFailure)
    if (kind === "sentinels") {
      await host.focus()
      const result = await host.evaluate(buildNativeSentinelExpression({ output: root }))
      validateSentinelReceipt(result, requiredCheckNames)
      await json(join(root, "sentinel-result.json"), result)
    } else {
      const config = {
        size: 1000,
        shape: "ten",
        seed: 558301,
        output: root,
        timerQuantumMs: host.clock.timerQuantumMs,
      }
      await host.evaluate(
        `(${prepareNativeCase.toString()})(${JSON.stringify(config)},${makeDescriptors.toString()},${expectedRows.toString()},${sceneProjection.toString()},${settleUntilStable.toString()},${expectedFrontOrder.toString()})`,
      )
      if (kind === "pilot") {
        for (const [index, operation] of operationsForShape("ten").entries()) {
          await host.focus()
          validateComparisonPacket(
            await host.evaluate(
              `(${runNativeOperation.toString()})(${JSON.stringify(operation)},${index})`,
            ),
          )
          if (resourceFailure) throw Error(resourceFailure)
        }
      } else {
        await host.focus()
        validateComparisonPacket(
          await host.evaluate(`(${runNativeOperation.toString()})('open',0)`),
        )
        await host.evaluate(
          `(()=>{const b=globalThis.__AK5583,rt=b.runtime();b.config.mutant=${JSON.stringify(kind)};if(b.config.mutant==='no-op')rt.commands.renameNode=async()=>({status:'applied'});if(b.config.mutant==='stale-cache'){const frozen=rt.getSnapshot();rt.getSnapshot=()=>frozen;}})()`,
        )
        await host.focus()
        const operation = kind === "stale-cache" ? "external" : "rename"
        const sample = await host.evaluate(
          `(${runNativeOperation.toString()})(${JSON.stringify(operation)},1)`,
        )
        assertKilledMutant(kind, sample)
        await json(join(root, "mutant-sample.json"), sample)
      }
    }
    if (resourceFailure) throw Error(resourceFailure)
    await host.verifyInstalled()
    await verifyComparison(manifestPath, trustedHash)
    guard.assert()
  } catch (e) {
    failure = String(e)
    process.exitCode = 1
  } finally {
    clearInterval(monitor)
    while (busy) await new Promise((r) => setTimeout(r, 20))
    try {
      if (host) cleanup = await host.stop()
    } catch (e) {
      cleanup = { status: "indeterminate", error: String(e) }
    }
    if (
      cleanup?.status !== "stopped" ||
      !Array.isArray(cleanup.remaining) ||
      cleanup.remaining.length
    )
      failure ??= "cleanup not verified"
    try {
      guard?.assert()
    } catch (e) {
      failure ??= String(e)
    }
    guard?.dispose()
    failure ??= resourceFailure
    if (failure) process.exitCode = 1
    await json(join(root, "prerequisite-result.json"), {
      schema: "ak6425-prerequisite-result-v1",
      status: failure ? "failed" : "passed",
      subject,
      kind,
      comparisonHash: trustedHash,
      lockHash: spec.sha256,
      sourceHash: spec.sourceHash,
      scriptHash: spec.scriptHash,
      failure,
      cleanup: cleanup ?? null,
      resourceFailure,
      host: host?.owned ?? null,
    })
    for (const entry of await readdir(root, { withFileTypes: true }))
      if (entry.isFile()) await cp(join(root, entry.name), join(output, entry.name))
    process.off("SIGINT", interrupted)
    process.off("SIGTERM", interrupted)
  }
}
