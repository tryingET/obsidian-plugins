import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { EaLike, RawExcalidrawElement } from "../src/adapter/excalidraw-types.js"
import { createLayerManagerRuntime } from "../src/main.js"
import type { LayerNode } from "../src/model/tree.js"
import { SidepanelSelectionPreview } from "../src/ui/sidepanel/render/selectionPreview.js"
import {
  dispatchKeydown,
  FakeDocument,
  type FakeDomElement,
  findButtonByTitle,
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

const makeFakeSvg = (document: FakeDocument, label: string, withScript = false): FakeDomElement => {
  const svg = document.createElement("svg")
  svg.textContent = label
  if (withScript) {
    const script = document.createElement("script")
    script.textContent = "alert(1)"
    svg.appendChild(script)
  }
  ;(
    svg as FakeDomElement & {
      cloneNode?: (deep?: boolean) => FakeDomElement
      querySelectorAll?: (selector: string) => FakeDomElement[]
    }
  ).cloneNode = (deep = false) => {
    const copy = makeFakeSvg(document, svg.textContent ?? "", false)
    if (deep) {
      for (const child of svg.children) {
        const childCopy = document.createElement(child.tagName.toLowerCase())
        childCopy.textContent = child.textContent
        copy.appendChild(childCopy)
      }
    }
    return copy
  }
  ;(
    svg as FakeDomElement & {
      querySelectorAll?: (selector: string) => FakeDomElement[]
    }
  ).querySelectorAll = (selector: string) => {
    const tag = selector.toUpperCase()
    return findElements(svg, (el) => el !== svg && el.tagName === tag)
  }
  return svg
}

const makeNode = (id: string, label: string, type: LayerNode["type"] = "element"): LayerNode => ({
  id,
  type,
  label,
  primaryElementId: id,
  elementIds: [id],
  canExpand: type === "group",
  isExpanded: false,
  children: [],
  groupId: type === "group" ? id : null,
  frameId: null,
})

describe("SidepanelSelectionPreview unit behavior", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("stays hidden with zero DOM footprint when selection is empty or exportSvg is missing", () => {
    const doc = new FakeDocument()
    const container = doc.createElement("div")
    const tree = doc.createElement("div")
    container.appendChild(tree)

    const preview = new SidepanelSelectionPreview()
    preview.sync({
      container: container as unknown as HTMLElement,
      insertBeforeNode: tree as unknown as HTMLElement,
      ownerDocument: doc as unknown as Document,
      selectedElementIds: [],
      selectedNodes: [],
      sceneVersion: 1,
      sceneKey: "scene-1",
      canFocusInDrawing: true,
      exportSvg: async () => makeFakeSvg(doc, "noop") as unknown as SVGElement,
      onFocusInDrawing: () => {},
    })
    expect(preview.element).toBeNull()
    expect(container.children).toEqual([tree])

    preview.sync({
      container: container as unknown as HTMLElement,
      insertBeforeNode: tree as unknown as HTMLElement,
      ownerDocument: doc as unknown as Document,
      selectedElementIds: ["e1"],
      selectedNodes: [makeNode("e1", "Rect 1")],
      sceneVersion: 1,
      sceneKey: "scene-1",
      canFocusInDrawing: true,
      exportSvg: null,
      onFocusInDrawing: () => {},
    })
    expect(preview.element).toBeNull()
    expect(container.children).toEqual([tree])
  })

  it("renders sanitized SVG after debounce, cancels stale async exports, and focuses on click", async () => {
    const doc = new FakeDocument()
    const container = doc.createElement("div")
    const tree = doc.createElement("div")
    container.appendChild(tree)

    const resolvers: {
      first: ((svg: SVGElement | null) => void) | null
      second: ((svg: SVGElement | null) => void) | null
    } = { first: null, second: null }
    const exportSvg = vi
      .fn<(ids: readonly string[]) => Promise<SVGElement | null>>()
      .mockImplementationOnce(
        () =>
          new Promise<SVGElement | null>((resolve) => {
            resolvers.first = resolve
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<SVGElement | null>((resolve) => {
            resolvers.second = resolve
          }),
      )
    const onFocusInDrawing = vi.fn()

    const preview = new SidepanelSelectionPreview()
    preview.sync({
      container: container as unknown as HTMLElement,
      insertBeforeNode: tree as unknown as HTMLElement,
      ownerDocument: doc as unknown as Document,
      selectedElementIds: ["e1"],
      selectedNodes: [makeNode("e1", "First")],
      sceneVersion: 1,
      sceneKey: "scene-1",
      canFocusInDrawing: true,
      exportSvg,
      onFocusInDrawing,
    })

    // Inserted immediately before the tree container
    expect(container.children[0]).toBe(preview.element)
    expect(container.children[1]).toBe(tree)

    // Advance debounce for first selection
    vi.advanceTimersByTime(65)
    expect(exportSvg).toHaveBeenCalledTimes(1)
    expect(exportSvg).toHaveBeenLastCalledWith(["e1"])

    // Rapidly switch selection before first export resolves
    preview.sync({
      container: container as unknown as HTMLElement,
      insertBeforeNode: tree as unknown as HTMLElement,
      ownerDocument: doc as unknown as Document,
      selectedElementIds: ["e2"],
      selectedNodes: [makeNode("e2", "Second")],
      sceneVersion: 1,
      sceneKey: "scene-1",
      canFocusInDrawing: true,
      exportSvg,
      onFocusInDrawing,
    })
    vi.advanceTimersByTime(65)
    expect(exportSvg).toHaveBeenCalledTimes(2)

    // Stale first export resolves late — must be ignored!
    resolvers.first?.(makeFakeSvg(doc, "stale-svg", true) as unknown as SVGElement)
    await flushAsync()
    const stage = findElements(
      preview.element as unknown as FakeDomElement,
      (el) => el.getAttribute("class") === "lmx-preview-stage",
    )[0]
    expect(stage).toBeDefined()
    expect(stage?.children.length).toBe(0)

    // Latest export resolves with a <script> tag — script must be stripped!
    resolvers.second?.(makeFakeSvg(doc, "fresh-svg", true) as unknown as SVGElement)
    await flushAsync()
    expect(stage?.children.length).toBe(1)
    const mountedSvg = stage?.children[0]
    expect(mountedSvg?.textContent).toBe("fresh-svg")
    expect(mountedSvg?.getAttribute("aria-hidden")).toBe("true")
    expect(mountedSvg?.getAttribute("focusable")).toBe("false")
    expect(mountedSvg ? findElements(mountedSvg, (el) => el.tagName === "SCRIPT") : []).toEqual([])

    // Clicking the preview stage invokes Focus in drawing
    stage?.click()
    expect(onFocusInDrawing).toHaveBeenCalledTimes(1)

    // Toggling off hides card cleanly
    expect(preview.toggle()).toBe(false)
    expect((preview.element as unknown as FakeDomElement).style["display"]).toBe("none")
    preview.dispose()
    expect(preview.element).toBeNull()
  })

  it("caps automatic export above 120 elements and renders on demand when clicked", async () => {
    const doc = new FakeDocument()
    const container = doc.createElement("div")
    const tree = doc.createElement("div")
    container.appendChild(tree)

    const ids = Array.from({ length: 121 }, (_, idx) => `e${idx}`)
    const exportSvg = vi.fn(async () => makeFakeSvg(doc, "large-svg") as unknown as SVGElement)

    const preview = new SidepanelSelectionPreview()
    preview.sync({
      container: container as unknown as HTMLElement,
      insertBeforeNode: tree as unknown as HTMLElement,
      ownerDocument: doc as unknown as Document,
      selectedElementIds: ids,
      selectedNodes: [makeNode("g1", "Huge Group", "group")],
      sceneVersion: 2,
      sceneKey: "scene-1",
      canFocusInDrawing: false,
      exportSvg,
      onFocusInDrawing: () => {},
    })

    vi.advanceTimersByTime(120)
    expect(exportSvg).not.toHaveBeenCalled()

    const renderBtn = findElements(
      preview.element as unknown as FakeDomElement,
      (el) => el.tagName === "BUTTON" && el.getAttribute("data-lmx-preview-render-btn") === "true",
    )[0]
    expect(renderBtn?.textContent).toBe("Render preview (121 elements)")

    renderBtn?.click()
    await flushAsync()
    expect(exportSvg).toHaveBeenCalledTimes(1)
    const svgs = findElements(
      preview.element as unknown as FakeDomElement,
      (el) => el.tagName === "SVG",
    )
    expect(svgs.length).toBe(1)
    expect(svgs[0]?.textContent).toBe("large-svg")
  })
})

describe("Selection preview end-to-end runtime integration", () => {
  const originalDocument = (globalThis as { document?: unknown }).document
  const originalExcalidrawLib = (globalThis as { ExcalidrawLib?: unknown }).ExcalidrawLib

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    ;(globalThis as { document?: unknown }).document = originalDocument
    ;(globalThis as { ExcalidrawLib?: unknown }).ExcalidrawLib = originalExcalidrawLib
  })

  it("uses ExcalidrawLib.exportToSvg read-only with bound text, theme, P toggle, and zero scene writes", async () => {
    const document = new FakeDocument()
    ;(globalThis as { document?: unknown }).document = document

    const exportToSvg = vi.fn(async (_opts: Record<string, unknown>) =>
      makeFakeSvg(document, "live-preview-svg"),
    )
    ;(globalThis as { ExcalidrawLib?: unknown }).ExcalidrawLib = { exportToSvg }

    const elements: RawExcalidrawElement[] = [
      {
        id: "rect-1",
        type: "rectangle",
        groupIds: [],
        opacity: 100,
        locked: false,
        customData: { lmx: { label: "Card" } },
      },
      {
        id: "text-1",
        type: "text",
        containerId: "rect-1",
        text: "Bound Label",
        groupIds: [],
        opacity: 100,
        locked: false,
      },
      {
        id: "other-1",
        type: "ellipse",
        groupIds: [],
        opacity: 100,
        locked: false,
      },
    ]

    const tab = makeSidepanelTab(document, null)
    const updateScene = vi.fn()
    const viewZoomToElements = vi.fn()
    const callerStaged: Record<string, RawExcalidrawElement> = {
      callerOwned: { id: "callerOwned", type: "line", groupIds: [] },
    }
    const api = {
      getAppState: () => ({ theme: "dark" }),
      getFiles: () => ({ f1: { id: "f1" } }),
      updateScene,
    }
    const targetView = { excalidrawAPI: api, file: { path: "Preview.excalidraw.md" } }

    const ea: EaLike = {
      targetView,
      elementsDict: callerStaged,
      createSidepanelTab: () =>
        tab as unknown as ReturnType<NonNullable<EaLike["createSidepanelTab"]>>,
      getViewElements: () => elements,
      getViewSelectedElements: () => elements.slice(0, 1),
      getExcalidrawAPI: () => api,
      viewZoomToElements,
      selectElementsInView: () => {},
    }

    const runtime = createLayerManagerRuntime(ea)
    const root = getContentRoot(tab.contentEl as unknown as FakeDomElement)

    const toggleButton = findButtonByTitle(root, "Toggle selection preview")
    expect(toggleButton).toBeDefined()
    expect(toggleButton?.disabled).toBe(false)
    expect(toggleButton?.getAttribute("aria-pressed")).toBe("true")

    vi.advanceTimersByTime(65)
    await flushAsync()

    expect(exportToSvg).toHaveBeenCalledTimes(1)
    const exportArgs = exportToSvg.mock.calls[0]?.[0] as unknown as {
      elements: RawExcalidrawElement[]
      appState: Record<string, unknown>
      files: Record<string, unknown>
    }
    // Includes selected rectangle + bound text element, NOT unselected ellipse!
    expect(exportArgs.elements.map((el) => el.id)).toEqual(["rect-1", "text-1"])
    expect(exportArgs.appState["exportBackground"]).toBe(false)
    expect(exportArgs.appState["exportWithDarkMode"]).toBe(true)
    expect(exportArgs.appState["viewBackgroundColor"]).toBe("transparent")
    expect(exportArgs.files).toEqual({ f1: { id: "f1" } })

    // Zero scene mutation, zero customData write, caller elementsDict untouched
    expect(updateScene).not.toHaveBeenCalled()
    expect(ea.elementsDict).toBe(callerStaged)
    expect(Object.keys(callerStaged)).toEqual(["callerOwned"])
    expect(elements[0]?.customData).toEqual({ lmx: { label: "Card" } })

    const previewCard = findElements(
      root,
      (el) => el.getAttribute("data-lmx-selection-preview") === "true",
    )[0]
    expect(previewCard).toBeDefined()
    expect(previewCard?.style["display"]).toBe("flex")

    // Clicking preview stage zooms to the selected element
    const stage = previewCard
      ? findElements(previewCard, (el) => el.getAttribute("class") === "lmx-preview-stage")[0]
      : undefined
    stage?.click()
    expect(viewZoomToElements).toHaveBeenCalledTimes(1)
    expect(viewZoomToElements).toHaveBeenCalledWith(false, [elements[0]])

    // Ctrl+P must NOT hijack preview toggle
    const tree = findElements(
      root,
      (el) => (el as FakeDomElement & { role?: string }).role === "tree",
    )[0]
    expect(tree).toBeDefined()
    tree?.focus()
    dispatchKeydown(root, "p", { ctrlKey: true })
    expect(toggleButton?.getAttribute("aria-pressed")).toBe("true")

    // Plain P toggles preview off and hides card
    dispatchKeydown(root, "p")
    expect(toggleButton?.getAttribute("aria-pressed")).toBe("false")
    expect(previewCard?.style["display"]).toBe("none")

    // Toolbar button toggles preview back on
    toggleButton?.click()
    await flushAsync()
    expect(toggleButton?.getAttribute("aria-pressed")).toBe("true")
    expect(previewCard?.style["display"]).toBe("flex")

    runtime.dispose()
  })

  it("falls back to isolated ea.createSVG when ExcalidrawLib.exportToSvg is absent", async () => {
    const document = new FakeDocument()
    ;(globalThis as { document?: unknown }).document = document
    ;(globalThis as { ExcalidrawLib?: unknown }).ExcalidrawLib = undefined

    const elements: RawExcalidrawElement[] = [
      { id: "e1", type: "rectangle", groupIds: [], opacity: 100, locked: false },
    ]
    const callerStaged: Record<string, RawExcalidrawElement> = {
      untouched: { id: "untouched", type: "ellipse", groupIds: [] },
    }
    const stagedSeenByCreateSvg: string[][] = []
    const tab = makeSidepanelTab(document, null)
    const ea: EaLike = {
      targetView: { excalidrawAPI: {}, file: { path: "Fallback.excalidraw.md" } },
      elementsDict: callerStaged,
      createSidepanelTab: () =>
        tab as unknown as ReturnType<NonNullable<EaLike["createSidepanelTab"]>>,
      getViewElements: () => elements,
      getViewSelectedElements: () => elements.slice(0, 1),
      createSVG: async () => {
        stagedSeenByCreateSvg.push(Object.keys(ea.elementsDict ?? {}))
        return makeFakeSvg(document, "fallback-svg") as unknown as SVGElement
      },
    }

    const runtime = createLayerManagerRuntime(ea)
    vi.advanceTimersByTime(65)
    await flushAsync()

    expect(stagedSeenByCreateSvg).toEqual([["e1"]])
    // Caller-owned elementsDict restored immediately
    expect(ea.elementsDict).toBe(callerStaged)
    expect(Object.keys(callerStaged)).toEqual(["untouched"])

    const root = getContentRoot(tab.contentEl as unknown as FakeDomElement)
    const svgs = findElements(root, (el) => el.tagName === "SVG")
    expect(svgs.some((svg) => svg.textContent === "fallback-svg")).toBe(true)

    runtime.dispose()
  })

  it("disables preview toggle with zero preview DOM when host lacks export capability", () => {
    const document = new FakeDocument()
    ;(globalThis as { document?: unknown }).document = document
    ;(globalThis as { ExcalidrawLib?: unknown }).ExcalidrawLib = undefined

    const elements: RawExcalidrawElement[] = [
      { id: "e1", type: "rectangle", groupIds: [], opacity: 100, locked: false },
    ]
    const tab = makeSidepanelTab(document, null)
    const ea: EaLike = {
      targetView: { excalidrawAPI: {}, file: { path: "NoExport.excalidraw.md" } },
      createSidepanelTab: () =>
        tab as unknown as ReturnType<NonNullable<EaLike["createSidepanelTab"]>>,
      getViewElements: () => elements,
      getViewSelectedElements: () => elements.slice(0, 1),
    }

    const runtime = createLayerManagerRuntime(ea)
    const root = getContentRoot(tab.contentEl as unknown as FakeDomElement)

    const toggleButton = findButtonByTitle(root, "Toggle selection preview")
    expect(toggleButton?.disabled).toBe(true)
    expect(
      findElements(root, (el) => el.getAttribute("data-lmx-selection-preview") === "true"),
    ).toEqual([])

    runtime.dispose()
  })
})
