// Read-only, independently pinned projection; the real host/heavy-job owners grant authority.
import { readJson } from "./comparison-evidence.js"
import { equal } from "./comparison-manifest.js"
import { fileHash } from "./native-freeze.js"
export async function verifyNativeAdmission(m, manifestHash, path, trustedHash) {
  equal(await fileHash(path), trustedHash, "trusted native admission hash differs")
  const a = await readJson(path),
    origin = Date.parse(a.clockOrigin),
    deadline = Date.parse(a.deadline)
  if (
    a.schema !== "ak6425-native-admission-v1" ||
    a.comparisonId !== m.id ||
    a.manifestHash !== manifestHash ||
    a.task !== m.task ||
    typeof a.operatorAuthorization !== "string" ||
    !a.operatorAuthorization.trim() ||
    a.authentication !== "resolved" ||
    a.focus !== "exclusive" ||
    a.heavyJob !== "owner-admitted" ||
    !Number.isFinite(origin) ||
    !Number.isFinite(deadline) ||
    deadline <= origin ||
    deadline - origin > 6 * 3600000 ||
    Date.now() < origin ||
    Date.now() >= deadline
  )
    throw Error(
      "fresh explicit host/authentication/focus/heavy-job admission and frozen bounded clock required",
    )
  return a
}
