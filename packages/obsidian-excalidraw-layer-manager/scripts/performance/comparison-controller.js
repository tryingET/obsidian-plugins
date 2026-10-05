// Explicit one-shot transport only. No optimization generation, permits, landing or publication.
import { spawn } from "node:child_process"
import { mkdir, open, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { verifyNativeAdmission } from "./comparison-admission.js"
import {
  createDispatchReceipt,
  deadlineGuard,
  verifyDispatchHistory,
} from "./comparison-dispatch.js"
import { inspectComparisonCase } from "./comparison-evidence.js"

export { verifyNativeAdmission } from "./comparison-admission.js"

import { comparisonPlan, reserveComparison, verifyComparison } from "./comparison-manifest.js"
import { PREREQUISITE_KINDS } from "./comparison-prerequisite.js"
import {
  inspectPrerequisite,
  ownerArgs,
  verifyComparisonPrerequisites,
} from "./comparison-proof.js"
import { summarizeComparison } from "./comparison-summary.js"
import { fileHash, treeInventory } from "./native-freeze.js"
export async function dispatchOwner(argv, logPath, deadline, { command = "heavy-job" } = {}) {
  const log = await open(logPath, "wx")
  let child,
    interrupted = false
  const stop = () => {
    interrupted = true
    child?.kill("SIGTERM")
  }
  process.on("SIGINT", stop)
  process.on("SIGTERM", stop)
  let guard
  try {
    guard = deadlineGuard(deadline, () => child?.kill("SIGTERM"))
    guard.assert()
    const exit = await new Promise((yes, no) => {
      child = spawn(command, argv, { stdio: ["ignore", log.fd, log.fd] })
      child.once("error", no)
      child.once("exit", (code, signal) => yes({ code, signal }))
    })
    return {
      command,
      argv,
      pid: child.pid,
      ...exit,
      interrupted,
      deadlineExpired: guard.expired,
      completedAt: new Date().toISOString(),
    }
  } finally {
    guard?.dispose()
    await log.close()
    process.off("SIGINT", stop)
    process.off("SIGTERM", stop)
  }
}
const serialize = (path, data, exclusive = false) =>
  writeFile(path, JSON.stringify(data, null, 2) + "\n", exclusive ? { flag: "wx" } : {})
export async function runPrerequisites(options) {
  const { manifestPath, trustedHash, output, admissionPath, admissionHash } = options
  const m = await verifyComparison(manifestPath, trustedHash)
  const admission = await verifyNativeAdmission(m, trustedHash, admissionPath, admissionHash)
  await mkdir(output)
  await serialize(
    `${m.path}.prerequisite-use.json`,
    { schema: "ak6425-prerequisite-use-v1", id: m.id, trustedHash, output },
    true,
  )
  const entries = [],
    index = {
      schema: "ak6425-prerequisites-v1",
      comparisonId: m.id,
      manifestHash: trustedHash,
      root: output,
      status: "running",
      entries,
      inventory: {},
    }
  try {
    for (const subject of ["control", "candidate"])
      for (const kind of PREREQUISITE_KINDS) {
        await verifyComparison(manifestPath, trustedHash)
        await verifyNativeAdmission(m, trustedHash, admissionPath, admissionHash)
        const id = `${subject}-${kind}`,
          artifact = join(output, id)
        const childReceipt = await createDispatchReceipt(join(output, `${id}-dispatch.json`), m, {
          manifestHash: trustedHash,
          admissionPath,
          admissionHash,
          kind: "prerequisite",
          subject,
          input: { kind },
          output: artifact,
        })
        const argv = ownerArgs(m, artifact, m.path, trustedHash, "comparison-prerequisite.js", [
          m.path,
          trustedHash,
          subject,
          kind,
          childReceipt.path,
          childReceipt.sha256,
        ])
        const receipt = await dispatchOwner(
          argv,
          join(output, `${id}-driver.txt`),
          Date.parse(admission.deadline),
        )
        await serialize(join(output, `${id}-exit.json`), receipt, true)
        if (receipt.interrupted || receipt.deadlineExpired)
          throw Error("interrupted/expired prerequisite; no retry")
        await verifyNativeAdmission(m, trustedHash, admissionPath, admissionHash)
        await verifyDispatchHistory(
          childReceipt.path,
          childReceipt.sha256,
          m,
          trustedHash,
          { kind: "prerequisite", subject, input: { kind }, output: artifact },
          receipt,
        )
        const hostNonce = await inspectPrerequisite(
          m,
          subject,
          kind,
          artifact,
          trustedHash,
          receipt,
        )
        if (entries.some((e) => e.hostNonce === hostNonce))
          throw Error("prerequisite host nonce reused")
        entries.push({
          id,
          subject,
          kind,
          hostNonce,
          dispatchPath: childReceipt.path,
          dispatchHash: childReceipt.sha256,
        })
      }
    await verifyComparison(manifestPath, trustedHash)
    await verifyNativeAdmission(m, trustedHash, admissionPath, admissionHash)
    index.status = "passed"
  } catch (e) {
    index.status = "failed"
    index.failure = String(e)
  }
  index.inventory = await treeInventory(output)
  await serialize(join(output, "prerequisite-index.json"), index, true)
  return { ...index, sha256: await fileHash(join(output, "prerequisite-index.json")) }
}
export async function runComparison(options, hooks = {}) {
  const {
    manifestPath,
    trustedHash,
    output,
    admissionPath,
    admissionHash,
    prerequisiteRoot,
    prerequisiteHash,
  } = options
  const m = await verifyComparison(manifestPath, trustedHash)
  const admission = await verifyNativeAdmission(m, trustedHash, admissionPath, admissionHash)
  const allowedMs = Date.parse(admission.deadline) - Date.now(),
    started = performance.now()
  const nonces = new Set(
    await (hooks.verifyPrerequisites ?? verifyComparisonPrerequisites)(
      prerequisiteRoot,
      prerequisiteHash,
      m,
      trustedHash,
    ),
  )
  await mkdir(output)
  await reserveComparison(manifestPath, trustedHash, output)
  const cases = comparisonPlan(m),
    timing = { baseline: [], calibration: [], candidate: [] },
    holdouts = { control: [], candidate: [] }
  const index = {
    schema: "ak6425-comparison-index-v1",
    comparisonId: m.id,
    manifestHash: trustedHash,
    subjects: m.subjects,
    protocol: m.protocol,
    workloads: m.workloads,
    status: "running",
    cases,
    summary: null,
    failure: null,
  }
  const persist = () => serialize(join(output, "comparison-index.json"), index)
  await persist()
  for (const c of cases) {
    const blocked = cases.some(
      (old) =>
        old.status === "resource-censored" &&
        old.subject === c.subject &&
        old.shape === c.shape &&
        old.size <= c.size,
    )
    const predecessors = cases.filter(
      (old) => old.subject === c.subject && old.shape === c.shape && old.size < c.size,
    )
    if (blocked || predecessors.some((old) => old.status !== "passed")) {
      c.status = "not-admitted"
      c.reason = "own-subject same-shape resource censor/incomplete predecessors"
      await persist()
      continue
    }
    const input = {
      ...c,
      previousSizes: [...new Set(predecessors.map((p) => p.size))],
      pilotPassed: true,
    }
    const artifact = join(output, c.id)
    try {
      if (performance.now() - started >= allowedMs)
        throw Error("frozen wave clock expired; no reset/retry")
      await verifyNativeAdmission(m, trustedHash, admissionPath, admissionHash)
      await verifyComparison(manifestPath, trustedHash)
      const childReceipt = await createDispatchReceipt(join(output, `${c.id}-dispatch.json`), m, {
        manifestHash: trustedHash,
        admissionPath,
        admissionHash,
        kind: "case",
        subject: c.subject,
        input,
        output: artifact,
      })
      const argv = ownerArgs(m, artifact, m.path, trustedHash, "comparison-case.js", [
        m.binary,
        m.path,
        trustedHash,
        JSON.stringify(input),
        childReceipt.path,
        childReceipt.sha256,
      ])
      c.dispatchPath = childReceipt.path
      c.dispatchHash = childReceipt.sha256
      c.status = "dispatched"
      c.startedAt = new Date().toISOString()
      await persist()
      const receipt = await (hooks.dispatch ?? dispatchOwner)(
        argv,
        join(output, `${c.id}-driver.txt`),
        Date.parse(admission.deadline),
      )
      await serialize(join(output, `${c.id}-exit.json`), receipt, true)
      // Case input was frozen with status pending, never retroactively rewritten to dispatched.
      const planned = comparisonPlan(m).find((p) => p.id === c.id)
      if (!hooks.inspect)
        await verifyDispatchHistory(
          childReceipt.path,
          childReceipt.sha256,
          m,
          trustedHash,
          { kind: "case", subject: c.subject, input, output: artifact },
          receipt,
        )
      const fact = await (hooks.inspect ?? inspectComparisonCase)(
        m,
        planned,
        artifact,
        trustedHash,
        receipt,
      )
      await verifyComparison(manifestPath, trustedHash)
      if (receipt.interrupted || receipt.deadlineExpired)
        throw Error("interrupted/expired owner dispatch; effects not retried")
      await verifyNativeAdmission(m, trustedHash, admissionPath, admissionHash)
      if (performance.now() - started >= allowedMs)
        throw Error("frozen wave clock expired during dispatch")
      if (nonces.has(fact.hostNonce))
        throw Error("host nonce reused across prerequisites/subject/case")
      nonces.add(fact.hostNonce)
      c.status = fact.status
      c.hostNonce = fact.hostNonce
      c.samples = fact.samples
      c.failure = fact.failure
      if (fact.status === "operational-failure") throw Error(fact.failure)
      if (fact.status === "passed") {
        if (c.role === "holdout") holdouts[c.subject].push(...fact.rows)
        else timing[c.role].push(...fact.rows)
      }
      await persist()
    } catch (e) {
      c.status = "operational-failure"
      c.failure = String(e)
      index.failure = String(e)
      index.status = "failed"
      await persist()
      break
    }
  }
  try {
    await verifyComparison(manifestPath, trustedHash)
    if (!index.failure) {
      await verifyNativeAdmission(m, trustedHash, admissionPath, admissionHash)
      if (performance.now() - started >= allowedMs)
        throw Error("frozen wave clock expired before acceptance")
      index.status = cases.every((c) => c.status === "passed") ? "complete" : "incomplete"
      if (index.status === "complete")
        index.summary = summarizeComparison(
          m,
          timing.baseline,
          timing.calibration,
          timing.candidate,
          holdouts,
        )
    }
  } catch (e) {
    index.status = "failed"
    index.failure = String(e)
    index.summary = null
  }
  index.outcomes = Object.fromEntries(
    [
      "passed",
      "resource-censored",
      "not-admitted",
      "operational-failure",
      "pending",
      "dispatched",
    ].map((status) => [status, cases.filter((c) => c.status === status).length]),
  )
  await persist()
  return index
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, config] = process.argv.slice(2)
  if (!["prerequisites", "run"].includes(mode) || !config || process.env.AI_SOCIETY_SCRATCH_RUN)
    throw Error(
      "Outside heavy-job: comparison-controller.js prerequisites|run CONFIG_JSON; explicit native admission required",
    )
  const options = JSON.parse(config)
  options.output = resolve(options.output)
  if (mode === "prerequisites") {
    const result = await runPrerequisites(options)
    console.log(JSON.stringify(result))
    if (result.status !== "passed") process.exitCode = 1
  } else {
    const result = await runComparison(options)
    console.log(JSON.stringify(result.outcomes))
    if (result.status !== "complete") process.exitCode = 1
  }
}
