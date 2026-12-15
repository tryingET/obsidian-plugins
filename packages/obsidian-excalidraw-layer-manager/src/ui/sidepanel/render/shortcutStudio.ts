import { type EditableId, type FeatureId, keyboardFeatures } from "../keyboard/featureRegistry.js"
import { keyboardCopy } from "../keyboard/keyboardCopy.js"
import type { ShortcutDiagnostic, ShortcutQuery } from "../keyboard/keyboardDiagnostics.js"
import { bindingLabels, type KeyboardPlatform } from "../keyboard/keyboardLabels.js"
import type { LocalBindings } from "../keyboard/localBindings.js"
import { hasLocalHandler, referenceCaps, searchTokens } from "../keyboard/shortcutReference.js"
import { renderShortcutEditor } from "./shortcutEditor.js"
import { type DiscoveryPort, renderShortcutHints } from "./shortcutHints.js"
import { renderShortcutLookup } from "./shortcutLookup.js"
import { renderShortcutPractice } from "./shortcutPractice.js"

type StudioCopy = Pick<
  ReturnType<typeof keyboardCopy>,
  "studio" | "diagnostic" | "feature" | "searchTerms" | "commandCount"
>

const guide = [
  ["preview.selection", "preview"],
  ["preview.locator", "locator"],
  ["canvas.fit", "fit"],
  ["canvas.follow", "follow"],
] as const satisfies readonly [FeatureId, Parameters<StudioCopy["studio"]>[0]][]

function renderMapGuide(panel: HTMLElement, platform: KeyboardPlatform, copy: StudioCopy) {
  const doc = panel.ownerDocument
  const details = panel.appendChild(doc.createElement("details"))
  details.appendChild(doc.createElement("summary")).textContent = copy.studio("maps")
  details.appendChild(doc.createElement("p")).textContent = copy.studio("overview")
  for (const [id, message] of guide) {
    const binding = keyboardFeatures.find((feature) => feature.id === id)?.bindings[0]
    if (!binding) continue
    const line = details.appendChild(doc.createElement("p"))
    line.appendChild(doc.createElement("kbd")).textContent =
      bindingLabels(binding, platform)[0] ?? ""
    line.appendChild(doc.createElement("span")).textContent = ` ${copy.studio(message)}`
  }
}

/** No recorder or command dispatch. Keep one set of nodes for the lifetime of this help panel. */
export function renderShortcutStudio(
  panel: HTMLElement,
  platform: KeyboardPlatform,
  copy: StudioCopy,
  inspect: (query: ShortcutQuery) => ShortcutDiagnostic,
  discovery?: DiscoveryPort,
  bindings?: LocalBindings,
) {
  const doc = panel.ownerDocument
  const english = keyboardCopy("en")
  const plainText = panel.firstChild
  panel.setAttribute("class", "lmx-studio")
  const header = panel.appendChild(doc.createElement("div"))
  header.setAttribute("class", "lmx-studio-line")
  header.appendChild(doc.createElement("h3")).textContent = copy.studio("title")
  const check = header.appendChild(doc.createElement("button"))
  check.type = "button"
  check.textContent = copy.studio("check")
  const hints = discovery && renderShortcutHints(panel, platform, copy, discovery)
  renderMapGuide(panel, platform, copy)
  const disposePractice = renderShortcutPractice(panel, platform, copy)

  const label = panel.appendChild(doc.createElement("label"))
  label.textContent = copy.studio("search")
  const controls = panel.appendChild(doc.createElement("div"))
  controls.setAttribute("class", "lmx-studio-line")
  const search = controls.appendChild(doc.createElement("input"))
  search.id = `${panel.id}-search`
  search.type = "search"
  search.autocomplete = "off"
  search.spellcheck = false
  label.htmlFor = search.id
  const clear = controls.appendChild(doc.createElement("button"))
  clear.type = "button"
  clear.textContent = copy.studio("clear")
  const status = panel.appendChild(doc.createElement("div"))
  status.setAttribute("role", "status")
  status.setAttribute("aria-atomic", "true")
  const list = panel.appendChild(doc.createElement("ul"))
  // Tab out of search to page through results using native scroll keys.
  list.tabIndex = 0
  list.id = `${panel.id}-commands`
  list.setAttribute("role", "list")
  list.setAttribute("aria-label", copy.studio("title"))
  search.setAttribute("aria-controls", list.id)

  const rows = keyboardFeatures.map((feature) => {
    const row = list.appendChild(doc.createElement("li"))
    row.setAttribute("data-feature", feature.id)
    const name = row.appendChild(doc.createElement("div"))
    const action = copy.feature(feature)
    name.appendChild(doc.createElement("strong")).textContent = action.ariaLabel
    const context = name.appendChild(doc.createElement("div"))
    const focus = copy.diagnostic(feature.context)
    const keys = row.appendChild(doc.createElement("div"))
    keys.setAttribute("class", "lmx-studio-caps")
    // Don't depend on punctuation verbosity or adjacency to convey keys and alternatives.
    const alternatives = keys.appendChild(doc.createElement("span"))
    alternatives.setAttribute("class", "lmx-studio-spoken")
    const current = () => bindings?.overrides.get(feature.id)?.feature ?? feature
    const renderCaps = () => {
      const caps = current()
        .bindings.flatMap((binding) => referenceCaps(binding, platform, copy.studio))
        .map((cap) => {
          const element = keys.appendChild(doc.createElement("kbd"))
          element.textContent = cap.label
          element.setAttribute("aria-hidden", "true")
          return { element, matches: cap.matches, spoken: cap.spoken }
        })
      alternatives.textContent = caps.map((cap) => cap.spoken).join(` ${copy.studio("or")} `)

      return caps
    }
    let active = current()
    let caps = renderCaps()
    const terms = [
      action.help,
      action.ariaLabel,
      focus,
      english.diagnostic(feature.context),
      ...copy.searchTerms(feature),
    ]
    const explanation = guide.find(([id]) => id === feature.id)?.[1]
    if (explanation) terms.push(copy.studio(explanation), english.studio(explanation))
    if (feature.demo === "double-map") terms.push(copy.studio("maps"), "double map", "double-map")
    const text = terms.join("\n").toLowerCase()
    const matchesKey = (term: string) => caps.some((cap) => cap.matches(term))
    return {
      matchesKey,
      filter(tokens: string[]) {
        const visible = tokens.every(
          (token) => (token.length > 1 && text.includes(token)) || matchesKey(token),
        )
        row.hidden = !visible
        for (const cap of caps) {
          const match = String(visible && tokens.some(cap.matches))
          if (cap.element.getAttribute("data-match") !== match)
            cap.element.setAttribute("data-match", match)
        }
        return visible
      },
      refresh() {
        if (active !== current()) {
          active = current()
          for (const cap of caps) cap.element.remove()
          caps = renderCaps()
        }
        const available = hasLocalHandler(active, inspect)
        if (row.getAttribute("data-available") === String(available)) return
        row.setAttribute("data-available", String(available))
        context.textContent = available ? focus : `${focus} (${copy.diagnostic("unavailable")})`
      },
    }
  })

  const filter = () => {
    const tokens = searchTokens(search.value, (term) => rows.some((row) => row.matchesKey(term)))
    clear.hidden = !search.value
    const count = rows.filter((row) => row.filter(tokens)).length
    const next = count ? copy.commandCount(count) : copy.diagnostic("none")
    if (status.textContent !== next) status.textContent = next
  }
  const reset = () => {
    search.value = ""
    filter()
    search.focus()
  }
  const lookup = renderShortcutLookup(panel, platform, copy, inspect)
  const editor = bindings && renderShortcutEditor(panel, header, platform, copy, bindings)
  const refreshCommands = () => {
    for (const row of rows) row.refresh()
    lookup.refresh()
  }
  // Retain the compact, copyable pre-Studio reference without duplicating it in the tab flow.
  if (plainText) {
    const compact = panel.appendChild(doc.createElement("details"))
    compact.appendChild(doc.createElement("summary")).textContent = copy.studio("compact")
    compact.appendChild(plainText)
  }
  search.addEventListener("input", filter)
  clear.addEventListener("click", reset)
  check.addEventListener("click", lookup.focus)
  filter()
  return {
    open(trusted: boolean) {
      hints?.open(trusted)
    },
    refresh() {
      hints?.refresh()
      refreshCommands()
    },
    bindingsChanged(changed: EditableId | null) {
      editor?.refresh(changed)
      refreshCommands()
      filter()
    },
    dispose() {
      search.removeEventListener("input", filter)
      clear.removeEventListener("click", reset)
      check.removeEventListener("click", lookup.focus)
      editor?.dispose()
      hints?.dispose()
      disposePractice()
      lookup.dispose()
    },
  }
}
