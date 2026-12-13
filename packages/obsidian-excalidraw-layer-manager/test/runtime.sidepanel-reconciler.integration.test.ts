import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { EaLike, RawExcalidrawElement } from "../src/adapter/excalidraw-types.js"
import { createLayerManagerRuntime } from "../src/main.js"
import type { LayerNode } from "../src/model/tree.js"
import {
  buildRowContentStamp,
  type ReconciledMountedRow,
  type ReconciledRowEntry,
  reconcileRowTreeDom,
} from "../src/ui/sidepanel/render/rowReconciler.js"
import {
  dispatchClick,
  FakeDocument,
  type FakeDomElement,
  FakeDomEvent,
  findButtonByExactText,
  findRowFilterInput,
  findRowTreeRoot,
  flushAsync,
  getContentRoot,
  getInteractiveRows,
  getSelectedRows,
  makeSidepanelTab,
} from "./sidepanelTestHarness.js"

type SelectionInput = FakeDomElement & {
  selectionStart: number | null
  selectionEnd: number | null
  setSelectionRange: (start: number, end: number) => void
}

const addInputSelectionSupport = (document: FakeDocument): void => {
  const create = document.createElement.bind(document)
  document.createElement = (tag) => {
    const element = create(tag)
    if (tag === "input") {
      const input = element as SelectionInput
      input.selectionStart = 0
      input.selectionEnd = 0
      input.setSelectionRange = (start, end) => {
        input.selectionStart = start
        input.selectionEnd = end
      }
    }
    return element
  }
}

const makeHarness = (document: FakeDocument) => {
  const elements: RawExcalidrawElement[] = [
    { id: "e1", type: "rectangle", groupIds: ["g1"], customData: { lmx: { label: "Alpha One" } } },
    { id: "e2", type: "rectangle", groupIds: ["g1"], customData: { lmx: { label: "Alpha Two" } } },
    { id: "e3", type: "rectangle", groupIds: ["g2"], customData: { lmx: { label: "Beta One" } } },
    { id: "e4", type: "rectangle", groupIds: [], customData: { lmx: { label: "Loose Gamma" } } },
  ]
  let selectedIds: string[] = []
  let onChangeCb:
    | ((els: readonly RawExcalidrawElement[], appState: unknown, files: unknown) => void)
    | null = null
  const tab = makeSidepanelTab(document, null)
  const getViewElements = vi.fn(() => elements)
  const updateScene = vi.fn(({ elements: next }: { elements: RawExcalidrawElement[] }) => {
    elements.splice(0, elements.length, ...next)
    onChangeCb?.(
      elements,
      { selectedElementIds: Object.fromEntries(selectedIds.map((id) => [id, true])) },
      {},
    )
  })
  const api = {
    getSceneElements: () => elements,
    getAppState: () => ({
      selectedElementIds: Object.fromEntries(selectedIds.map((id) => [id, true])),
    }),
    updateScene,
    onChange: (
      cb: (els: readonly RawExcalidrawElement[], appState: unknown, files: unknown) => void,
    ) => {
      onChangeCb = cb
      return () => {
        onChangeCb = null
      }
    },
  }
  const view = {
    id: "view-reconcile",
    _loaded: true,
    getViewType: () => "excalidraw",
    excalidrawAPI: api,
    file: { path: "reconcile.md" },
  }
  const ea: EaLike = {
    targetView: view,
    getViewElements,
    getViewSelectedElements: () => elements.filter((el) => selectedIds.includes(el.id)),
    selectElementsInView: (next: readonly unknown[]) => {
      selectedIds = next.map((el) => (typeof el === "string" ? el : (el as { id: string }).id))
      onChangeCb?.(
        elements,
        { selectedElementIds: Object.fromEntries(selectedIds.map((id) => [id, true])) },
        {},
      )
    },
    getExcalidrawAPI: () => api,
    createSidepanelTab: () => tab.tab,
  }
  tab.tab.getHostEA = () => ea
  const runtime = createLayerManagerRuntime(ea)
  const root = () => getContentRoot(tab.contentEl)
  const treeRoot = () => {
    const tree = findRowTreeRoot(root())
    if (!tree) throw new Error("Expected mounted tree root.")
    return tree
  }
  return {
    elements,
    getViewElements,
    updateScene,
    runtime,
    root,
    treeRoot,
  }
}

describe("ExcalidrawSidepanelRenderer persistent shell & keyed row reconciliation (AK10677)", () => {
  let doc: FakeDocument

  beforeEach(() => {
    doc = new FakeDocument()
    addInputSelectionSupport(doc)
    vi.stubGlobal("document", doc)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("preserves the live filter input DOM node, focus, and mid-string caret across filter typing", () => {
    const h = makeHarness(doc)
    const mountedTree = h.treeRoot()
    const inputBefore = findRowFilterInput(h.root()) as SelectionInput | null
    if (!inputBefore) throw new Error("Expected search filter input.")
    const looseRowBefore = getInteractiveRows(h.root())[0]
    if (!looseRowBefore) throw new Error("Expected initial loose row.")

    inputBefore.focus()
    inputBefore.value = "loose"
    inputBefore.setSelectionRange(2, 2)
    inputBefore.dispatchEvent(new FakeDomEvent("input"))

    const inputAfterType = findRowFilterInput(h.root()) as SelectionInput | null
    expect(inputAfterType).toBe(inputBefore)
    expect(doc.activeElement).toBe(inputBefore)
    expect(inputBefore.selectionStart).toBe(2)
    expect(inputBefore.selectionEnd).toBe(2)
    expect(h.treeRoot()).toBe(mountedTree)
    expect(findButtonByExactText(h.root(), "Clear filter")).toBeDefined()
    const matchedRows = getInteractiveRows(h.root())
    expect(matchedRows).toHaveLength(1)
    // Surviving element row is patched in-place (not torn down) when filterMatchKind changes.
    expect(matchedRows[0]).toBe(looseRowBefore)
    expect((looseRowBefore as unknown as { ariaLabel?: string }).ariaLabel).toContain("match")

    // Narrow to empty result set, then clear back without destroying search input.
    inputBefore.value = "nomatch-xyz"
    inputBefore.setSelectionRange(4, 4)
    inputBefore.dispatchEvent(new FakeDomEvent("input"))
    expect(findRowFilterInput(h.root())).toBe(inputBefore)
    expect(inputBefore.selectionStart).toBe(4)
    expect(getInteractiveRows(h.root())).toHaveLength(0)

    inputBefore.value = ""
    inputBefore.setSelectionRange(0, 0)
    inputBefore.dispatchEvent(new FakeDomEvent("input"))
    expect(findRowFilterInput(h.root())).toBe(inputBefore)
    expect(h.treeRoot()).toBe(mountedTree)
    expect(findButtonByExactText(h.root(), "Clear filter")).toBeUndefined()
    expect(getInteractiveRows(h.root())).toHaveLength(3)

    // Filter matching multiple elements then clearing back without hitting empty preserves rows in-place.
    const looseRowAfterClear = getInteractiveRows(h.root())[0]
    if (!looseRowAfterClear) throw new Error("Expected loose row after clear.")
    inputBefore.value = "loose"
    inputBefore.dispatchEvent(new FakeDomEvent("input"))
    expect(getInteractiveRows(h.root())[0]).toBe(looseRowAfterClear)
    inputBefore.value = ""
    inputBefore.dispatchEvent(new FakeDomEvent("input"))
    expect(getInteractiveRows(h.root())[0]).toBe(looseRowAfterClear)
    expect((looseRowAfterClear as unknown as { ariaLabel?: string }).ariaLabel).not.toContain(
      "match",
    )

    h.runtime.dispose()
  })

  it("decouples expand/collapse from scene reads, reuses untouched sibling rows, and keeps reused row click handlers live", async () => {
    const h = makeHarness(doc)
    const mountedTree = h.treeRoot()
    const rowsBefore = getInteractiveRows(h.root())
    const looseRowBefore = rowsBefore[0]
    const g2RowBefore = rowsBefore[1]
    const g1RowBefore = rowsBefore[2]
    if (!looseRowBefore || !g2RowBefore || !g1RowBefore) throw new Error("Expected initial rows.")

    const readsBeforeToggle = h.getViewElements.mock.calls.length
    h.runtime.toggleExpanded("group:g1")
    expect(h.getViewElements.mock.calls.length).toBe(readsBeforeToggle)
    expect(h.treeRoot()).toBe(mountedTree)

    const rowsAfterExpand = getInteractiveRows(h.root())
    expect(rowsAfterExpand).toHaveLength(5)
    // Untouched siblings keep their exact DOM node identities.
    expect(rowsAfterExpand[0]).toBe(looseRowBefore)
    expect(rowsAfterExpand[1]).toBe(g2RowBefore)
    // Toggled group row replaced with updated chevron/ariaExpanded and two new children inserted.
    expect(rowsAfterExpand[2]).not.toBe(g1RowBefore)
    expect((rowsAfterExpand[2] as unknown as { ariaExpanded?: string }).ariaExpanded).toBe("true")

    // Clicking a reused row after expand/collapse must still select cleanly using fresh visibleNodes,
    // and host onChange echoing selection back must keep the mounted tree intact.
    dispatchClick(looseRowBefore)
    await flushAsync()
    expect(getSelectedRows(h.root())).toEqual([looseRowBefore])
    expect([...h.runtime.getSnapshot().selectedIds]).toEqual(["e4"])
    expect(h.treeRoot()).toBe(mountedTree)

    // Collapsing removes only g1's children and still skips readSnapshot.
    const readsBeforeCollapse = h.getViewElements.mock.calls.length
    h.runtime.toggleExpanded("group:g1")
    expect(h.getViewElements.mock.calls.length).toBe(readsBeforeCollapse)
    expect(h.treeRoot()).toBe(mountedTree)
    const rowsAfterCollapse = getInteractiveRows(h.root())
    expect(rowsAfterCollapse).toHaveLength(3)
    expect(rowsAfterCollapse[0]).toBe(looseRowBefore)
    expect(rowsAfterCollapse[1]).toBe(g2RowBefore)

    h.runtime.dispose()
  })

  it("reconciles single-row visibility and lock toggles without replacing untouched rows or tree root", async () => {
    const h = makeHarness(doc)
    h.runtime.toggleExpanded("group:g1")
    const mountedTree = h.treeRoot()
    const rowsBefore = getInteractiveRows(h.root())
    const looseRowBefore = rowsBefore[0]
    const g2RowBefore = rowsBefore[1]
    const g1RowBefore = rowsBefore[2]
    const e2RowBefore = rowsBefore[3]
    const e1RowBefore = rowsBefore[4]
    if (!looseRowBefore || !g2RowBefore || !g1RowBefore || !e2RowBefore || !e1RowBefore) {
      throw new Error("Expected 5 rows.")
    }

    await h.runtime.commands.toggleVisibility({ elementIds: ["e1"] })
    await flushAsync()
    expect(h.treeRoot()).toBe(mountedTree)

    const rowsAfterVis = getInteractiveRows(h.root())
    // Untouched rows (loose, g2, sibling e2) are preserved verbatim.
    expect(rowsAfterVis[0]).toBe(looseRowBefore)
    expect(rowsAfterVis[1]).toBe(g2RowBefore)
    expect(rowsAfterVis[3]).toBe(e2RowBefore)
    // Affected row e1 and its parent group g1 (now mixed visibility) are updated in place.
    expect(rowsAfterVis[2]).not.toBe(g1RowBefore)
    expect(rowsAfterVis[4]).not.toBe(e1RowBefore)
    expect((rowsAfterVis[4] as unknown as { ariaLabel?: string }).ariaLabel).toContain("hidden")
    expect((rowsAfterVis[2] as unknown as { ariaLabel?: string }).ariaLabel).toContain(
      "some hidden",
    )

    // Lock toggle also reuses untouched rows and updates only the locked row.
    await h.runtime.commands.toggleLock({ elementIds: ["e2"] })
    await flushAsync()
    expect(h.treeRoot()).toBe(mountedTree)
    const rowsAfterLock = getInteractiveRows(h.root())
    expect(rowsAfterLock[0]).toBe(looseRowBefore)
    expect(rowsAfterLock[1]).toBe(g2RowBefore)
    expect(rowsAfterLock[4]).toBe(rowsAfterVis[4])
    expect(rowsAfterLock[3]).not.toBe(e2RowBefore)
    expect((rowsAfterLock[3] as unknown as { ariaLabel?: string }).ariaLabel).toContain("locked")

    h.runtime.dispose()
  })

  it("reorders rows in-place without rebuilding untouched siblings or the tree root", async () => {
    const h = makeHarness(doc)
    h.runtime.toggleExpanded("group:g1")
    const mountedTree = h.treeRoot()
    const rowsBefore = getInteractiveRows(h.root())
    const looseRowBefore = rowsBefore[0]
    const g2RowBefore = rowsBefore[1]
    const g1RowBefore = rowsBefore[2]
    const e2RowBefore = rowsBefore[3]
    const e1RowBefore = rowsBefore[4]
    if (!looseRowBefore || !g2RowBefore || !g1RowBefore || !e2RowBefore || !e1RowBefore) {
      throw new Error("Expected 5 rows.")
    }

    await h.runtime.commands.reorder({
      orderedElementIds: ["e1"],
      mode: "forward",
    })
    await flushAsync()
    expect(h.treeRoot()).toBe(mountedTree)

    const rowsAfterReorder = getInteractiveRows(h.root())
    expect(rowsAfterReorder).toHaveLength(5)
    // Untouched rows and moved rows keep their exact DOM node identities in the new visual order.
    expect(rowsAfterReorder[0]).toBe(looseRowBefore)
    expect(rowsAfterReorder[1]).toBe(g2RowBefore)
    expect(rowsAfterReorder[2]).toBe(g1RowBefore)
    expect(rowsAfterReorder[3]).toBe(e1RowBefore)
    expect(rowsAfterReorder[4]).toBe(e2RowBefore)

    h.runtime.dispose()
  })

  it("batches new rows with DocumentFragment and handles moved replacements and dirty preview rows", () => {
    const container = doc.createElement("div")
    const origInsertBefore = container.insertBefore.bind(container)
    const fragmentTag = "#DOCUMENT-FRAGMENT"
    container.insertBefore = (node: FakeDomElement, referenceNode: FakeDomElement | null) => {
      if (node.tagName === fragmentTag) {
        const moved = [...node.children]
        for (const child of moved) {
          child.remove()
          origInsertBefore(child, referenceNode)
        }
        return node
      }
      return origInsertBefore(node, referenceNode)
    }
    const ownerDoc = Object.assign(Object.create(doc), {
      createDocumentFragment: () => doc.createElement(fragmentTag),
    }) as unknown as Document

    const makeNode = (id: string, label = id): LayerNode => ({
      id,
      type: "element",
      elementIds: [id],
      primaryElementId: id,
      children: [],
      canExpand: false,
      isExpanded: false,
      groupId: null,
      frameId: null,
      label,
    })
    const visual = { visibility: "visible", lock: "unlocked" } as const
    const makeEntry = (
      id: string,
      label = id,
      selected = false,
      focused = false,
    ): ReconciledRowEntry<string> => {
      const node = makeNode(id, label)
      return {
        node,
        rowDomId: `row-${id}`,
        depth: 0,
        selected,
        focused,
        filterMatchKind: "none",
        nodeVisualState: visual,
        dropHintKind: null,
        dropHintLabel: null,
        inlineRenameActive: false,
        stamp: buildRowContentStamp({
          node,
          depth: 0,
          nodeVisualState: visual,
          dropHintKind: null,
          dropHintLabel: null,
          inlineRenameActive: false,
          hasActions: true,
        }),
        meta: label,
      }
    }

    const mounted = new Map<string, ReconciledMountedRow<string>>()
    const inserted: string[] = []
    const createRecord = (entry: ReconciledRowEntry<string>): ReconciledMountedRow<string> => {
      const row = doc.createElement("div") as unknown as HTMLDivElement
      row.setAttribute("data-node-id", entry.node.id)
      return {
        row,
        rowDomId: entry.rowDomId,
        node: entry.node,
        selected: entry.selected,
        focused: entry.focused,
        filterMatchKind: entry.filterMatchKind,
        nodeVisualState: entry.nodeVisualState,
        stamp: entry.stamp,
        meta: entry.meta,
      }
    }

    // 1. Cold DocumentFragment batch insert of 3 rows.
    reconcileRowTreeDom({
      container: container as unknown as HTMLElement,
      ownerDocument: ownerDoc,
      nextEntries: [makeEntry("a"), makeEntry("b"), makeEntry("c")],
      mountedByNodeId: mounted,
      createRecord,
      onReuseRecord: () => {},
      onAfterInsertRecord: (record) => inserted.push(record.node.id),
    })
    expect(container.children.map((el) => el.getAttribute("data-node-id"))).toEqual(["a", "b", "c"])
    expect(inserted).toEqual(["a", "b", "c"])

    const rowA = mounted.get("a")?.row
    const rowB = mounted.get("b")?.row
    const rowC = mounted.get("c")?.row
    if (!rowA || !rowB || !rowC) throw new Error("Expected mounted rows.")

    // 2. Mark 'b' dirtyFromLivePreview, rename + move 'c' to index 0, and batch-insert 'x','y' between.
    const recB = mounted.get("b")
    if (recB) recB.dirtyFromLivePreview = true
    reconcileRowTreeDom({
      container: container as unknown as HTMLElement,
      ownerDocument: ownerDoc,
      nextEntries: [
        makeEntry("c", "c-renamed", true, true),
        makeEntry("x"),
        makeEntry("y"),
        makeEntry("a", "a", true, false),
        makeEntry("b"),
      ],
      mountedByNodeId: mounted,
      createRecord,
      onReuseRecord: () => {},
    })
    expect(container.children.map((el) => el.getAttribute("data-node-id"))).toEqual([
      "c",
      "x",
      "y",
      "a",
      "b",
    ])
    expect(mounted.get("a")?.row).toBe(rowA)
    expect(mounted.get("b")?.row).not.toBe(rowB)
    expect(mounted.get("c")?.row).not.toBe(rowC)
  })
})
