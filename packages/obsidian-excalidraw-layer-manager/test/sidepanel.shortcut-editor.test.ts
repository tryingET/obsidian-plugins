import { describe, expect, it, vi } from "vitest"
import { keyboardCopy } from "../src/ui/sidepanel/keyboard/keyboardCopy.js"
import { lookupShortcut } from "../src/ui/sidepanel/keyboard/keyboardDiagnostics.js"
import { LocalBindings } from "../src/ui/sidepanel/keyboard/localBindings.js"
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

function fixture(bindings = new LocalBindings(), locale: "en" | "de" = "en") {
  const doc = new FakeDocument()
  // The fake DOM doesn't create a Text node on textContent assignment. Stand in for
  // the node that Studio moves into the compact disclosure when help first opens.
  const compact = doc.createElement("span")
  const create = doc.createElement.bind(doc)
  doc.createElement = (tag) => {
    const node = create(tag)
    if (tag === "div")
      Object.defineProperty(node, "firstChild", {
        get: () => (node.id === "editor-panel" ? compact : null),
      })
    return node
  }
  const copy = keyboardCopy(locale)
  const focusRowFilterInput = vi.fn()
  const tree = { host: { focusRowFilterInput } }
  const help = new SidepanelKeyboardHelp(
    "editor",
    copy,
    "generic",
    (query) => lookupShortcut(query, tree, bindings.overrides),
    undefined,
    bindings,
  )
  const controls = help.render(
    doc as unknown as Document,
    () => create("span") as unknown as HTMLElement,
  )
  const panel = controls.panel as unknown as FakeDomElement
  controls.button.click()
  const summary = find(panel, "SUMMARY", copy.studio("editKeys"))
  const group = summary.parentElement
  if (!group) throw new Error("Missing editor disclosure")
  const row = (id: string) => {
    const select = flattenElements(group).find((el) => el.id === `editor-panel-edit-${id}`)
    if (!select?.parentElement) throw new Error(`Missing ${id}`)
    const apply = find(select.parentElement, "BUTTON")
    return { select, apply, label: find(select.parentElement, "LABEL") }
  }
  const reset = find(group, "BUTTON", copy.studio("resetKeys"))
  const status = flattenElements(group).find((el) => el.getAttribute("role") === "status")
  return { doc, panel, group, help, summary, row, reset, status, compact, focusRowFilterInput }
}

describe("optional local shortcut editor", () => {
  it("offers only supported actions, labels drafts and directs external conflicts to native settings", () => {
    const { doc, panel, group, summary, row, status } = fixture(undefined, "de")
    find(panel, "BUTTON", "Baumkürzel ändern").click()
    expect(group).toMatchObject({ open: true })
    expect(doc.activeElement).toBe(summary)
    expect(flattenElements(group).filter((el) => el.tagName === "SELECT")).toHaveLength(2)
    const info = group.children.map((el) => el.textContent).join(" ")
    expect(info).toContain("Tastaturlayouts")
    expect(info).toContain("nur lokale Konflikte")
    expect(info).toContain("Obsidian → Einstellungen → Tastenkürzel")
    expect(
      flattenElements(panel).filter((el) => el.textContent?.includes("unbekannt. Siehe Obsidian")),
    ).toHaveLength(1)
    expect(info).toContain("Nur vorübergehend")
    const { select, apply, label } = row("filter.focus")
    expect(label).toMatchObject({ htmlFor: select.id })
    expect(apply.getAttribute("aria-label")).toContain("Zeilen durchsuchen")
    expect(select.value).toBe("/")
    select.value = "p"
    select.dispatchEvent(new FakeDomEvent("change"))
    expect(label.textContent).toContain("Aktiv: /")
    apply.click()
    expect(status?.textContent).toMatch(/Nicht geändert.*Vorschau/i)
    expect(label.textContent).toContain("Aktiv: /")
    expect(select.value).toBe("p")
    expect(doc.getListenerCount("keydown")).toBe(0)
  })

  it("updates keycaps, search, lookup and compact copy in place; shared updates stop at teardown", () => {
    const bindings = new LocalBindings()
    const { panel, row, compact, focusRowFilterInput, reset, status } = fixture(bindings)
    const peer = fixture(bindings)
    const search = find(panel, "INPUT")
    search.value = "y"
    search.dispatchEvent(new FakeDomEvent("input"))
    const item = find(panel, "UL").children.find(
      (el) => el.getAttribute("data-feature") === "filter.focus",
    )
    if (!item) throw new Error("Missing search command")
    expect(item).toMatchObject({ hidden: true })
    const lookup = find(panel, "FIELDSET")
    const key = find(lookup, "SELECT")
    key.value = "y"
    key.dispatchEvent(new FakeDomEvent("change"))
    const result = flattenElements(lookup).find((el) => el.getAttribute("aria-live") === "polite")
    expect(result?.textContent).toContain("No matching")
    const { select, apply } = row("filter.focus")
    select.value = "y"
    apply.click()
    expect(status?.textContent).toContain("Applied")
    expect(compact.textContent).toContain("Y search rows")
    expect(item).toMatchObject({ hidden: false })
    expect(item.getAttribute("data-available")).toBe("true")
    expect(find(item, "KBD", "Y").getAttribute("data-match")).toBe("true")
    expect(result?.textContent).toBe("Layer tree: search rows")
    expect(peer.row("filter.focus").select.value).toBe("y")
    peer.help.reset()
    peer.reset.click()
    expect(select.value).toBe("y")
    reset.click()
    expect(select.value).toBe("/")
    expect(compact.textContent).toContain("/ search rows")
    expect(item).toMatchObject({ hidden: true })
    expect(result?.textContent).toContain("No matching")
    expect(peer.row("filter.focus").select.value).toBe("y")
    expect(focusRowFilterInput).not.toHaveBeenCalled()
  })

  it("keeps drafts for other actions until they are applied or explicitly reset", () => {
    const bindings = new LocalBindings()
    const { row, reset } = fixture(bindings)
    const filter = row("filter.focus")
    const reveal = row("tree.reveal")
    filter.select.value = "q"
    reveal.select.value = "y"
    filter.apply.click()
    expect(bindings.overrides.size).toBe(1)
    expect(reveal.select.value).toBe("y")
    reveal.apply.click()
    expect(bindings.overrides.get("tree.reveal")?.binding.key).toBe("y")
    filter.select.value = "/"
    filter.apply.click()
    expect(bindings.overrides.size).toBe(1)
    filter.select.value = "a"
    reset.click()
    expect(filter.select.value).toBe("/")
    expect(reveal.select.value).toBe("s")
  })

  it("keeps recovery visible and usable after a storage failure", () => {
    const saveLocalStorage = vi.fn().mockImplementationOnce(() => {
      throw Error("storage denied")
    })
    const bindings = new LocalBindings({
      loadLocalStorage: () => ({ "tree.reveal": "q" }),
      saveLocalStorage,
    })
    const { row, reset, status } = fixture(bindings)
    const { select, apply } = row("tree.reveal")
    expect(select.value).toBe("q")
    select.value = "y"
    apply.click()
    expect(select.value).toBe("s")
    expect(apply.disabled).toBe(true)
    expect(row("filter.focus").select.disabled).toBe(true)
    expect(status?.textContent).toContain("Defaults are active now")
    expect(reset.disabled).toBe(false)
    reset.click()
    expect(status?.textContent).toContain("restored")
    expect(select.disabled).toBe(false)
    expect(saveLocalStorage).toHaveBeenLastCalledWith("layer-manager:tree-bindings:v1", null)
  })
})
