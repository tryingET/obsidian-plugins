// One fresh bounded comparison process. Only the separately admitted comparison controller dispatches.
import { appendFile, cp, mkdir, mkdtemp, readdir, readFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { consumeDispatchReceipt, deadlineGuard } from "./comparison-dispatch.js"
import {
  buildComparisonSubject,
  comparisonPlan,
  equal,
  verifyComparison,
} from "./comparison-manifest.js"
import { validateComparisonPacket } from "./comparison-packet.js"
import {
  expectedFrontOrder,
  expectedRows,
  makeDescriptors,
  sceneProjection,
} from "./native-fixture.js"
import { json, launchHost, resources } from "./native-host.js"
import { prepareNativeCase, runNativeOperation } from "./native-page.js"
import { admitSize, RESOURCE_LIMITS } from "./native-safety.js"
import { settleUntilStable } from "./native-settlement.js"
import { operationsForShape } from "./native-summary.js"

const [
  outputArg,
  executable,
  manifestPath,
  comparisonHash,
  configJson,
  dispatchPath,
  dispatchHash,
] = process.argv.slice(2)
if (
  !outputArg ||
  !executable ||
  !manifestPath ||
  !comparisonHash ||
  !configJson ||
  !dispatchPath ||
  !dispatchHash ||
  !process.env.AI_SOCIETY_SCRATCH_RUN
)
  throw Error("Use admitted comparison-controller.js through heavy-job")
const input = JSON.parse(configJson)
const manifest = await verifyComparison(manifestPath, comparisonHash)
const planned = comparisonPlan(manifest).find((c) => c.id === input.id)
if (!planned) throw Error("unfrozen bounded comparison case")
const { previousSizes, pilotPassed, ...declared } = input
equal(declared, planned, "case declaration differs from frozen comparison plan")
equal(executable, manifest.binary, "comparison executable differs")
const marker = JSON.parse(await readFile(`${manifestPath}.comparison-use.json`, "utf8"))
equal(marker.id, manifest.id, "comparison reservation required")
equal(marker.trustedHash, comparisonHash, "comparison reservation hash differs")
const frozen = manifest.subjects[input.subject],
  lockHash = frozen.sha256
const samples = input.cycles
const output = resolve(outputArg)
const invocation = await consumeDispatchReceipt(
  dispatchPath,
  dispatchHash,
  manifest,
  comparisonHash,
  { kind: "case", subject: input.subject, input, output },
)
await mkdir(output)
const root = await mkdtemp(join(process.env.TMPDIR, "ak6425-comparison-case-"))
let host,
  cleanup,
  failure,
  monitor,
  guard,
  monitorBusy = false,
  resourceFailure = null
const envelopes = []
const startupAbort = new AbortController()
let interrupted = null
const interrupt = (signal) => {
  interrupted = signal
  resourceFailure = `interrupted: ${signal}`
  startupAbort.abort(signal)
  if (host) void host.stop()
}
const onTerm = () => interrupt("SIGTERM"),
  onInt = () => interrupt("SIGINT")
process.on("SIGTERM", onTerm)
process.on("SIGINT", onInt)
try {
  guard = deadlineGuard(invocation.deadline, () => interrupt("deadline-expired"))
  guard.assert()
  await verifyComparison(manifestPath, comparisonHash)
  if (interrupted) throw Error(interrupted)
  const script = await buildComparisonSubject(frozen.root)
  if (interrupted) throw Error(interrupted)
  host = await launchHost(root, executable, script, guard.assert, startupAbort.signal)
  guard.assert()
  if (interrupted) throw Error(interrupted)
  if (host.owned.scriptHash !== frozen.scriptHash)
    throw Error("installed script differs from frozen subject")
  await json(join(root, "case-provenance.json"), {
    input,
    lockHash,
    comparisonHash,
    sourceHash: frozen.sourceHash,
    scriptHash: frozen.scriptHash,
    fixture: null,
    host: host.owned,
    resourcePolicy: RESOURCE_LIMITS,
  })
  const admission = {
    completedSizes: input.previousSizes,
    pilotPassed: input.pilotPassed,
    effect: "settled",
  }
  const initialResources = { at: new Date().toISOString(), ...(await resources(host.owned.pid)) }
  await appendFile(join(root, "resource-samples.jsonl"), `${JSON.stringify(initialResources)}\n`)
  await json(join(root, "resource-admission.json"), initialResources)
  // Pre-sample admission denial is operational, not a fabricated measured resource censor.
  admitSize(input.size, { ...admission, ...initialResources })
  const checkResources = async () => {
    if (monitorBusy || resourceFailure) return
    monitorBusy = true
    try {
      guard.assert()
      const snapshot = { at: new Date().toISOString(), ...(await resources(host.owned.pid)) }
      await appendFile(join(root, "resource-samples.jsonl"), JSON.stringify(snapshot) + "\n")
      if (
        snapshot.rssMiB >= RESOURCE_LIMITS.rssMiB ||
        snapshot.availableMiB < RESOURCE_LIMITS.availableMiB
      )
        throw Error("sampled native resource limit")
    } catch (error) {
      resourceFailure = String(error)
      await json(join(root, "resource-stop.json"), { error: resourceFailure }).catch(() => {})
      await host.stop()
    } finally {
      monitorBusy = false
    }
  }
  monitor = setInterval(() => void checkResources(), 1000)
  await checkResources()
  if (resourceFailure) throw Error(resourceFailure)
  const config = {
    size: input.size,
    shape: input.shape,
    seed: input.seed,
    output: root,
    retainFullFixture: false,
    timerQuantumMs: host.clock.timerQuantumMs,
  }
  const fixture = await host.evaluate(
    `(${prepareNativeCase.toString()})(${JSON.stringify(config)},${makeDescriptors.toString()},${expectedRows.toString()},${sceneProjection.toString()},${settleUntilStable.toString()},${expectedFrontOrder.toString()})`,
  )
  await json(join(root, "case-provenance.json"), {
    input,
    lockHash,
    comparisonHash,
    sourceHash: frozen.sourceHash,
    scriptHash: frozen.scriptHash,
    fixture,
    host: host.owned,
    resourcePolicy: RESOURCE_LIMITS,
  })
  for (let index = 0; index < samples; index++) {
    // Fixture reset is not timed. Never reuse a failed/indeterminate operation.
    await host.evaluate(
      `(async()=>{const b=globalThis.__AK5583;if(b.effect!=='settled'||b.runtime())throw Error('reset requires settled closed manager');b.api.updateScene({elements:structuredClone(b.initialElements),appState:{selectedElementIds:{},selectedGroupIds:{}},captureUpdate:'NEVER'});b.expanded=[];await b.frame();await b.frame();b.equal(b.digest(b.sceneProjection(b.api.getSceneElements())),b.fixture.nativeInitialHash,'reset scene');})()`,
    )
    for (const operation of operationsForShape(input.shape)) {
      guard.assert()
      if (resourceFailure) throw Error(resourceFailure)
      await host.focus()
      await json(join(root, "inflight.json"), {
        operation,
        index,
        state: "dispatched",
        effect: "indeterminate-until-response",
      })
      const packet = await host.evaluate(
        `(${runNativeOperation.toString()})(${JSON.stringify(operation)},${index})`,
      )
      validateComparisonPacket(packet)
      const envelope = {
        role: input.role,
        sourceHash: frozen.sourceHash,
        scriptHash: frozen.scriptHash,
        lockHash,
        cell: { size: input.size, shape: input.shape, seed: input.seed, operation },
        processPass: input.id,
        index,
        hostNonce: host.owned.nonce,
        packet,
      }
      envelopes.push(envelope)
      await appendFile(join(root, "envelopes.jsonl"), JSON.stringify(envelope) + "\n")
    }
    console.log(
      `${input.size}/${input.shape}/${input.seed}/${input.role}/${input.pass}: sample ${index + 1}/${samples}`,
    )
  }
  if (resourceFailure) throw Error(resourceFailure)
  await host.verifyInstalled()
  await verifyComparison(manifestPath, comparisonHash)
  guard.assert()
} catch (error) {
  failure = String(error)
  process.exitCode = 1
  await json(join(root, "failure.json"), {
    error: failure,
    resourceFailure,
    effect: "indeterminate until owned cleanup; no replay",
    at: new Date().toISOString(),
  }).catch(() => {})
} finally {
  clearInterval(monitor)
  while (monitorBusy) await new Promise((r) => setTimeout(r, 20))
  try {
    if (host) cleanup = await host.stop()
  } catch (error) {
    cleanup = { status: "indeterminate", error: String(error) }
  }
  if (!cleanup)
    cleanup = await readFile(join(root, "host-cleanup.json"), "utf8")
      .then(JSON.parse)
      .catch(() => ({ status: "indeterminate", reason: "no cleanup receipt" }))
  if (!["stopped", "already-absent"].includes(cleanup.status)) {
    failure ??= "cleanup not verified"
    process.exitCode = 1
  }
  if (resourceFailure) {
    failure ??= resourceFailure
    process.exitCode = 1
  }
  try {
    guard?.assert()
  } catch (e) {
    failure ??= String(e)
    process.exitCode = 1
  }
  guard?.dispose()
  const expected = samples * operationsForShape(input.shape).length
  if (envelopes.length !== expected) {
    failure ??= "incomplete native sample inventory"
    process.exitCode = 1
  }
  await json(join(root, "case-result.json"), {
    status: failure ? "failed" : "passed",
    input,
    comparisonHash,
    sourceHash: frozen.sourceHash,
    scriptHash: frozen.scriptHash,
    lockHash,
    expected,
    observed: envelopes.length,
    failure: failure ?? null,
    cleanup,
    resourceFailure,
  }).catch(() => {})
  for (const entry of await readdir(root, { withFileTypes: true }))
    if (entry.isFile()) await cp(join(root, entry.name), join(output, entry.name))
  console.log(`Retained ${output}`)
  process.off("SIGTERM", onTerm)
  process.off("SIGINT", onInt)
}
