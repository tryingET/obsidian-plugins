import { describe, expect, it, vi } from "vitest"
import { type DiscoveryId, DiscoveryStore } from "../src/ui/sidepanel/keyboard/discoveryStore.js"
import { keyboardCopy } from "../src/ui/sidepanel/keyboard/keyboardCopy.js"
import { ShortcutDiscovery } from "../src/ui/sidepanel/keyboard/shortcutDiscovery.js"
import { SidepanelKeyboardHelp } from "../src/ui/sidepanel/render/keyboardHelp.js"
import {
  FakeDocument,
  type FakeDomElement,
  FakeDomEvent,
  flattenElements,
} from "./sidepanelTestHarness.js"

const click = (node: FakeDomElement) =>
  node.dispatchEvent(Object.assign(new FakeDomEvent("click"), { isTrusted: true }))

function fixture(policy = new ShortcutDiscovery(new DiscoveryStore(), () => 10)) {
  const doc = new FakeDocument()
  const copy = keyboardCopy("de")
  const available = vi.fn((id: DiscoveryId) => id === "canvas.follow")
  const help = new SidepanelKeyboardHelp("discovery", copy, "generic", undefined, {
    policy,
    available,
  })
  const nodes = help.render(
    doc as unknown as Document,
    () => doc.createElement("span") as unknown as Node,
  )
  const button = nodes.button as unknown as FakeDomElement
  const panel = nodes.panel as unknown as FakeDomElement
  // Build lazy controls, then supply geometry independently of the opportunity under test.
  button.click()
  button.click()
  function find(matches: (node: FakeDomElement) => boolean) {
    const node = flattenElements(panel).find(matches)
    if (!node) throw new Error(`Missing discovery element: ${matches}`)
    return node
  }
  const slot = find((el) => el.getAttribute("role") === "note")
  Object.assign(panel, { clientHeight: 240, clientWidth: 280 })
  Object.assign(slot, { clientHeight: 40, clientWidth: 240 })
  const reset = find((el) => el.textContent === copy.studio("reset"))
  const data = () => JSON.parse(find((el) => el.tagName === "PRE").textContent ?? "")
  function toggle(label: string, checked: boolean) {
    const box = find(
      (el) =>
        el.type === "checkbox" &&
        !!el.parentElement?.children.some((child) => child.textContent?.startsWith(label)),
    )
    click(Object.assign(box, { checked }))
  }
  return {
    policy,
    doc,
    button,
    panel,
    help,
    slot,
    available,
    find,
    toggle,
    reset,
    data,
    text: copy.studio,
  }
}

describe("private discovery in keyboard help", () => {
  it("spends only on trusted visible expansion, never hidden, scrolled, clipped, repeated or refreshed", () => {
    const { policy, doc, button, panel, help, slot, available } = fixture()
    const open = vi.spyOn(policy, "open")
    button.focus()
    button.click()
    button.click()
    expect(open).not.toHaveBeenCalled()
    const repeated = new FakeDomEvent("keydown", { key: "Enter", repeat: true })
    button.dispatchEvent(repeated)
    expect(repeated.defaultPrevented).toBe(true)
    Object.assign(doc, { hidden: true })
    click(button)
    expect(slot).toMatchObject({ hidden: true })
    click(button)
    Object.assign(doc, { hidden: false })
    panel.scrollTop = 500
    click(button)
    expect(panel.scrollTop).toBe(500)
    click(button)
    panel.scrollTop = 0
    slot.clientWidth = 281
    click(button)
    slot.clientWidth = 240
    help.restoreFocus()
    expect(policy.inspect().data.shownToday).toBe(0)
    expect(slot).toMatchObject({ hidden: true })
    click(button)
    click(button)
    expect(slot.textContent).toContain("Neu seit Build 72634953")
    expect(slot.textContent).toContain("Shift+Z")
    expect(doc.activeElement).toBe(button)
    help.restoreFocus()
    available.mockReturnValue(false)
    help.restoreFocus()
    expect(slot).toMatchObject({ hidden: true })
    available.mockImplementation((id) => id === "canvas.follow")
    help.restoreFocus()
    expect(open).toHaveBeenCalledTimes(4)
    expect(policy.inspect().data.shownToday).toBe(1)
    click(button)
    click(button)
    expect(slot.textContent).toContain("Shift+Z")
    expect(slot.textContent).not.toContain("Build")
    click(button)
    click(button)
    expect(slot).toMatchObject({ hidden: true })
    expect(policy.inspect().data.shownToday).toBe(2)
  })

  it("keeps search, lookup and sample-board actions independent of hints and learning", () => {
    const { policy, button, find, help } = fixture()
    click(button)
    const before = policy.inspect().data
    const search = find((el) => el.type === "search")
    search.value = "Private drawing title"
    search.dispatchEvent(new FakeDomEvent("input"))
    const lookup = find((el) => el.tagName === "SELECT")
    lookup.value = "p"
    lookup.dispatchEvent(new FakeDomEvent("change"))
    const sample = find((el) => el.getAttribute("class") === "lmx-sample")
    sample.dispatchEvent(
      Object.assign(new FakeDomEvent("keydown", { key: "p" }), { isTrusted: true }),
    )
    click(find((el) => el.tagName === "BUTTON" && el.textContent === "Shift+Z"))
    help.restoreFocus()
    expect(policy.inspect().data).toEqual(before)
    expect(JSON.stringify(before)).not.toContain(search.value)
  })

  it("uses native preferences, inspects exactly the retained fields, and erases only on deliberate activation", () => {
    const { policy, button, slot, text, data, reset, toggle, find, help } = fixture()
    click(button)
    expect(find((el) => el.textContent === text("memory"))).toBeDefined()
    expect(data()).toStrictEqual(policy.inspect().data)
    toggle(text("mute"), true)
    expect(data().muted).toEqual(["preview.selection"])
    toggle(text("pause"), true)
    expect(slot).toMatchObject({ hidden: true })
    click(button)
    click(button)
    policy.confirmed("canvas.follow")
    expect(data()).toStrictEqual(policy.inspect().data)
    expect(data().shownToday).toBe(1)
    expect(find((el) => el.type === "search")).toBeDefined()
    reset.click()
    expect(data().off).toBe(true)
    toggle(text("pause"), false)
    toggle(text("releases"), false)
    click(button)
    click(button)
    expect(slot).toMatchObject({ hidden: true })
    expect(data().features["canvas.follow"].introductions).toBe(1)
    click(reset)
    expect(data()).toStrictEqual({
      off: false,
      releaseIntroductions: true,
      muted: [],
      features: {},
      lastDay: null,
      shownToday: 0,
    })
    expect(slot).toMatchObject({ hidden: true })
    help.reset()
    policy.configure({ off: true })
    click(reset)
    click(button)
    expect(policy.inspect().data.off).toBe(true)
  })

  it("retains the pause and cap through storage loss and reports a failed reset until a trusted retry", () => {
    let saved: unknown = null
    const loadLocalStorage = () => saved
    const saveLocalStorage = vi.fn((_key: string, value: unknown) => {
      saved = structuredClone(value)
    })
    const app = { loadLocalStorage, saveLocalStorage }
    const { button, available, help, slot, toggle, text, data, reset, find } = fixture(
      new ShortcutDiscovery(new DiscoveryStore(app), () => 10),
    )
    available.mockReturnValue(true)
    for (let i = 0; i < 3; i++) {
      if (i) click(button)
      click(button)
      expect(slot).toMatchObject({ hidden: i === 2 })
    }
    toggle(text("pause"), true)
    const paused = data()
    expect(paused).toMatchObject({ off: true, shownToday: 2 })
    expect(saved).toStrictEqual(paused)
    saveLocalStorage.mockClear()
    Reflect.deleteProperty(app, "loadLocalStorage")
    help.restoreFocus()
    click(button)
    click(button)
    expect(saved).toStrictEqual(paused)
    expect(data()).toStrictEqual(paused)
    expect(slot).toMatchObject({ hidden: true })
    expect(find((el) => el.textContent === text("error")).getAttribute("aria-live")).toBe("polite")
    const pause = find((el) => el.type === "checkbox")
    expect(pause).toMatchObject({ checked: true, disabled: true })

    app.loadLocalStorage = loadLocalStorage
    Reflect.deleteProperty(app, "saveLocalStorage")
    click(reset)
    const failure = find((el) => el.textContent === text("resetFailed"))
    expect(failure.getAttribute("aria-live")).toBe("polite")
    expect(data()).toStrictEqual(paused)
    expect(saved).toStrictEqual(paused)
    app.saveLocalStorage = saveLocalStorage
    help.restoreFocus()
    reset.click()
    expect(saveLocalStorage).not.toHaveBeenCalled()
    expect(data()).toStrictEqual(paused)
    click(reset)
    expect(saveLocalStorage).toHaveBeenCalledExactlyOnceWith(
      "layer-manager:shortcut-discovery:v1",
      null,
    )
    expect(saved).toBeNull()
    expect(failure.textContent).toBe("")
    expect(find((el) => el.textContent === text("local"))).toBeDefined()
    expect(data()).toMatchObject({ off: false, shownToday: 0, features: {} })
    expect(pause).toMatchObject({ checked: false, disabled: false })
  })

  it("reflects another open view's opt-out and reset without spending, moving focus or retaining disposed controls", () => {
    const first = fixture()
    const other = fixture(first.policy)
    click(first.button)
    first.button.focus()
    other.button.click()
    other.toggle(other.text("pause"), true)
    expect(first.slot).toMatchObject({ hidden: true })
    expect(first.data()).toStrictEqual(first.policy.inspect().data)
    expect(first.doc.activeElement).toBe(first.button)
    click(other.reset)
    expect(first.data().shownToday).toBe(0)
    first.policy.confirmed("canvas.follow")
    expect(first.data().features["canvas.follow"].practices).toBe(1)
    first.help.reset()
    click(other.reset)
    expect(first.data().features["canvas.follow"].practices).toBe(1)
  })
})
