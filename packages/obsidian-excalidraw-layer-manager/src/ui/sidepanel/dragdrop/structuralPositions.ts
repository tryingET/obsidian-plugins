import type { LayerNode } from "../../../model/tree.js"

export interface DragDropBranchContext {
  readonly frameId: string | null
  readonly groupPath: readonly string[]
}

interface StructuralNodePosition {
  readonly node: LayerNode
  readonly branchContext: DragDropBranchContext
  readonly siblingIndex: number
  readonly nodeFrameId: string | null
}

type FrameResolver = (node: LayerNode, branchContext: DragDropBranchContext) => string | null

const visitUntil = (
  nodes: readonly LayerNode[],
  branchContext: DragDropBranchContext,
  resolveNodeFrameId: FrameResolver,
  visit: (node: LayerNode, context: DragDropBranchContext, index: number) => boolean,
): boolean => {
  for (let siblingIndex = 0; siblingIndex < nodes.length; siblingIndex++) {
    const node = nodes[siblingIndex]
    if (!node) continue
    if (visit(node, branchContext, siblingIndex)) return true
    if (node.children.length === 0) continue

    const childBranchContext: DragDropBranchContext = {
      frameId: resolveNodeFrameId(node, branchContext),
      groupPath:
        node.type === "group" && node.groupId
          ? [...branchContext.groupPath, node.groupId]
          : branchContext.groupPath,
    }

    if (visitUntil(node.children, childBranchContext, resolveNodeFrameId, visit)) return true
  }
  return false
}

export const resolveStructuralNodePosition = (
  nodes: readonly LayerNode[],
  targetNodeId: string,
  resolveNodeFrameId: FrameResolver,
): StructuralNodePosition | null => {
  let result: StructuralNodePosition | null = null
  visitUntil(
    nodes,
    { frameId: null, groupPath: [] },
    resolveNodeFrameId,
    (node, branchContext, siblingIndex) => {
      if (node.id !== targetNodeId) return false
      result = {
        node,
        branchContext,
        siblingIndex,
        nodeFrameId: resolveNodeFrameId(node, branchContext),
      }
      return true
    },
  )
  return result
}

export const resolveDraggedPositions = (
  nodes: readonly LayerNode[],
  ids: readonly string[],
  resolveNodeFrameId: FrameResolver,
): StructuralNodePosition[] | null => {
  const positions: StructuralNodePosition[] = []
  // Avoid hashing the tree for a single row or a handful of IDs.
  if (ids.length <= 4) {
    for (const id of ids) {
      const position = resolveStructuralNodePosition(nodes, id, resolveNodeFrameId)
      if (!position) return null
      positions.push(position)
    }
    return positions
  }

  // Keep only requested IDs, and only for this host read. null means wanted but not yet seen.
  const byId = new Map<string, StructuralNodePosition | null>()
  for (const id of ids) byId.set(id, null)
  let remaining = byId.size
  visitUntil(
    nodes,
    { frameId: null, groupPath: [] },
    resolveNodeFrameId,
    (node, branchContext, siblingIndex) => {
      if (byId.get(node.id) !== null) return false
      byId.set(node.id, {
        node,
        branchContext,
        siblingIndex,
        nodeFrameId: resolveNodeFrameId(node, branchContext),
      })
      return --remaining === 0
    },
  )
  // Return first DFS hits in source order, preserving repeated IDs and rejecting partial matches.
  for (const id of ids) {
    const position = byId.get(id)
    if (!position) return null
    positions.push(position)
  }
  return positions
}
