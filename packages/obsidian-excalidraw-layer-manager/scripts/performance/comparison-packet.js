// Additive v1 comparison boundary. Historical v2 packets/locks are never reinterpreted.
import { validateNativePacket } from "./native-packet.js"

export function focusTelemetry(packet) {
  const f = packet?.focus
  if (
    !f ||
    typeof f.input !== "boolean" ||
    typeof f.completion !== "boolean" ||
    typeof f.blurObserved !== "boolean" ||
    typeof packet.lostFocus !== "boolean" ||
    !["visible", "hidden"].includes(f.visibility) ||
    f.blurObserved !== packet.lostFocus
  )
    throw Error("missing or contradictory focus/lostFocus telemetry")
  return f
}
export function validateFailureFocus(packet) {
  if (packet?.status !== "failed" || packet.native !== true) throw Error("native failure required")
  focusTelemetry(packet)
  return packet
}
export function validateComparisonMetadata(packet) {
  const f = focusTelemetry(packet)
  if (
    packet.native !== true ||
    packet.status !== "passed" ||
    !f.input ||
    !f.completion ||
    f.blurObserved ||
    f.visibility !== "visible"
  )
    throw Error("successful native comparison requires consistent focused visible interval")
  if (
    packet.inputPhase !== "post-requestAnimationFrame" ||
    !Number.isFinite(packet.timerQuantumMs) ||
    packet.timerQuantumMs <= 0
  )
    throw Error("native phase/clock metadata required")
  for (const name of ["scene", "rows", "selected"])
    if (!Number.isSafeInteger(packet.counts?.[name]) || packet.counts[name] < 0)
      throw Error("native count metadata required")
  for (const name of ["scene", "rows", "selection"])
    if (!/^[a-f0-9]{64}$/.test(packet.beforeHashes?.[name]))
      throw Error("native before-state metadata required")
  const t = packet.timing
  if (!t || !Array.isArray(t.renderOpportunities) || t.renderOpportunities.length < 2)
    throw Error("native render metadata required")
  let previous = 0
  for (const value of [
    t.inputSync,
    t.promiseComplete,
    t.settlement,
    ...t.renderOpportunities,
    t.renderOpportunity,
  ]) {
    if (!Number.isFinite(value) || value < previous) throw Error("native timing metadata required")
    previous = value
  }
  return packet
}
export function validateComparisonPacket(packet) {
  validateComparisonMetadata(packet)
  return validateNativePacket(packet)
}
