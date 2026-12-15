---
summary: "Layer Manager: installation, behavior, development commands, and the documentation entry point."
read_when:
  - "You want to run, develop, or review the Layer Manager Excalidraw script."
type: "reference"
---

# Layer Manager for Obsidian Excalidraw

Layer Manager is a keyboard-first sidepanel for inspecting, naming, selecting, and organizing Excalidraw elements. It projects the drawing's existing order, groups, frames, and element state; it does not introduce a second layer engine.

This package builds **`LayerManager.md`, an Excalidraw script**, not an independently installable Obsidian plugin. TypeScript lives in `src/`, tests in `test/`, and the generated script in `dist/`. The checked-in lab copy is in `apps/lab-vault/Excalidraw/Scripts/` at the repository root.

## Status

The current implementation builds on the shipped September 2026 upstream release (`zsviczian/obsidian-excalidraw-plugin#2925`) and includes the integrated lifecycle, inline-rename preservation, performance, Focus-in-drawing, and keyboard accessibility updates:

- **Lifecycle and naming reliability:** synchronous startup close cleanup, cross-bundle rerun safety, same-leaf Excalidraw→Markdown→Excalidraw recovery, pending-mutation authority checks, native staging isolation, and inline-rename draft/caret preservation across refreshes.
- **Large-drawing responsiveness:** incremental selection patching, focus-only navigation reuse, O(N) tree/reconciler paths, in-place row reconciliation across mutations and filtering, and trimmed inline-rename commit renders.
- **Canvas focus and keyboard accessibility:** toolbar and `Z` **Focus in drawing** action (`ea.viewZoomToElements(false, ...)` without mutating scene or selection), focused-button key isolation, row buttons excluded from the `Tab` trap (`tabIndex = -1`) paired with `V`/`L`/`Z`/`/`/`Shift+←/→` shortcuts, IME composition guards, `role="status"` live announcements, and projected `aria-posinset`/`aria-setsize`.

See [current state](docs/project/current-vs-target.md) for current coverage and explicitly deferred follow-ups. Historical September 2026 records such as the [consolidated closeout](docs/project/2026-09-07-layer-manager-closeout.md) and [dependency upgrade](docs/project/2026-09-08-dependency-upgrade.md) are retained for audit history.

## Run it in a disposable vault

Use Node.js `^22.13.0 || ^24.0.0 || >=26.0.0` for development; Node 23 and 25 are not supported. Install Obsidian and the Excalidraw community plugin separately. The recorded desktop smoke tests used Obsidian 1.13.7 and Excalidraw 2.27.3; this is an evidence baseline, not a tested compatibility range.

From the **repository root**:

```bash
npm ci
npm run check
npm --prefix packages/obsidian-excalidraw-layer-manager run build
LMX_VAULT_TARGET="$PWD/apps/lab-vault/Excalidraw/Scripts/LayerManager.md" \
  npm --prefix packages/obsidian-excalidraw-layer-manager run sync:vault
```

Open `apps/lab-vault` as a vault, enable Excalidraw, configure its script folder as `Excalidraw/Scripts`, open `testing.md` in Excalidraw view, and execute `LayerManager` through Excalidraw's script controls.

**Always choose the deployment target explicitly.** Without `LMX_VAULT_TARGET`, the package defaults to a maintainer-specific personal vault path, not the repository lab vault. The [deployment guide](docs/project/2026-04-14-safe-deployment-and-reload-workflow.md) covers receipts, backup, and rollback.

## Work with the panel

The panel supports row and range selection, inline rename, visibility, locking, deletion, grouping, relative ordering, drag/drop, filtering, quick move with remembered destinations, and **Focus in drawing** (`Z` or crosshair toolbar button) to zoom the canvas to the currently selected elements or groups without mutating scene history. The header `?` opens keyboard help by click, Enter, or Space. Tab enters its scrolling content; Escape closes it and returns focus to the help button. Help stays open at its reading position during ordinary refreshes without moving focus from elsewhere. A new view context or remount resets it; adoption of the existing panel into another window preserves it. Filtering changes what is visible; it does not silently narrow structural command targets.

Normal user close stops the owning runtime. Explicitly running the script again starts a replacement. Losing the associated drawing keeps the panel available in an inactive or unbound state. Ordinary labels are stored in `customData.lmx.label`; frames use native `name`.

Read the [usage guide](docs/guides/usage.md), [host contract](docs/reference/runtime-and-host-contract.md), and [metadata contract](docs/reference/metadata-contract.md) for details and limitations.

### Shortcut hints and privacy

Open `?` → **Shortcut hints and privacy** to mute individual shortcuts, turn off both hints and learning, or disable introductions for newly added shortcuts. Help and practice always work. **Inspect local data** shows the current record and offers a reset that erases progress and restores defaults (hints on).

An opening can show one applicable hint, at most twice per UTC day. Each shortcut gets at most three introductions, including its initial build announcement. Only deliberate keyboard toggles of Preview (`P`), Board Locator (`Shift+P`) and Follow (`Shift+Z`) in the live tree count. The first use stops introductions. After three uses, reminders are eligible after 14 days, then 45 and 90 days from actual displays. Muting or turning hints off pauses learning without clearing progress.

The script uses Obsidian’s device-local storage for this vault (`layer-manager:shortcut-discovery:v1`), not synced script settings. It keeps preferences, feature states, capped counts and UTC days, not event history, search text or drawing data. No network calls. Local data is not encrypted or separated by account. If the App storage API is absent at startup, changes last only in memory. If access fails or disappears later, hints and learning pause. The inspector shows the last known counters, not a confirmed disk record. Restoring access alone does not retry. Use reset only if you want to erase progress and restore defaults. If erasure cannot be confirmed, the controls report it and hints stay off; old data may remain on disk.

## Develop and verify

```bash
# Run from this package directory.
npm run check:fast       # Biome and both TypeScript checks
npm test                 # Vitest suite
npm run arch             # Dependency-boundary checks
npm run check            # Recovery gate, dead code, coverage, deployment proof
npm run build            # Generate dist/LayerManager.md; does not activate it
```

`npm run check` includes an external strict documentation checker when package docs are dirty. That checker is not bundled in the repository; a clean-checkout CI pass does not prove it ran. The [verification guide](docs/guides/verification.md) explains the exact detection behavior, local prerequisites, and real-host matrix.

`npm run quality:ts` runs `build/run-ts-quality.mjs` over tracked `src/` diffs (`-U0`, `--diff-filter=ACMR`, `mutations.maxSites: 25`). In `HEAD (worktree)` mode, untracked new files under `src/` are not synthesized into `git diff`; stage (`git add`) or commit them before running `quality:ts` if you want them included in the change set.

## Documentation and source ownership

Start at the [documentation index](docs/README.md). Current references describe published code; dated investigations retain their historical conclusions and are marked accordingly. The [import record](docs/project/import-origin.md) explains the package's origin. The [package boundary](docs/project/script-style-package-boundary.md) explains why it remains a script.

The package exports its metadata types from `src/model/entities.ts`; there is no new metadata package or public barrel added for this correction. Source code, rather than generated script edits, owns runtime changes.

## License

MIT. See [LICENSE](LICENSE).
