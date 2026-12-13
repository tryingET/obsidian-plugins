import { describe, expect, it, vi } from "vitest"
import type { LayerNode } from "../src/model/tree.js"
import type { LayerManagerUiActions } from "../src/ui/renderer.js"
import { SidepanelDragDropController } from "../src/ui/sidepanel/dragdrop/dragDropController.js"

const leaf = (id: string): LayerNode => ({
  id,
  type: "element",
  elementIds: [id],
  primaryElementId: id,
  children: [],
  canExpand: false,
  isExpanded: false,
  groupId: null,
  frameId: null,
  label: id,
})
const frame = (children: LayerNode[]): LayerNode => ({
  ...leaf("frame"),
  type: "frame",
  children,
  canExpand: true,
})
const atRoot = { frameId: null, groupPath: [] }
const event = () =>
  ({ preventDefault: vi.fn(), dataTransfer: { setData: vi.fn() } }) as unknown as DragEvent
const ids = [
  "h",
  "b",
  "c",
  "d",
  "f",
  "g",
  "a",
  "e",
  "i",
  "j",
  "k",
  "l",
  "m",
  "n",
  "o",
  "p",
  "q",
  "f",
]
const start = (getLatestStructuralTree: () => readonly LayerNode[]) => {
  const controller = new SidepanelDragDropController({
    getLatestStructuralTree,
    getActiveStructuralMoveSelection: () => ({ nodeIds: ids, sourceGroupId: null }),
    notify: vi.fn(),
    requestRenderFromLatestModel: vi.fn(),
  })
  controller.startRowDrag({
    node: leaf("f"),
    nodeFrameId: null,
    branchGroupPath: [],
    rowScope: atRoot,
    siblingIndex: 5,
    dragEvent: event(),
  })
  const target = controller.resolveDropTargetForNode(leaf("anchor"), atRoot, 0)
  const hover = () => {
    controller.handleDragOver("anchor", target, event())
    return controller.dropHint
  }
  const reorder = vi.fn(async () => ({ status: "applied", attempts: 1 }))
  const commit = () =>
    controller.runDragDropMove(
      { reorderRelativeToNodeIds: reorder } as unknown as LayerManagerUiActions,
      "anchor",
      target,
    )
  return { hover, commit, reorder }
}

describe("live multi-row drag", () => {
  it("bounds searches by tree size, not the product of selection and tree sizes", () => {
    let reads = 0
    const tree = [
      ...Array.from({ length: 400 }, (_, i) => String(i)),
      ...new Set(ids),
      "anchor",
    ].map((id) => ({
      ...leaf(id),
      get id() {
        reads++
        return id
      },
    }))
    const { hover } = start(() => tree)
    expect(hover()).toMatchObject({ kind: "reorder", placement: "after" })
    // Allow a constant number of walks plus selection bookkeeping. No wall-clock threshold.
    expect(reads).toBeLessThan(4 * tree.length + 4 * ids.length)
  })

  it("keeps first DFS hits and the original drag order, even with repeated IDs", async () => {
    const tree = [leaf("anchor"), ...[...new Set(ids)].sort().map(leaf), frame([leaf("f")])]
    const { hover, commit, reorder } = start(() => tree)
    expect(hover()).toMatchObject({ kind: "reorder", placement: "before" })
    expect(await commit()).toMatchObject({ status: "applied" })
    expect(reorder).toHaveBeenCalledWith({
      nodeIds: ids,
      anchorNodeId: "anchor",
      placement: "before",
      notifyOnFailure: false,
    })
  })

  it("tracks same-array edits, primary frame changes, and loss of a non-primary between hover and commit", async () => {
    const rows = [...new Set(ids)].map(leaf)
    const tree = [leaf("anchor"), ...rows]
    const { hover, commit, reorder } = start(() => tree)
    expect(hover()?.kind).toBe("reorder")
    tree.splice(1, rows.length, frame([leaf("f")]), ...rows)
    expect(hover()).toBeNull()
    expect(await commit()).toEqual({ status: "incompatible" })
    tree.splice(1, 1)
    expect(hover()?.kind).toBe("reorder")
    tree.pop()
    expect(await commit()).toEqual({ status: "notReady" })
    expect(reorder).not.toHaveBeenCalled()
  })

  it("refreshes the target separately even after a complete source match", () => {
    const rows = ids.map(leaf)
    const read = vi
      .fn()
      .mockReturnValueOnce([...rows, leaf("anchor")])
      .mockReturnValueOnce(rows)
    expect(start(read).hover()).toBeNull()
    expect(read).toHaveBeenCalledTimes(2)
  })
})
