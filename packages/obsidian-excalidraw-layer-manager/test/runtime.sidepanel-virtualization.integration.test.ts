import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { EaLike, RawExcalidrawElement } from "../src/adapter/excalidraw-types.js"
import { createLayerManagerRuntime } from "../src/main.js"
import {
  dispatchKeydown,
  FakeDocument,
  type FakeDomElement,
  FakeDomEvent,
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

const getTreeRoot = (root: FakeDomElement): FakeDomElement => {
  const tree = findElements(
    root,
    (el) => (el as FakeDomElement & { role?: string }).role === "tree",
  )[0]
  if (!tree) {
    throw new Error("Expected role=tree container")
  }
  return tree
}

const getMountedTreeItems = (root: FakeDomElement): FakeDomElement[] => {
  return findElements(root, (el) => (el as FakeDomElement & { role?: string }).role === "treeitem")
}

const getSpacers = (root: FakeDomElement): FakeDomElement[] => {
  return findElements(root, (el) => el.getAttribute("class") === "lmx-virtual-spacer")
}

describe("Large-scene windowed row virtualization (AK10705)", () => {
  const originalDocument = (globalThis as { document?: unknown }).document

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    ;(globalThis as { document?: unknown }).document = originalDocument
  })

  it("virtualizes 1,500 rows on cold mount, scroll, End/Home, actions, rename, and filter exit/re-entry", async () => {
    const document = new FakeDocument()
    ;(globalThis as { document?: unknown }).document = document

    const total = 1500
    let elements: RawExcalidrawElement[] = Array.from({ length: total }, (_, index) => ({
      id: `el-${index}`,
      type: "rectangle",
      groupIds: [],
      opacity: 100,
      locked: false,
      customData: { lmx: { label: `Layer ${index + 1}` } },
    }))
    let selectedIds: string[] = []

    const tab = makeSidepanelTab(document, null)
    tab.contentEl.clientHeight = 240

    const api = {
      updateScene: vi.fn(({ elements: next }: { elements: RawExcalidrawElement[] }) => {
        elements = next
      }),
    }
    const targetView = { excalidrawAPI: api, file: { path: "BigScene.excalidraw.md" } }
    const ea: EaLike = {
      targetView,
      createSidepanelTab: () =>
        tab as unknown as ReturnType<NonNullable<EaLike["createSidepanelTab"]>>,
      getViewElements: () => elements,
      getViewSelectedElements: () => elements.filter((el) => selectedIds.includes(el.id)),
      getExcalidrawAPI: () => api,
      selectElementsInView: (ids: string[]) => {
        selectedIds = [...ids]
      },
    }

    const runtime = createLayerManagerRuntime(ea)
    const root = getContentRoot(tab.contentEl)
    const tree = getTreeRoot(root)

    // Cold mount mounts only a bounded window (~28-55 rows), NOT all 1,500 rows!
    const initialRows = getMountedTreeItems(root)
    expect(initialRows.length).toBeGreaterThan(10)
    expect(initialRows.length).toBeLessThan(80)
    expect(getSpacers(root).length).toBe(2)

    // Exact logical ARIA tree position attributes are preserved across virtualization
    const firstRow = initialRows[0]
    expect(firstRow?.getAttribute("aria-posinset")).toBe("1")
    expect(firstRow?.getAttribute("aria-setsize")).toBe(String(total))

    // Scrolling to the middle mounts middle rows while keeping mounted DOM bounded
    tab.contentEl.scrollTop = 18000
    tab.contentEl.dispatchEvent(new FakeDomEvent("scroll"))
    vi.advanceTimersByTime(25)

    const midRows = getMountedTreeItems(root)
    expect(midRows.length).toBeGreaterThan(10)
    expect(midRows.length).toBeLessThan(80)
    const midPositions = midRows.map((row) => Number(row.getAttribute("aria-posinset") ?? 0))
    expect(midPositions[0]).toBeGreaterThan(400)
    expect(midPositions[midPositions.length - 1]).toBeLessThan(1200)

    // Keyboard End scrolls to the last row, mounts row 1500, and sets live aria-activedescendant
    tree.focus()
    dispatchKeydown(root, "End")
    const endRows = getMountedTreeItems(root)
    expect(endRows.length).toBeLessThan(80)
    const lastMounted = endRows[endRows.length - 1]
    expect(lastMounted?.getAttribute("aria-posinset")).toBe(String(total))
    expect(tree.getAttribute("aria-activedescendant")).toBe(lastMounted?.id)

    // Visibility toggle (V) on the last row works cleanly inside the virtual window
    dispatchKeydown(root, "v")
    await flushAsync()
    // LayerManager renders top-of-z-order first, so tree index 1499 is elements[0] ("Layer 1").
    const bottomRowElement = elements[0]
    expect(bottomRowElement?.opacity).toBe(0)

    // Inline rename (Enter -> change value -> Enter) works cleanly on the last row
    dispatchKeydown(root, "Enter")
    const filterBeforeRename = findRowFilterInput(root)
    const renameInput = findElements(root, (el) => el.tagName === "INPUT").find(
      (el) => el !== filterBeforeRename,
    )
    expect(renameInput).toBeDefined()
    if (renameInput) {
      renameInput.value = "Renamed Bottom Layer"
      renameInput.dispatchEvent(new FakeDomEvent("input"))
      dispatchKeydown(renameInput, "Enter")
    }
    await flushAsync(12)
    expect((elements[0]?.customData as { lmx?: { label?: string } } | undefined)?.lmx?.label).toBe(
      "Renamed Bottom Layer",
    )

    // Keyboard Home jumps cleanly back to row 1 with live aria-activedescendant
    tree.focus()
    dispatchKeydown(root, "Home")
    const homeRows = getMountedTreeItems(root)
    const firstHomeRow = homeRows[0]
    expect(firstHomeRow?.getAttribute("aria-posinset")).toBe("1")
    expect(tree.getAttribute("aria-activedescendant")).toBe(firstHomeRow?.id)

    // Filtering below 200 rows cleanly exits virtualization and removes spacers
    const filterInput = findRowFilterInput(root)
    expect(filterInput).toBeDefined()
    if (filterInput) {
      filterInput.value = "Renamed Bottom Layer"
      filterInput.dispatchEvent(new FakeDomEvent("input"))
    }
    expect(getMountedTreeItems(root).length).toBe(1)
    expect(getSpacers(root).length).toBe(0)

    // Clearing filter cleanly re-enters virtualization
    if (filterInput) {
      filterInput.value = ""
      filterInput.dispatchEvent(new FakeDomEvent("input"))
    }
    expect(getSpacers(root).length).toBe(2)
    expect(getMountedTreeItems(root).length).toBeLessThan(80)

    runtime.dispose()
  })
})
