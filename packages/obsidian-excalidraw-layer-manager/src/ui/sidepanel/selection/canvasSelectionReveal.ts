import type { LayerNode } from "../../../model/tree.js"

const DEFAULT_MAX_AUTO_EXPAND_ANCESTORS = 3
const DEFAULT_MAX_AUTO_EXPAND_ADDED_ROWS = 200

export interface StructuralTreeIndex {
  readonly nodeById: ReadonlyMap<string, LayerNode>
  readonly parentById: ReadonlyMap<string, string | null>
  readonly depthById: ReadonlyMap<string, number>
}

export const buildStructuralTreeIndex = (tree: readonly LayerNode[]): StructuralTreeIndex => {
  const nodeById = new Map<string, LayerNode>()
  const parentById = new Map<string, string | null>()
  const depthById = new Map<string, number>()

  const visit = (nodes: readonly LayerNode[], parentId: string | null, depth: number): void => {
    for (const node of nodes) {
      nodeById.set(node.id, node)
      parentById.set(node.id, parentId)
      depthById.set(node.id, depth)
      if (node.children.length > 0) {
        visit(node.children, node.id, depth + 1)
      }
    }
  }

  visit(tree, null, 0)
  return { nodeById, parentById, depthById }
}

export const formatNodeBreadcrumb = (
  nodeId: string | null,
  index: StructuralTreeIndex,
): { readonly shortText: string; readonly fullText: string } | null => {
  if (!nodeId) {
    return null
  }
  const labels: string[] = []
  let cursor: string | null = nodeId
  const seen = new Set<string>()
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor)
    const node = index.nodeById.get(cursor)
    if (!node) break
    labels.push(node.label)
    cursor = index.parentById.get(cursor) ?? null
  }
  if (labels.length === 0) {
    return null
  }
  labels.reverse()
  const fullText = labels.join(" › ")
  if (labels.length <= 3) {
    return { shortText: fullText, fullText }
  }
  const shortText = `${labels[0]} › … › ${labels[labels.length - 1]}`
  return { shortText, fullText }
}

export interface SelectionCoverAndContainment {
  /** Collapsed group/frame rows whose entire element set is selected (and not drilled into). */
  readonly coveredCollapsedNodeIds: ReadonlySet<string>
  /** Collapsed container rows containing a strict subset of selected elements -> selected element count inside. */
  readonly containsSelectionCountByNodeId: ReadonlyMap<string, number>
}

const isNodeFullySelected = (node: LayerNode, selectedIdSet: ReadonlySet<string>): boolean => {
  if (node.elementIds.length === 0) {
    return false
  }
  for (const id of node.elementIds) {
    if (!selectedIdSet.has(id)) {
      return false
    }
  }
  return true
}

const countSelectedElementsInNode = (
  node: LayerNode,
  selectedIdSet: ReadonlySet<string>,
): number => {
  let count = 0
  for (const id of node.elementIds) {
    if (selectedIdSet.has(id)) {
      count += 1
    }
  }
  return count
}

const isDrilledIntoGroup = (node: LayerNode, editingGroupId: string | null): boolean => {
  return Boolean(editingGroupId && node.type === "group" && node.groupId === editingGroupId)
}

/**
 * Computes cover-rule selection marks and collapsed-container containment badges.
 * - If all elements of a collapsed group/frame are selected (and not drilled into),
 *   the container itself is covered (no expansion needed).
 * - If a strict subset of a collapsed container is selected, it gets a containment count badge.
 */
export const computeSelectionCoverAndContainment = (input: {
  readonly tree: readonly LayerNode[]
  readonly selectedElementIds: readonly string[]
  readonly editingGroupId: string | null
}): SelectionCoverAndContainment => {
  const coveredCollapsedNodeIds = new Set<string>()
  const containsSelectionCountByNodeId = new Map<string, number>()
  if (input.selectedElementIds.length === 0) {
    return { coveredCollapsedNodeIds, containsSelectionCountByNodeId }
  }
  const selectedIdSet = new Set(input.selectedElementIds)

  const visit = (nodes: readonly LayerNode[]): void => {
    for (const node of nodes) {
      if (node.children.length === 0) {
        continue
      }
      const selectedCount = countSelectedElementsInNode(node, selectedIdSet)
      if (selectedCount === 0) {
        continue
      }
      if (!node.isExpanded) {
        if (
          selectedCount === node.elementIds.length &&
          !isDrilledIntoGroup(node, input.editingGroupId)
        ) {
          coveredCollapsedNodeIds.add(node.id)
        } else {
          containsSelectionCountByNodeId.set(node.id, selectedCount)
        }
        continue
      }
      visit(node.children)
    }
  }

  visit(input.tree)
  return { coveredCollapsedNodeIds, containsSelectionCountByNodeId }
}

export type CanvasSelectionRevealPlan =
  | { readonly kind: "none" }
  | {
      readonly kind: "hiddenByFilter"
      readonly selectedCount: number
    }
  | {
      readonly kind: "guardrailBlocked"
      readonly fallbackNodeId: string | null
      readonly selectedCount: number
      readonly hiddenCount: number
    }
  | {
      readonly kind: "reveal"
      readonly targetNodeId: string
      readonly ancestorIdsToExpand: readonly string[]
    }

const collectCanonicalRevealTargets = (
  nodes: readonly LayerNode[],
  selectedIdSet: ReadonlySet<string>,
  editingGroupId: string | null,
  out: LayerNode[],
): void => {
  for (const node of nodes) {
    const selectedCount = countSelectedElementsInNode(node, selectedIdSet)
    if (selectedCount === 0) {
      continue
    }
    // Cover rule: if every element inside this group/frame is selected and the user is NOT
    // drilled into this group, the container row itself is the reveal target (never blow open).
    if (
      node.children.length > 0 &&
      isNodeFullySelected(node, selectedIdSet) &&
      !isDrilledIntoGroup(node, editingGroupId)
    ) {
      out.push(node)
      continue
    }
    if (node.children.length === 0) {
      out.push(node)
      continue
    }
    const beforeCount = out.length
    collectCanonicalRevealTargets(node.children, selectedIdSet, editingGroupId, out)
    if (out.length === beforeCount) {
      // Selected element lives directly on container (e.g. frame itself)
      out.push(node)
    }
  }
}

const isFreedrawBucketNode = (node: LayerNode): boolean => {
  return node.type === "group" && node.id.startsWith("freedraw:")
}

export const planCanvasSelectionReveal = (input: {
  readonly tree: readonly LayerNode[]
  readonly structuralIndex: StructuralTreeIndex
  readonly visibleNodeIds: ReadonlySet<string>
  readonly selectedElementIds: readonly string[]
  readonly editingGroupId: string | null
  readonly filterActive: boolean
  readonly maxExpandAncestors?: number
  readonly maxAddedRows?: number
}): CanvasSelectionRevealPlan => {
  const selectedCount = input.selectedElementIds.length
  if (selectedCount === 0) {
    return { kind: "none" }
  }

  const selectedIdSet = new Set(input.selectedElementIds)
  const targets: LayerNode[] = []
  collectCanonicalRevealTargets(input.tree, selectedIdSet, input.editingGroupId, targets)
  if (targets.length === 0) {
    return { kind: "none" }
  }

  const primaryTarget = targets[0]
  if (!primaryTarget) {
    return { kind: "none" }
  }

  // If filter is active and none of the canonical targets are currently visible, never clear filter silently.
  if (input.filterActive) {
    const visibleTarget = targets.find((target) => input.visibleNodeIds.has(target.id))
    if (!visibleTarget) {
      return {
        kind: "hiddenByFilter",
        selectedCount,
      }
    }
    return {
      kind: "reveal",
      targetNodeId: visibleTarget.id,
      ancestorIdsToExpand: [],
    }
  }

  // Already visible? No expansion needed — just scroll to primary target!
  if (input.visibleNodeIds.has(primaryTarget.id)) {
    return {
      kind: "reveal",
      targetNodeId: primaryTarget.id,
      ancestorIdsToExpand: [],
    }
  }

  // Walk up from primaryTarget to find collapsed ancestors that would need expanding.
  const collapsedAncestors: LayerNode[] = []
  let nearestVisibleAncestorId: string | null = null
  let cursor = input.structuralIndex.parentById.get(primaryTarget.id) ?? null
  const seen = new Set<string>()
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor)
    const ancestor = input.structuralIndex.nodeById.get(cursor)
    if (!ancestor) break
    if (!ancestor.isExpanded && ancestor.canExpand) {
      collapsedAncestors.push(ancestor)
    }
    if (nearestVisibleAncestorId === null && input.visibleNodeIds.has(ancestor.id)) {
      nearestVisibleAncestorId = ancestor.id
    }
    cursor = input.structuralIndex.parentById.get(cursor) ?? null
  }
  collapsedAncestors.reverse()

  const maxAncestors = input.maxExpandAncestors ?? DEFAULT_MAX_AUTO_EXPAND_ANCESTORS
  const maxAddedRows = input.maxAddedRows ?? DEFAULT_MAX_AUTO_EXPAND_ADDED_ROWS
  const isScatteredMultiTarget = targets.length > 1

  let addedRowsEstimate = 0
  let hitsHugeOrFreedrawBucket = false
  for (const ancestor of collapsedAncestors) {
    addedRowsEstimate += ancestor.children.length
    if (isFreedrawBucketNode(ancestor) && ancestor.children.length > 16) {
      hitsHugeOrFreedrawBucket = true
    }
  }

  if (
    hitsHugeOrFreedrawBucket ||
    addedRowsEstimate > maxAddedRows ||
    (isScatteredMultiTarget && collapsedAncestors.length > maxAncestors)
  ) {
    return {
      kind: "guardrailBlocked",
      fallbackNodeId: nearestVisibleAncestorId,
      selectedCount,
      hiddenCount: targets.filter((t) => !input.visibleNodeIds.has(t.id)).length,
    }
  }

  return {
    kind: "reveal",
    targetNodeId: primaryTarget.id,
    ancestorIdsToExpand: collapsedAncestors.map((ancestor) => ancestor.id),
  }
}
