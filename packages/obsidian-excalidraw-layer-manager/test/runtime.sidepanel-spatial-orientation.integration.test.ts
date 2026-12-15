import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { EaLike, RawExcalidrawElement } from "../src/adapter/excalidraw-types.js"
import { createLayerManagerRuntime } from "../src/main.js"
import {
  dispatchKeydown,
  FakeDocument,
  type FakeDomElement,
  FakeDomEvent,
  findButtonByTitle,
  flushAsync,
  getContentRoot,
  getInteractiveRows,
  makeSidepanelTab,
  stubHintPresentation,
} from "./sidepanelTestHarness.js"

const findElements = (
  root: FakeDomElement,
  predicate: (el: FakeDomElement) => boolean,
): FakeDomElement[] => {
  const out: FakeDomElement[] = []
  const visit = (node: FakeDomElement): void => {
    if (predicate(node)) out.push(node)
    for (const child of node.children) visit(child)
  }
  visit(root)
  return out
}

const makeSpatialHarness = (options?: {
  readonly app?: NonNullable<EaLike["app"]>
  readonly viewApp?: NonNullable<EaLike["app"]>
  readonly withThumbnail?: boolean
  readonly withoutGeometry?: boolean
  readonly withSetViewport?: boolean
  readonly withScrollToContent?: boolean
  readonly withOnScrollChange?: boolean
}) => {
  const doc = new FakeDocument()
  ;(globalThis as { document?: unknown }).document = doc
  const tab = makeSidepanelTab(doc, null)
  tab.contentEl.clientHeight = 320

  const elements: RawExcalidrawElement[] = [
    {
      id: "e1",
      type: "rectangle",
      groupIds: ["g1"],
      x: 100,
      y: 100,
      width: 120,
      height: 80,
      version: 1,
      versionNonce: 11,
      customData: { lmx: { label: "Alpha" } },
    },
    {
      id: "e2",
      type: "rectangle",
      groupIds: ["g1"],
      x: 260,
      y: 100,
      width: 120,
      height: 80,
      version: 1,
      versionNonce: 22,
      customData: { lmx: { label: "Beta" } },
    },
    {
      id: "far",
      type: "ellipse",
      groupIds: [],
      x: 2600,
      y: 1800,
      width: 140,
      height: 90,
      version: 1,
      versionNonce: 33,
      customData: { lmx: { label: "Far Target" } },
    },
  ]

  let selectedIds: string[] = []
  let appState: Record<string, unknown> = {
    scrollX: 0,
    scrollY: 0,
    width: 1000,
    height: 600,
    zoom: { value: 1 },
    selectedElementIds: {},
    selectedGroupIds: {},
    editingGroupId: null,
    selectionElement: null,
  }

  let onChangeHandler:
    | ((els: readonly RawExcalidrawElement[], state: Record<string, unknown>) => void)
    | null = null
  let onScrollChangeHandler: ((scrollX: number, scrollY: number, zoom: unknown) => void) | null =
    null

  const setViewport = vi.fn()
  const scrollToContent = vi.fn()
  const viewZoomToElements = vi.fn()
  const selectElementsInView = vi.fn((ids: string[]) => {
    selectedIds = [...ids]
    appState = {
      ...appState,
      selectedElementIds: Object.fromEntries(selectedIds.map((id) => [id, true])),
    }
  })

  const api: Record<string, unknown> = {
    getAppState: () => appState,
    onChange: (
      cb: (els: readonly RawExcalidrawElement[], state: Record<string, unknown>) => void,
    ) => {
      onChangeHandler = cb
      return () => {
        if (onChangeHandler === cb) onChangeHandler = null
      }
    },
    ...(options?.withOnScrollChange !== false
      ? {
          onScrollChange: (cb: (scrollX: number, scrollY: number, zoom: unknown) => void) => {
            onScrollChangeHandler = cb
            return () => {
              if (onScrollChangeHandler === cb) onScrollChangeHandler = null
            }
          },
        }
      : {}),
    ...(options?.withSetViewport !== false ? { setViewport } : {}),
    ...(options?.withScrollToContent ? { scrollToContent } : {}),
  }

  const getViewElements = vi.fn(() =>
    options?.withoutGeometry ? elements.map(({ id }) => ({ id, type: "rectangle" })) : elements,
  )
  const targetView = {
    ...(options?.viewApp ? { app: options.viewApp } : {}),
    excalidrawAPI: api,
    file: { path: "Spatial.excalidraw.md" },
  }

  const ea: EaLike = {
    ...(options?.app ? { app: options.app } : {}),
    ...(options?.withThumbnail ? { createSVG: vi.fn() } : {}),
    targetView,
    createSidepanelTab: () =>
      tab.tab as unknown as ReturnType<NonNullable<EaLike["createSidepanelTab"]>>,
    getViewElements,
    getViewSelectedElements: () => elements.filter((el) => selectedIds.includes(el.id)),
    getExcalidrawAPI: () => api as ReturnType<NonNullable<EaLike["getExcalidrawAPI"]>>,
    selectElementsInView,
    viewZoomToElements,
  }

  const runtime = createLayerManagerRuntime(ea)
  const root = () => getContentRoot(tab.contentEl as unknown as FakeDomElement)

  const fireExternalSelection = (ids: readonly string[], extraState?: Record<string, unknown>) => {
    selectedIds = [...ids]
    appState = {
      ...appState,
      selectedElementIds: Object.fromEntries(ids.map((id) => [id, true])),
      ...extraState,
    }
    onChangeHandler?.(elements, appState)
  }

  const fireCameraPan = (scrollX: number, scrollY: number, zoomValue = 1) => {
    appState = {
      ...appState,
      scrollX,
      scrollY,
      zoom: { value: zoomValue },
    }
    onChangeHandler?.(elements, appState)
  }

  const fireScrollChange = (scrollX: number, scrollY: number, zoomValue = 1) => {
    appState = {
      ...appState,
      scrollX,
      scrollY,
      zoom: { value: zoomValue },
    }
    onScrollChangeHandler?.(scrollX, scrollY, { value: zoomValue })
  }

  return {
    doc,
    tab,
    elements,
    runtime,
    root,
    getViewElements,
    setViewport,
    scrollToContent,
    viewZoomToElements,
    selectElementsInView,
    fireExternalSelection,
    fireCameraPan,
    fireScrollChange,
    dispose: () => runtime.dispose(),
  }
}

describe("LayerManager spatial orientation integration (AK10759)", () => {
  const originalDocument = (globalThis as { document?: unknown }).document

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    ;(globalThis as { document?: unknown }).document = originalDocument
  })

  it("gates 30 camera-only onChange pan frames to zero scene rebuilds while updating the Board Locator viewport", async () => {
    const h = makeSpatialHarness()
    ;(globalThis as { document?: unknown }).document = h.doc
    // Initial render mounted Board Locator because elements carry x/y coordinates
    const locatorViewportBefore = findElements(
      h.root(),
      (el) => el.getAttribute("class") === "lmx-locator-viewport",
    )[0]
    expect(locatorViewportBefore).toBeDefined()
    const xBefore = locatorViewportBefore?.getAttribute("x")

    const readsBeforePan = h.getViewElements.mock.calls.length
    for (let i = 1; i <= 30; i += 1) {
      h.fireCameraPan(-i * 40, -i * 25, 1)
    }
    vi.advanceTimersByTime(100)
    await flushAsync()

    // Pan storm gate skips readSnapshot & getViewElements completely!
    expect(h.getViewElements.mock.calls.length).toBe(readsBeforePan)
    const xAfter = locatorViewportBefore?.getAttribute("x")
    expect(xAfter).not.toBe(xBefore)
    h.dispose()
  })

  it("applies Cover Rule on collapsed group click, batch-expands on drill-in without stealing focus, respects marquee settle, S shortcut, and active filter preservation", async () => {
    const h = makeSpatialHarness()
    ;(globalThis as { document?: unknown }).document = h.doc

    // Initial state: group g1 is collapsed (2 top-level rows: Far Target + Group g1)
    expect(getInteractiveRows(h.root())).toHaveLength(2)

    // 1. Marquee sweep over e1 must NOT expand while selectionElement is active
    h.fireExternalSelection(["e1"], { selectionElement: { id: "marquee" } })
    vi.advanceTimersByTime(50)
    await flushAsync()
    expect(getInteractiveRows(h.root())).toHaveLength(2)

    // 2. Selecting whole collapsed group g1 -> Cover Rule marks group row without expanding!
    h.fireExternalSelection(["e1", "e2"], { selectionElement: null, editingGroupId: null })
    vi.advanceTimersByTime(50)
    await flushAsync()
    const rowsAfterCover = getInteractiveRows(h.root())
    expect(rowsAfterCover).toHaveLength(2)
    const groupRow = rowsAfterCover.find(
      (r) => r.getAttribute("data-lmx-cover-selected") === "true",
    )
    expect(groupRow).toBeDefined()

    // 3. Turn Auto-Reveal OFF, select strict subset ["e1"] -> group stays collapsed with "1 inside" badge
    const autoRevealBtn = findButtonByTitle(h.root(), "Auto-reveal canvas selection")
    expect(autoRevealBtn?.getAttribute("aria-pressed")).toBe("true")
    autoRevealBtn?.click()
    expect(autoRevealBtn?.getAttribute("aria-pressed")).toBe("false")

    h.fireExternalSelection(["e1"], { editingGroupId: "g1" })
    vi.advanceTimersByTime(50)
    await flushAsync()
    expect(getInteractiveRows(h.root())).toHaveLength(2)
    const containsRow = getInteractiveRows(h.root()).find(
      (r) => r.getAttribute("data-lmx-contains-selection") === "true",
    )
    expect(containsRow).toBeDefined()
    const containsBadge = containsRow
      ? findElements(containsRow, (el) =>
          (el.getAttribute("class") ?? "").includes("lmx-contains-badge"),
        )[0]
      : undefined
    expect(containsBadge?.textContent).toBe("1 inside")

    // 4. Pressing S reveals selection on demand even when Auto-Reveal is OFF!
    dispatchKeydown(h.root(), "s")
    vi.advanceTimersByTime(50)
    await flushAsync()
    expect(getInteractiveRows(h.root())).toHaveLength(4)

    // Collapse group again & re-enable Auto-Reveal to verify automatic drill-in expansion without stealing focus
    h.runtime.toggleExpanded("group:g1")
    autoRevealBtn?.click()
    expect(autoRevealBtn?.getAttribute("aria-pressed")).toBe("true")
    const externalCanvasEl = h.doc.createElement("canvas")
    h.doc.activeElement = externalCanvasEl

    h.fireExternalSelection(["e2"], { editingGroupId: "g1" })
    vi.advanceTimersByTime(50)
    await flushAsync()
    expect(getInteractiveRows(h.root())).toHaveLength(4)
    // Canvas keeps DOM focus!
    expect(h.doc.activeElement).toBe(externalCanvasEl)

    // 5. Active filter hides externally selected "far" -> filter preserved, "Clear filter" notice shown!
    const filterInput = findElements(h.root(), (el) => el.tagName === "INPUT")[0] as
      | (FakeDomElement & { value: string })
      | undefined
    expect(filterInput).toBeDefined()
    if (filterInput) {
      filterInput.value = "Alpha"
      const inputEvent = new FakeDomEvent("input")
      inputEvent.target = filterInput as unknown as EventTarget
      filterInput.dispatchEvent(inputEvent)
    }
    h.fireExternalSelection(["far"], { editingGroupId: null })
    vi.advanceTimersByTime(50)
    await flushAsync()

    expect(filterInput?.value).toBe("Alpha")
    const clearBtn = findElements(
      h.root(),
      (el) => el.tagName === "BUTTON" && el.textContent === "Clear filter",
    )[0]
    expect(clearBtn).toBeDefined()
    clearBtn?.click()
    await flushAsync()
    expect(filterInput?.value).toBe("")
    h.dispose()
  })

  it("learns only completed trusted live toggles, not toolbar, camera, repeat, IME or synthetic events", () => {
    let saved: unknown = null
    const app = {
      loadLocalStorage: () => saved,
      saveLocalStorage: vi.fn((_key: string, value: unknown) => {
        saved = value
      }),
    }
    const h = makeSpatialHarness({ app, withThumbnail: true })
    const press = (key: string, options = {}) => {
      const event = Object.assign(
        new FakeDomEvent("keydown", { key, shiftKey: key !== "p", ...options }),
        { isTrusted: true },
      )
      h.root().dispatchEvent(event)
      return event
    }
    const follow = findButtonByTitle(h.root(), "Follow on canvas (Shift+Z)")
    follow?.dispatchEvent(Object.assign(new FakeDomEvent("click"), { isTrusted: true }))
    expect(follow?.getAttribute("aria-pressed")).toBe("true")
    dispatchKeydown(h.root(), "Z", { shiftKey: true })
    h.fireCameraPan(-250, -20)
    press("Z", { repeat: true })
    press("p", { isComposing: true })
    press("P", { keyCode: 229 })
    expect(app.saveLocalStorage).not.toHaveBeenCalled()

    const event = press("Z")
    h.doc.dispatchEvent(event)
    expect(app.saveLocalStorage).toHaveBeenCalledTimes(1)
    expect(saved).toMatchObject({ features: { "canvas.follow": { practices: 1 } } })
    press("P")
    expect(saved).toMatchObject({ features: { "preview.locator": { practices: 1 } } })
    press("p")
    expect(saved).toMatchObject({ features: { "preview.selection": { practices: 1 } } })
    press("p", { repeat: true })
    expect(app.saveLocalStorage).toHaveBeenCalledTimes(3)
    expect(JSON.stringify(saved)).not.toMatch(/Spatial|Alpha|Far Target|event|session/)
    h.dispose()
  })

  it.each([true, false])(
    "offers hints only for mounted live capabilities (geometry: %s)",
    (geometry) => {
      let saved: unknown = null
      const app = {
        loadLocalStorage: () => saved,
        saveLocalStorage: vi.fn((_key: string, value: unknown) => {
          saved = value
        }),
      }
      const h = makeSpatialHarness({
        viewApp: app,
        withSetViewport: false,
        withoutGeometry: !geometry,
      })
      const button = findElements(h.root(), (el) => el.getAttribute("class") === "lmx-help-btn")[0]
      if (!button) throw new Error("Missing keyboard help")
      button.click() // synthetic: construct lazy DOM to set up fake layout
      const slot = findElements(h.root(), (el) => el.getAttribute("role") === "note")[0]
      if (!slot?.parentElement) throw new Error("Missing hint slot")
      vi.spyOn(slot.parentElement, "getBoundingClientRect").mockReturnValue({
        top: 10,
        left: 0,
        bottom: 290,
        right: 280,
        height: 280,
        width: 280,
      })
      Object.assign(slot, { clientHeight: 28, clientWidth: 240 })
      stubHintPresentation(slot)
      button.click()
      expect(slot.parentElement.getAttribute("class")).toBe("lmx-studio")
      const measured = vi.spyOn(slot, "getBoundingClientRect")
      button.dispatchEvent(Object.assign(new FakeDomEvent("click"), { isTrusted: true }))
      expect(measured).toHaveBeenCalledTimes(geometry ? 1 : 0)
      expect(app.saveLocalStorage).toHaveBeenCalledTimes(geometry ? 1 : 0)
      if (geometry) {
        expect(slot.textContent).toContain("Shift+P")
        expect(saved).toMatchObject({ features: { "preview.locator": { introductions: 1 } } })
      } else expect(slot).toMatchObject({ hidden: true })
      h.dispose()
    },
  )

  it("does not credit refused Follow or Preview, or a locator preference with no tile", () => {
    const app = { loadLocalStorage: vi.fn(), saveLocalStorage: vi.fn() }
    const h = makeSpatialHarness({ app, withSetViewport: false, withoutGeometry: true })
    h.root().dispatchEvent(
      Object.assign(new FakeDomEvent("keydown", { key: "p" }), { isTrusted: true }),
    )
    h.root().dispatchEvent(
      Object.assign(new FakeDomEvent("keydown", { key: "P", shiftKey: true }), { isTrusted: true }),
    )
    h.root().dispatchEvent(
      Object.assign(new FakeDomEvent("keydown", { key: "Z", shiftKey: true }), { isTrusted: true }),
    )
    expect(findButtonByTitle(h.root(), "Follow on canvas (Shift+Z)")?.disabled).toBe(true)
    expect(app.saveLocalStorage).not.toHaveBeenCalled()
    h.dispose()
  })

  it("supports opt-in Follow on canvas via Shift+Z using zoom-preserving setViewport, skips on-screen targets, ignores key repeat, and cancels on manual scroll", async () => {
    const h = makeSpatialHarness({ withSetViewport: true })
    ;(globalThis as { document?: unknown }).document = h.doc

    const followBtn = findButtonByTitle(h.root(), "Follow on canvas (Shift+Z)")
    expect(followBtn).toBeDefined()
    expect(followBtn?.disabled).toBe(false)
    expect(followBtn?.getAttribute("aria-pressed")).toBe("false")

    // Repeat Shift+Z must be ignored
    dispatchKeydown(h.root(), "Z", { shiftKey: true, repeat: true })
    expect(followBtn?.getAttribute("aria-pressed")).toBe("false")

    // Turn Follow ON via Shift+Z
    dispatchKeydown(h.root(), "Z", { shiftKey: true })
    expect(followBtn?.getAttribute("aria-pressed")).toBe("true")
    const followChip = findElements(
      h.root(),
      (el) => el.getAttribute("class") === "lmx-preview-follow-chip",
    )[0]
    expect(followChip?.style["display"]).toBe("inline-flex")

    // Focus top row ("Far Target" at 2600,1800 -> outside viewport [0..1000, 0..600]) via Home
    dispatchKeydown(h.root(), "Home")
    vi.advanceTimersByTime(150)
    await flushAsync()

    expect(h.setViewport).toHaveBeenCalledTimes(1)
    expect(h.setViewport).toHaveBeenLastCalledWith({
      target: [h.elements[2]],
      fit: "none",
      offsets: { ui: true },
      animation: { duration: 180 },
    })
    // Never falls back to zoomToFit and never mutates canvas selection!
    expect(h.viewZoomToElements).not.toHaveBeenCalled()
    expect(h.selectElementsInView).not.toHaveBeenCalled()

    // Move ArrowDown to group g1 (elements at 100..380, 100..180 -> comfortably inside viewport) -> skips pan!
    dispatchKeydown(h.root(), "ArrowDown")
    vi.advanceTimersByTime(300)
    await flushAsync()
    expect(h.setViewport).toHaveBeenCalledTimes(1)

    // Move back up to "Far Target", then manual canvas scroll interrupts before 140ms -> pan canceled!
    dispatchKeydown(h.root(), "ArrowUp")
    vi.advanceTimersByTime(60)
    h.fireScrollChange(-50, -50, 1)
    vi.advanceTimersByTime(150)
    await flushAsync()
    expect(h.setViewport).toHaveBeenCalledTimes(1)
    h.dispose()
  })

  it("falls back to legacy scrollToContent when setViewport is absent and disables Follow when neither exists", async () => {
    const legacy = makeSpatialHarness({ withSetViewport: false, withScrollToContent: true })
    ;(globalThis as { document?: unknown }).document = legacy.doc
    dispatchKeydown(legacy.root(), "Z", { shiftKey: true })
    dispatchKeydown(legacy.root(), "Home")
    vi.advanceTimersByTime(150)
    await flushAsync()
    expect(legacy.scrollToContent).toHaveBeenCalledTimes(1)
    expect(legacy.viewZoomToElements).not.toHaveBeenCalled()
    legacy.dispose()

    const unsupported = makeSpatialHarness({ withSetViewport: false, withScrollToContent: false })
    ;(globalThis as { document?: unknown }).document = unsupported.doc
    const followBtn = findButtonByTitle(unsupported.root(), "Follow on canvas (Shift+Z)")
    expect(followBtn?.disabled).toBe(true)
    dispatchKeydown(unsupported.root(), "Z", { shiftKey: true })
    expect(followBtn?.getAttribute("aria-pressed")).toBe("false")
    unsupported.dispose()
  })
})
