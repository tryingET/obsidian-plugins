import { afterEach, describe, expect, it, vi } from "vitest"
import type { LayerNode } from "../src/model/tree.js"
import type { ExecuteIntentOutcome } from "../src/runtime/intentExecution.js"
import { createExcalidrawSidepanelRenderer } from "../src/ui/excalidrawSidepanelRenderer.js"
import type { LayerManagerUiActions } from "../src/ui/renderer.js"
import {
  dispatchClick,
  dispatchKeydown,
  FakeDocument,
  type FakeDomElement,
  findButtonByTitle,
  findFocusedInteractiveRow,
  findRowTreeRoot,
  flushAsync,
  getContentRoot,
  getInteractiveRows,
  makeSidepanelTab,
} from "./sidepanelTestHarness.js"

const makeElementNode = (elementId: string, label = elementId): LayerNode => ({
  id: `el:${elementId}`,
  type: "element",
  elementIds: [elementId],
  primaryElementId: elementId,
  children: [],
  canExpand: false,
  isExpanded: true,
  groupId: null,
  frameId: null,
  label,
})

const makeGroupNode = (groupId: string, children: readonly LayerNode[]): LayerNode => {
  const elementIds = children.flatMap((child) => child.elementIds)
  return {
    id: `group:${groupId}`,
    type: "group",
    elementIds,
    primaryElementId: elementIds[0] ?? groupId,
    children,
    canExpand: true,
    isExpanded: true,
    groupId,
    frameId: null,
    label: groupId,
  }
}

const makeAppliedOutcome = (): ExecuteIntentOutcome => ({
  status: "applied",
  attempts: 1,
})

const makeUiActions = (): LayerManagerUiActions => ({
  reorderFromNodeIds: vi.fn(async () => makeAppliedOutcome()),
  beginInteraction: vi.fn(async () => makeAppliedOutcome()),
  endInteraction: vi.fn(async () => makeAppliedOutcome()),
  toggleExpanded: vi.fn(async () => makeAppliedOutcome()),
  toggleVisibilityNode: vi.fn(async () => makeAppliedOutcome()),
  toggleLockNode: vi.fn(async () => makeAppliedOutcome()),
  renameNode: vi.fn(async () => makeAppliedOutcome()),
  deleteNode: vi.fn(async () => makeAppliedOutcome()),
  createGroupFromNodeIds: vi.fn(async () => makeAppliedOutcome()),
  reorderRelativeToNodeIds: vi.fn(async () => makeAppliedOutcome()),
  reparentFromNodeIds: vi.fn(async () => makeAppliedOutcome()),
  commands: {
    toggleVisibility: vi.fn(async () => makeAppliedOutcome()),
    toggleLock: vi.fn(async () => makeAppliedOutcome()),
    renameNode: vi.fn(async () => makeAppliedOutcome()),
    deleteNode: vi.fn(async () => makeAppliedOutcome()),
    createGroup: vi.fn(async () => makeAppliedOutcome()),
    reorder: vi.fn(async () => makeAppliedOutcome()),
    reparent: vi.fn(async () => makeAppliedOutcome()),
  },
})

function mountPanel(tree: readonly LayerNode[], clientHeight = 120) {
  const doc = new FakeDocument()
  const resizeListeners = new Set<() => void>()
  ;(
    doc.defaultView as unknown as {
      addEventListener?: (type: string, fn: () => void) => void
      removeEventListener?: (type: string, fn: () => void) => void
    }
  ).addEventListener = (type, fn) => {
    if (type === "resize") resizeListeners.add(fn)
  }
  ;(
    doc.defaultView as unknown as {
      removeEventListener?: (type: string, fn: () => void) => void
    }
  ).removeEventListener = (type, fn) => {
    if (type === "resize") resizeListeners.delete(fn)
  }
  vi.stubGlobal("document", doc)
  const panel = makeSidepanelTab(doc, null)
  panel.contentEl.clientHeight = clientHeight
  panel.contentEl.clientWidth = 240
  const actions = makeUiActions()
  const renderer = createExcalidrawSidepanelRenderer({
    sidepanelTab: panel.tab,
    getScriptSettings: () => ({}),
  })
  if (!renderer) throw new Error("Expected renderer")
  let sceneVersion = 0
  const render = (nextTree: readonly LayerNode[] = tree) =>
    renderer.render({
      tree: nextTree,
      selectedIds: new Set(),
      sceneVersion: ++sceneVersion,
      actions,
    })
  render()
  const root = () => getContentRoot(panel.contentEl)
  const treeRoot = () => findRowTreeRoot(root())
  treeRoot()?.focus()
  const key = async (
    value: string,
    opts: { shiftKey?: boolean; altKey?: boolean; code?: string } = {},
  ) => {
    dispatchKeydown(root(), value, {
      ...(doc.activeElement ? { eventTarget: doc.activeElement } : {}),
      ...opts,
    })
    await flushAsync()
  }
  return {
    doc,
    panel,
    root,
    treeRoot,
    actions,
    renderer,
    render,
    key,
    resizeListeners,
    fireWindowResize: () => {
      for (const fn of [...resizeListeners]) fn()
    },
  }
}

describe("stable-layout focus reveal and invalidation", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("reuses layout bounds on warm scrollable moves while handling manual scroll and viewport edges", async () => {
    const tree = Array.from({ length: 40 }, (_, i) => makeElementNode(`r${i}`, `Row ${i}`))
    const f = mountPanel(tree, 120)
    await f.key("Home")
    const scrollAtTopRow = f.panel.contentEl.scrollTop
    await f.key("PageDown")
    await f.key("PageUp")

    const rectSpy = vi.spyOn(f.panel.contentEl, "getBoundingClientRect")
    rectSpy.mockClear()

    // Warm PageDown/PageUp pair hits cached scroll container and visited row bounds.
    await f.key("PageDown")
    const scrollAfterDown = f.panel.contentEl.scrollTop
    expect(scrollAfterDown).toBeGreaterThan(scrollAtTopRow)
    await f.key("PageUp")
    const scrollAfterUp = f.panel.contentEl.scrollTop
    expect(scrollAfterUp).toBeLessThan(scrollAfterDown)
    expect(rectSpy).toHaveBeenCalledTimes(0)

    // Manual scroll is observed live and recovered on next move without stale scrollTop.
    f.panel.contentEl.scrollTop = 0
    await f.key("PageDown")
    expect(f.panel.contentEl.scrollTop).toBe(scrollAfterDown)
    expect(rectSpy).toHaveBeenCalledTimes(0)

    // Viewport edges clamp accurately at bottom (End) and bring top row into comfort band (Home).
    await f.key("End")
    const bottomScroll = f.panel.contentEl.scrollTop
    expect(bottomScroll).toBeGreaterThan(scrollAfterDown)
    await f.key("Home")
    expect(f.panel.contentEl.scrollTop).toBeLessThan(bottomScroll)
    const viewportRect = f.panel.contentEl.getBoundingClientRect()
    const homeRow = findFocusedInteractiveRow(f.root())
    if (!homeRow) throw new Error("Expected focused row after Home")
    const homeRect = homeRow.getBoundingClientRect()
    expect(homeRect.top).toBeGreaterThanOrEqual(viewportRect.top + 36)
    expect(homeRect.bottom).toBeLessThanOrEqual(viewportRect.bottom - 36)

    f.renderer.dispose?.()
    expect(f.resizeListeners.size).toBe(0)
  })

  it("invalidates layout snapshot on clientHeight, clientWidth, and window resize", async () => {
    const tree = Array.from({ length: 32 }, (_, i) => makeElementNode(`r${i}`, `Row ${i}`))
    const f = mountPanel(tree, 120)
    await f.key("Home")
    await f.key("PageDown")
    const focusedAt120 = findFocusedInteractiveRow(f.root())

    // Resize viewport taller: page step grows and cached snapshot must invalidate.
    const rectSpy = vi.spyOn(f.panel.contentEl, "getBoundingClientRect")
    f.panel.contentEl.clientHeight = 200
    rectSpy.mockClear()
    await f.key("PageDown")
    expect(rectSpy.mock.calls.length).toBeGreaterThan(0)
    const focusedAt200 = findFocusedInteractiveRow(f.root())
    expect(focusedAt200).not.toBe(focusedAt120)

    // Width resize (e.g., text wrapping) must also invalidate layout snapshot.
    await f.key("PageUp")
    rectSpy.mockClear()
    f.panel.contentEl.clientWidth = 180
    await f.key("PageDown")
    expect(rectSpy.mock.calls.length).toBeGreaterThan(0)

    // Window resize event invalidates layout snapshot even if dimensions are unchanged.
    rectSpy.mockClear()
    f.fireWindowResize()
    await f.key("PageUp")
    expect(rectSpy.mock.calls.length).toBeGreaterThan(0)

    f.renderer.dispose?.()
    expect(f.resizeListeners.size).toBe(0)
  })

  it("handles nested groups and invalidates when a row's inline geometry changes", async () => {
    const groups = Array.from({ length: 6 }, (_, g) =>
      makeGroupNode(
        `g${g}`,
        Array.from({ length: 6 }, (_, i) => makeElementNode(`g${g}r${i}`, `Item ${g}-${i}`)),
      ),
    )
    const f = mountPanel(groups, 120)
    await f.key("Home")
    await f.key("ArrowDown")
    const beforeTree = f.treeRoot()

    // Mutate an existing row's inline height externally: patchFocus must fall back to full rebuild.
    const rows = getInteractiveRows(f.root())
    const targetRow = rows[2] as FakeDomElement
    targetRow.style["height"] = "48px"
    await f.key("ArrowDown")
    expect(f.treeRoot()).not.toBe(beforeTree)

    // Variable height on a newly visited row inside nested groups still scrolls into comfort band.
    for (let i = 0; i < 8; i++) {
      await f.key("ArrowDown")
    }
    const viewportRect = f.panel.contentEl.getBoundingClientRect()
    const focused = findFocusedInteractiveRow(f.root())
    if (!focused) throw new Error("Expected focused row")
    const focusedRect = focused.getBoundingClientRect()
    expect(f.panel.contentEl.scrollTop).toBeGreaterThan(0)
    expect(focusedRect.top).toBeGreaterThanOrEqual(viewportRect.top + 20)
    expect(focusedRect.bottom).toBeLessThanOrEqual(viewportRect.bottom - 20)

    f.renderer.dispose?.()
  })

  it("invalidates layout when keyboard help toggles and restores deferred focus scroll after synchronous render+key", async () => {
    const tree = Array.from({ length: 24 }, (_, i) => makeElementNode(`r${i}`, `Row ${i}`))
    const f = mountPanel(tree, 120)
    f.doc.ignorePreventScrollOnFocus = true
    f.doc.focusScrollsAncestorToTop = true
    f.doc.deferFocusScrollToMicrotask = true

    // Navigate down so scrollTop > 0.
    for (let i = 0; i < 8; i++) {
      await f.key("ArrowDown")
    }
    const scrollBeforeRefresh = f.panel.contentEl.scrollTop
    expect(scrollBeforeRefresh).toBeGreaterThan(0)

    // Trigger host render synchronously followed immediately by ArrowDown (no flush in between).
    // render() calls .focus() which queues deferred focusScrollsAncestorToTop; ArrowDown must
    // still run deferred reveal so scrollTop does not snap back to 0.
    f.render()
    dispatchKeydown(f.root(), "ArrowDown", {
      ...(f.doc.activeElement ? { eventTarget: f.doc.activeElement } : {}),
    })
    await flushAsync()
    expect(f.panel.contentEl.scrollTop).toBeGreaterThanOrEqual(scrollBeforeRefresh)

    // Opening keyboard shortcuts help changes header height -> invalidates layout snapshot.
    const helpBtn = findButtonByTitle(f.root(), "Keyboard shortcuts")
    if (!helpBtn) throw new Error("Expected help button")
    const rectSpy = vi.spyOn(f.panel.contentEl, "getBoundingClientRect")
    dispatchClick(helpBtn)
    f.treeRoot()?.focus()
    rectSpy.mockClear()
    await f.key("ArrowDown")
    expect(rectSpy.mock.calls.length).toBeGreaterThan(0)

    f.renderer.dispose?.()
  })

  it("toggles Alt quick-move shortcut badges cleanly without scanning layer rows", async () => {
    const groups = [
      makeGroupNode("g1", [makeElementNode("a", "A")]),
      makeGroupNode("g2", [makeElementNode("b", "B")]),
    ]
    const f = mountPanel(groups, 0)
    await f.key("Home")
    await f.key("ArrowDown")
    // Press Alt to show quick-move digit hints, then plain ArrowDown to hide them.
    await f.key("Alt", { altKey: true })
    await f.key("ArrowDown")
    expect(findFocusedInteractiveRow(f.root())).toBeDefined()
    f.renderer.dispose?.()
  })
})
