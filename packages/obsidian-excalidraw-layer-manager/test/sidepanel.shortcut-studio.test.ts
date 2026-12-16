import { describe, expect, it, vi } from "vitest"
import { keyboardFeatures } from "../src/ui/sidepanel/keyboard/featureRegistry.js"
import { keyboardCopy } from "../src/ui/sidepanel/keyboard/keyboardCopy.js"
import { lookupShortcut } from "../src/ui/sidepanel/keyboard/keyboardDiagnostics.js"
import {
  bindingLabels,
  type KeyboardPlatform,
} from "../src/ui/sidepanel/keyboard/keyboardLabels.js"
import { SidepanelKeyboardHelp } from "../src/ui/sidepanel/render/keyboardHelp.js"
import {
  FakeDocument,
  type FakeDomElement,
  FakeDomEvent,
  flattenElements,
} from "./sidepanelTestHarness.js"

function find(root: FakeDomElement, tag: string, text?: string) {
  const node = flattenElements(root).find(
    (el) => el.tagName === tag && (text === undefined || el.textContent === text),
  )
  if (!node) throw new Error(`Missing ${tag}: ${text ?? ""}`)
  return node
}

function fixture(locale: "en" | "de" = "en", platform: KeyboardPlatform = "apple") {
  const doc = new FakeDocument()
  const root = doc.createElement("div")
  const copy = keyboardCopy(locale)
  const preview = vi.fn()
  const tree = { host: { toggleSelectionPreview: preview }, actions: {} }
  const help = new SidepanelKeyboardHelp("studio", copy, platform, (query) =>
    lookupShortcut(query, tree),
  )
  const render = (owner = doc) =>
    help.render(
      owner as unknown as Document,
      () => owner.createElement("span") as unknown as HTMLElement,
    )
  const initial = render()
  const button = root.appendChild(initial.button as unknown as FakeDomElement)
  const panel = root.appendChild(initial.panel as unknown as FakeDomElement)
  button.click()
  const list = find(panel, "UL")
  const search = Object.assign(find(panel, "INPUT"), { nodeType: 1 })
  const row = (id: string) => {
    const item = list.children.find((el) => el.getAttribute("data-feature") === id)
    if (!item) throw new Error(`Missing ${id}`)
    return item
  }
  const filter = (value: string) => {
    search.value = value
    search.dispatchEvent(new FakeDomEvent("input"))
    return list.children
      .filter((el) => !(el as FakeDomElement & { hidden: boolean }).hidden)
      .map((el) => el.getAttribute("data-feature"))
  }
  return { doc, root, help, button, panel, list, search, row, filter, render, tree, preview }
}

describe("Read-only Shortcut Studio", () => {
  it("labels native search and exposes every command, alternative and focus context once", () => {
    const { panel, list, search, row } = fixture("de")
    const de = keyboardCopy("de")
    expect(find(panel, "LABEL", "Befehl oder Taste suchen")).toMatchObject({ htmlFor: search.id })
    expect(search.type).toBe("search")
    expect(search.getAttribute("aria-controls")).toBe(list.id)
    expect(list.getAttribute("aria-label")).toBe("Kürzelstudio")
    expect(list.children).toHaveLength(keyboardFeatures.length)
    for (const feature of keyboardFeatures) {
      const item = row(feature.id)
      expect(find(item, "STRONG").textContent).toBe(de.feature(feature).ariaLabel)
      expect(
        flattenElements(item).some((el) =>
          el.textContent?.startsWith(de.diagnostic(feature.context)),
        ),
      ).toBe(true)
      expect(
        flattenElements(item)
          .filter((el) => el.tagName === "KBD")
          .map((el) => el.textContent),
      ).toEqual(feature.bindings.flatMap((binding) => bindingLabels(binding, "apple")))
    }
    expect(find(row("order.forward"), "SPAN").textContent).toBe("F oder Option + Pfeil nach oben")
    expect(find(row("move.in"), "SPAN").textContent).toBe("Option + Eckige Klammer zu")
  })

  it("matches local and English terms, overlapping contexts and exact single keys; announces empty and reset states", () => {
    const { doc, panel, filter, search } = fixture("de")
    const status = flattenElements(panel).find((el) => el.getAttribute("role") === "status")
    expect(filter("  ÜBERSICHTSKARTE  ")).toEqual(["preview.locator"])
    expect(status?.textContent).toBe("1 Befehl")
    expect(filter("board locator")).toEqual(["preview.locator"])
    expect(filter("selection preview")).toEqual(["preview.selection"])
    expect(filter("viewport")).toEqual(["preview.locator"])
    expect(filter("Ausschnitt")).toEqual(["preview.locator"])
    expect(filter("double map")).toEqual(["preview.selection", "preview.locator"])
    expect(filter("p")).toEqual(["preview.selection", "preview.locator"])
    expect(filter("Enter")).toEqual(["layer.rename", "rename.confirm"])
    expect(filter("Escape namensfeld")).toEqual(["rename.cancel"])
    expect(filter("not-a-command")).toEqual([])
    expect(status?.textContent).toBe("Kein passender Befehl im Layer Manager.")
    const clear = find(panel, "BUTTON", "Suche löschen")
    clear.click()
    expect(search.value).toBe("")
    expect(doc.activeElement).toBe(search)
    expect(clear).toMatchObject({ hidden: true })
    expect(status?.textContent).toBe(`${keyboardFeatures.length} Befehle`)
  })

  describe.each(["en", "de"] as const)("%s key labels", (locale) => {
    it.each(["apple", "windows", "linux", "generic"] as const)(
      "finds and highlights every displayed and spoken cap on %s",
      (platform) => {
        const { row, filter } = fixture(locale, platform)
        const separator = ` ${keyboardCopy(locale).studio("or")} `
        for (const { id } of keyboardFeatures) {
          const item = row(id)
          const caps = flattenElements(item).filter((el) => el.tagName === "KBD")
          const spoken = find(item, "SPAN").textContent?.split(separator) ?? []
          expect(spoken).toHaveLength(caps.length)
          for (const [index, cap] of caps.entries()) {
            for (const query of [cap.textContent, spoken[index]]) {
              if (!query) throw new Error(`Missing label for ${id} cap ${index}`)
              expect(filter(query), query).toContain(id)
              expect(cap.getAttribute("data-match"), query).toBe("true")
            }
          }
        }
      },
    )
  })

  it("keeps independent terms separate unless they form a complete key label", () => {
    const { filter } = fixture()
    expect(filter("p a")).toEqual([]) // Not a fragment of “Up arrow”.
    expect(filter("Shift + ArrowDown tree")).toEqual(["select.next"])
  })

  it("handles long pasted whitespace inside spoken keys, aliases and ordinary search terms", () => {
    const { filter } = fixture("de")
    const gap = " ".repeat(16_384)
    expect(filter(` SHIFT\t+${gap}Pfeil${gap}nach\u00a0unten `)).toEqual(["select.next"])
    expect(filter(`Alt + Eckige${gap}Klammer auf`)).toEqual(["move.out"])
    expect(filter(`Shift${gap}+\tArrowDown`)).toEqual(["select.next"])
    expect(filter(`board${gap}locator`)).toEqual(["preview.locator"])
  })

  it.each([
    ["Shift+Forward Delete (⌦)", "layer.delete", "Shift+Forward Delete (⌦)"],
    ["Shift + Delete (⌫)", "layer.delete", "Shift+Delete (⌫)"],
    ["Shift+Delete", "layer.delete", "Shift+Forward Delete (⌦)"],
    ["Meta + SHIFT + m", "select.addRange", "Cmd+Shift+M"],
    ["ctrl+spacebar", "select.toggle", "Ctrl+Space"],
    ["cmd+n", "select.toggle", "Cmd+N"],
    ["alt+BracketLeft", "move.out", "Option+["],
    ["Option+Digit7", "move.destination", "Option+7"],
    ["shift+ArrowDown", "select.next", "Shift+↓"],
    ["shift+backspace", "layer.delete", "Shift+Delete (⌫)"],
  ])("highlights only the matching cap for %s, then clears it", (query, id, label) => {
    const { filter, row } = fixture()
    expect(filter(query)).toEqual([id])
    const matches = () =>
      flattenElements(row(id)).filter((el) => el.getAttribute("data-match") === "true")
    expect(matches().map((el) => el.textContent)).toEqual([label])
    expect(filter("no-such-command")).toEqual([])
    expect(matches()).toEqual([])
    filter("")
    expect(matches()).toEqual([])
  })

  it("refreshes handler availability by feature, not by chord fallback, without invoking handlers or losing search focus", () => {
    const { doc, help, panel, root, search, tree, filter, render, row, preview } = fixture()
    const all = row("tree.expandAll")
    expect(all.getAttribute("data-available")).toBe("false")
    expect(find(all, "DIV", "Layer tree (unavailable here)")).toBeDefined()
    expect(row("tree.expand").getAttribute("data-available")).toBe("true")
    expect(row("preview.selection").getAttribute("data-available")).toBe("true")
    expect(row("preview.locator").getAttribute("data-available")).toBe("false")
    filter("shift+arrowright")
    search.focus()
    expect(help.beforeRender(root as unknown as HTMLElement)).toBe(true)
    doc.activeElement = null
    const expandAll = vi.fn()
    Object.assign(tree.actions, { expandAll })
    expect(render().panel).toBe(panel)
    help.restoreFocus()
    expect(doc.activeElement).toBe(search)
    expect(search.value).toBe("shift+arrowright")
    expect(all.getAttribute("data-available")).toBe("true")
    expect(find(all, "DIV", "Layer tree")).toBeDefined()
    expect(find(all, "KBD").getAttribute("data-match")).toBe("true")
    expect(preview).not.toHaveBeenCalled()
    expect(expandAll).not.toHaveBeenCalled()
  })

  it("distinguishes preview and locator from zoom and follow, with a shortcut to the read-only inspector", () => {
    const { panel, doc, preview } = fixture()
    const guide = find(panel, "DETAILS")
    expect(find(guide, "SUMMARY").textContent).toBe("Two maps, one canvas")
    expect(
      flattenElements(guide)
        .filter((el) => el.tagName === "KBD")
        .map((el) => el.textContent),
    ).toEqual(["P", "Shift+P", "Z", "Shift+Z"])
    const explanations = flattenElements(guide)
      .filter((el) => el.tagName === "SPAN")
      .map((el) => el.textContent)
    expect(explanations).toEqual([
      expect.stringContaining("focused layer"),
      expect.stringContaining("current viewport"),
      expect.stringContaining("changes the zoom"),
      expect.stringContaining("without changing the zoom"),
    ])
    find(panel, "BUTTON", "Check a shortcut").click()
    expect(doc.activeElement).toBe(find(panel, "SELECT"))
    expect(find(find(panel, "FIELDSET"), "KBD", "Cmd").parentElement?.children[0]?.type).toBe(
      "checkbox",
    )
    expect(preview).not.toHaveBeenCalled()
  })

  it("isolates composition, restores focus on Escape and retires old controls in another document", () => {
    const { doc, search, button, panel, filter, render } = fixture()
    filter("Shift+P")
    search.focus()
    for (const init of [{ isComposing: true }, { keyCode: 229 }]) {
      const composing = new FakeDomEvent("keydown", { key: "Escape", ...init })
      panel.dispatchEvent(composing)
      expect(composing.propagationStopped).toBe(true)
      expect(composing.defaultPrevented).toBe(false)
      expect(panel.style["display"]).toBe("block")
    }
    panel.dispatchEvent(new FakeDomEvent("keydown", { key: "Escape" }))
    expect(doc.activeElement).toBe(button)
    button.click()
    expect(find(panel, "INPUT").value).toBe("Shift+P")
    const next = render(new FakeDocument())
    expect(next.button.ariaExpanded).toBe("false")
    find(panel, "BUTTON", "Clear search").click()
    expect(search.value).toBe("Shift+P")
    expect(filter("Delete")).toEqual(["preview.locator"])
    next.button.click()
    expect(find(next.panel as unknown as FakeDomElement, "INPUT").value).toBe("")
  })
})
