---
summary: "AK10677 unified LayerManager UI reconciliation: persistent live shell, keyed row reconciler with in-place filter-match patching, decoupled expand/collapse, cached SVG icon cloning, and native Obsidian/Electron Chromium verification."
read_when:
  - "Reviewing the AK10677 sidepanel reconciliation architecture, native Obsidian/Chromium before-vs-after measurements, filter-input caret preservation fix, or remaining cold-mount DOM virtualization bounds."
type: "reference"
task_id: 10677
---

# AK10677 — Unified LayerManager Sidepanel Reconciliation & Native Verification

## Problem Diagnosed in Native Chromium (`b37d1c9d`)

After `AK10591` eliminated full DOM teardowns on focus moves, selection updates, and unchanged/selection-only `onChange` events, profiling real Obsidian/Electron Chromium inside parked nested niri showed why every remaining interaction still hit `117–378 ms` at 256 elements (282 rows, `6,914` DOM nodes) and `420–1,263 ms` at 1,000 elements (1,100 rows, `26,768` DOM nodes, `4,405` `<svg>`, `13,217` `<path>`):

1. Every non-fast-path `render()` cleared `contentRoot` and rebuilt the entire panel chrome (status header, filter `<input>`, toolbar, QuickMove, and all `1,100` rows), costing `231–263 ms` of Blink style recalculation + `59–134 ms` layout per mutation (`691.6 ms` style across 3 full rebuilds on inline rename commit).
2. `toggleExpanded` routed through `refresh()` (`readSnapshot(ea)` + full `buildLayerTree`) even though only the local `expandedNodeIds` set changed.
3. Rebuilding `#filterSection` on every keystroke destroyed the live `<input>` DOM node (`sameInputNode: false`) and teleported mid-string carets to the end of the query (`caretTarget: 1 -> caretAfter: 2 / 3 / 8`).
4. `createIconNode` created fresh `<svg>` and `<path>` elements via `createElementNS` + attribute loops on every row button (`4,405` SVGs per full mount).

## Implemented Architecture (`packages/obsidian-excalidraw-layer-manager/**`)

1. **Keyed DOM row reconciler (`src/ui/sidepanel/render/rowReconciler.ts`):**
   - Computes an immutable `RowContentStamp` per row (type, label, depth, expandability, expanded state, counts, visibility/lock visual state, drop hint, inline-rename active state, action presence).
   - Prunes vanished rows, reuses unchanged mounted row DOM nodes in place (patching selection/focus/filter-match state and moving existing nodes via `insertBefore` only when child index changes), replaces only mutated or active-rename rows (`replaceChild`), and batches contiguous runs of brand-new rows into a single `DocumentFragment` insertion.
   - Patches `filterMatchKind` changes in place via `patchRowFilterMatch` (`src/ui/sidepanel/render/rowRenderer.ts`), updating `ariaLabel`, selection/highlight styles, label font weight, and meta badges without tearing down action buttons, SVGs, or event listeners.
2. **Persistent live sidepanel shell (`src/ui/excalidrawSidepanelRenderer.ts`):**
   - Reuses `#statusHeader`, `#filterSection`/`#filterInput`, `#mountedToolbar` (in-place `.disabled` sync), `#mountedQuickMove` (in-place reuse/repopulate), and `#rowTreeRoot` whenever `canReuseLiveShell` verifies exact parent/child/tamper invariants (failing closed to a full rebuild on external DOM tampering, detached rows/buttons, or tampered `ariaSelected`).
   - Row click/drag/rename handlers read live mutable `record.node` / `record.branchContext` / `record.siblingIndex` and `#latestVisibleNodes` so reused rows never hold stale closures.
   - Uses `rows.replaceChildren()` when clearing to an empty result state and caches per-document SVG icon templates cloned via `cloneNode(true)` in `createIconNode`.
3. **Decoupled expand/collapse (`src/ui/controller.ts`, `src/main.ts`):**
   - `toggleExpanded(nodeId)` updates the existing `LayerNode[]` tree via structural-sharing `applyExpandedNodeIdsToTree`, synchronizes `lastRenderedLiveState.expandedNodeIds` so subsequent `onChange` events retain the fast path, and skips `readSnapshot(ea)` + `buildLayerTree`.

## Native Obsidian/Electron Verification (Nested Niri, Real Chromium)

Measured identically in real Obsidian (`/usr/bin/obsidian`) inside parked nested niri (`profile-full-render.mjs`, `b37d1c9d` baseline vs `AK10677` candidate; single-run `rAF1` interactive frame latency + Chromium CDP `RecalcStyleDuration`):

### 1,000 Elements (`1,100` rows, `26,768` DOM nodes, `4,405` SVGs)

| Interaction | Before (`b37d1c9d`) rAF1 | After (`AK10677`) rAF1 | Speedup | Blink Style Recalc | `#rowTreeRoot` Rebuilds | Long Tasks (`>50 ms`) |
|---|---:|---:|---:|---:|---:|---|
| `open_initial` (sync, 3 trials) | `337.7 / 288.3 / 181.7 ms` | **`173.4 / 137.0 / 126.5 ms`** | **1.4–1.9x** | `134.1 -> 50.2 ms` | `0 -> 0` | `[157] / [131] / [126]` |
| `visibility_toggle_leaf` | `434.2 ms` | **`49.3 ms`** | **8.81x** | `238.5 -> 14.8 ms` | `1 -> 0` | `[435, 53]` → **`[]`** |
| `lock_toggle_leaf` | `447.6 ms` | **`45.4 ms`** | **9.86x** | `240.5 -> 14.0 ms` | `1 -> 0` | `[448, 67]` → **`[]`** |
| `inline_rename_begin` | `463.0 ms` | **`40.1 ms`** | **11.55x** | `262.2 -> 14.6 ms` | `1 -> 0` | `[464, 59]` → **`[]`** |
| `inline_rename_commit` | `1,263.1 ms` | **`104.0 ms`** | **12.15x** | `691.6 -> 26.1 ms` | `3 -> 0` | `[1260, 61]` → `[100]` |
| `collapse_one_group` | `419.9 ms` | **`38.0 ms`** | **11.05x** | `231.3 -> 14.2 ms` | `1 -> 0` | `[417, 53]` → **`[]`** |
| `expand_one_group` | `436.3 ms` | **`42.7 ms`** | **10.22x** | `236.0 -> 14.9 ms` | `1 -> 0` | `[432, 66]` → `[77]` |
| `filter_type_e` (`"" -> "e"`) | `505.5 ms` | **`220.8 ms`** | **2.29x** | `259.5 -> 83.6 ms` | `1 -> 0` | `[506, 63]` → `[221, 68]` |
| `filter_type_el` (`"e" -> "el"`) | `639.2 ms` | **`53.3 ms`** | **11.99x** | `262.9 -> 14.0 ms` | `1 -> 0` | `[639, 73]` → `[84]` |
| `filter_type_el_` (`-> 0 rows`) | `37.3 ms` | **`41.6 ms`** | `0.90x` | `2.1 -> 0.3 ms` | `1 -> 0` | `[]` → `[]` |
| `filter_type_e10591x1` (`0 -> 0`) | `15.3 ms` | **`15.0 ms`** | `1.02x` | `1.3 -> 0.3 ms` | `1 -> 0` | `[]` → `[]` |
| `filter_type_CLEAR` (`0 -> 1,100`) | `368.2 ms` | `456.7 ms` *(352.0 ms prior run)* | `~0.8–1.05x` | `199.9 -> 190.5–246.7 ms` | `1 -> 0` | `[102, 317]` → `[457, 52]` |

### 256 Elements (`282` rows, `6,914` DOM nodes)

- `visibility_toggle_leaf`: `152.1 -> 21.5 ms` (**7.07x**, `long=[]`)
- `lock_toggle_leaf`: `128.9 -> 19.2 ms` (**6.71x**, `long=[]`)
- `inline_rename_begin`: `116.9 -> 24.8 ms` (**4.71x**, `long=[]`)
- `inline_rename_commit`: `378.1 -> 62.4 ms` (**6.06x**, `repl: 3 -> 0`)
- `collapse_one_group`: `125.3 -> 13.3 ms` (**9.42x**, `long=[]`)
- `expand_one_group`: `126.9 -> 21.5 ms` (**5.90x**, `long=[]`)
- `filter_type_e`: `135.1 -> 50.3 ms` (**2.69x**); `filter_type_el`: `125.7 -> 20.7 ms` (**6.07x**, `long=[]`)
- **Filter `<input>` & caret preservation:** Across all 5 filter steps at both `size=256` and `size=1000`, `sameInputNode: false -> true`, `activeMatchesInput: true`, and mid-string caret position is preserved (`caretTarget: 1 -> caretAfter: 1`, eliminating the prior `1 -> 2 / 3 / 8` caret-teleport regression).

### Real-DOM Regression & Accessibility Checks (`ak10677-hotpath-check.mjs`)

- All `AK10591` hot paths (`canvas_pan_10`, `canvas_zoom_5`, `canvas_drag_5`, `canvas_select_5`, `panel_fresh_arrows`, `panel_compound_click_shift_plain`) stayed at **`rowTreeReplaced: 0`** and **`longTasks: []`**.
- `panel_visibility_toggle` dropped from `long=[194]` (`size=256`) / `long=[648]` (`size=1000`) on `AK10591` to **`long=[]`** (`size=256`) / **`long=[83]`** (`size=1000`).
- Chromium Accessibility tree `activedescendant` IDREF verified live (`lmx-row-1-el_3Ae10591x249`), `borderMatchesFresh: true`, QuickMove dropdown reset parity `true`, CSS stress `inView: true`, and `150%` page-scale zoom `inView: true`.

## Honest Remaining Ceiling

- Cold full-tree creation (`0 -> 1,100` rows, as in `filter_type_CLEAR` after an empty filter state or initial mount with 1,000 expanded rows) still creates `26,768` DOM nodes and incurs `~190–247 ms` of Blink style recalc + `~64–76 ms` layout. Cutting cold `0 -> 1,100` mount below `~50 ms` would require DOM row virtualization/windowing (out of scope here because it alters scroll/ARIA/query semantics).
- On the first filter character (`"" -> "e"`), the `100` group rows transition `canExpand: true -> false` (replacing the chevron button with a spacer) while all `1,000` leaf rows patch in place, leaving `~221 ms` on that single transition; subsequent keystrokes (`"e" -> "el"`) reuse all `1,100` rows in `~45–53 ms`.
