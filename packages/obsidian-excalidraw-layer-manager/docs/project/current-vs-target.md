---
summary: "Current implementation status versus remaining verified follow-ups and explicitly deferred product work."
read_when:
  - "You need an accurate current status before planning changes or communicating readiness."
  - "You want to distinguish closed trust/performance work from explicitly deferred follow-ups."
type: "reference"
---

# Current implementation vs target

Updated **2026-12-14** after the shipped September 2026 upstream release (`zsviczian/obsidian-excalidraw-plugin#2925`), lifecycle/trust remediation (`AK9806`), native-verified performance optimizations (`AK10591`, `AK10674`, `AK10677`), and upstream-readiness UX/AX/bundle updates (`AK10701`). Historical September 2026 findings are preserved unchanged in the [consolidated closeout](2026-09-07-layer-manager-closeout.md).

**Current verdict: ready for upstream script update, with explicit follow-ups tracked separately.** All September 2026 trust blockers (synchronous startup close, delayed same-leaf recovery, pending-mutation authority, native staging isolation, inline-rename focus/caret preservation, and cross-bundle rerun safety) are implemented and verified in automated tests and real Obsidian/Chromium replays. Remaining enhancements are intentionally deferred out of the upstream script update.

| Area | Current implementation | Remaining follow-up |
|---|---|---|
| Product surface | Selection, naming, hierarchy, visibility, lock, delete, group, reorder, drag/drop, filter, quick move, remembered settings, and **Focus in drawing** (`Z` / crosshair toolbar button via `ea.viewZoomToElements(false, ...)`) | Optional on-demand selection/group thumbnails & presenter-note interop (deferred) |
| Host hooks & recovery | `onOpen`, `onFocus`, `onClose`, `onExcalidrawViewClosed`, `onWindowMigrated`, synchronous startup close cleanup, same-leaf Excalidraw→Markdown→Excalidraw recovery with bounded readiness checks | Keep fixtures aligned with upstream Excalidraw API changes |
| Mutations & authority | Planner/preflight pipeline, focus-epoch & target-view authority gating, isolated native EA staging, fail-closed Focus-in-drawing authority check | None blocking |
| Ordinary names & frames | Canonical `customData.lmx.label`; native `frame.name`; legacy read-only compatibility; inline-rename draft/caret preservation across refreshes and detached-blur guard | None blocking |
| Performance (large scenes) | Incremental `patchFocus` & `patchSelection`, O(N) tree/index builders, in-place `reconcileRowTreeDom` & `patchRowFilterMatch`, guarded `onChange` fast path, trimmed inline-rename commit renders | Cold initial mount virtualization for >1,000-row drawings (deferred) |
| Keyboard & accessibility | Focused-button key isolation, row action/expand buttons excluded from `Tab` trap (`tabIndex = -1`), paired shortcuts (`V`/`L`/`Z`/`/`/`Shift+←/→`), IME `isComposing` guards, `role="status"` polite live region, filter `aria-describedby`, projected `aria-posinset`/`aria-setsize` | Real assistive-technology screen-reader verification pass (NVDA/VoiceOver/Orca) and scoped CSS stylesheet refactor (deferred) |
| Bundle & runtime hygiene | Unminified `dist/LayerManager.md`, immutable source commit URL, preserved XState MIT attribution (`legalComments: "eof"` + header notice), debug flight recorders opt-in (`LMX_DEBUG_*` off installs zero debug globals) | Keep `apps/lab-vault` and live vault copies synchronized via `build/sync-to-vault.mjs` |

## Explicitly deferred, not in this script

- **External agentic / harnessed-LLM layer adapter & skill:** belongs outside the shipped upstream user script (`AK10702`).
- **Scoped CSS stylesheet migration:** replace repeated inline styles with per-document scoped stylesheet injection (`AK10703`).
- **On-demand selection/group thumbnails and presenter-note metadata interop:** deferred until demand warrants shared schema (`AK10704`).
- **Real screen-reader verification pass and cold >1,000-row virtualization evaluation:** tracked separately (`AK10705`).

## Read next

[Runtime contract](../reference/runtime-and-host-contract.md) explains actual callback/timer ownership. [Metadata contract](../reference/metadata-contract.md) defines persisted fields. [Usage guide](../guides/usage.md) documents shortcuts and workflows.
