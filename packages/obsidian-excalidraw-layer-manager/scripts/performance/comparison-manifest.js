// Controller-owned comparison lineage, separate from AK5583 baseline/recovery locks.
// Cooperative same-UID byte authentication, not a signature or malicious-code sandbox.
import { randomUUID } from "node:crypto"
import { access, readFile, realpath, writeFile } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"
import { validateComparisonPacket } from "./comparison-packet.js"
import { bytesHash, createFreeze, fileHash, treeInventory, verifyTree } from "./native-freeze.js"
import { NATIVE_POLICY } from "./native-policy.js"
import { RESOURCE_LIMITS } from "./native-safety.js"
import { assertChangedNativeSubject, operationsForShape } from "./native-summary.js"

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..")
const repoRoot = resolve(packageRoot, "../..")
export const COMPARISON_PROTOCOL = {
  schema: "ak6425-bounded-protocol-v1",
  native: NATIVE_POLICY,
  resources: RESOURCE_LIMITS,
  cycles: 12,
  warmups: 2,
  postWarmupSamples: 10,
  semanticHoldoutCycles: 1,
  rule: "serial timing; three independent matched-seed processes per role/workload; semantic holdouts are not timing confirmation; no overall win",
}
export const COMPARISON_WORKLOADS = [
  ...NATIVE_POLICY.shapes.map((shape) => ({ size: 1000, shape })),
  ...["ten", "nested8", "skewed"].map((shape) => ({ size: 10000, shape })),
]
export function equal(actual, expected, label) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw Error(label)
}
async function absent(path) {
  try {
    await access(path)
  } catch (e) {
    if (e.code === "ENOENT") return
    throw e
  }
  throw Error(`already exists/consumed: ${path}`)
}
export async function buildComparisonSubject(root) {
  return (
    await build({
      entryPoints: [join(root, "src/main.ts")],
      bundle: true,
      write: false,
      platform: "browser",
      format: "iife",
      target: ["es2022"],
      legalComments: "none",
      sourcemap: false,
      charset: "utf8",
    })
  ).outputFiles[0].text
}
async function subjectIdentity(root) {
  const source = await treeInventory(join(root, "src"))
  const lock = await fileHash(join(root, "../../package-lock.json"))
  const script = await buildComparisonSubject(root)
  return {
    source,
    lock,
    sourceHash: bytesHash(JSON.stringify({ source, lock })),
    scriptHash: bytesHash(script),
  }
}
export async function createComparison(output, { control, candidate, executable, task }) {
  if (![5622, 6425].includes(task)) throw Error("explicit comparison owner task required")
  const path = resolve(output)
  if (path !== join(await realpath(dirname(path)), path.split("/").at(-1)))
    throw Error("canonical manifest path required")
  if (
    path.startsWith(`${join(packageRoot, "scripts/performance")}/`) ||
    path.startsWith(`${join(packageRoot, "test/performance")}/`)
  )
    throw Error("manifest must be outside evaluator/test inventory")
  await absent(path)
  const frozen = await createFreeze(executable)
  const shared = {
    identities: {
      evaluator: frozen.identities.evaluator,
      tests: frozen.identities.tests,
      lock: frozen.identities.lock,
      hostSeed: frozen.identities.hostSeed,
    },
    binaryHash: frozen.binaryHash,
    appAsarHash: frozen.appAsarHash,
  }
  const identities = {}
  for (const [name, root] of Object.entries({ control, candidate })) {
    identities[name] = {
      root: await realpath(root),
      ...(await subjectIdentity(await realpath(root))),
    }
    equal(
      identities[name].lock,
      shared.identities.lock,
      "subject dependency lock differs from evaluator",
    )
    await absent(`${path}.${name}.json`)
  }
  assertChangedNativeSubject(identities.control, identities.candidate)
  const id = randomUUID(),
    subjects = {}
  for (const name of ["control", "candidate"]) {
    const lockPath = `${path}.${name}.json`
    const subject = {
      schema: "ak6425-comparison-subject-v1",
      id: randomUUID(),
      comparisonId: id,
      manifestPath: path,
      path: lockPath,
      subject: name,
      ...identities[name],
      shared,
      protocol: COMPARISON_PROTOCOL,
    }
    const bytes = `${JSON.stringify(subject, null, 2)}\n`
    await writeFile(lockPath, bytes, { flag: "wx" })
    subjects[name] = {
      path: lockPath,
      sha256: bytesHash(bytes),
      root: subject.root,
      sourceHash: subject.sourceHash,
      scriptHash: subject.scriptHash,
    }
  }
  const manifest = {
    schema: "ak6425-native-comparison-v1",
    id,
    path,
    task,
    binary: frozen.binary,
    shared,
    protocol: COMPARISON_PROTOCOL,
    workloads: COMPARISON_WORKLOADS,
    subjects,
  }
  const bytes = `${JSON.stringify(manifest, null, 2)}\n`
  await writeFile(path, bytes, { flag: "wx" })
  return { path, sha256: bytesHash(bytes) }
}
export async function verifyComparison(path, trustedHash) {
  const bytes = await readFile(path)
  if (bytesHash(bytes) !== trustedHash) throw Error("trusted comparison manifest hash mismatch")
  const m = JSON.parse(bytes)
  if (m.schema !== "ak6425-native-comparison-v1" || ![5622, 6425].includes(m.task))
    throw Error("comparison schema/task required")
  if ((await realpath(path)) !== m.path)
    throw Error("comparison manifest path mismatch; copying locks is not recovery")
  equal(m.protocol, COMPARISON_PROTOCOL, "frozen comparison protocol changed")
  equal(m.workloads, COMPARISON_WORKLOADS, "bounded nine-workload set changed")
  await verifyTree(join(packageRoot, "scripts/performance"), m.shared.identities.evaluator)
  await verifyTree(join(packageRoot, "test/performance"), m.shared.identities.tests)
  equal(
    await fileHash(join(repoRoot, "package-lock.json")),
    m.shared.identities.lock,
    "evaluator dependency drift",
  )
  equal(
    await fileHash(join(repoRoot, "apps/lab-vault/testing.md")),
    m.shared.identities.hostSeed.drawing,
    "host drawing drift",
  )
  equal(
    await fileHash(
      join(repoRoot, "apps/lab-vault/.obsidian/plugins/obsidian-excalidraw-plugin/data.json"),
    ),
    m.shared.identities.hostSeed.settings,
    "host settings drift",
  )
  equal(await realpath(m.binary), m.binary, "binary path drift")
  equal(await fileHash(m.binary), m.shared.binaryHash, "binary drift")
  equal(
    await fileHash(join(dirname(m.binary), "resources/obsidian.asar")),
    m.shared.appAsarHash,
    "app archive drift",
  )
  equal(Object.keys(m.subjects), ["control", "candidate"], "subject inventory changed")
  for (const name of ["control", "candidate"]) {
    const ref = m.subjects[name]
    if (ref.path !== `${m.path}.${name}.json` || (await realpath(ref.path)) !== ref.path)
      throw Error("subject lock path mismatch")
    const lockBytes = await readFile(ref.path)
    if (bytesHash(lockBytes) !== ref.sha256) throw Error("subject lock hash mismatch")
    const lock = JSON.parse(lockBytes)
    if (
      lock.schema !== "ak6425-comparison-subject-v1" ||
      lock.comparisonId !== m.id ||
      lock.manifestPath !== m.path ||
      lock.path !== ref.path ||
      lock.subject !== name
    )
      throw Error("cross-comparison subject lock binding differs")
    equal(lock.shared, m.shared, "shared evaluator differs across subjects")
    equal(lock.protocol, m.protocol, "subject protocol differs")
    equal(lock.root, ref.root, "subject root differs")
    equal(await realpath(ref.root), ref.root, "subject root identity differs")
    const current = await subjectIdentity(ref.root)
    for (const key of ["source", "lock", "sourceHash", "scriptHash"])
      equal(current[key], lock[key], `subject ${key} drift`)
    equal(current.lock, m.shared.identities.lock, "subject dependency drift")
    equal(current.sourceHash, ref.sourceHash, "subject source reference differs")
    equal(current.scriptHash, ref.scriptHash, "subject script reference differs")
  }
  assertChangedNativeSubject(m.subjects.control, m.subjects.candidate)
  return m
}
export async function reserveComparison(path, trustedHash, output = null) {
  const m = await verifyComparison(path, trustedHash)
  const markers = [m.path, ...Object.values(m.subjects).map((s) => s.path)].map(
    (p) => `${p}.comparison-use.json`,
  )
  for (const marker of markers) await absent(marker)
  // A crash/partial reservation consumes the lineage. No deletion, copy, resume or retry route.
  for (const marker of markers)
    await writeFile(
      marker,
      JSON.stringify({
        schema: "ak6425-comparison-use-v1",
        id: m.id,
        trustedHash,
        output,
        at: new Date().toISOString(),
      }) + "\n",
      { flag: "wx" },
    )
  return m
}
export function comparisonPlan(m) {
  equal(m.workloads, COMPARISON_WORKLOADS, "bounded workload plan differs")
  equal(m.protocol, COMPARISON_PROTOCOL, "comparison protocol differs")
  const plan = []
  for (const { size, shape } of m.workloads) {
    for (const [pass, seed] of NATIVE_POLICY.trainingSeeds.entries()) {
      const roles =
        pass % 2
          ? ["candidate", "calibration", "baseline"]
          : ["baseline", "calibration", "candidate"]
      for (const role of roles) {
        const subject = role === "candidate" ? "candidate" : "control"
        plan.push({
          id: `${subject}-${size}-${shape}-${seed}-${role}-${pass}`,
          subject,
          role,
          size,
          shape,
          seed,
          pass,
          cycles: m.protocol.cycles,
          operations: operationsForShape(shape),
          status: "pending",
        })
      }
    }
    for (const seed of NATIVE_POLICY.holdoutSeeds)
      for (const subject of ["control", "candidate"])
        plan.push({
          id: `${subject}-${size}-${shape}-${seed}-holdout-0`,
          subject,
          role: "holdout",
          size,
          shape,
          seed,
          pass: 0,
          cycles: m.protocol.semanticHoldoutCycles,
          operations: operationsForShape(shape),
          status: "pending",
        })
  }
  return plan
}
export function validateComparisonEnvelopes(m, subject, role, rows) {
  const plan = comparisonPlan(m).filter((c) => c.subject === subject && c.role === role)
  if (!plan.length) throw Error("subject role mismatch")
  const required = new Map()
  for (const c of plan)
    for (let index = 0; index < c.cycles; index++)
      for (const operation of c.operations) required.set(`${c.id}/${index}/${operation}`, c)
  if (!Array.isArray(rows) || rows.length !== required.size)
    throw Error("incomplete/missing bounded comparison cells")
  const spec = m.subjects[subject],
    hosts = new Map(),
    processes = new Map()
  for (const e of rows) {
    if (
      e.role !== role ||
      e.sourceHash !== spec.sourceHash ||
      e.scriptHash !== spec.scriptHash ||
      e.lockHash !== spec.sha256
    )
      throw Error("comparison subject/role/provenance mismatch")
    const key = `${e.processPass}/${e.index}/${e.cell.operation}`,
      c = required.get(key)
    if (!c || e.cell.size !== c.size || e.cell.shape !== c.shape || e.cell.seed !== c.seed)
      throw Error("unknown/duplicate bounded cell sequence")
    required.delete(key)
    if (typeof e.hostNonce !== "string" || e.hostNonce.length < 16)
      throw Error("native host nonce required")
    if (
      (hosts.has(e.hostNonce) && hosts.get(e.hostNonce) !== c.id) ||
      (processes.has(c.id) && processes.get(c.id) !== e.hostNonce)
    )
      throw Error("independent process host nonce reused/changed")
    hosts.set(e.hostNonce, c.id)
    processes.set(c.id, e.hostNonce)
    validateComparisonPacket(e.packet)
    if (
      e.packet.operation !== e.cell.operation ||
      e.packet.index !== e.index ||
      e.packet.counts.scene !== c.size
    )
      throw Error("packet operation/index/scene differs")
  }
  if (required.size) throw Error("missing comparison cells")
  return rows
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, output, arg, candidate, executable, task] = process.argv.slice(2)
  if (mode === "create")
    console.log(
      JSON.stringify(
        await createComparison(output, { control: arg, candidate, executable, task: Number(task) }),
      ),
    )
  else if (mode === "verify") console.log(JSON.stringify(await verifyComparison(output, arg)))
  else
    throw Error(
      "comparison-manifest.js create NEW_JSON CONTROL_PACKAGE CANDIDATE_PACKAGE EXECUTABLE TASK | verify JSON TRUSTED_SHA",
    )
}
