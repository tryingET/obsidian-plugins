---
summary: "Design note for ephemeral selection/group SVG previews and non-clobbering customData interoperability with future presenter-note schemas."
read_when:
  - "You want to understand how Layer Manager renders selection thumbnails without mutating drawing JSON."
  - "You are designing shared customData namespaces with upstream Obsidian Excalidraw features such as presenter notes."
type: "reference"
---

# Selection preview and customData interoperability

## Ephemeral selection/group thumbnails

Layer Manager displays an on-demand preview card for the active selection (single element, group, or multi-selection), toggleable via the toolbar preview button or `P`.

Key design invariants:
- **Zero persistence in drawing JSON:** thumbnails are rendered purely in memory as ephemeral SVG nodes inside the sidepanel DOM. Nothing is written to `customData`, vault attachments, or scene undo history.
- **No per-row thumbnail spam:** rendering runs only for the current selection, debounced (`60 ms`) with generation cancellation so keyboard navigation and range sweeps stay responsive. Selections above 120 elements require an explicit click to render.
- **Read-only host export:** prefers Excalidraw's read-only `ExcalidrawLib.exportToSvg(...)` using live non-deleted selected elements (including container-bound text) and current light/dark canvas theme; falls back to isolated `ea.createSVG` staging only when `exportToSvg` is absent, and strips `<script>` nodes before mounting.
- **Direct canvas focus:** clicking the preview thumbnail invokes `Focus in drawing` (`ea.viewZoomToElements(false, elements)`).

## Shared `customData` interoperability posture (presenter notes)

Upstream maintainer feedback on `#2737` / `#2925` noted potential convergence between Layer Manager element naming and future scripts such as presenter notes for slides, conditioned on first agreeing on a shared `customData` contract.

Until an upstream shared schema is agreed upon:
1. Layer Manager continues to own **only** `customData.lmx` (`label`, `groupLabels`) and native `frame.name`.
2. Foreign keys under `customData` (e.g., future `customData.presenterNotes` or shared metadata envelopes) and unknown keys inside `customData.lmx` are preserved untouched on every scene commit.
3. Layer Manager does **not** invent a speculative cross-plugin namespace prematurely; once upstream defines a canonical shared label/note contract, Layer Manager can adopt it behind a read-compatible adapter without migrating existing drawings in bulk.
