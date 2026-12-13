---
summary: "AK10591 gated LayerManager performance integration: stacked tree/drag/focus/selection slices, real-DOM/ARIA & onChange fast paths, sealed Xeno Lab tree held-out, native Obsidian/Electron A/B verification, and G1 ablation pruning."
read_when:
  - "Reviewing the AK10591 performance landing, native Obsidian A/B evidence, sealed tree held-out results, or remaining LayerManager performance bottlenecks."
type: "reference"
task_id: 10591
---

# AK10591 — Gated LayerManager Performance Integration & Native Verification

## Scope & Commit Provenance

Built in an isolated worktree branched from `main` (`3dec2be71a87ed6f8b58d68eaea21887331541f7`) as six reversible product commits scoped strictly to `packages/obsidian-excalidraw-layer-manager/**`:

1. `91a5105c19df75d3533ae2db1ffeabb5935ba4a4` — Tree-builder optimizations, stage refactor, and linear membership bounds (`AK8824` `9e08a00f..8fa648d4`, `AK9807` `8fa648d4..4dd9a24a`, `AK10441` `8fa648d4..10f483e1`; `TREE_TIP`).
2. `a0704d6d0cd49a50648978d432a1768c9cf45d77` — Single-traversal multi-row drag target resolution (`AK10464`).
3. `51b051be778ce1229a8fccd18de06c4340b562bc` — Guarded mounted-row focus reuse and in-place selection patching (`AK10476`, `AK10515`, `AK10548`; product + test slices only, no scratch Xeno Lab scripts/journals).
4. `3b7f9dd01aac594772d97a5ce1282084a8739805` — Real `aria-activedescendant` DOM attribute (`setTreeActiveDescendant`), deselected row `borderColor = "transparent"` parity, QuickMove unapplied dropdown reset parity, post-selection plain-arrow `focusReuse`, and non-focus-stealing `renderSelectionUpdate(model)`.
5. `a82189b9935de3f3bb44fd4cd83e31d39c2eee65` — Cycle/depth-bounded structural snapshot equivalence (`src/runtime/snapshotEquivalence.ts`), cached UI action callbacks, and semantic `onChange` unchanged-scene short-circuit plus selection-only fast path in `src/main.ts`.
6. G1 ablation pruning commit (this commit) — Removes the 294-LOC `revealLayout` geometry cache and `window` resize listener that produced `0.0 ms` native Chromium gain (retaining only stateless live-DOM reveal helpers) and removes unused `SidepanelKeyboardHelp.isExpanded()`.

## Sealed Xeno Lab Evaluation & Quality Gates (`TREE_TIP`: `91a5105c` vs `3dec2be7`)

- **`ts-quality` (`3dec2be7..91a5105c`):** Merge confidence `88/100`, `changedFunctionsUnder80: 0`, governance errors `0`, `4/5` mutants killed. The sole survivor is the pre-existing unchanged equivalent boundary mutant `src/domain/treeBuilder.ts:139` (`<= -> <` in `getPathInsideOuter`, previously documented in `AK9807`).
- **Xeno Lab (`nodecode-cells` pinned `700b28f6b429c73dfbf0117f1aab40f86b650703`, CPU 6, bubblewrap + machine lock, one-shot sealed held-out without inspecting `heldout.mjs`):**
  - **Train (`11/11` cases):** `11/11` parity & wrong-output rejection; A/A `-3.73%`, `+5%` plant `-9.08%` (`0` blind), drift `+1.39%`; A/B (`u=5`) **`+41.34%` faster** `[40.75%, 41.54%]`, worst case `+27.25%`.
  - **Sealed held-out (`8/8` unseen cases):** `8/8` parity & wrong-output rejection; A/A `-0.35%` `[-0.59%, +1.46%]`, `+5%` plant `-9.76%` (`0` blind), drift `-0.77%` `[-1.65%, +1.13%]`; A/B (`u=5`) **`+38.34%` faster (`1.62x`)** `[37.32%, 39.38%]`, worst unseen case `+20.00%`.

## Native Obsidian / Electron Verification (Nested Niri)

Measured against real Obsidian + Excalidraw `2.27.3` in an isolated nested niri compositor (`256` and `1,000` expanded scene elements, outer desktop focus untouched).

### Step 0 Diagnostic Findings on `main` (`3dec2be7`)

- Canvas pan (`10` frames) and zoom (`5` frames) fired `onChange` (`appStateOnly`), causing full DOM rebuilds every frame (`~130–160 ms` long tasks at `256` rows; `~475–607 ms` long tasks at `1,000` rows).
- Plain `ArrowDown` triggered an `onChange` appState-only echo (`2` full rebuilds, `~296 ms` at `256` / `~1,073–1,144 ms` at `1,000`); `Shift+Arrow` triggered `3` full rebuilds (`~554–582 ms` / `~1,956–2,201 ms`); visibility toggle triggered `2` full rebuilds (`~321 ms` / `~1,043 ms`).
- Chromium's Accessibility Tree omitted `activedescendant` because the renderer wrote JS expando `rows.ariaActivedescendant` instead of the `aria-activedescendant` DOM attribute.

### Step 2 Native A/B & `revealLayout` Ablation (`V0_main` vs `V3_no_reveal_cache`)

| Workload / Check | `256` rows (`V0_main` → `V3`) | `1,000` rows (`V0_main` → `V3`) | Notes |
| --- | --- | --- | --- |
| Open (`openSync`, 3-trial median) | `94.9 ms → 71.2 ms` | `288.3 ms → 199.6 ms` | `V1_tree_only` (`91a5105c`): `274.4 ms` (`-13.9 ms` vs `V0`) |
| Canvas pan (`10` steps) | `10` rebuilds, `130–141 ms` long → `0` rebuilds, `long=[]` | `10` rebuilds, `470–517 ms` long → `0` rebuilds, `long=[]` | `ver+=0`, zero DOM churn |
| Canvas zoom (`5` steps) | `5` rebuilds, `124–130 ms` long → `0` rebuilds, `long=[]` | `5` rebuilds, `514–607 ms` long → `0` rebuilds, `long=[]` | `ver+=0`, zero DOM churn |
| Canvas drag (`5` steps) | `5` rebuilds, `122–136 ms` long → `0` rebuilds, `long=[]` | `5` rebuilds, `478–494 ms` long → `0` rebuilds, `long=[]` | `ver+=0`, zero DOM churn |
| Canvas click-select (`5` steps) | `6` rebuilds, `117–132 ms` long → `0` rebuilds, `long=[]` | `6` rebuilds, `449–487 ms` long → `0` rebuilds, `long=[]` | `5/5` selection match & canvas focus preserved |
| Panel `ArrowDown` (fresh, `raf1`) | `288.5–304.7 ms → 13.6–16.2 ms` (~`19x`) | `1,072.7–1,143.8 ms → 29.0–30.0 ms` (~`37x`) | `repl: 2 → 0`, `long: []` |
| Panel `PageDown`/`PageUp`/`Home` (`raf1`) | `149.1–163.2 ms → 15.4–33.0 ms` | `514.2–563.7 ms → 29.3–47.1 ms` (~`12–19x`) | `repl: 1 → 0`, `long: []` |
| Panel `Click` row (`raf1`) | `265.4 ms → 49.2 ms` (`5.4x`) | `1,066.8 ms → 73.5 ms` (`14.5x`) | `repl: 2 → 0`, `long: []` |
| Panel `Shift+Down`/`Shift+Up` (`raf1`) | `553.9–582.3 ms → 31.6–34.7 ms` (~`17x`) | `1,955.7–2,200.9 ms → 60.3–71.3 ms` (~`29–35x`) | `repl: 3 → 0`, `long: []` |
| Panel `plain-Down` after Click+Shift (`raf1`) | `281.1–386.6 ms → 16.2–23.0 ms` (~`16x`) | `1,037.4–1,230.2 ms → 28.5–35.3 ms` (~`35x`) | `repl: 2 → 0`, `long: []` |
| Panel `Space` toggle (`raf1`) | `297.9 ms → 37.0 ms` (`8.1x`) | `999.4 ms → 62.7 ms` (`15.9x`) | `repl: 2 → 0`, `long: []` |
| Panel visibility toggle (`raf1`) | `320.8 ms (repl=2) → 176.6 ms (repl=1)` | `1,043.1 ms (repl=2) → 601.0 ms (repl=1)` | Drops redundant echo rebuild; `1` full rebuild remains |

### G1 Ablation & Real-DOM / AX Verification

- **`revealLayout` cache ablation (`V2_integrated` vs `V3_no_reveal_cache`):** Disabling the render-epoch layout geometry cache yielded identical or faster frame latency on every single native Obsidian interaction (`0.0 ms` real Chromium gain; fake-DOM wins in `AK10515` reflected uncached `FakeDomElement` JS layout walks). Under the G1 gate, the geometry cache was deleted, eliminating CSS/zoom/sidebar-resize staleness complexity.
- **Real-DOM & AX checks (all PASS on `V3`):**
  - Chromium `Accessibility.getPartialAXTree`: live `activedescendant="lmx-row-1-el_3Ae10591x249"` exposed on the focused `tree` node (`focusable=true`, `focused=true`, `multiselectable=true`, `orientation="vertical"`).
  - Computed `borderColor`: fresh and deselected rows match (`rgba(0, 0, 0, 0)` vs selected `rgb(138, 92, 245)`).
  - QuickMove unapplied dropdown reset parity: non-empty unapplied selection resets to `""` with Move disabled after row click.
  - Mid-session CSS font-size (`19px`, `line-height: 1.8`) + sidebar width (`260px`, no `window` resize) and `150%` page zoom: focused row remains revealed inside the scroll viewport (`inView: true`).

## Honest `AK8824` / `AK9804` Accounting & Remaining Bottlenecks

- **`AK8824` / `AK9804`:** `TREE_TIP` (`91a5105c`) delivered `+38.34%` sealed held-out tree-build speed (`8/8` parity, worst `+20.00%`), `CRAP < 30` (`ts-quality` `88/100`), linear membership bounds, and `-13.9 ms` median native `openSync` at `1,000` rows (`288.3 ms → 274.4 ms`, non-regressing). On its own it did **not** cross `AK9804`'s original `>= 16 ms` single-operation native open threshold (which was scoped to `9e08a00f` vs `8d98bcfa`), while the full integrated stack reached `288.3 ms → 199.6 ms` (`-88.7 ms`) `openSync` and `15x–38x` interactive panel speedups.
- **Unaddressed full-rebuild bottlenecks (out of scope here):**
  - Localized scene mutations (visibility toggle, lock toggle, rename/label edits) still perform `1` full `renderer.render(nextModel)` DOM rebuild (`~177 ms` at `256` rows, `~601 ms` at `1,000` rows).
  - Group expand/collapse and search/filter typing still perform full DOM rebuilds (`~140–150 ms` at `256` rows, `~510–600 ms` at `1,000` rows).
  - `AK9806` (`dependency-cruiser@18` with TypeScript 7 exiting `0` while cruising `0` modules) remains an open tooling issue.
  - Upcoming sidepanel chrome refactors (`AK1346`, `AK1347`) touch chrome/action bar surfaces adjacent to `excalidrawSidepanelRenderer.ts`.
