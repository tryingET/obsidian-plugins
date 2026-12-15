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
  stubHintPresentation,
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
  const range = stubHintPresentation(slot)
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
    range,
    available,
    find,
    toggle,
    reset,
    data,
    text: copy.studio,
  }
}

// M9 F3: a positive layout box and checkVisibility() despite clipping outside Studio.
function displayFixture(policy?: ShortcutDiscovery) {
  const ui = fixture(policy)
  const { doc, panel, slot } = ui
  const shell = doc.createElement("div")
  const wrapper = shell.appendChild(doc.createElement("div"))
  wrapper.appendChild(panel)
  Object.assign(shell, { clientHeight: 700, clientWidth: 460 })
  Object.assign(wrapper, { clientHeight: 240, clientWidth: 280 })
  Object.assign(wrapper.style, { overflowY: "auto" })
  Object.assign(doc.defaultView, {
    innerWidth: 460,
    innerHeight: 700,
    getComputedStyle: (element: FakeDomElement) => element.style,
  })
  ui.range.getClientRects.mockImplementation(() => [slot.getBoundingClientRect()])
  vi.spyOn(slot, "getBoundingClientRect").mockReturnValue({
    left: 12,
    right: 252,
    top: 89,
    bottom: 124,
    width: 240,
    height: 35,
  })
  return { ...ui, shell, wrapper }
}

describe("private discovery in keyboard help", () => {
  it.each([
    ["introduce", "shell"],
    ["remind", "shell"],
    ["introduce", "auto paint"],
    ["remind", "auto paint"],
    ["introduce", "scaled shell"],
    ["remind", "scaled shell"],
    ["introduce", "soft keyboard"],
    ["remind", "soft keyboard"],
  ] as const)("charges %s only on a fresh opening after the %s clip clears", (kind, clip) => {
    let day = 10
    let saved: unknown = null
    const saveLocalStorage = vi.fn((_key: string, value: unknown) => {
      saved = structuredClone(value)
    })
    const store = new DiscoveryStore({ loadLocalStorage: () => saved, saveLocalStorage })
    const policy = new ShortcutDiscovery(store, () => day)
    if (kind === "remind") {
      for (let i = 0; i < 3; i++) policy.confirmed("canvas.follow")
      expect(saved).toMatchObject({ features: { "canvas.follow": { due_day: 24, reminders: 0 } } })
    }
    const { doc, shell, button, slot, help, text, data } = displayFixture(policy)
    const viewport = { offsetTop: 0, offsetLeft: 0, width: 460, height: 700 }
    if (clip === "soft keyboard") {
      Object.assign(doc.defaultView, { visualViewport: viewport })
    } else if (clip === "auto paint") {
      Object.assign(shell.style, {
        contentVisibility: "auto",
        contain: "none",
        overflowX: "visible",
        overflowY: "visible",
      })
    } else {
      Object.assign(shell.style, { overflowX: "hidden", overflowY: "hidden" })
    }
    if (clip === "scaled shell") {
      // H7: scale(.5) includes an 80px bottom border. At 65px, paint ends at
      // y=32.5 but the border box reaches 72.5, beyond the entire note.
      Object.defineProperty(shell, "offsetHeight", { get: () => shell.clientHeight + 80 })
      Object.assign(shell, { offsetWidth: 460 })
      vi.spyOn(shell, "getBoundingClientRect").mockImplementation(() => {
        const height = (shell.clientHeight + 80) / 2
        return { top: 0, left: 0, bottom: height, right: 230, width: 230, height }
      })
      vi.mocked(slot.getBoundingClientRect).mockReturnValue({
        left: 6,
        right: 126,
        top: 44.5,
        bottom: 62,
        width: 120,
        height: 17.5,
      })
    }
    // Browser witness for these fixtures: paint ends at the *scaled* client
    // edge, irrespective of how much border remains below it.
    if (clip !== "soft keyboard") {
      Object.assign(doc, {
        elementFromPoint: (_x: number, y: number) =>
          y < shell.clientHeight * (clip === "scaled shell" ? 0.5 : 1) ? slot : shell,
      })
    }
    const openings =
      kind === "remind"
        ? [
            { clipped: 24, visible: 30, reminders: 1, due_day: 75 },
            { clipped: 75, visible: 81, reminders: 2, due_day: 171 },
            { clipped: 171, visible: 177, reminders: 2, due_day: 267 },
          ]
        : [{ clipped: 24, visible: 30, reminders: 0, due_day: null }]
    for (const { clipped, visible, reminders, due_day } of openings) {
      saveLocalStorage.mockClear()
      const before = data()
      day = clipped
      // The layout viewport still fits the whole hint.
      if (clip === "soft keyboard") viewport.height = 123
      else shell.clientHeight = 65
      click(button)
      expect(saveLocalStorage).not.toHaveBeenCalled()
      expect(data()).toStrictEqual(before)
      expect(slot).toMatchObject({ hidden: true, textContent: "" })

      day = visible
      shell.clientHeight = 700
      viewport.height = 700
      help.restoreFocus()
      expect(slot).toMatchObject({ hidden: true })
      expect(saveLocalStorage).not.toHaveBeenCalled()
      click(button)
      click(button)
      help.restoreFocus()
      expect(slot).toMatchObject({ hidden: false })
      expect(slot.textContent).toContain(text(kind))
      expect(saveLocalStorage).toHaveBeenCalledTimes(1)
      expect(saved).toStrictEqual(data())
      expect(saved).toMatchObject({
        shownToday: 1,
        lastDay: visible,
        features: {
          "canvas.follow": { introductions: kind === "remind" ? 0 : 1, reminders, due_day },
        },
      })
      click(button)
    }
  })

  it("needs the text of every line exposed, not just hits around the slot", () => {
    const { doc, range, slot, button, data, help } = displayFixture()
    range.getClientRects.mockReturnValue([
      { left: 12, right: 245, top: 90, bottom: 104, width: 233, height: 14 },
      { left: 12, right: 60, top: 107, bottom: 121, width: 48, height: 14 },
    ])
    // Cover the middle of the short second line only. The slot center and edges still hit.
    const cover = doc.createElement("div")
    Object.assign(doc, {
      elementFromPoint: (x: number, y: number) =>
        x > 24 && x < 48 && y > 107 && y < 121 ? cover : slot,
    })
    const before = data()
    click(button)
    expect(data()).toStrictEqual(before)
    expect(slot).toMatchObject({ hidden: true, textContent: "" })
    expect(range.selectNodeContents).toHaveBeenCalledWith(slot)
    Object.assign(doc, { elementFromPoint: () => slot })
    help.restoreFocus()
    expect(data()).toStrictEqual(before)
    click(button)
    click(button)
    expect(slot.textContent).toContain("Shift+Z")
    expect(data().shownToday).toBe(1)
    help.restoreFocus()
    expect(range.selectNodeContents).toHaveBeenCalledTimes(2)
  })

  it("requires current owner and root evidence after adoption", () => {
    const { doc, slot, panel, button, data } = displayFixture()
    const next = new FakeDocument()
    Object.assign(panel, { ownerDocument: next })
    Object.assign(slot, { ownerDocument: next })
    const range = stubHintPresentation(slot)
    Object.assign(doc, { hidden: true })
    const host = next.createElement("div")
    Object.assign(next, { elementFromPoint: () => host })
    const root = { elementFromPoint: vi.fn(() => host) }
    Object.assign(slot, { getRootNode: () => root })
    click(button)
    expect(data().shownToday).toBe(0)
    click(button)
    root.elementFromPoint.mockReturnValue(slot)
    click(button)
    expect(range.selectNodeContents).toHaveBeenCalledWith(slot)
    expect(slot.textContent).toContain("Shift+Z")
    expect(data().shownToday).toBe(1)
  })

  it.each([
    "missing visibility",
    "disconnected",
    "missing hit test",
    "null hit",
    "throwing hit test",
    "missing viewport",
    "missing range",
    "empty range",
    "throwing range",
    "degenerate fragment",
  ])("declines uncertain evidence without spending or breaking help: %s", (fault) => {
    const { button, doc, slot, range, data } = displayFixture()
    const fail = () => {
      throw new Error("probe unavailable")
    }
    if (fault === "missing visibility") Object.assign(slot, { checkVisibility: undefined })
    if (fault === "disconnected") Object.assign(slot, { isConnected: false })
    if (fault === "missing hit test") Object.assign(doc, { elementFromPoint: undefined })
    if (fault === "null hit") Object.assign(doc, { elementFromPoint: () => null })
    if (fault === "throwing hit test") Object.assign(doc, { elementFromPoint: fail })
    if (fault === "missing viewport") Object.assign(doc.defaultView, { visualViewport: null })
    if (fault === "missing range") Object.assign(doc, { createRange: undefined })
    if (fault === "empty range") range.getClientRects.mockReturnValue([])
    if (fault === "throwing range") range.getClientRects.mockImplementation(fail)
    if (fault === "degenerate fragment")
      range.getClientRects.mockReturnValue([
        { left: 12, right: 12, top: 90, bottom: 104, width: 0, height: 14 },
      ])
    const before = data()
    click(button)
    expect(button).toMatchObject({ ariaExpanded: "true" })
    expect(slot).toMatchObject({ hidden: true, textContent: "" })
    expect(data()).toStrictEqual(before)
    click(button)
    stubHintPresentation(slot)
    click(button)
    expect(slot.textContent).toContain("Shift+Z")
    expect(data().shownToday).toBe(1)
  })

  it("respects the clipping axis and client area, not non-clipping or border boxes", () => {
    const { doc, shell, wrapper, button, slot, data } = displayFixture()
    Object.assign(doc, {
      elementFromPoint: (x: number, y: number) =>
        x >= 1 && x < 1 + shell.clientWidth && y < wrapper.clientHeight ? slot : shell,
    })
    Object.assign(shell.style, { overflowX: "clip", overflowY: "visible" })
    Object.assign(shell, { clientLeft: 1, clientWidth: 250, clientHeight: 65 })
    vi.spyOn(shell, "getBoundingClientRect").mockReturnValue({
      top: 0,
      left: 0,
      bottom: 65,
      right: 254,
      height: 65,
      width: 254,
    })
    click(button)
    expect(data().shownToday).toBe(0)
    click(button)
    shell.clientWidth = 251
    wrapper.clientHeight = 123
    click(button)
    expect(data().shownToday).toBe(0)
    click(button)
    wrapper.clientHeight = 124
    click(button)
    expect(slot).toMatchObject({ hidden: false })
    expect(data().shownToday).toBe(1)
  })

  it("scales the client inset and extent together on a horizontal clip", () => {
    const { doc, shell, button, slot, data } = displayFixture()
    Object.assign(doc, {
      elementFromPoint: (x: number) => (x >= 12 && x < 12 + shell.clientWidth / 2 ? slot : shell),
    })
    Object.assign(shell.style, { overflowX: "clip", overflowY: "visible" })
    Object.assign(shell, { offsetWidth: 600, clientLeft: 24, clientWidth: 479 })
    vi.spyOn(shell, "getBoundingClientRect").mockReturnValue({
      left: 0,
      right: 300,
      top: 0,
      bottom: 700,
      width: 300,
      height: 700,
    })
    click(button)
    expect(data().shownToday).toBe(0) // Client x=12..251.5, note x=12..252.
    click(button)
    shell.clientWidth = 480
    click(button)
    expect(data().shownToday).toBe(1)
  })

  it("rejects a partial paint clip even when clientHeight rounds up", () => {
    const { doc, shell, button, slot, data } = displayFixture()
    Object.assign(doc, {
      elementFromPoint: (_x: number, y: number) => (y < 123.75 ? slot : shell),
    })
    Object.assign(shell.style, { contain: "layout paint" })
    shell.clientHeight = 124
    vi.spyOn(shell, "getBoundingClientRect").mockReturnValue({
      top: 0,
      left: 0,
      bottom: 123.75,
      right: 460,
      height: 123.75,
      width: 460,
    })
    click(button)
    expect(data().shownToday).toBe(0)
    click(button)
    Object.assign(shell.style, { contain: "layout" })
    Object.assign(doc, { elementFromPoint: () => slot })
    click(button)
    expect(data().shownToday).toBe(1)
  })

  it("intersects an offset visual viewport with layout bounds in client coordinates", () => {
    const { doc, button, data } = displayFixture()
    const viewport = { offsetTop: 90, offsetLeft: 12, width: 240, height: 35 }
    Object.assign(doc.defaultView, { visualViewport: viewport })
    click(button)
    expect(data().shownToday).toBe(0)
    click(button)
    viewport.offsetTop = 89
    Object.assign(doc.defaultView, { innerWidth: 251 })
    click(button)
    expect(data().shownToday).toBe(0)
    click(button)
    Object.assign(doc.defaultView, { innerWidth: 460 })
    click(button)
    expect(data().shownToday).toBe(1)
  })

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

  it.each([
    [24, 1, 69],
    [69, 2, 159],
    [159, 2, 249],
  ] as const)(
    "requires budget for the Follow reminder on day %i",
    (lastDay, reminders, due_day) => {
      const follow = {
        state: "dormant",
        introductions: 0,
        practices: 3,
        last_success_day: 10,
        reminders,
        due_day,
      }
      for (const shownToday of [1, 0]) {
        const seed = {
          off: false,
          releaseIntroductions: true,
          muted: [],
          lastDay,
          shownToday,
          features: { "canvas.follow": follow },
        }
        let saved: unknown = seed
        const saveLocalStorage = vi.fn((_key: string, value: unknown) => {
          saved = structuredClone(value)
        })
        const store = new DiscoveryStore({
          loadLocalStorage: () => structuredClone(saved),
          saveLocalStorage,
        })
        const { button, available, slot, data, reset, find, text } = displayFixture(
          new ShortcutDiscovery(store, () => lastDay),
        )
        available.mockReturnValue(true)
        for (let i = 0; i < 3; i++) {
          click(button)
          if (shownToday === 1 && i === 0) {
            expect(slot).toMatchObject({ hidden: false })
            expect(slot.textContent).toContain(": P —")
          } else {
            expect(slot).toMatchObject({ hidden: true, textContent: "" })
          }
          click(button)
        }
        if (shownToday === 1) {
          expect(saveLocalStorage).toHaveBeenCalledOnce()
          expect(saved).toMatchObject({
            shownToday: 2,
            features: { "preview.selection": { introductions: 1 } },
          })
        } else {
          expect(data().off).toBe(true)
          expect(find((el) => el.textContent === text("error"))).toBeDefined()
          expect(find((el) => el.type === "checkbox")).toMatchObject({
            checked: true,
            disabled: true,
          })
          reset.click()
          expect(saveLocalStorage).not.toHaveBeenCalled()
          expect(saved).toStrictEqual(seed)
          click(reset)
          expect(saveLocalStorage).toHaveBeenCalledExactlyOnceWith(
            "layer-manager:shortcut-discovery:v1",
            null,
          )
          expect(saved).toBeNull()
          expect(data()).toMatchObject({ off: false, shownToday: 0, features: {} })
        }
      }
    },
  )

  it.each([
    { today: 25, surplus: false },
    { today: 69, surplus: false },
    { today: 25, surplus: true },
    { today: 69, surplus: true },
  ])("pauses on day $today for an impossible split (surplus=$surplus)", ({ today, surplus }) => {
    const record = {
      state: "dormant",
      introductions: 0,
      practices: 3,
      last_success_day: 10,
      reminders: 1,
      due_day: 69,
    }
    const seed = {
      off: false,
      releaseIntroductions: true,
      muted: surplus ? ["preview.selection", "canvas.follow"] : [],
      lastDay: 25,
      shownToday: surplus ? 2 : 1,
      features: {
        "preview.selection": surplus ? { ...record, due_day: 70 } : record,
        "preview.locator": record,
        "canvas.follow": record,
      },
    }
    let saved: unknown = seed
    const saveLocalStorage = vi.fn((_key: string, value: unknown) => {
      saved = structuredClone(value)
    })
    const store = new DiscoveryStore({
      loadLocalStorage: () => structuredClone(saved),
      saveLocalStorage,
    })
    const ui = displayFixture(new ShortcutDiscovery(store, () => today))
    ui.available.mockReturnValue(true)
    for (let i = 0; i < 3; i++) {
      click(ui.button)
      expect(ui.slot).toMatchObject({ hidden: true, textContent: "" })
      click(ui.button)
    }
    expect(ui.data().off).toBe(true)
    expect(ui.find((el) => el.textContent === ui.text("error"))).toBeDefined()
    expect(ui.find((el) => el.type === "checkbox")).toMatchObject({ checked: true, disabled: true })
    ui.reset.click()
    expect(saveLocalStorage).not.toHaveBeenCalled()
    expect(saved).toStrictEqual(seed)
    click(ui.reset)
    expect(saveLocalStorage).toHaveBeenCalledExactlyOnceWith(
      "layer-manager:shortcut-discovery:v1",
      null,
    )
    expect(saved).toBeNull()
    expect(ui.data()).toMatchObject({ off: false, shownToday: 0, features: {} })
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
