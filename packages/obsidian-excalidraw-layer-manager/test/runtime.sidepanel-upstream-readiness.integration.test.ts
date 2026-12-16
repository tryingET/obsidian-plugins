import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { EaLike, RawExcalidrawElement } from "../src/adapter/excalidraw-types.js"
import { createLayerManagerRuntime } from "../src/main.js"
import {
  dispatchKeydown,
  FakeDocument,
  type FakeDomElement,
  FakeDomEvent,
  findButtonByExactText,
  findButtonByTitle,
  findRowFilterInput,
  flushAsync,
  getContentRoot,
  makeSidepanelTab,
} from "./sidepanelTestHarness.js"

const findElements = (
  root: FakeDomElement,
  predicate: (el: FakeDomElement) => boolean,
): FakeDomElement[] => {
  const out: FakeDomElement[] = []
  const visit = (node: FakeDomElement): void => {
    if (predicate(node)) {
      out.push(node)
    }
    for (const child of node.children) {
      visit(child)
    }
  }
  visit(root)
  return out
}

const getTreeRoot = (contentRoot: FakeDomElement): FakeDomElement => {
  const tree = findElements(
    contentRoot,
    (el) => (el as FakeDomElement & { role?: string }).role === "tree",
  )[0]
  if (!tree) {
    throw new Error("Expected role=tree container")
  }
  return tree
}

const getTreeRows = (contentRoot: FakeDomElement): FakeDomElement[] => {
  return findElements(
    contentRoot,
    (el) => (el as FakeDomElement & { role?: string }).role === "treeitem",
  )
}

const getStatusLiveRegion = (contentRoot: FakeDomElement): FakeDomElement => {
  const region = findElements(
    contentRoot,
    (el) => (el as FakeDomElement & { role?: string }).role === "status",
  )[0]
  if (!region) {
    throw new Error("Expected role=status live region")
  }
  return region
}

const dispatchBubblingKeyEvent = (
  document: FakeDocument,
  target: FakeDomElement,
  type: "keydown" | "keypress" | "keyup",
  init: {
    key: string
    code?: string
    keyCode?: number
    isComposing?: boolean
    ctrlKey?: boolean
    metaKey?: boolean
    altKey?: boolean
    shiftKey?: boolean
  },
): FakeDomEvent => {
  const event = new FakeDomEvent(type, init)
  event.target = target as unknown as EventTarget

  let cursor: FakeDomElement | null = target
  while (cursor && !event.propagationStopped) {
    cursor.dispatchEvent(event)
    cursor = cursor.parentElement
  }
  if (!event.propagationStopped) {
    document.dispatchEvent(event)
  }
  return event
}

interface UpstreamFixtureOptions {
  readonly getLanguage?: () => string
  readonly platform?: NonNullable<EaLike["obsidian"]>["Platform"]
  readonly elements?: RawExcalidrawElement[]
  readonly selectedIds?: string[]
  readonly zoomMode?: "ea" | "apiZoomToFit" | "apiScrollToContent" | "none"
}

const makeFixture = (document: FakeDocument, options: UpstreamFixtureOptions = {}) => {
  const elements: RawExcalidrawElement[] = options.elements ?? [
    {
      id: "A",
      type: "rectangle",
      groupIds: ["g1"],
      opacity: 100,
      locked: false,
      customData: { lmx: { label: "Alpha" } },
    },
    {
      id: "B",
      type: "ellipse",
      groupIds: ["g1"],
      opacity: 100,
      locked: false,
      customData: { lmx: { label: "Beta" } },
    },
    {
      id: "C",
      type: "diamond",
      groupIds: [],
      opacity: 100,
      locked: false,
      customData: { lmx: { label: "Gamma" } },
    },
  ]

  let selectedIds = [...(options.selectedIds ?? [])]
  const notices: string[] = []
  const tab = makeSidepanelTab(document, null)
  const updateScene = vi.fn(({ elements: next }: { elements: RawExcalidrawElement[] }) => {
    elements.splice(0, elements.length, ...next)
  })
  const viewZoomToElements = vi.fn(
    (_selectElements: boolean, _elements: RawExcalidrawElement[], _margin?: number) => {},
  )
  const zoomToFit = vi.fn(
    (_elements?: readonly RawExcalidrawElement[], _maxZoom?: number, _margin?: number) => {},
  )
  const scrollToContent = vi.fn(
    (
      _target?: RawExcalidrawElement | readonly RawExcalidrawElement[],
      _opts?: { fitToContent?: boolean; fitToViewport?: boolean; animate?: boolean },
    ) => {},
  )
  const selectElementsInView = vi.fn((ids: string[]) => {
    selectedIds = [...ids]
  })

  const zoomMode = options.zoomMode ?? "ea"
  const api = {
    updateScene,
    ...(zoomMode === "apiZoomToFit" ? { zoomToFit } : {}),
    ...(zoomMode === "apiScrollToContent" ? { scrollToContent } : {}),
  }

  const view = { id: "view-1", _loaded: true, file: { path: "drawing.excalidraw.md" } }
  const ea: EaLike = {
    targetView: view,
    getViewElements: () => elements.filter((el) => !el.isDeleted),
    getViewSelectedElements: () =>
      elements.filter((el) => !el.isDeleted && selectedIds.includes(el.id)),
    selectElementsInView,
    ...(zoomMode === "ea" ? { viewZoomToElements } : {}),
    getExcalidrawAPI: () => api,
    createSidepanelTab: () => tab.tab,
    obsidian: {
      ...(options.getLanguage ? { getLanguage: options.getLanguage } : {}),
      ...(options.platform ? { Platform: options.platform } : {}),
      Notice: class FakeNotice {
        constructor(message: string) {
          notices.push(message)
        }
      },
    },
  }
  tab.tab.getHostEA = () => ea
  const runtime = createLayerManagerRuntime(ea)
  const root = () => getContentRoot(tab.contentEl)

  return {
    ea,
    runtime,
    elements,
    tab,
    root,
    notices,
    updateScene,
    viewZoomToElements,
    zoomToFit,
    scrollToContent,
    selectElementsInView,
    setSelectedIds: (next: string[]) => {
      selectedIds = [...next]
    },
  }
}

describe("upstream readiness UX, AX, and Focus-in-drawing guarantees", () => {
  let document: FakeDocument
  const runtimes: Array<ReturnType<typeof createLayerManagerRuntime>> = []

  beforeEach(() => {
    document = new FakeDocument()
    vi.stubGlobal("document", document)
  })

  afterEach(() => {
    for (const runtime of runtimes.splice(0)) {
      runtime.dispose()
    }
    vi.unstubAllGlobals()
  })

  const create = (options?: UpstreamFixtureOptions) => {
    const f = makeFixture(document, options)
    runtimes.push(f.runtime)
    return f
  }

  it("given a German host, opening help shows localized names and commands with the same keys", () => {
    const f = create({ getLanguage: () => "de-AT" })
    const button = findButtonByTitle(f.root(), "Tastenkürzel")
    expect(button).toBeDefined()
    if (!button) throw new Error("Expected German help button")
    expect(button).toMatchObject({ title: "Tastenkürzel", ariaLabel: "Tastenkürzel" })
    expect(button.getAttribute("lang")).toBe("de")
    button.click()
    const panel = findElements(f.root(), (el) => el.id === button.getAttribute("aria-controls"))[0]
    expect(panel).toMatchObject({ ariaLabel: "Tastenkürzel" })
    expect(panel?.getAttribute("lang")).toBe("de")
    expect(panel?.textContent).toMatch(/^Tastenkürzel \(\d+ Befehle\)/)
    expect(panel?.textContent).toContain("Shift+←/→ Alle ein-/ausklappen")
    expect(panel?.textContent).toContain("Delete / Backspace Löschen")
    expect(panel?.textContent).toContain("Z Auswahl in der Zeichnung anzeigen (Zoom anpassen)")
    expect(panel?.textContent).toContain(
      "Shift+Z Ansicht folgt dem Fokus (ein/aus, Zoom bleibt gleich)",
    )
    expect(panel?.textContent).toContain("Space / N / M Zeile auswählen oder abwählen")
    expect(panel?.textContent).not.toContain("select/deselect row")
    expect(f.updateScene).not.toHaveBeenCalled()
  })

  it("looks up hypothetical chords by focus without dispatching them on an Apple host", () => {
    const f = create({ getLanguage: () => "de", platform: { isMacOS: true }, selectedIds: ["A"] })
    const button = findButtonByTitle(f.root(), "Tastenkürzel")
    const panel = findElements(f.root(), (el) => el.id === button?.getAttribute("aria-controls"))[0]
    if (!button || !panel) throw new Error("Expected German help disclosure")
    expect(findElements(panel, (el) => el.tagName === "SELECT")).toHaveLength(0)
    button.click()
    expect(panel.textContent).toContain("Cmd+Space Zeilenauswahl umschalten")
    expect(panel.textContent).toContain("Ctrl+M")
    expect(panel.textContent).toContain("Forward Delete (⌦) / Delete (⌫) Löschen")
    const key = findElements(panel, (el) => el.getAttribute("aria-label") === "Taste")[0]
    const result = findElements(panel, (el) => el.getAttribute("aria-live") === "polite")[0]
    if (!key || !result) throw new Error("Expected a named picker and live results")
    const choose = (value: string) => {
      expect(key.children.some((option) => option.value === value)).toBe(true)
      key.value = value
      key.dispatchEvent(new FakeDomEvent("change"))
    }
    const check = (name: string, checked: boolean) => {
      const label = findElements(panel, (el) => el.textContent === name)[0]?.parentElement
      const input = label?.children.find((el) => el.type === "checkbox")
      if (!input) throw new Error(`Missing ${name} checkbox`)
      Object.assign(input, { checked })
      input.dispatchEvent(new FakeDomEvent("change"))
    }
    expect(result.textContent).toBe("Ebenenbaum: Umbenennen\nNamensfeld: Umbenennen bestätigen")
    choose("Escape")
    expect(result.textContent).toBe(
      "Namensfeld: Umbenennen abbrechen\nSuchfeld: Suche leeren und zu den Zeilen zurückkehren\nGeöffnete Hilfe: Tastaturhilfe schließen",
    )
    expect(button).toMatchObject({ ariaExpanded: "true" })
    choose("Delete")
    expect(result.textContent).toBe("Ebenenbaum: Löschen")
    choose("z")
    expect(result.textContent).toContain("Zoom anpassen")
    check("Cmd", true)
    expect(result.textContent).toBe("Kein passender Befehl im Layer Manager.")
    expect(
      findElements(panel, (el) => el.textContent?.includes("unbekannt. Siehe Obsidian") === true),
    ).toHaveLength(1)
    choose("m")
    expect(result.textContent).toBe("Ebenenbaum: Zeilenauswahl umschalten")
    check("Cmd", false)
    check("Option", true)
    expect(key.children.find((option) => option.value === "BracketLeft")?.textContent).toBe(
      "Physische Taste: BracketLeft",
    )
    choose("BracketLeft")
    expect(result.textContent).toBe("Ebenenbaum: Aus Gruppe verschieben")
    expect(f.updateScene).not.toHaveBeenCalled()
    expect(f.selectElementsInView).not.toHaveBeenCalled()
    expect(f.viewZoomToElements).not.toHaveBeenCalled()
    expect(f.notices).toEqual([])
  })

  it("keeps picker focus and native defaults across refresh and detaches it on disposal", async () => {
    const f = create({ selectedIds: ["A"] })
    const button = findButtonByTitle(f.root(), "Keyboard shortcuts")
    if (!button) throw new Error("Expected help button")
    button.click()
    const key = findElements(f.root(), (el) => el.getAttribute("aria-label") === "Key")[0]
    if (!key) throw new Error("Expected shortcut picker")
    Object.assign(key, { nodeType: 1 }) // Simulate a descendant in the owner's DOM realm.
    key.focus()
    key.value = "Delete"
    key.dispatchEvent(new FakeDomEvent("change"))
    const result = findElements(f.root(), (el) => el.textContent === "Layer tree: delete")[0]
    if (!result) throw new Error("Expected contextual delete result")
    for (const name of ["Delete", "Enter", " ", "Tab"]) {
      const event = dispatchBubblingKeyEvent(document, key, "keydown", { key: name })
      expect(event.defaultPrevented).toBe(false)
      expect(event.propagationStopped).toBe(true)
    }
    f.runtime.refresh()
    await flushAsync()
    expect(document.activeElement).toBe(key)
    expect(f.root().contains(key)).toBe(true)
    expect(key.value).toBe("Delete")
    const escapeEvent = dispatchBubblingKeyEvent(document, key, "keydown", { key: "Escape" })
    expect(escapeEvent.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(button)
    expect(button).toMatchObject({ ariaExpanded: "false" })
    expect(f.updateScene).not.toHaveBeenCalled()
    expect(f.selectElementsInView).not.toHaveBeenCalled()
    f.runtime.dispose()
    key.value = "g"
    key.dispatchEvent(new FakeDomEvent("change"))
    expect(result.textContent).toBe("Layer tree: delete")
  })

  it("keeps practice off live scene, selection, zoom, follow and map handlers through capture and refresh", async () => {
    const f = create({ selectedIds: ["A"], zoomMode: "apiScrollToContent" })
    const trigger = findButtonByTitle(f.root(), "Keyboard shortcuts")
    if (!trigger) throw new Error("Missing keyboard help")
    const original = structuredClone(f.elements)
    const toolbar = () =>
      ["Toggle selection preview", "Follow on canvas (Shift+Z)"].map((title) =>
        findButtonByTitle(f.root(), title)?.getAttribute("aria-pressed"),
      )
    const liveToggles = toolbar()
    for (const pressed of liveToggles) expect(["true", "false"]).toContain(pressed)
    const status = getStatusLiveRegion(f.root()).textContent
    trigger.click()
    const pad = findElements(f.root(), (el) => el.getAttribute("class") === "lmx-sample")[0]
    if (!pad?.parentElement) throw new Error("Missing sample")
    Object.assign(pad, { nodeType: 1 })
    const details = pad.parentElement
    Object.assign(details, { open: true })
    pad.focus()
    const press = (key: string, shiftKey = false) => {
      // The fake DOM does not propagate. Exercise document capture *before* target/bubble.
      const event = new FakeDomEvent("keydown", { key, shiftKey })
      event.target = pad as unknown as EventTarget
      document.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(false)
      expect(event.propagationStopped).toBe(false)
      let node: FakeDomElement | null = pad
      while (node && !event.propagationStopped) {
        node.dispatchEvent(event)
        node = node.parentElement
      }
      expect(event.propagationStopped).toBe(true)
      return event.defaultPrevented
    }
    for (const key of ["ArrowDown", " ", "p", "P", "ArrowDown", "z", "Z", "ArrowUp"]) {
      expect(press(key, key === "P" || key === "Z")).toBe(true)
      expect(getStatusLiveRegion(f.root()).textContent).toBe(status)
      expect(toolbar()).toEqual(liveToggles)
    }
    for (const key of ["Delete", "Backspace", "g", "Enter", "Tab"]) expect(press(key)).toBe(false)
    const completed = () =>
      findElements(pad, (el) => el.textContent?.startsWith("Practice complete") === true)
    expect(completed()).toHaveLength(1)
    await flushAsync()
    expect(getStatusLiveRegion(f.root()).textContent).toBe(status)
    expect(toolbar()).toEqual(liveToggles)
    f.runtime.refresh()
    await flushAsync()
    expect(document.activeElement).toBe(pad)
    expect(f.root().contains(pad)).toBe(true)
    expect(completed()).toHaveLength(1)
    const controls = findElements(details, (el) => el.tagName === "BUTTON")
    expect(controls).toHaveLength(8)
    for (const control of controls) control.click()
    expect(completed()).toHaveLength(0)
    expect(press("Escape")).toBe(true)
    expect(document.activeElement).toBe(trigger)
    expect(trigger).toMatchObject({ ariaExpanded: "false" })
    await flushAsync()
    expect(toolbar()).toEqual(liveToggles)
    expect(f.elements).toEqual(original)
    expect(f.updateScene).not.toHaveBeenCalled()
    expect(f.selectElementsInView).not.toHaveBeenCalled()
    expect(f.scrollToContent).not.toHaveBeenCalled()
    expect(f.notices).toEqual([])
  })

  it("given a failing language API, help remains available and marked as English", () => {
    const f = create({
      getLanguage: () => {
        throw new Error("Host language unavailable")
      },
    })
    const button = findButtonByTitle(f.root(), "Keyboard shortcuts")
    expect(button?.getAttribute("lang")).toBe("en")
    const panel = findElements(f.root(), (el) => el.id === button?.getAttribute("aria-controls"))[0]
    expect(panel?.textContent).toContain("Shift+←/→ collapse/expand all")
  })

  it("zooms to selected group members without mutating scene or selection via toolbar and Z", async () => {
    const f = create()
    const root = f.root()
    const focusButton = findButtonByTitle(root, "Focus in drawing")
    expect(focusButton).not.toBeNull()
    expect(focusButton?.disabled).toBe(true)

    // Focus row 0 (group g1) WITHOUT selecting it: Z must NOT zoom on cursor alone.
    const tree = getTreeRoot(root)
    tree.focus()
    dispatchBubblingKeyEvent(document, tree, "keydown", { key: "z" })
    await flushAsync()
    expect(f.viewZoomToElements).not.toHaveBeenCalled()
    expect(f.notices.at(-1)).toBe("Focus in drawing requires an active selection.")

    // Ctrl+Z (Undo) must be ignored and never trigger Focus in drawing.
    f.notices.length = 0
    const ctrlZ = dispatchBubblingKeyEvent(document, tree, "keydown", { key: "z", ctrlKey: true })
    await flushAsync()
    expect(ctrlZ.defaultPrevented).toBe(false)
    expect(f.viewZoomToElements).not.toHaveBeenCalled()
    expect(f.notices).toHaveLength(0)

    // Move focus to group g1 (row 1; Gamma is topmost z-order at row 0) and select it via Space.
    dispatchBubblingKeyEvent(document, tree, "keydown", { key: "ArrowDown" })
    dispatchBubblingKeyEvent(document, tree, "keydown", { key: " ", code: "Space" })
    await flushAsync()
    const enabledFocusButton = findButtonByTitle(f.root(), "Focus in drawing")
    expect(enabledFocusButton?.disabled).toBe(false)
    const selectCallsBeforeZoom = f.selectElementsInView.mock.calls.length

    // Click toolbar Focus in drawing button: zooms to both group members, selectElements=false.
    enabledFocusButton?.click()
    await flushAsync()
    expect(f.viewZoomToElements).toHaveBeenCalledTimes(1)
    expect(f.viewZoomToElements).toHaveBeenCalledWith(
      false,
      expect.arrayContaining([
        expect.objectContaining({ id: "A" }),
        expect.objectContaining({ id: "B" }),
      ]),
    )
    expect(f.viewZoomToElements.mock.calls[0]?.[1]).toHaveLength(2)
    expect(f.updateScene).not.toHaveBeenCalled()
    expect(f.selectElementsInView).toHaveBeenCalledTimes(selectCallsBeforeZoom)
    expect(getStatusLiveRegion(f.root()).textContent).toBe("Focused 2 elements in drawing.")

    // Press Z with active selection: zooms again cleanly.
    dispatchBubblingKeyEvent(document, tree, "keydown", { key: "z" })
    await flushAsync()
    expect(f.viewZoomToElements).toHaveBeenCalledTimes(2)
    expect(f.updateScene).not.toHaveBeenCalled()
  })

  it("fails closed when targetView drifts before zoom and supports api fallbacks", async () => {
    const f = create({ selectedIds: ["C"] })
    // Simulate active targetView drifting to a different drawing that happens to share id "C".
    f.ea.targetView = { id: "view-2", _loaded: true, file: { path: "other.excalidraw.md" } }

    const focusButton = findButtonByTitle(f.root(), "Focus in drawing")
    focusButton?.click()
    await flushAsync()

    expect(f.viewZoomToElements).not.toHaveBeenCalled()
    expect(f.notices.at(-1)).toBe("Focus in drawing failed: no active Excalidraw view.")

    const fallbackZoom = create({ selectedIds: ["C"], zoomMode: "apiZoomToFit" })
    findButtonByTitle(fallbackZoom.root(), "Focus in drawing")?.click()
    await flushAsync()
    expect(fallbackZoom.zoomToFit).toHaveBeenCalledTimes(1)
    expect(fallbackZoom.zoomToFit).toHaveBeenCalledWith(
      [expect.objectContaining({ id: "C" })],
      undefined,
      0.05,
    )

    const fallbackScroll = create({ selectedIds: ["C"], zoomMode: "apiScrollToContent" })
    findButtonByTitle(fallbackScroll.root(), "Focus in drawing")?.click()
    await flushAsync()
    expect(fallbackScroll.scrollToContent).toHaveBeenCalledTimes(1)

    const noZoom = create({ selectedIds: ["C"], zoomMode: "none" })
    expect(findButtonByTitle(noZoom.root(), "Focus in drawing")?.disabled).toBe(true)
    const tree = getTreeRoot(noZoom.root())
    tree.focus()
    dispatchBubblingKeyEvent(document, tree, "keydown", { key: "z" })
    await flushAsync()
    expect(noZoom.notices.at(-1)).toBe(
      "Focus in drawing is unavailable in this Excalidraw version.",
    )
  })

  it("does not leak Space, Enter, or Delete from focused toolbar buttons into tree shortcuts", async () => {
    const f = create({ selectedIds: ["C"] })
    const root = f.root()
    const tree = getTreeRoot(root)
    // Activate keyboard capture first, then focus a toolbar button.
    tree.focus()
    dispatchBubblingKeyEvent(document, tree, "keydown", { key: "ArrowDown" })
    await flushAsync()

    const groupButton = findButtonByExactText(f.root(), "Group selected")
    expect(groupButton).not.toBeNull()
    if (!groupButton) throw new Error("Expected Group selected button")
    groupButton.focus()

    for (const keyInit of [
      { key: " ", code: "Space" },
      { key: "Enter" },
      { key: "Delete" },
      { key: "Backspace" },
    ]) {
      const kd = dispatchBubblingKeyEvent(document, groupButton, "keydown", keyInit)
      const kp = dispatchBubblingKeyEvent(document, groupButton, "keypress", keyInit)
      const ku = dispatchBubblingKeyEvent(document, groupButton, "keyup", keyInit)
      expect(kd.defaultPrevented).toBe(false)
      expect(kp.defaultPrevented).toBe(false)
      expect(ku.defaultPrevented).toBe(false)
    }
    await flushAsync()

    // No accidental deletion, no inline rename opened, no scene mutation.
    expect(f.updateScene).not.toHaveBeenCalled()
    expect(f.elements.filter((el) => !el.isDeleted)).toHaveLength(3)
    expect(
      findElements(
        f.root(),
        (el) =>
          el.tagName === "INPUT" &&
          (el as FakeDomElement & { ariaLabel?: string }).ariaLabel?.startsWith("Rename ") === true,
      ),
    ).toHaveLength(0)
  })

  it("removes row expand and action buttons from the Tab order and provides V, L, /, and Shift+Arrow shortcuts", async () => {
    const f = create()
    const root = f.root()

    // Every button inside a treeitem row must have tabIndex === -1 (zero Tab trap).
    const rows = getTreeRows(root)
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) {
      const rowButtons = findElements(row, (el) => el.tagName === "BUTTON")
      expect(rowButtons.length).toBeGreaterThanOrEqual(4)
      for (const button of rowButtons) {
        expect(button.tabIndex).toBe(-1)
      }
    }

    // Toolbar buttons, Help button, Search input, and tree root stay tabbable.
    expect(findButtonByExactText(root, "Group selected")?.tabIndex).toBe(0)
    expect(findButtonByTitle(root, "Focus in drawing")?.tabIndex).toBe(0)
    expect(findButtonByTitle(root, "Keyboard shortcuts")?.tabIndex).toBe(0)
    expect(findRowFilterInput(root)?.tabIndex).toBe(0)
    expect(getTreeRoot(root).tabIndex).toBe(0)

    // Shift+ArrowRight expands all groups; Shift+ArrowLeft collapses all groups.
    const tree = getTreeRoot(root)
    tree.focus()
    expect(getTreeRows(f.root())).toHaveLength(2) // collapsed group g1 + Gamma
    dispatchBubblingKeyEvent(document, tree, "keydown", { key: "ArrowRight", shiftKey: true })
    await flushAsync()
    expect(getTreeRows(f.root())).toHaveLength(4) // g1, Alpha, Beta, Gamma

    dispatchBubblingKeyEvent(document, tree, "keydown", { key: "ArrowLeft", shiftKey: true })
    await flushAsync()
    expect(getTreeRows(f.root())).toHaveLength(2)

    // Move focus to group g1 (row 1; Gamma is row 0).
    dispatchBubblingKeyEvent(document, tree, "keydown", { key: "ArrowDown" })
    await flushAsync()

    // V toggles visibility on focused row (g1 -> Alpha & Beta opacity 0).
    dispatchBubblingKeyEvent(document, tree, "keydown", { key: "v" })
    await flushAsync()
    expect(f.elements.find((el) => el.id === "A")?.opacity).toBe(0)
    expect(f.elements.find((el) => el.id === "B")?.opacity).toBe(0)

    // L toggles lock on focused row (g1 -> Alpha & Beta locked true).
    dispatchBubblingKeyEvent(document, tree, "keydown", { key: "l" })
    await flushAsync()
    expect(f.elements.find((el) => el.id === "A")?.locked).toBe(true)
    expect(f.elements.find((el) => el.id === "B")?.locked).toBe(true)

    // / focuses the search input.
    const searchInput = findRowFilterInput(f.root())
    expect(searchInput).not.toBeNull()
    dispatchBubblingKeyEvent(document, tree, "keydown", { key: "/" })
    expect(document.activeElement).toBe(searchInput)

    // Keyboard help lists the new shortcuts.
    const helpRegion = findElements(
      f.root(),
      (el) => (el as FakeDomElement & { role?: string }).role === "region",
    )[0]
    expect(helpRegion?.textContent).toContain("V show/hide")
    expect(helpRegion?.textContent).toContain("L lock/unlock")
    expect(helpRegion?.textContent).toContain("Z focus selection in drawing")
    expect(helpRegion?.textContent).toContain("/ search rows")
    expect(helpRegion?.textContent).toContain("Shift+←/→ collapse/expand all")
  })

  it("guards IME composition, labels rename inputs, links filter aria-describedby, and announces status without arrow chatter", async () => {
    const f = create()
    const root = f.root()
    const searchInput = findRowFilterInput(root)
    if (!searchInput) throw new Error("Expected filter input")
    const statusRegion = getStatusLiveRegion(root)
    expect(statusRegion.getAttribute("aria-live")).toBe("polite")
    expect(statusRegion.getAttribute("aria-atomic")).toBe("true")
    expect(searchInput.getAttribute("aria-describedby")).toBeNull()

    // Filter to match Gamma -> aria-describedby links review-scope hint & status announces match count.
    searchInput.focus()
    searchInput.value = "Gamma"
    searchInput.dispatchEvent(new FakeDomEvent("input"))
    await flushAsync()

    const describedById = searchInput.getAttribute("aria-describedby")
    expect(describedById).toBeTruthy()
    const hintElement = findElements(f.root(), (el) => el.id === describedById)[0]
    expect(hintElement?.textContent).toContain("Review scope only")
    expect(statusRegion.textContent).toBe("Showing 1 matching layer.")

    // IME Escape during composition must NOT clear the active filter.
    searchInput.dispatchEvent(new FakeDomEvent("keydown", { key: "Escape", isComposing: true }))
    await flushAsync()
    expect(searchInput.value).toBe("Gamma")
    expect(searchInput.getAttribute("aria-describedby")).toBe(describedById)

    // Non-composing Escape clears filter, removes aria-describedby, announces clearance.
    searchInput.dispatchEvent(new FakeDomEvent("keydown", { key: "Escape" }))
    await flushAsync()
    expect(searchInput.value).toBe("")
    expect(searchInput.getAttribute("aria-describedby")).toBeNull()
    expect(statusRegion.textContent).toBe("Filter cleared.")

    // Arrow focus moves must NOT spam the status live region.
    const tree = getTreeRoot(f.root())
    tree.focus()
    dispatchBubblingKeyEvent(document, tree, "keydown", { key: "ArrowDown" })
    dispatchBubblingKeyEvent(document, tree, "keydown", { key: "ArrowUp" })
    await flushAsync()
    expect(statusRegion.textContent).toBe("Filter cleared.")

    // Inline rename input gets descriptive ariaLabel and ignores IME composing Enter/Escape.
    const renameButton = findButtonByTitle(f.root(), "Rename layer")
    renameButton?.click()
    await flushAsync()
    const renameInput = findElements(
      f.root(),
      (el) =>
        el.tagName === "INPUT" &&
        (el as FakeDomElement & { ariaLabel?: string }).ariaLabel?.startsWith("Rename ") === true,
    )[0]
    expect(renameInput).toBeDefined()
    expect((renameInput as FakeDomElement & { ariaLabel?: string }).ariaLabel).toContain("Rename ")
    if (!renameInput) throw new Error("Expected rename input")

    renameInput.value = "Interim IME"
    renameInput.dispatchEvent(new FakeDomEvent("input"))
    renameInput.dispatchEvent(new FakeDomEvent("keydown", { key: "Enter", isComposing: true }))
    renameInput.dispatchEvent(new FakeDomEvent("keydown", { key: "Escape", keyCode: 229 }))
    await flushAsync()
    expect(f.updateScene).not.toHaveBeenCalled()
    expect(renameInput.parentElement).not.toBeNull()

    // Non-composing Enter commits cleanly.
    dispatchKeydown(renameInput, "Enter")
    await flushAsync()
    expect(f.updateScene).toHaveBeenCalledTimes(1)
  })

  it("maintains projected sibling aria-posinset and aria-setsize in place across tree changes", async () => {
    const f = create()
    const tree = getTreeRoot(f.root())
    tree.focus()
    dispatchBubblingKeyEvent(document, tree, "keydown", { key: "ArrowRight", shiftKey: true })
    await flushAsync()

    const initialRows = getTreeRows(f.root())
    expect(initialRows).toHaveLength(4)
    // Top-to-bottom z-order: Gamma (1 of 2), g1 (2 of 2), and inside g1: Beta (1 of 2), Alpha (2 of 2).
    expect([
      initialRows[0]?.getAttribute("aria-posinset"),
      initialRows[0]?.getAttribute("aria-setsize"),
    ]).toEqual(["1", "2"])
    expect([
      initialRows[1]?.getAttribute("aria-posinset"),
      initialRows[1]?.getAttribute("aria-setsize"),
    ]).toEqual(["2", "2"])
    expect([
      initialRows[2]?.getAttribute("aria-posinset"),
      initialRows[2]?.getAttribute("aria-setsize"),
    ]).toEqual(["1", "2"])
    expect([
      initialRows[3]?.getAttribute("aria-posinset"),
      initialRows[3]?.getAttribute("aria-setsize"),
    ]).toEqual(["2", "2"])

    const gammaRowBefore = initialRows[0]
    const groupRowBefore = initialRows[1]
    const betaRowBefore = initialRows[2]

    // Delete Alpha (inside g1) -> g1 keeps Beta (1 of 1) and reuses Gamma & Beta rows in place!
    f.elements[0] = { ...f.elements[0]!, isDeleted: true }
    f.runtime.refresh()
    await flushAsync()

    const afterRows = getTreeRows(f.root())
    expect(afterRows).toHaveLength(3)
    expect(afterRows[0]).toBe(gammaRowBefore)
    expect(afterRows[0]?.getAttribute("aria-posinset")).toBe("1")
    expect(afterRows[0]?.getAttribute("aria-setsize")).toBe("2")
    expect(afterRows[1]?.getAttribute("aria-posinset")).toBe("2")
    expect(afterRows[1]?.getAttribute("aria-setsize")).toBe("2")
    expect(afterRows[2]).toBe(betaRowBefore)
    expect(afterRows[2]?.getAttribute("aria-posinset")).toBe("1")
    expect(afterRows[2]?.getAttribute("aria-setsize")).toBe("1")
    expect(groupRowBefore).toBeDefined()

    // Delete Gamma (row 0) -> g1 shifts from 2 of 2 to 1 of 1 in-place without DOM recreation!
    const groupAfterFirstDelete = afterRows[1]
    f.elements[2] = { ...f.elements[2]!, isDeleted: true }
    f.runtime.refresh()
    await flushAsync()

    const finalRows = getTreeRows(f.root())
    expect(finalRows).toHaveLength(2)
    expect(finalRows[0]).toBe(groupAfterFirstDelete)
    expect(finalRows[0]?.getAttribute("aria-posinset")).toBe("1")
    expect(finalRows[0]?.getAttribute("aria-setsize")).toBe("1")
    expect(finalRows[1]).toBe(betaRowBefore)
    expect(finalRows[1]?.getAttribute("aria-posinset")).toBe("1")
    expect(finalRows[1]?.getAttribute("aria-setsize")).toBe("1")
  })

  it("leaves zero debug trace globals on globalThis when debug flags are disabled", async () => {
    const globalRecord = globalThis as Record<string, unknown>
    const debugKeys = [
      "LMX_HOST_CONTEXT_TRACE_READ",
      "LMX_HOST_CONTEXT_TRACE_CLEAR",
      "LMX_HOST_CONTEXT_TRACE_DUMP",
      "LMX_HOST_CONTEXT_TRACE_COPY",
      "__LMX_HOST_CONTEXT_FLIGHT_RECORDER__",
      "LMX_KEY_TRACE_READ",
      "LMX_KEY_TRACE_CLEAR",
      "LMX_KEY_TRACE_DUMP",
      "__LMX_KEY_EVENT_FLIGHT_RECORDER__",
    ] as const
    for (const key of debugKeys) {
      Reflect.deleteProperty(globalRecord, key)
    }

    const f = create()
    const tree = getTreeRoot(f.root())
    tree.focus()
    dispatchBubblingKeyEvent(document, tree, "keydown", { key: " ", code: "Space" })
    dispatchBubblingKeyEvent(document, tree, "keydown", { key: "ArrowDown", altKey: true })
    f.runtime.refresh()
    await flushAsync()
    f.runtime.dispose()

    for (const key of debugKeys) {
      expect(Object.hasOwn(globalRecord, key)).toBe(false)
    }
    expect(Object.hasOwn(globalRecord, "excalidrawLayerManagerRuntime")).toBe(false)
  })
})
