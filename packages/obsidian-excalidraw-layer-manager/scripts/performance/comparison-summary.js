// Bounded comparison v1; all old statistical thresholds are retained, never an overall win.

import { validateComparisonEnvelopes } from "./comparison-manifest.js"
import { CONTRACT } from "./evaluator-contract.mjs"
import { NATIVE_POLICY as P } from "./native-policy.js"

const metrics = CONTRACT.rules.metrics
const key = (e) => `${e.cell.size}/${e.cell.shape}/${e.cell.seed}/${e.cell.operation}`
function stats(values) {
  const s = [...values].sort((a, b) => a - b),
    mid = Math.floor(s.length / 2)
  return {
    median: s.length % 2 ? s[mid] : s[mid - 1] / 2 + s[mid] / 2,
    p95: s[Math.ceil(0.95 * s.length) - 1],
  }
}
function mean(values) {
  let sum = 0,
    correction = 0
  for (const value of values) {
    const adjusted = value - correction,
      next = sum + adjusted
    correction = next - sum - adjusted
    sum = next
  }
  return sum / values.length
}
function summarize(m, subject, role, rows) {
  validateComparisonEnvelopes(m, subject, role, rows)
  const grouped = new Map()
  for (const e of rows) {
    const group = grouped.get(key(e)) ?? []
    group.push(e)
    grouped.set(key(e), group)
  }
  return new Map(
    [...grouped].map(([k, group]) => [
      k,
      {
        cell: group[0].cell,
        maxQuantum: Math.max(...group.map((e) => e.packet.timerQuantumMs)),
        metrics: Object.fromEntries(
          metrics.map((metric) => [
            metric,
            stats(
              group
                .filter((e) => e.index >= m.protocol.warmups)
                .map((e) => e.packet.timing[metric]),
            ),
          ]),
        ),
      },
    ]),
  )
}
export function summarizeComparison(m, baseline, calibration, candidate, holdouts) {
  const b = summarize(m, "control", "baseline", baseline),
    control = summarize(m, "control", "calibration", calibration),
    c = summarize(m, "candidate", "candidate", candidate)
  validateComparisonEnvelopes(m, "control", "holdout", holdouts?.control)
  validateComparisonEnvelopes(m, "candidate", "holdout", holdouts?.candidate)
  const hosts = new Map()
  for (const e of [
    ...baseline,
    ...calibration,
    ...candidate,
    ...holdouts.control,
    ...holdouts.candidate,
  ]) {
    if (hosts.has(e.hostNonce) && hosts.get(e.hostNonce) !== e.processPass)
      throw Error("host nonce reused across independent subjects/roles/holdouts")
    hosts.set(e.hostNonce, e.processPass)
  }
  const cells = [],
    noiseLogs = [],
    ratioLogs = []
  for (const [k, base] of b) {
    const ctl = control.get(k),
      next = c.get(k),
      reasons = [],
      floors = {},
      budgets = {},
      catastrophicP95Budgets = {}
    const quantum = Math.max(base.maxQuantum, ctl.maxQuantum)
    for (const metric of metrics) {
      const bm = base.metrics[metric],
        cm = ctl.metrics[metric],
        nm = next.metrics[metric]
      floors[metric] = Math.max(P.absoluteFloorsMs[metric], P.minimumTimerQuanta * quantum)
      budgets[metric] = Math.max(floors[metric], P.maxRegressionFraction * bm.median)
      catastrophicP95Budgets[metric] = Math.max(
        P.p95Catastrophic.absoluteMs,
        P.p95Catastrophic.fraction * bm.p95,
      )
      if (
        Math.abs(cm.median - bm.median) > budgets[metric] ||
        cm.p95 - bm.p95 > catastrophicP95Budgets[metric]
      )
        reasons.push(`${metric}: control outside frozen budget`)
      if (
        nm.median - bm.median > budgets[metric] ||
        nm.p95 - bm.p95 > catastrophicP95Budgets[metric]
      )
        throw Error(`candidate exceeded frozen budget: ${k} ${metric}`)
    }
    if (next.maxQuantum > quantum) reasons.push("candidate timer quantum coarser than controls")
    const isPrimary =
      P.primarySizes.includes(base.cell.size) && P.primaryOperations.includes(base.cell.operation)
    const bm = base.metrics[P.primaryMetric].median,
      cm = ctl.metrics[P.primaryMetric].median,
      nm = next.metrics[P.primaryMetric].median,
      floor = floors[P.primaryMetric]
    const ratio = nm > bm || bm - nm > floor ? Math.max(nm, floor) / Math.max(bm, floor) : 1
    if (isPrimary) {
      noiseLogs.push(Math.log1p(Math.abs(cm - bm) / Math.max(bm, floor)))
      ratioLogs.push(Math.log(ratio))
    }
    cells.push({
      cell: base.cell,
      isPrimary,
      baseline: base.metrics,
      calibration: ctl.metrics,
      candidate: next.metrics,
      floors,
      budgets,
      catastrophicP95Budgets,
      floorAdjustedRatio: ratio,
      reasons,
      status: reasons.length ? "inconclusive" : "within-budget",
    })
  }
  if (!ratioLogs.length) throw Error("fixed bounded primary set empty")
  const primaryNoise = Math.expm1(mean(noiseLogs)),
    threshold = Math.max(P.practicalImprovementFraction, P.noiseMultiplier * primaryNoise)
  const aggregateRatio = Math.exp(mean(ratioLogs)),
    aggregateGain = 1 - aggregateRatio
  return {
    schema: "ak6425-bounded-summary-v1",
    status: cells.some((cell) => cell.reasons.length)
      ? "inconclusive"
      : aggregateGain > threshold
        ? "confirmation-required"
        : "no-win",
    workloadCount: m.workloads.length,
    processCount: hosts.size,
    primaryCellCount: ratioLogs.length,
    aggregateRatio,
    aggregateGain,
    primaryNoise,
    threshold,
    cells,
    holdoutTimingConfirmed: false,
    requiredHoldoutTimingGate: P.holdoutRequirement,
    scope: "approved nine-workload subset only; not historical full-grid proof",
  }
}
