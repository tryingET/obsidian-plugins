/** IDs name actions, not keys or translated labels. Keep them stable across layout changes. */
export interface FeatureCopy {
  readonly help: string
  readonly ariaLabel: string
}

// Toggle means Ctrl, Meta or both. Local input handlers intentionally ignore modifiers.
type Modifier = "plain" | "shift" | "toggle" | "toggleShift" | "alt" | "any"
export interface ShortcutBinding {
  readonly key: string
  readonly modifier: Modifier
  readonly code?: string
}

type HostCapability =
  | "focusSelectionInDrawing"
  | "toggleFollowOnCanvas"
  | "revealSelectionInTree"
  | "toggleSelectionPreview"
  | "toggleBoardLocator"
  | "focusRowFilterInput"
  | "runAltStructuralMove"
  | "runNumberedQuickMoveDestination"

type ActionCapability = "expandAll" | "collapseAll"

interface FeatureOptions {
  readonly requires?: HostCapability | ActionCapability
  readonly demo?: "navigation" | "double-map" | "fit-follow"
  readonly introducedIn?: string
  readonly ariaLabel?: string
}

const keys = (modifier: Modifier, ...names: string[]): ShortcutBinding[] =>
  names.map((key) => (key === "Space" ? { key, modifier, code: "Space" } : { key, modifier }))

// Some existing commands check the key only, accepting Shift as well.
const eitherShift = (...names: string[]): ShortcutBinding[] => [
  ...keys("plain", ...names),
  ...keys("shift", ...names),
]
const altDigit = (key: string): ShortcutBinding => ({ key, modifier: "alt", code: `Digit${key}` })
const selection = (modifier: Modifier) => keys(modifier, "Space", "n", "m")

function tree<const Id extends string, const Links extends readonly string[]>(
  id: Id,
  bindings: readonly ShortcutBinding[],
  help: string,
  related: Links,
  options: FeatureOptions = {},
) {
  return {
    id,
    context: "tree" as const,
    bindings,
    english: { help, ariaLabel: options.ariaLabel ?? help },
    related,
    requires: options.requires,
    demo: options.demo,
    introducedIn: options.introducedIn,
  }
}

function local<const Id extends string, const Links extends readonly string[]>(
  id: Id,
  context: "rename" | "filter" | "help",
  key: string,
  help: string,
  related: Links,
) {
  return { ...tree(id, keys("any", key), help, related), context }
}

// Local Layer Manager build that added Follow and Board Locator (AK10759).
const mapRelease = "72634953"

const inventory = [
  tree(
    "focus.previous",
    keys("plain", "ArrowUp"),
    "focus previous row",
    ["focus.next", "select.previous"],
    { demo: "navigation" },
  ),
  tree(
    "focus.next",
    keys("plain", "ArrowDown"),
    "focus next row",
    ["focus.previous", "select.next"],
    { demo: "navigation" },
  ),
  tree("select.previous", keys("shift", "ArrowUp"), "extend selection up", [
    "select.next",
    "select.range",
  ]),
  tree("select.next", keys("shift", "ArrowDown"), "extend selection down", [
    "select.previous",
    "select.range",
  ]),
  tree("focus.first", eitherShift("Home"), "focus first row", ["focus.last"]),
  tree("focus.last", eitherShift("End"), "focus last row", ["focus.first"]),
  tree("focus.pageUp", keys("plain", "PageUp"), "focus one page up", [
    "focus.pageDown",
    "select.pageUp",
  ]),
  tree("focus.pageDown", keys("plain", "PageDown"), "focus one page down", [
    "focus.pageUp",
    "select.pageDown",
  ]),
  tree("select.pageUp", keys("shift", "PageUp"), "extend selection one page up", [
    "select.pageDown",
  ]),
  tree("select.pageDown", keys("shift", "PageDown"), "extend selection one page down", [
    "select.pageUp",
  ]),
  tree("select.row", selection("plain"), "select/deselect row", ["select.toggle", "select.range"], {
    ariaLabel: "Select or deselect the focused row",
  }),
  tree("select.toggle", selection("toggle"), "toggle row", ["select.row", "select.addRange"], {
    ariaLabel: "Toggle the focused row in the selection",
  }),
  tree("select.range", selection("shift"), "select range", ["select.row", "select.addRange"]),
  tree("select.addRange", selection("toggleShift"), "add range to selection", [
    "select.range",
    "select.toggle",
  ]),
  tree("tree.collapse", keys("plain", "ArrowLeft"), "collapse or focus parent", [
    "tree.expand",
    "tree.collapseAll",
  ]),
  tree("tree.expand", keys("plain", "ArrowRight"), "expand or focus first child", [
    "tree.collapse",
    "tree.expandAll",
  ]),
  tree(
    "tree.collapseAll",
    keys("shift", "ArrowLeft"),
    "collapse all",
    ["tree.expandAll", "tree.collapse"],
    { requires: "collapseAll" },
  ),
  tree(
    "tree.expandAll",
    keys("shift", "ArrowRight"),
    "expand all",
    ["tree.collapseAll", "tree.expand"],
    { requires: "expandAll" },
  ),
  tree("layer.visibility", eitherShift("v"), "show/hide", ["layer.lock"], {
    ariaLabel: "Show or hide layers",
  }),
  tree("layer.lock", eitherShift("l"), "lock/unlock", ["layer.visibility"], {
    ariaLabel: "Lock or unlock layers",
  }),
  tree(
    "canvas.fit",
    keys("plain", "z"),
    "focus selection in drawing (fits zoom)",
    ["canvas.follow", "tree.reveal"],
    { requires: "focusSelectionInDrawing", demo: "fit-follow" },
  ),
  tree(
    "canvas.follow",
    keys("shift", "z"),
    "toggle follow on canvas (keeps zoom)",
    ["canvas.fit"],
    { requires: "toggleFollowOnCanvas", demo: "fit-follow", introducedIn: mapRelease },
  ),
  tree("tree.reveal", keys("plain", "s"), "reveal selection in tree", ["canvas.fit"], {
    requires: "revealSelectionInTree",
  }),
  tree("preview.selection", keys("plain", "p"), "toggle preview", ["preview.locator"], {
    requires: "toggleSelectionPreview",
    demo: "double-map",
  }),
  tree("preview.locator", keys("shift", "p"), "toggle board locator", ["preview.selection"], {
    requires: "toggleBoardLocator",
    introducedIn: mapRelease,
    demo: "double-map",
  }),
  tree("filter.focus", keys("plain", "/"), "search rows", ["filter.clear"], {
    requires: "focusRowFilterInput",
  }),
  local("filter.clear", "filter", "Escape", "clear search and return to rows", ["filter.focus"]),
  tree("layer.rename", eitherShift("Enter"), "rename", ["rename.confirm", "rename.cancel"]),
  local("rename.confirm", "rename", "Enter", "confirm inline rename", [
    "rename.cancel",
    "layer.rename",
  ]),
  local("rename.cancel", "rename", "Escape", "cancel inline rename", [
    "rename.confirm",
    "layer.rename",
  ]),
  tree("layer.delete", eitherShift("Delete", "Backspace"), "delete", ["select.row"]),
  tree("order.forward", [...keys("plain", "f"), ...keys("alt", "ArrowUp")], "move forward", [
    "order.backward",
    "order.front",
  ]),
  tree("order.backward", [...keys("plain", "b"), ...keys("alt", "ArrowDown")], "move backward", [
    "order.forward",
    "order.back",
  ]),
  tree("order.front", keys("shift", "f"), "bring to front", ["order.forward", "order.back"]),
  tree("order.back", keys("shift", "b"), "send to back", ["order.backward", "order.front"]),
  tree(
    "move.out",
    [{ modifier: "alt", key: "[", code: "BracketLeft" }],
    "move out of group",
    ["move.in", "move.root"],
    { requires: "runAltStructuralMove" },
  ),
  tree(
    "move.in",
    [{ modifier: "alt", key: "]", code: "BracketRight" }],
    "move into group",
    ["move.out", "move.destination"],
    { requires: "runAltStructuralMove" },
  ),
  tree("move.root", [altDigit("0")], "root", ["move.destination", "move.out"], {
    requires: "runNumberedQuickMoveDestination",
    ariaLabel: "Move to root",
  }),
  tree(
    "move.destination",
    Array.from("123456789", altDigit),
    "pick group",
    ["move.root", "move.in"],
    { requires: "runNumberedQuickMoveDestination" },
  ),
  tree("group.create", eitherShift("g"), "group", ["group.toRoot"]),
  tree("group.toRoot", eitherShift("u"), "move selection to root", ["group.create", "move.out"]),
  local("help.close", "help", "Escape", "close keyboard help", ["focus.next"]),
]

type Entry = (typeof inventory)[number]
export type FeatureId = Entry["id"]
type TreeFeatureId = Extract<Entry, { context: "tree" }>["id"]

// Widen the individual tuples for consumers, but check every related ID against the inventory.
export interface KeyboardFeature {
  readonly id: FeatureId
  readonly context: Entry["context"]
  readonly bindings: readonly ShortcutBinding[]
  readonly english: FeatureCopy
  readonly related: readonly FeatureId[]
  readonly requires: HostCapability | ActionCapability | undefined
  readonly demo: FeatureOptions["demo"]
  readonly introducedIn: string | undefined
}
export const keyboardFeatures: readonly KeyboardFeature[] = inventory

/** Availability here means a handler is present, not that a particular edit will succeed. */
export function isFeatureAvailable(
  feature: KeyboardFeature,
  state: {
    readonly context: KeyboardFeature["context"]
    readonly host?: Partial<Record<HostCapability, unknown>>
    readonly actions?: Partial<Record<ActionCapability, unknown>>
  },
): boolean {
  if (state.context !== feature.context) return false
  const capability = feature.requires
  if (!capability) return true
  if (capability === "expandAll" || capability === "collapseAll") {
    return typeof state.actions?.[capability] === "function"
  }
  return typeof state.host?.[capability] === "function"
}

type LocalFeature = Exclude<Entry, { context: "tree" }>
export function localShortcut(
  context: LocalFeature["context"],
  key: string,
): LocalFeature["id"] | undefined {
  for (const feature of inventory) {
    if (feature.context === context && feature.bindings.some((binding) => binding.key === key)) {
      return feature.id
    }
  }
  return undefined
}

export interface TreeShortcut {
  readonly feature: KeyboardFeature & { readonly context: "tree"; readonly id: TreeFeatureId }
  readonly binding: ShortcutBinding
}

// Only these non-mutating, single-key tree commands are editable. Never rewrite inventory.
export const editableFeatures = inventory.filter(
  (feature) => feature.id === "filter.focus" || feature.id === "tree.reveal",
)
export type EditableId = (typeof editableFeatures)[number]["id"]
export type TreeOverrides = ReadonlyMap<FeatureId, TreeShortcut>

const byKey = new Map<string, TreeShortcut>()
const byAltCode = new Map<string, TreeShortcut>()
for (const feature of inventory) {
  if (feature.context !== "tree") continue
  for (const binding of feature.bindings) {
    const shortcut = { feature, binding }
    byKey.set(`${binding.modifier}:${binding.key}`, shortcut)
    if (binding.modifier === "alt" && binding.code) byAltCode.set(binding.code, shortcut)
  }
}

type ShortcutEvent = Pick<
  KeyboardEvent,
  "key" | "code" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey"
>

export const isSpaceShortcutEvent = (event: Pick<ShortcutEvent, "code" | "key">): boolean =>
  event.code === "Space" || event.key === " " || event.key === "Space" || event.key === "Spacebar"

// This is also the renderer's narrow focus-continuation policy, not a document hotkey map.
export function isNavigationKey(key: string): boolean {
  switch (key) {
    case "ArrowDown":
    case "ArrowUp":
    case "ArrowLeft":
    case "ArrowRight":
    case "Home":
    case "End":
    case "PageDown":
    case "PageUp":
      return true
    default:
      return false
  }
}

/** An Alt move can arrive with a layout-specific key and a different physical code. */
function altMoves(event: ShortcutEvent): TreeShortcut[] {
  const logical = byKey.get(`alt:${event.key}`)
  const candidates = [byAltCode.get(event.code), logical]
  // Quick move (physical digit first), then structural move (left first), then reorder.
  const digit = candidates.find((move) => move?.binding.code?.startsWith("Digit"))
  const bracket =
    candidates.find((move) => move?.feature.id === "move.out") ??
    candidates.find((move) => move?.feature.id === "move.in")
  const moves: TreeShortcut[] = []
  if (digit) moves.push(digit)
  if (bracket) moves.push(bracket)
  if (logical && !logical.binding.code) moves.push(logical)
  return moves
}

/** Match only. The controller checks handler availability, focus, IME, repeat and claims. */
export function treeShortcuts(
  event: ShortcutEvent & Partial<Pick<KeyboardEvent, "getModifierState">>,
  overrides?: TreeOverrides,
): readonly TreeShortcut[] {
  const toggle = event.ctrlKey || event.metaKey
  if (event.altKey && (toggle || event.shiftKey)) return []
  const matches = event.altKey ? altMoves(event) : []
  // Only an authorized Alt command with an optional handler can fall through.
  if (event.altKey && !matches.at(-1)?.feature.requires) return matches
  // Navigation preceded selection aliases in the original controller, even on code=Space.
  const navigation = isNavigationKey(event.key)
  const space = isSpaceShortcutEvent(event)
  if (toggle && navigation && !space) return []
  const key =
    space && !navigation ? "Space" : event.key.length === 1 ? event.key.toLowerCase() : event.key
  const modifier =
    toggle && !navigation
      ? event.shiftKey
        ? "toggleShift"
        : "toggle"
      : event.shiftKey
        ? "shift"
        : "plain"
  const shortcut = byKey.get(`${modifier}:${key}`)
  if (shortcut && !overrides?.has(shortcut.feature.id)) matches.push(shortcut)
  // Logical letters only. Never reinterpret a physical alias (even Space), Alt fallback,
  // AltGraph output or a non-ASCII key that happens to case-fold to a Latin letter.
  if (
    overrides?.size &&
    !shortcut &&
    !event.altKey &&
    modifier === "plain" &&
    !space &&
    /^[a-zA-Z]$/.test(event.key) &&
    !event.getModifierState?.("AltGraph")
  ) {
    for (const candidate of overrides.values()) {
      if (candidate.binding.key === key) matches.push(candidate)
    }
  }

  // Hosts without the optional all-rows operation still navigate the single row.
  if (shortcut?.feature.id === "tree.expandAll" || shortcut?.feature.id === "tree.collapseAll") {
    const single = byKey.get(`plain:${key}`)
    if (single) matches.push(single)
  }
  return matches
}
