import {
  isFeatureAvailable,
  type KeyboardFeature,
  keyboardFeatures,
  localShortcut,
  type TreeOverrides,
  treeShortcuts,
} from "./featureRegistry.js"

export type ShortcutQuery = Parameters<typeof treeShortcuts>[0]
type TreeCapabilities = Omit<Parameters<typeof isFeatureAvailable>[1], "context">

interface LocalMatch {
  readonly feature: KeyboardFeature
  readonly available: boolean
}

export interface ShortcutDiagnostic {
  readonly local: readonly LocalMatch[]
  readonly external: "unknown"
}

/**
 * A binding lookup, not an event or a prediction of success. Each context assumes
 * focus there (and help open), normal input outside composition and no suppression.
 * An empty local list says nothing about Obsidian, plugins or the OS.
 */
export function lookupShortcut(
  chord: ShortcutQuery,
  tree: TreeCapabilities | null,
  overrides?: TreeOverrides,
): ShortcutDiagnostic {
  const local: LocalMatch[] = []
  const candidates = treeShortcuts(chord, overrides)
  // Match dispatch precedence, including fallback to single-row navigation.
  const active =
    tree &&
    candidates.find(({ feature }) => isFeatureAvailable(feature, { ...tree, context: "tree" }))
  const match = active ?? candidates[0]
  if (match) local.push({ feature: match.feature, available: Boolean(active) })

  // These handlers use only event.key. Overlap between focus contexts is intentional.
  for (const context of ["rename", "filter", "help"] as const) {
    const id = localShortcut(context, chord.key)
    if (!id) continue
    const feature = keyboardFeatures.find((entry) => entry.id === id)
    if (feature) local.push({ feature, available: true })
  }
  return { local, external: "unknown" }
}
