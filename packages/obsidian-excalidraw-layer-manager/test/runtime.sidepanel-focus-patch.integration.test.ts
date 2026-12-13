import { afterEach, describe, expect, it, vi } from "vitest"
import type { LayerNode } from "../src/model/tree.js"
import type { ExecuteIntentOutcome } from "../src/runtime/intentExecution.js"
import { createExcalidrawSidepanelRenderer } from "../src/ui/excalidrawSidepanelRenderer.js"
import type { LayerManagerUiActions } from "../src/ui/renderer.js"
import {
  dispatchKeydown,
  FakeDocument,
  findFocusedInteractiveRow,
  findRowTreeRoot,
  flushAsync,
  getContentRoot,
  getInteractiveRows,
  getSelectedRows,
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
const makeAppliedOutcome = (): ExecuteIntentOutcome => ({
  status: "applied",
  attempts: 1,
})

const makeUiActions = (
  overrides: Partial<LayerManagerUiActions> = {},
): {
  readonly actions: LayerManagerUiActions
  readonly commandSpies: LayerManagerUiActions["commands"]
} => {
  const commandSpies = {
    toggleVisibility: vi.fn(async () => makeAppliedOutcome()),
    toggleLock: vi.fn(async () => makeAppliedOutcome()),
    renameNode: vi.fn(async () => makeAppliedOutcome()),
    deleteNode: vi.fn(async () => makeAppliedOutcome()),
    createGroup: vi.fn(async () => makeAppliedOutcome()),
    reorder: vi.fn(async () => makeAppliedOutcome()),
    reparent: vi.fn(async () => makeAppliedOutcome()),
  } satisfies LayerManagerUiActions["commands"]

  const actions: LayerManagerUiActions = {
    beginInteraction: vi.fn(),
    endInteraction: vi.fn(),
    toggleExpanded: vi.fn(),
    toggleVisibilityNode: vi.fn(async () => makeAppliedOutcome()),
    toggleLockNode: vi.fn(async () => makeAppliedOutcome()),
    renameNode: vi.fn(async () => makeAppliedOutcome()),
    deleteNode: vi.fn(async () => makeAppliedOutcome()),
    createGroupFromNodeIds: vi.fn(async () => makeAppliedOutcome()),
    reorderFromNodeIds: vi.fn(async () => makeAppliedOutcome()),
    reorderRelativeToNodeIds: vi.fn(async () => makeAppliedOutcome()),
    reparentFromNodeIds: vi.fn(async () => makeAppliedOutcome()),
    commands: commandSpies,
    ...overrides,
  }

  return {
    actions,
    commandSpies,
  }
}

function mount(initial: string[] = []) {
  const doc = new FakeDocument()
  vi.stubGlobal("document", doc)
  const panel = makeSidepanelTab(doc, null)
  const { actions } = makeUiActions()
  let selected = initial
  const renderer = createExcalidrawSidepanelRenderer({
    sidepanelTab: panel.tab,
    getScriptSettings: () => ({}),
    getViewSelectedElements: () => selected.map((id) => ({ id })),
    setView: () => ({ id: "fake-view" }),
  })
  if (!renderer) throw new Error("Missing host")
  const elementStateById = new Map<string, { opacity: number; locked: boolean }>()
  const render = (nextActions: LayerManagerUiActions, labelPrefix = "") =>
    renderer.render({
      tree: ["A", "B", "C"].map((id) => makeElementNode(id, labelPrefix + id)),
      selectedIds: new Set(initial),
      sceneVersion: 1,
      elementStateById,
      actions: nextActions,
    })
  render(actions)
  const root = getContentRoot(panel.contentEl)
  const tree = () => findRowTreeRoot(root)
  tree()?.focus()
  const key = async (value: string, shiftKey = false) => {
    dispatchKeydown(root, value, { shiftKey })
    await flushAsync()
  }
  return {
    doc,
    root,
    tree,
    key,
    actions,
    render,
    elementStateById,
    change: (ids: string[]) => {
      selected = ids
    },
    dispose: () => renderer.dispose?.(),
  }
}

describe("focus-only row updates", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })
  it("keeps row identity, one active descendant and current command target across plain moves", async () => {
    const f = mount()
    await f.key("Home")
    const tree = f.tree()
    const rows = getInteractiveRows(f.root)
    for (const [key, index] of [
      ["ArrowDown", 1],
      ["End", 2],
      ["PageUp", 0],
      ["ArrowDown", 1],
      ["Home", 0],
    ] as const) {
      await f.key(key)
      expect(f.tree()).toBe(tree)
      expect(f.doc.activeElement).toBe(tree)
      expect(findFocusedInteractiveRow(f.root), key).toBe(rows[index])
      expect(rows.filter((row) => row.style["outline"])).toHaveLength(1)
      expect(tree?.getAttribute("aria-activedescendant")).toBe(rows[index]?.id)
    }
    await f.key("f")
    expect(f.actions.reorderFromNodeIds).toHaveBeenCalledWith(["el:A"], "forward")
    f.dispose()
  })
  it("reconciles a live selection change even when the previous non-empty snapshot was trusted", async () => {
    const f = mount(["A"])
    await f.key("Home")
    const before = f.tree()
    f.change(["C"])
    await f.key("ArrowDown")
    expect(f.tree()).toBe(before)
    const rows = getInteractiveRows(f.root)
    expect(findFocusedInteractiveRow(f.root)).toBe(rows[1])
    expect(getSelectedRows(f.root)).toEqual([rows[2]])
    expect((rows[0] as unknown as { ariaSelected?: string }).ariaSelected).toBe("false")
    expect((rows[2] as unknown as { ariaSelected?: string }).ariaSelected).toBe("true")
    await f.key("f")
    expect(f.actions.commands.reorder).toHaveBeenCalledWith({
      orderedElementIds: ["C"],
      mode: "forward",
    })
    f.dispose()
  })
  it("does not skip a change in a row outside the two focus positions", async () => {
    const f = mount()
    await f.key("Home")
    const before = f.tree()
    const rowsBefore = getInteractiveRows(f.root)
    f.elementStateById.set("C", { opacity: 0, locked: true })
    await f.key("ArrowDown")
    expect(f.tree()).toBe(before)
    const rowsAfter = getInteractiveRows(f.root)
    expect(rowsAfter[0]).toBe(rowsBefore[0])
    expect(rowsAfter[1]).toBe(rowsBefore[1])
    expect(rowsAfter[2]).not.toBe(rowsBefore[2])
    expect((rowsAfter[2] as unknown as { ariaLabel?: string }).ariaLabel).toContain("hidden")
    expect((rowsAfter[2] as unknown as { ariaLabel?: string }).ariaLabel).toContain("locked")
    const next = f.tree()
    await f.key("ArrowUp")
    expect(f.tree()).toBe(next)
    f.dispose()
  })
  it("replaces labels and actions on a same-ID host render before resuming focus moves", async () => {
    const f = mount()
    await f.key("Home")
    const before = f.tree()
    const replacement = makeUiActions().actions
    f.render(replacement, "new-")
    const next = f.tree()
    expect(next).not.toBe(before)
    await f.key("ArrowDown")
    expect(f.tree()).toBe(next)
    expect(findFocusedInteractiveRow(f.root)).toHaveProperty("ariaLabel", "[element] new-B")
    await f.key("f")
    expect(f.actions.reorderFromNodeIds).not.toHaveBeenCalled()
    expect(replacement.reorderFromNodeIds).toHaveBeenCalledWith(["el:B"], "forward")
    f.dispose()
  })
  it("rebuilds a damaged tree, patches healthy Shift range in place, and rebuilds if damaged again", async () => {
    const f = mount()
    await f.key("Home")
    const before = f.tree()
    getInteractiveRows(f.root)[1]?.remove()
    await f.key("ArrowDown")
    const repaired = f.tree()
    expect(repaired).not.toBe(before)
    expect(getInteractiveRows(f.root)).toHaveLength(3)
    await f.key("ArrowDown", true)
    expect(f.tree()).toBe(repaired)
    expect(getSelectedRows(f.root)).toHaveLength(2)
    getInteractiveRows(f.root)[2]?.remove()
    await f.key("ArrowUp", true)
    expect(f.tree()).not.toBe(repaired)
    expect(getInteractiveRows(f.root)).toHaveLength(3)
    expect(getSelectedRows(f.root)).toHaveLength(1)
    f.dispose()
  })
})
