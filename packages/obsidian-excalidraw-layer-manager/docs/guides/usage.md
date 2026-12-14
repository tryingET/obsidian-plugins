---
summary: "Operator guide for row selection, naming, organization, quick move, and recoverable host states."
read_when:
  - "You are using Layer Manager and need predictable actions and troubleshooting."
type: "reference"
---

# Use Layer Manager

Installation and build steps are in the [package README](../../README.md). See [current implementation vs target](../project/current-vs-target.md) for current behavior and explicitly deferred follow-ups.

## Select before acting

Focus is the row receiving keyboard navigation. Selection is the set of rows or elements an action targets. These are related but not interchangeable. Structural commands prefer explicit row selection, then canonical element selection, and use the focused row only when selection is empty. Without a target, the command fails closed.

Use arrow keys to navigate, `Space` to select/deselect the focused row, `Ctrl+Space` to toggle it, and `Shift+Space` to add the visible anchor-to-focus range. Expand groups to inspect members or select a group row to act on its structure. A collapsed group is not a promise that only its representative element will move.

## Keyboard reference

The header `?` displays the implemented help. These defaults come from the renderer and keyboard controller, not from an external application's shortcut conventions.

| Key | Action |
|---|---|
| `↑` / `↓`; `Home` / `End` | Move focus; reach row bounds |
| `Shift+↑` / `Shift+↓` | Extend row selection |
| `PageUp` / `PageDown`; with `Shift` | Move by page; extend by page |
| `←` / `→` | Collapse / expand |
| `Shift+←` / `Shift+→` | Collapse / expand all groups |
| `Space`; `Ctrl+Space`; `Shift+Space` | Select/deselect; toggle; add visible range |
| `V` | Toggle visibility of selection or focused row |
| `L` | Toggle lock of selection or focused row |
| `Z` | Focus active selection in drawing (fits/changes zoom; never cursor alone) |
| `Shift+Z` | Toggle opt-in **Follow on canvas** (zoom-preserving pan as you move in the tree) |
| `S` | Reveal current canvas selection in the layer tree (even if Auto-reveal is off) |
| `P` | Toggle on-demand selection/cursor SVG thumbnail preview |
| `Shift+P` | Toggle live SVG Board Locator inside the pinned orientation strip |
| `/` | Focus the search filter input |
| `Enter` | Start inline rename |
| `Delete` | Delete the resolved target |
| `Alt+↑` / `Alt+↓` | Nudge order |
| `F` / `B`; `Shift+F` / `Shift+B` | Reorder; move to front/back |
| `Alt+[` / `Alt+]` | Move out of / into a group |
| `Alt+0`; `Alt+1..9` | Move to root; use an indexed group destination |
| `G` / `U` | Group / ungroup-like structural action |

Keyboard routing is intended for the live row tree, not text inputs or focused toolbar buttons. Pressing `Space`, `Enter`, or `Delete` while focused on a toolbar button activates that button natively without triggering row shortcuts. Row expand and inline action buttons use `tabIndex = -1` so `Tab` moves cleanly across the toolbar, search input, and row tree without traversing every row. When focus leaves the panel or the drawing is unavailable, typing and tab navigation outside the panel remain usable. Host or operating-system shortcut conflicts should still be checked in the target environment.

## Rename and inspect names

Start rename with `Enter`, the row rename action, or double-click. Confirm with `Enter` or cancel with `Escape`; blurring the active editor also commits. IME composition (`isComposing`) is respected so confirming a candidate does not prematurely commit or cancel the rename. Empty trimmed names are rejected, keeping the draft open rather than presenting an unsuccessful rename as committed.

Active rename drafts and caret/selection positions are preserved across same-view refreshes, and detached inputs from previous DOM generations cannot trigger stale blur commits. Ordinary names are LMX labels; frame names are native. Legacy names remain readable without a bulk migration. See [metadata and naming](../reference/metadata-contract.md) before manually changing drawing JSON.

## Filter without changing command scope

Filtering searches visible labels and underlying aliases, including matching descendants inside collapsed groups and bound text. Press `/` from the row tree to focus the search input, and `Escape` (outside IME composition) to clear the filter and return to the row tree. Filter match summaries and command outcomes are announced through a visually hidden `role="status"` live region (`aria-live="polite"`), while arrow navigation does not emit live-region chatter.

A filter is a presentation aid, not a new structural selection. Hidden members can still be part of a selected group. Review the selected target and destination before reorder, drag/drop, or quick move. Mixed or incompatible targets should produce an honest disabled/rejected outcome rather than a partial success impression.

## Organize and review

Use toolbar or row controls—or `V` (visibility), `L` (lock), `Z` (focus selection in drawing), `Shift+Z` (toggle Follow on canvas), `S` (reveal selection in tree), `P` / `Shift+P` (toggle SVG preview / Board Locator)—to navigate and act on layers.

- **Canvas → Tree Auto-Reveal** (default ON, toggleable in the toolbar, or on-demand via `S`): selecting elements on the Excalidraw canvas highlights them in the layer tree without stealing keyboard focus from the canvas. By the **Cover Rule**, selecting an entire collapsed group or frame marks that container row directly without blowing it open; drilling into a group (`editingGroupId`) or selecting a strict subset expands collapsed ancestors in a single batch render and scrolls passively. Collapsed containers holding hidden selected elements show a left highlight bar and `"N inside"` count badge. Marquee drags wait until release, large freedraw buckets (>16 strokes) or >200-row expansions are guarded rather than flooding the tree, and active search filters are never erased silently—instead, a `"Selection hidden by active filter"` banner with a `"Clear filter"` button appears in the orientation strip.
- **Pinned Orientation Strip (SVG Preview + Board Locator)**: stays sticky above the scrolling layer tree with a clickable `Frame › Group › Layer` breadcrumb (click to reveal in the tree), an ephemeral read-only SVG thumbnail (via `ExcalidrawLib.exportToSvg` with isolated `ea.createSVG` fallback, including bound text and active theme, falling back to the focused `Cursor` row when selection is empty, capping automatic export above 120 elements behind a manual render button, and immediately clearing stale clicks on target change), and a lightweight 3-layer SVG **Board Locator** showing scene silhouette + live viewport rectangle + selection fill + cursor ring. Both tiles collapse gracefully on narrow panels and never persist thumbnails or write `customData`.
- **Focus in drawing (`Z`) vs. Follow on canvas (`Shift+Z`)**: **Focus in drawing** fits/zooms the active selection via `ea.viewZoomToElements(false, elements)` (never cursor alone). **Follow on canvas** is session-only and default OFF; when toggled ON (`Shift+Z` or the compass toolbar button, showing a `"Follow"` chip in the strip), deliberate tree navigation (`↑`/`↓`, `Home`/`End`, `PageUp`/`PageDown`, `Shift+↑`/`↓`, or row clicks) softly pans the canvas in the background after a 140 ms trailing debounce via Excalidraw's zoom-preserving `api.setViewport({ target, fit: "none", offsets: { ui: true }, animation })` (legacy `scrollToContent` fallback, never `zoomToFit`). Already-visible targets skip panning, and manual canvas panning/scrolling, explicit `Z`, blur, drag, rename, or toggling off cancels any pending follow pan.

Drawings with 200+ visible rows automatically activate windowed row virtualization so large scenes stay responsive while preserving logical `aria-posinset`/`aria-setsize`, sticky-strip scroll clearance, keyboard navigation, inline rename, and filtering. Relative reorder operates within the applicable structural scope. Same-parent drag/drop is qualified as reorder; a center drop into a group is an explicit containment/reparent operation. Incompatible moves fail closed through the command planner.

Quick move exposes root and group destinations. Its indexed keyboard slots refer to the current destination mapping, not permanent group identities. Remembered destinations/settings use the host's script settings facilities. Enabling remembered settings does **not** enable automatic restoration of the Layer Manager tab on Obsidian startup.

## Drawing transitions and close

With the panel open, switching to Markdown removes live rows/actions and shows an inactive or unbound shell. Same-leaf Excalidraw→Markdown→Excalidraw recovery uses the host hooks plus scoped layout/file-open signals and bounded readiness checks.

Closing the **Layer Manager tab** is different from closing its associated drawing. Normal tab close disposes the owning runtime and leaves no debug globals behind unless explicitly enabled. Associated-view closure leaves the panel available to bind another drawing and does not detach sibling script tabs.

After deploying a new bundle, explicitly rerun the script. Simply copying the file does not replace a running invocation. If a panel remains unavailable, save the drawing, capture the context/version details, and rerun; see the [verification guide](verification.md) before reporting an issue.
