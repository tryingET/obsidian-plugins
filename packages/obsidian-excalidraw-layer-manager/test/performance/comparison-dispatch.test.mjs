import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { access, mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { test } from "node:test"
import { dispatchOwner } from "../../scripts/performance/comparison-controller.js"
import {
  consumeDispatchReceipt,
  createDispatchReceipt,
  deadlineGuard,
} from "../../scripts/performance/comparison-dispatch.js"
import { comparisonPlan } from "../../scripts/performance/comparison-manifest.js"
import { bytesHash } from "../../scripts/performance/native-freeze.js"
import { fixture } from "./comparison-fixture.mjs"

async function setup() {
  const f = await fixture(),
    outputRoot = join(f.root, "dispatch")
  await mkdir(outputRoot)
  const data = {
    schema: "ak6425-native-admission-v1",
    comparisonId: f.manifest.id,
    manifestHash: f.receipt.sha256,
    task: f.manifest.task,
    operatorAuthorization: "SYNTHETIC ONLY",
    authentication: "resolved",
    focus: "exclusive",
    heavyJob: "owner-admitted",
    clockOrigin: new Date(Date.now() - 1000).toISOString(),
    deadline: new Date(Date.now() + 60000).toISOString(),
  }
  const admissionPath = join(f.root, "admission.json"),
    bytes = JSON.stringify(data)
  await writeFile(admissionPath, bytes)
  const c = comparisonPlan(f.manifest)[0],
    input = { ...c, previousSizes: [], pilotPassed: true }
  const expected = { kind: "case", subject: c.subject, input, output: join(outputRoot, c.id) }
  const options = {
    manifestHash: f.receipt.sha256,
    admissionPath,
    admissionHash: bytesHash(bytes),
    ...expected,
  }
  await writeFile(
    `${f.output}.comparison-use.json`,
    JSON.stringify({ id: f.manifest.id, trustedHash: f.receipt.sha256, output: outputRoot }),
  )
  return { ...f, expected, options, outputRoot, admissionPath, data }
}
test("actual worker CLIs refuse missing one-use receipt before any host or output is created", async () => {
  const f = await setup()
  const scripts = new URL("../../scripts/performance/", import.meta.url).pathname
  const jobs = [
    [
      "comparison-case.js",
      [
        f.expected.output,
        f.manifest.binary,
        f.output,
        f.receipt.sha256,
        JSON.stringify(f.expected.input),
      ],
    ],
    [
      "comparison-prerequisite.js",
      [join(f.outputRoot, "pilot"), f.output, f.receipt.sha256, "control", "pilot"],
    ],
  ]
  for (const [script, args] of jobs) {
    const result = spawnSync(process.execPath, [join(scripts, script), ...args], {
      env: { ...process.env, AI_SOCIETY_SCRATCH_RUN: "SYNTHETIC TEST ONLY" },
      encoding: "utf8",
    })
    assert.equal(result.status, 1)
    assert.match(result.stderr, /Use admitted comparison-controller/)
    await assert.rejects(access(args[0]), /ENOENT/)
  }
})
test("one-use dispatch binds subject/case/output/admission and rejects repeat/cross-subject", async () => {
  const f = await setup(),
    path = join(f.outputRoot, "ticket.json")
  const receipt = await createDispatchReceipt(path, f.manifest, f.options)
  await assert.rejects(
    consumeDispatchReceipt(path, receipt.sha256, f.manifest, f.receipt.sha256, {
      ...f.expected,
      subject: "candidate",
    }),
    /dispatch|subject/,
  )
  const accepted = await consumeDispatchReceipt(
    path,
    receipt.sha256,
    f.manifest,
    f.receipt.sha256,
    f.expected,
  )
  assert.equal(accepted.deadline, f.data.deadline)
  await assert.rejects(
    consumeDispatchReceipt(path, receipt.sha256, f.manifest, f.receipt.sha256, f.expected),
    /exist|consum/,
  )
})
test("missing or expired dispatch admission rejects before worker effects", async () => {
  const f = await setup(),
    path = join(f.outputRoot, "ticket.json")
  await assert.rejects(
    consumeDispatchReceipt(path, "x", f.manifest, f.receipt.sha256, f.expected),
    /ENOENT/,
  )
  const receipt = await createDispatchReceipt(path, f.manifest, f.options)
  f.data.deadline = new Date(Date.now() - 1).toISOString()
  await writeFile(f.admissionPath, JSON.stringify(f.data))
  await assert.rejects(
    consumeDispatchReceipt(path, receipt.sha256, f.manifest, f.receipt.sha256, f.expected),
    /admission|hash/,
  )
})
test("deadline guard expires once and teardown is invoked even with backward wall time", async () => {
  let wall = 1000,
    monotonic = 0,
    timer,
    calls = 0
  const guard = deadlineGuard(
    1100,
    () => {
      calls++
    },
    {
      wall: () => wall,
      mono: () => monotonic,
      set: (fn) => {
        timer = fn
        return 1
      },
      clear() {},
    },
  )
  wall = 500
  monotonic = 101
  assert.throws(() => guard.assert(), /deadline/)
  assert.equal(calls, 1)
  timer()
  assert.equal(calls, 1)
  guard.dispose()
})
test("real local test child is signaled on expiry and its teardown receipt retained; not native proof", async () => {
  const f = await fixture(),
    teardown = join(f.root, "test-child-teardown.txt")
  const code = `process.on('SIGTERM',()=>{require('node:fs').writeFileSync(${JSON.stringify(teardown)},'stopped');process.exit(0)});setInterval(()=>{},1000)`
  const receipt = await dispatchOwner(["-e", code], join(f.root, "driver.txt"), Date.now() + 500, {
    command: process.execPath,
  })
  assert.equal(receipt.deadlineExpired, true)
  assert.equal(receipt.code, 0)
  assert.equal(await readFile(teardown, "utf8"), "stopped")
})
