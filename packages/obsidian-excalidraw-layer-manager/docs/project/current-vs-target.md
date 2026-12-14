---
summary: "Current implementation status versus remaining verified follow-ups and explicitly deferred product work."
read_when:
  - "You need an accurate current status before planning changes or communicating readiness."
  - "You want to distinguish closed trust/performance work from explicitly deferred follow-ups."
type: "reference"
---

# Current implementation vs target

Updated **2026-12-14** after the shipped September 2026 upstream release (`zsviczian/obsidian-excalidraw-plugin#2925`), lifecycle/trust remediation (`AK9806`), native-verified performance optimizations (`AK10591`, `AK10674`, `AK10677`), upstream-readiness UX/AX/bundle updates (`AK10701`), scoped per-document CSS theme polish (`AK10703`), on-demand ephemeral selection/group SVG thumbnail preview (`AK10704`), automatic >200-row windowed row virtualization (`AK10705`), and bidirectional spatial orientation—Canvas→Tree Auto-Reveal with Cover Rule, sticky Preview + SVG Board Locator strip, and opt-in zoom-preserving Follow on canvas (`AK10759`). Historical September 2026 findings are preserved unchanged in the [consolidated closeout](2026-09-07-layer-manager-closeout.md).

**Current verdict: ready for operator UI/UX playtest in live Obsidian before upstream PR submission.** All September 2026 trust blockers (synchronous startup close, delayed same-leaf recovery, pending-mutation authority, native staging isolation, inline-rename focus/caret preservation, and cross-bundle rerun safety) plus the UI/UX, theming, selection preview, and large-scene virtualization upgrades are implemented and verified in automated tests and real Obsidian/Chromium replays.

| Area | Current implementation | Remaining follow-up |
|---|---|---|
| Product surface | Selection, naming, hierarchy, visibility, lock, delete, group, reorder, drag/drop, filter, quick move, remembered settings, **Canvas→Tree Auto-Reveal** (default ON, Cover Rule, `"N inside"` collapsed badges, marquee settle, filter-preserving `"Clear filter"` banner, `S` on-demand reveal), **Pinned Orientation Strip** (clickable breadcrumb, ephemeral selection/cursor SVG preview via `P`, 3-layer single-`<path>` SVG Board Locator via `Shift+P`, click-to-focus, zero `customData` writes), **Focus in drawing** (`Z`), and **opt-in Follow on canvas** (`Shift+Z`, default OFF, zoom-preserving `api.setViewport({ fit: "none" })`) | Presenter-note metadata interop (design recorded in `2026-12-14-selection-preview-and-customdata-interop.md`; wait for shared schema demand) |
| Host hooks & recovery | `onOpen`, `onFocus`, `onClose`, `onExcalidrawViewClosed`, `onWindowMigrated`, synchronous startup close cleanup, same-leaf Excalidraw→Markdown→Excalidraw recovery with bounded readiness checks | Keep fixtures aligned with upstream Excalidraw API changes |
| Mutations & authority | Planner/preflight pipeline, focus-epoch & target-view authority gating, isolated native EA staging, fail-closed Focus-in-drawing & preview authority checks | None blocking |
| Ordinary names & frames | Canonical `customData.lmx.label`; native `frame.name`; legacy read-only compatibility; inline-rename draft/caret preservation across refreshes and detached-blur guard | None blocking |
| Performance (large scenes) | Incremental `patchFocus` & `patchSelection`, O(N) tree/index builders, in-place `reconcileRowTreeDom` & `patchRowFilterMatch`, guarded `onChange` fast path + camera-only pan-frame gate (zero snapshot rebuilds during pan), cached raw board elements + rAF-coalesced single-`<path>` Board Locator (stride-sampled >1,200 elements), trimmed inline-rename commit renders, and **automatic windowed row virtualization** (`>= 200` visible rows when viewport height > 0) | Keep native 2,000+ row regression checks in verification |
| Keyboard, styling & accessibility | Ref-counted per-document scoped `<style>` sheet (`sidepanelStylesheet.ts`) with Obsidian light/dark CSS variables, sticky orientation strip with `@container` narrow-panel collapse, `:focus-visible` rings, delete danger hover tint, `prefers-reduced-motion`, focused-button key isolation, row action/expand buttons excluded from `Tab` trap (`tabIndex = -1`), paired shortcuts (`V`/`L`/`Z`/`Shift+Z`/`S`/`P`/`Shift+P`/`/`/`Shift+←/→`), IME `isComposing` guards, `role="status"` polite live region, filter `aria-describedby`, projected `aria-posinset`/`aria-setsize` | Manual assistive-technology screen-reader speech pass (NVDA / VoiceOver / Orca) |
| Bundle & runtime hygiene | Unminified `dist/LayerManager.md`, immutable source commit URL, preserved XState MIT attribution (`legalComments: "eof"` + header notice), debug flight recorders opt-in (`LMX_DEBUG_*` off installs zero debug globals) | Keep `apps/lab-vault` and live vault copies synchronized via `build/sync-to-vault.mjs` |

## Explicitly deferred, not in this script

- **External agentic / harnessed-LLM layer adapter & skill:** belongs outside the shipped upstream user script (`AK10702`).
- **Manual live screen-reader speech verification pass:** automated DOM/ARIA verification is complete, while live NVDA/VoiceOver/Orca speech cadence remains a manual assistive-technology verification pass.

## Read next

[Runtime contract](../reference/runtime-and-host-contract.md) explains actual callback/timer ownership. [Metadata contract](../reference/metadata-contract.md) defines persisted fields. [Usage guide](../guides/usage.md) documents shortcuts and workflows.
