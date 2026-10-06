---
summary: "AK6425 versioned, separately authenticated changed-subject comparison prerequisite; no native execution or campaign receipt."
read_when:
  - "Preparing an admitted AK5622 nine-workload comparison or inspecting AK6425 prerequisites."
type: "reference"
task_id: 6425
---

# Bounded native comparison — separate lineage v1

AK6425 provides scoped development work, **not native proof, campaign execution, task
completion or permission to publish**. The controller verified the worker-created ordinary
linked worktree at `20adc32cfb974fb65f5b1252deb8b9ec7c808b56`, branch
`ak6425-native-comparison-session-01a0f87e`. No product `src` file is changed.

Historical AK5583 evaluator locks, consumed recovery receipts, archives, dispositions and
limits remain historical. This route does not import their packets as changed-subject
controls, rewrite receipts, delete consumption markers or retry their failures. Its schema
is `ak6425-native-comparison-v1`, with two `ak6425-comparison-subject-v1` locks. The old
`native-packet.js`, `native-policy.js`, `native-summary.js`, freezes and recovery controllers
are untouched. The current shared `native-page.js` adds failure focus telemetry;
`native-host.js` accepts controller-built subject bytes and an invocation-deadline assertion.
These **new evaluator bytes need a new freeze**; old archives do not become compatible.

## Exact workload and process accounting

Only these tuples are permitted, in this order:

| Size | Shape |
| --- | --- |
| 1000 | ungrouped |
| 1000 | pairs |
| 1000 | ten |
| 1000 | giant |
| 1000 | nested8 |
| 1000 | skewed |
| 10000 | ten |
| 10000 | nested8 |
| 10000 | skewed |

Per tuple, the proposed plan has three baseline processes and three unchanged-calibration
processes for the control subject; three processes for the changed candidate; two separate
semantic-holdout processes for each subject. Thus **9 × (3 + 3 + 3 + 2 + 2) = 117 process
cases**: 81 timing processes and 36 semantic-holdout processes. Those are **not executed
cases**, not 117 independent hypotheses, and not timing subsamples. A hypothesis comparison
has nine workload groups; the receiving three-hypothesis campaign has 27 groups, not a
new implementation per group. This prerequisite does not orchestrate that campaign.

Each timing process retains 12 cycles: two excluded warmups plus ten post-warmup samples
per applicable operation. Seeds remain 558301/558302/558303, matched between roles with
counterbalanced serial role order. Semantic holdouts remain 958301/958302, one cycle;
they do not establish held-out timing generalization. Ungrouped expansion/collapse remain
inapplicable, never fabricated omissions. Controls and candidate use distinct fresh hosts.
The embedded `NATIVE_POLICY` is an unchanged historical-policy snapshot: its full-grid and
10-total-cycle sampling fields do not govern this versioned bounded route. The v1 `workloads`,
`cycles`, `warmups` and `semanticHoldoutCycles` fields govern sampling; its statistical,
resource, semantic, phase and clock-resolution limits remain unchanged for both subjects.

Before measurements, each subject needs a fresh sentinel process, pilot process and four
separate mutant processes (`no-op`, `dropped-row`, `stale-cache`, `check-bypass`): **12
additional prerequisite hosts**, excluded from the 117. No existing known failed host,
old prerequisite tree or consumed lock substitutes for these hosts.

## Authentication and guards

- Controller builds both package roots independently, pins exact source-tree and dependency
  identities, and hashes each resulting installed script. Both source **and** script must
  differ for the changed candidate; comment-only/unchanged subjects reject.
- Each subject has a separate exclusively created path-bound lock and nonce. The independently
  pinned comparison manifest binds both locks, evaluator/test inventory, fixtures/settings,
  dependency lock, native binary/app archive, protocol and exact bounded workload list.
- Verification regenerates source/build identities and checks the shared evaluator before
  and after each effect. Evaluator, source, script, lock, protocol or binary drift stops.
- The manifest and both subject locks are cooperatively consumed once. A separate prerequisite
  invocation marker is also single-use. No resume/delete/copy/retry is supported.
- Each actual worker consumes a separately hash-pinned **one-use child dispatch receipt**
  binding task, comparison, subject, exact case, output and independently pinned native
  admission. This is an execution receipt, **not a candidate lifecycle permit**, and cannot
  grant owner authority. Missing, reused, cross-subject or expired dispatch rejects before
  a host launches. Driver exits and used receipts are corroborated when accepting results.
- The native-admission JSON is a trusted projection of separately granted operator/host/focus/
  heavy-job authority, never its issuer. Heavy-job's real owner can still deny dispatch.
  No D154 age deferral or AK5583 permission is borrowed. The worker has not issued this JSON.
- The operator-frozen clock origin/deadline is bounded to at most six hours. Parent and child
  enforce expiry during execution; child host teardown is requested and retained. Completion
  after expiry cannot pass, even if child exit is zero. Clock rollback cannot extend the
  monotonic per-invocation budget. Cleanup is retained even when it finishes after expiry.
- Raw packets, envelope sequence, subject/host identity, viewport/plugin, provenance, resource
  samples, separate cleanup and actual exits must agree. Failed settlement packets include
  initial/completion focus, blur history and `lostFocus`; contradictory or missing declarations
  reject. Diagnostic mutants require native, consistent focus and the exact intended fault,
  not any incidental rejection.
- Resource censors use the existing exact watchdog classification and stopped cleanup. They
  block only their subject's same/equal-or-larger shape branch; operational failures stop
  globally. Initial resource-admission snapshots are retained; pre-sample admission denial
  stays operational, not an invented measured resource censor. All 117 cells remain explicitly
  inventoried as passed, resource-censored, not-admitted, operational-failure, pending or
  dispatched. Missing/censored/failed cases cannot enter an aggregate or be relabelled passed.

RSS stays below 8192 MiB; available RAM stays at least 4096 MiB; settlement and CDP bounds
stay 60/120 seconds. Median budgets retain 1/4/4 ms absolute floors, five timer quanta and
10% baseline; catastrophic p95 stays max(50 ms, 50% baseline). The fixed bounded primary
set is the applicable 10k UI cells. The training threshold remains max(20%, twice paired
noise), with no candidate-dependent widening. Outcomes are only `no-win`, `inconclusive`
or `confirmation-required`; semantic holdouts cannot grant an overall win or publication.

These are cooperative same-user byte and receipt checks, not signed remote attestation,
a malicious-code sandbox or proof about untracked escaped processes. Synthetic `native:true`
fixtures are explicitly **not native execution evidence**.

## Preparation and separately gated live proof

The prerequisite step below was executed once on 2026-10-06 with owner authorization; see
[the results](2026-09-10-native-recovery-results.md#fresh-disposable-host-prerequisite-proof--october-6-executed).
The measurement `run` remains unexecuted.

From the reviewed evaluator package, create a new home-backed evidence root outside the
source/evaluator/test inventories. `CONTROL` and `CANDIDATE` must be separately authorized
subject package roots, each with the frozen repository dependency lock. Do not edit product
source in AK6425 to manufacture a live candidate. `EXE` is a fresh owner-approved extracted
Obsidian executable, not a personal-process mount. All hashes below are pinned independently
by the receiving controller, never accepted from candidate-authored files.

```bash
node scripts/performance/comparison-manifest.js create "$R/comparison.json" \
  "$CONTROL" "$CANDIDATE" "$EXE" 6425
node scripts/performance/comparison-manifest.js verify "$R/comparison.json" "$MANIFEST_SHA"
```

This publishes only new authentication files. It does not launch a host or grant native
permission. For a later campaign the task must be 5622 and its clock/admission originate
from the receiving campaign owner; AK6425 does not start or reset the campaign clock.

**Required next owner action:** authorize and coordinate a fresh disposable-host live-proof
window, resolve authentication before timing, secure exclusive focus and actual heavy-job
admission, and supply independently frozen subject identities and the admission projection.
No personal vault, `sync:vault`, retained pilot, old failure replay, 50k/100k expansion or
cleanup/landing is implied. The projection fields are:

```json
{
  "schema": "ak6425-native-admission-v1",
  "comparisonId": "<new manifest id>",
  "manifestHash": "<independently pinned SHA256>",
  "task": 6425,
  "operatorAuthorization": "<exact separately granted owner/AK authorization reference>",
  "authentication": "resolved",
  "focus": "exclusive",
  "heavyJob": "owner-admitted",
  "clockOrigin": "<owner-frozen UTC origin>",
  "deadline": "<owner-frozen UTC deadline, no more than six hours later>"
}
```

Only after those gates may the controller invoke the **prerequisite** command below outside
heavy-job (it dispatches each fresh host through heavy-job itself). Review all 12 actual
child exits, raw mutant faults, host identities and cleanup; independently pin the returned
prerequisite index SHA. Failed or interrupted prerequisite lineage remains consumed.

```bash
# CONFIG is an operator/controller-frozen JSON object with absolute paths:
# {manifestPath,trustedHash,output,admissionPath,admissionHash}
node scripts/performance/comparison-controller.js prerequisites "$CONFIG"
```

**Do not run the measurement controller as part of this prerequisite handback.** Its later
explicit `run` mode additionally requires `prerequisiteRoot`/`prerequisiteHash` and consumes
both subject locks. That is a separately authorized receiving campaign action. No default
command launches a campaign, generates a hypothesis, reserves a lifecycle permit, merges,
pushes, deploys, promotes evidence or completes an AK task.

## Local verification

New Node tests are `.test.mjs`; Vitest's `.test.ts` discovery does not include them.

```bash
# Home-backed worker-owned TMPDIR; no native launches:
node --test test/performance/comparison-*.test.mjs
node --test test/performance/recovery-*.test.mjs
npm test -- test/performance --cache=false
npm run typecheck
npm run typecheck:scripts
npm run check
```

Initial module-absence red receipts and the independent-inspection falsifiers are retained
under worker `.autoresearch/ak6425-receipts/`, together with regression and typecheck output.
Inspection identified and corrected mutant-proof telemetry, exact prerequisite tuple binding,
one-use child admission and execution-deadline enforcement. A local **non-native test child**
was signaled at expiry and recorded teardown; that is not Obsidian shutdown proof. Full native
proof, receiving-task integration, landing/publication and lifecycle closeout remain gated.
