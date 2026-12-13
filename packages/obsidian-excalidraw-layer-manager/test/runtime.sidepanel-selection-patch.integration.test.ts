import { beforeEach, describe, expect, it, vi } from "vitest"
import type { LayerNode } from "../src/model/tree.js"
import { createExcalidrawSidepanelRenderer } from "../src/ui/excalidrawSidepanelRenderer.js"
import type { ElementVisualState, LayerManagerUiActions } from "../src/ui/renderer.js"
import {
  dispatchClick,
  dispatchKeydown,
  FakeDocument,
  FakeDomEvent,
  findButtonByExactText,
  findButtonByTitle,
  findFirstInput,
  findFocusedInteractiveRow,
  findRowFilterInput,
  findRowTreeRoot,
  flushAsync,
  getContentRoot,
  getInteractiveRows,
  getSelectedRows,
  makeSidepanelTab,
} from "./sidepanelTestHarness.js"

const makeElementNode = (id: string, label = id, frameId: string | null = null): LayerNode => ({
  id: `el:${id}`,
  type: "element",
  elementIds: [id],
  primaryElementId: id,
  children: [],
  canExpand: false,
  isExpanded: false,
  groupId: null,
  frameId,
  label,
})

const makeGroupNode = (
  groupId: string,
  label: string,
  children: readonly LayerNode[],
  frameId: string | null = null,
): LayerNode => ({
  id: `group:${groupId}`,
  type: "group",
  elementIds: children.flatMap((child) => child.elementIds),
  primaryElementId: children[0]?.primaryElementId ?? groupId,
  children,
  canExpand: true,
  isExpanded: true,
  groupId,
  frameId,
  label,
})

const makeFrameNode = (
  frameId: string,
  label: string,
  children: readonly LayerNode[],
): LayerNode => ({
  id: `frame:${frameId}`,
  type: "frame",
  elementIds: [frameId, ...children.flatMap((child) => child.elementIds)],
  primaryElementId: frameId,
  children,
  canExpand: true,
  isExpanded: true,
  groupId: null,
  frameId,
  label,
})

const makeUiActions = () => {
  const ok = Promise.resolve({
    status: "applied" as const,
    attempts: 1 as const,
  })
  const actions: LayerManagerUiActions = {
    beginInteraction: vi.fn(),
    endInteraction: vi.fn(),
    toggleExpanded: vi.fn(),
    toggleVisibilityNode: vi.fn(() => ok),
    toggleLockNode: vi.fn(() => ok),
    renameNode: vi.fn(() => ok),
    deleteNode: vi.fn(() => ok),
    createGroupFromNodeIds: vi.fn(() => ok),
    reorderFromNodeIds: vi.fn(() => ok),
    reorderRelativeToNodeIds: vi.fn(() => ok),
    reparentFromNodeIds: vi.fn(() => ok),
    commands: {
      toggleVisibility: vi.fn(() => ok),
      toggleLock: vi.fn(() => ok),
      renameNode: vi.fn(() => ok),
      deleteNode: vi.fn(() => ok),
      createGroup: vi.fn(() => ok),
      reorder: vi.fn(() => ok),
      reparent: vi.fn(() => ok),
    },
  }
  return actions
}

describe("ExcalidrawSidepanelRenderer guarded in-place selection patch", () => {
  let doc: FakeDocument

  beforeEach(() => {
    doc = new FakeDocument()
    vi.stubGlobal("document", doc)
  })

  function mount(options?: {
    readonly tree?: readonly LayerNode[]
    readonly viewportHeight?: number
    readonly settings?: Record<string, { value: unknown }>
  }) {
    const panel = makeSidepanelTab(doc, null)
    if (options?.viewportHeight) {
      panel.contentEl.clientHeight = options.viewportHeight
    }
    const actions = makeUiActions()
    const mirrored: string[][] = []
    let hostSelectedIds: string[] = []
    const elementStateById = new Map<string, ElementVisualState>()
    const tree = options?.tree ?? Array.from({ length: 12 }, (_, i) => makeElementNode(`r${i}`))
    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: panel.tab,
      getScriptSettings: () => options?.settings ?? {},
      setScriptSettings: async () => {},
      selectElementsInView: (ids) => {
        hostSelectedIds = [...ids]
        mirrored.push([...ids])
      },
      getViewSelectedElements: () => hostSelectedIds.map((id) => ({ id })),
    })
    if (!renderer) {
      throw new Error("Expected sidepanel renderer to mount.")
    }
    let version = 1
    const render = (nextTree = tree, nextActions = actions, selected: readonly string[] = []) => {
      hostSelectedIds = [...selected]
      renderer.render({
        tree: nextTree,
        selectedIds: new Set(selected),
        sceneVersion: ++version,
        elementStateById,
        actions: nextActions,
      })
    }
    const renderSelectionUpdate = (selected: readonly string[]) => {
      hostSelectedIds = [...selected]
      renderer.renderSelectionUpdate?.({
        tree,
        selectedIds: new Set(selected),
        sceneVersion: ++version,
        elementStateById,
        actions,
      })
    }
    render()
    const root = () => getContentRoot(panel.contentEl)
    const treeRoot = () => {
      const found = findRowTreeRoot(root())
      if (!found) throw new Error("Expected row tree root.")
      return found
    }
    const key = async (
      k: string,
      opts?: { shiftKey?: boolean; ctrlKey?: boolean; code?: string },
    ) => {
      dispatchKeydown(root(), k, {
        ...(doc.activeElement ? { eventTarget: doc.activeElement } : {}),
        ...opts,
      })
      await flushAsync()
    }
    return {
      panel,
      actions,
      mirrored,
      elementStateById,
      renderer,
      render,
      renderSelectionUpdate,
      root,
      treeRoot,
      key,
    }
  }

  it("patches Space, Shift+Arrow, and consecutive clicks in place with live toolbar/click closures", async () => {
    const f = mount()
    f.treeRoot().focus()
    await f.key("Home")
    const mountedTree = f.treeRoot()

    await f.key(" ", { code: "Space" })
    expect(f.treeRoot()).toBe(mountedTree)
    expect(getSelectedRows(f.root())).toHaveLength(1)
    expect(findButtonByExactText(f.root(), "Group selected")?.disabled).toBe(true)
    expect(findButtonByTitle(f.root(), "Bring forward")?.disabled).toBe(false)

    await f.key("ArrowDown", { shiftKey: true })
    expect(f.treeRoot()).toBe(mountedTree)
    expect(getSelectedRows(f.root())).toHaveLength(2)
    expect(findButtonByExactText(f.root(), "Group selected")?.disabled).toBe(false)

    // Toolbar click after patched selection must use live selection, not stale closure.
    findButtonByExactText(f.root(), "Group selected")?.click()
    await flushAsync()
    expect(f.actions.createGroupFromNodeIds).toHaveBeenCalledWith({
      nodeIds: ["el:r0", "el:r1"],
    })

    // Consecutive Ctrl+Click on mounted rows must read live currentSelectedNodes.
    const rows = getInteractiveRows(f.root())
    dispatchClick(rows[4]!, { ctrlKey: true })
    await flushAsync()
    expect(f.treeRoot()).toBe(mountedTree)
    expect(getSelectedRows(f.root())).toHaveLength(3)

    findButtonByTitle(f.root(), "Bring forward")?.click()
    await flushAsync()
    expect(f.actions.reorderFromNodeIds).toHaveBeenCalledWith(
      ["el:r0", "el:r1", "el:r4"],
      "forward",
    )

    expect(f.mirrored).toEqual([["r0"], ["r0", "r1"], ["r0", "r1", "r4"]])
    f.renderer.dispose?.()
  })

  it("preserves filter self-match styling when toggling selection under an active filter", async () => {
    const f = mount()
    const input = findRowFilterInput(f.root())
    if (!input) throw new Error("Expected filter input.")
    input.value = "r1"
    input.dispatchEvent(new FakeDomEvent("input"))
    await flushAsync()

    f.treeRoot().focus()
    await f.key("Home")
    const mountedTree = f.treeRoot()
    const firstRow = getInteractiveRows(f.root())[0]!
    const filterMatchBg = firstRow.style["background"]
    expect(filterMatchBg).toContain("background-modifier-hover")

    await f.key(" ", { code: "Space" })
    expect(f.treeRoot()).toBe(mountedTree)
    expect(firstRow.style["background"]).toContain("interactive-accent-hover")
    expect((firstRow as unknown as { ariaSelected?: string }).ariaSelected).toBe("true")

    await f.key(" ", { code: "Space" })
    expect(f.treeRoot()).toBe(mountedTree)
    expect(firstRow.style["background"]).toBe(filterMatchBg)
    expect((firstRow as unknown as { ariaSelected?: string }).ariaSelected).toBe("false")
    f.renderer.dispose?.()
  })

  it("repopulates only QuickMove chrome on cross-frame selection while keeping rows mounted", async () => {
    const tree = [
      makeFrameNode("f1", "Frame 1", [
        makeGroupNode("g0", "g0", [makeElementNode("a0", "a0", "f1")], "f1"),
      ]),
      makeFrameNode("f2", "Frame 2", [
        makeGroupNode("g1", "g1", [makeElementNode("b0", "b0", "f2")], "f2"),
      ]),
    ]
    const f = mount({
      tree,
      settings: {
        lmx_persist_last_move_destination: { value: true },
        lmx_last_move_destination: {
          value: {
            kind: "preset",
            targetParentPath: ["g0"],
            targetFrameId: "f1",
            label: "Inside g0",
          },
        },
      },
    })
    const mountedTree = f.treeRoot()
    const rows = getInteractiveRows(f.root())
    // rows: [Frame 1, g0, a0, Frame 2, g1, b0]
    dispatchClick(rows[2]!)
    await flushAsync()
    expect(f.treeRoot()).toBe(mountedTree)
    expect(findButtonByExactText(f.root(), "Move out of group")?.disabled).toBe(false)
    expect(findButtonByExactText(f.root(), "Root")?.disabled).toBe(false)

    // Ctrl+Click into Frame 2 -> multi-frame incompatibility disables Move out of group and Root.
    dispatchClick(rows[5]!, { ctrlKey: true })
    await flushAsync()
    expect(f.treeRoot()).toBe(mountedTree)
    expect(findButtonByExactText(f.root(), "Move out of group")?.disabled).toBe(true)
    expect(findButtonByExactText(f.root(), "Root")?.disabled).toBe(true)

    // Ctrl+Click b0 again -> returns to Frame 1 compatibility.
    dispatchClick(rows[5]!, { ctrlKey: true })
    await flushAsync()
    expect(f.treeRoot()).toBe(mountedTree)
    expect(findButtonByExactText(f.root(), "Move out of group")?.disabled).toBe(false)
    expect(findButtonByExactText(f.root(), "Root")?.disabled).toBe(false)
    f.renderer.dispose?.()
  })

  it("reveals focused row using live scrollTop on Space after manual scroll and invalidates on resize", async () => {
    const f = mount({ viewportHeight: 120 })
    f.treeRoot().focus()
    await f.key("End")
    const mountedTree = f.treeRoot()
    expect(f.panel.contentEl.scrollTop).toBeGreaterThan(0)

    // External manual scroll back to top; Space must reveal focused bottom row again.
    f.panel.contentEl.scrollTop = 0
    await f.key(" ", { code: "Space" })
    expect(f.treeRoot()).toBe(mountedTree)
    expect(f.panel.contentEl.scrollTop).toBeGreaterThan(0)

    // Viewport resize + Shift+PageUp must re-measure comfort band cleanly.
    f.panel.contentEl.clientHeight = 160
    await f.key("PageUp", { shiftKey: true })
    expect(f.treeRoot()).toBe(mountedTree)
    expect(getSelectedRows(f.root()).length).toBeGreaterThan(1)
    f.renderer.dispose?.()
  })

  it("fails closed to full render on detached rows, geometry tampering, toolbar tampering, visual changes, or inline rename", async () => {
    const f = mount()
    f.treeRoot().focus()
    await f.key("Home")
    await f.key(" ", { code: "Space" })

    // 1. Detached row fails closed.
    let before = f.treeRoot()
    getInteractiveRows(f.root())[3]?.remove()
    await f.key("ArrowDown", { shiftKey: true })
    expect(f.treeRoot()).not.toBe(before)

    // 2. Tampered ariaSelected fails closed.
    before = f.treeRoot()
    const rowToTamper = getInteractiveRows(f.root())[2]
    if (!rowToTamper) throw new Error("Expected row 2.")
    ;(rowToTamper as unknown as { ariaSelected: string }).ariaSelected = "true"
    await f.key(" ", { code: "Space" })
    expect(f.treeRoot()).not.toBe(before)

    // 3. Detached toolbar button fails closed.
    before = f.treeRoot()
    findButtonByExactText(f.root(), "Group selected")?.remove()
    await f.key(" ", { code: "Space" })
    expect(f.treeRoot()).not.toBe(before)

    // 4. Visual state mutation bypasses selection-only patch and reconciles the changed row in place.
    before = f.treeRoot()
    const row5Before = getInteractiveRows(f.root())[5]
    const row4Before = getInteractiveRows(f.root())[4]
    f.elementStateById.set("r5", { opacity: 0, locked: true })
    await f.key(" ", { code: "Space" })
    expect(f.treeRoot()).toBe(before)
    const rowsAfterVisual = getInteractiveRows(f.root())
    expect(rowsAfterVisual[5]).not.toBe(row5Before)
    expect(rowsAfterVisual[4]).toBe(row4Before)
    expect((rowsAfterVisual[5] as unknown as { ariaLabel?: string }).ariaLabel).toContain("hidden")
    expect((rowsAfterVisual[5] as unknown as { ariaLabel?: string }).ariaLabel).toContain("locked")

    // 5. Inline rename active renders input and never patches over rename UI.
    await f.key("Enter")
    expect(findFirstInput(f.root())).toBeDefined()
    expect(findFocusedInteractiveRow(f.root())).toBeDefined()
    f.renderer.dispose?.()
  })

  it("sets real aria-activedescendant, restores transparent deselected border, resets unapplied QuickMove dropdown, reuses rows on post-selection plain arrows, and patches external selection without stealing focus", async () => {
    const groups = Array.from({ length: 6 }, (_, g) =>
      makeGroupNode(`g${g}`, `Group ${g}`, [makeElementNode(`g${g}a`), makeElementNode(`g${g}b`)]),
    )
    const f = mount({ tree: groups })
    const mountedTree = f.treeRoot()
    mountedTree.focus()
    await f.key("Home")

    // 1. Real aria-activedescendant attribute tracks focus and selection moves.
    const rows = getInteractiveRows(f.root())
    expect(mountedTree.getAttribute("aria-activedescendant")).toBe(rows[0]?.id)

    // 2. Compound sequence: click -> Shift+Down x2 -> release Shift -> plain Down x4 -> Shift+Up.
    dispatchClick(rows[1]!)
    await flushAsync()
    expect(f.treeRoot()).toBe(mountedTree)
    expect(mountedTree.getAttribute("aria-activedescendant")).toBe(rows[1]?.id)

    await f.key("ArrowDown", { shiftKey: true })
    await f.key("ArrowDown", { shiftKey: true })
    expect(f.treeRoot()).toBe(mountedTree)
    expect(getSelectedRows(f.root())).toHaveLength(3)

    // Plain arrows after settled selection override must reuse mounted rows (no full render).
    for (let step = 0; step < 4; step += 1) {
      await f.key("ArrowDown")
      expect(f.treeRoot()).toBe(mountedTree)
    }
    expect(mountedTree.getAttribute("aria-activedescendant")).toBe(rows[7]?.id)

    // Shift+Up preserves range anchor from the earlier click.
    await f.key("ArrowUp", { shiftKey: true })
    expect(f.treeRoot()).toBe(mountedTree)
    expect(mountedTree.getAttribute("aria-activedescendant")).toBe(rows[6]?.id)

    // 3. Deselected row restores transparent borderColor (not empty string).
    dispatchClick(rows[1]!)
    await flushAsync()
    expect(rows[2]?.style["borderColor"]).toBe("transparent")

    // 4. Unapplied QuickMove dropdown choice resets on same-frame reselection (fresh-render parity).
    const findSelect = (node: ReturnType<typeof f.root>): ReturnType<typeof f.root> | null => {
      if (node.tagName === "SELECT") return node
      for (const child of node.children) {
        const hit = findSelect(child)
        if (hit) return hit
      }
      return null
    }
    const select = findSelect(f.root())
    expect(select).not.toBeNull()
    select!.value = select!.children[1]?.value ?? ""
    select!.dispatchEvent(new FakeDomEvent("change"))
    const moveBtn = findButtonByExactText(f.root(), "Move")
    expect(moveBtn?.disabled).toBe(false)
    dispatchClick(rows[2]!)
    await flushAsync()
    expect(f.treeRoot()).toBe(mountedTree)
    expect(select!.value).toBe("")
    expect(moveBtn?.disabled).toBe(true)

    // 5. External selection update patches in place without stealing focus from canvas.
    const canvasDummy = doc.createElement("canvas")
    doc.activeElement = canvasDummy
    f.renderSelectionUpdate(["g2a"])
    expect(f.treeRoot()).toBe(mountedTree)
    expect(doc.activeElement).toBe(canvasDummy)
    expect(
      getSelectedRows(f.root()).map(
        (row) => (row as unknown as { readonly ariaLabel?: string }).ariaLabel,
      ),
    ).toEqual(["[element] g2a"])
    f.renderer.dispose?.()
  })
})
