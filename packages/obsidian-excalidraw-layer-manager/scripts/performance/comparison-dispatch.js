// One-use child invocation receipt, NOT a candidate lifecycle permit or authorization issuer.
import { readFile, realpath, writeFile } from "node:fs/promises"
import { dirname, resolve } from "node:path"
import { verifyNativeAdmission } from "./comparison-admission.js"
import { equal } from "./comparison-manifest.js"
import { bytesHash } from "./native-freeze.js"

export async function createDispatchReceipt(path, m, options) {
  const admission = await verifyNativeAdmission(
    m,
    options.manifestHash,
    options.admissionPath,
    options.admissionHash,
  )
  const receipt = {
    schema: "ak6425-child-dispatch-v1",
    comparisonId: m.id,
    task: m.task,
    path: resolve(path),
    ...options,
    deadline: admission.deadline,
  }
  const bytes = JSON.stringify(receipt, null, 2) + "\n"
  await writeFile(path, bytes, { flag: "wx" })
  return { path: resolve(path), sha256: bytesHash(bytes) }
}
export async function consumeDispatchReceipt(path, trustedHash, m, manifestHash, expected) {
  const bytes = await readFile(path)
  equal(bytesHash(bytes), trustedHash, "trusted child dispatch hash differs")
  const r = JSON.parse(bytes)
  if (
    r.schema !== "ak6425-child-dispatch-v1" ||
    r.comparisonId !== m.id ||
    r.task !== m.task ||
    r.manifestHash !== manifestHash ||
    (await realpath(path)) !== r.path
  )
    throw Error("child dispatch lineage/path/subject differs")
  for (const key of ["kind", "subject", "input", "output"])
    equal(r[key], expected[key], `child dispatch ${key} differs`)
  const root = await realpath(dirname(r.output))
  if (dirname(r.path) !== root || resolve(r.output) !== r.output)
    throw Error("child dispatch must belong to exact output root")
  const markerPath = `${m.path}.${r.kind === "case" ? "comparison" : "prerequisite"}-use.json`
  const marker = JSON.parse(await readFile(markerPath, "utf8"))
  equal(marker.id, m.id, "controller invocation reservation differs")
  equal(marker.trustedHash, manifestHash, "controller reservation hash differs")
  equal(marker.output, root, "controller reserved output root differs")
  const admission = await verifyNativeAdmission(m, manifestHash, r.admissionPath, r.admissionHash)
  equal(r.deadline, admission.deadline, "child deadline differs from frozen admission")
  // Failed startup, interruption or timeout leaves this consumed. Never delete/copy/retry.
  await writeFile(
    `${r.path}.used.json`,
    JSON.stringify({
      schema: "ak6425-child-dispatch-use-v1",
      trustedHash,
      at: new Date().toISOString(),
    }) + "\n",
    { flag: "wx" },
  )
  return r
}
export async function verifyDispatchHistory(path, trustedHash, m, manifestHash, expected, exit) {
  const bytes = await readFile(path)
  equal(bytesHash(bytes), trustedHash, "dispatch history hash differs")
  const r = JSON.parse(bytes),
    used = JSON.parse(await readFile(`${path}.used.json`, "utf8"))
  if (
    r.schema !== "ak6425-child-dispatch-v1" ||
    r.comparisonId !== m.id ||
    r.task !== m.task ||
    r.manifestHash !== manifestHash ||
    (await realpath(path)) !== r.path
  )
    throw Error("dispatch history lineage differs")
  for (const key of ["kind", "subject", "input", "output"])
    equal(r[key], expected[key], `dispatch history ${key} differs`)
  if (used.schema !== "ak6425-child-dispatch-use-v1" || used.trustedHash !== trustedHash)
    throw Error("used child dispatch receipt required")
  const admissionBytes = await readFile(r.admissionPath)
  equal(bytesHash(admissionBytes), r.admissionHash, "historical admission hash differs")
  const a = JSON.parse(admissionBytes),
    start = Date.parse(used.at),
    end = Date.parse(exit.completedAt),
    origin = Date.parse(a.clockOrigin),
    deadline = Date.parse(a.deadline)
  if (
    a.schema !== "ak6425-native-admission-v1" ||
    a.comparisonId !== m.id ||
    a.manifestHash !== manifestHash ||
    a.task !== m.task ||
    a.authentication !== "resolved" ||
    a.focus !== "exclusive" ||
    a.heavyJob !== "owner-admitted" ||
    !a.operatorAuthorization?.trim() ||
    a.deadline !== r.deadline ||
    ![start, end, origin, deadline].every(Number.isFinite) ||
    deadline - origin > 6 * 3600000 ||
    start < origin ||
    start >= deadline ||
    end < start ||
    end >= deadline ||
    exit.deadlineExpired !== false ||
    exit.interrupted !== false
  )
    throw Error("expired/interrupted dispatch history or authorization differs")
  return r
}
export function deadlineGuard(deadline, onExpiry, clock = {}) {
  const wall = clock.wall ?? Date.now,
    mono = clock.mono ?? (() => performance.now())
  const set = clock.set ?? setTimeout,
    clear = clock.clear ?? clearTimeout
  const limit = Number.isFinite(deadline) ? deadline : Date.parse(deadline)
  const remaining = limit - wall(),
    start = mono()
  let expired = false
  const expire = () => {
    if (!expired) {
      expired = true
      onExpiry()
    }
  }
  const assert = () => {
    if (expired || wall() >= limit || mono() - start >= remaining) {
      expire()
      throw Error("frozen native deadline expired; no replay")
    }
  }
  if (!Number.isFinite(limit) || remaining <= 0) {
    expire()
    throw Error("frozen native deadline expired")
  }
  const timer = set(expire, remaining)
  return {
    assert,
    dispose: () => clear(timer),
    get expired() {
      return expired
    },
  }
}
