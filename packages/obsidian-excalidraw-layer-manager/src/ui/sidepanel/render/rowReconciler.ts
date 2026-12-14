import type { LayerNode } from "../../../model/tree.js"
import type { SidepanelFilterMatchKind, SidepanelRowVisualState } from "./rowModel.js"
import {
  paintRowFocus,
  paintRowSelection,
  patchRowFilterMatch,
  type SidepanelRowDropHintKind,
} from "./rowRenderer.js"

export interface RowContentStamp {
  readonly nodeType: LayerNode["type"]
  readonly label: string
  readonly depth: number
  readonly canExpand: boolean
  readonly isExpanded: boolean
  readonly childCount: number
  readonly elementCount: number
  readonly visibility: SidepanelRowVisualState["visibility"]
  readonly lock: SidepanelRowVisualState["lock"]
  readonly dropHintKind: SidepanelRowDropHintKind | null
  readonly dropHintLabel: string | null
  readonly inlineRenameActive: boolean
  readonly hasActions: boolean
  readonly coverSelected: boolean
  readonly containsSelectionCount: number
}

export interface ReconciledRowEntry<TMeta> {
  readonly node: LayerNode
  readonly rowDomId: string
  readonly depth: number
  readonly selected: boolean
  readonly focused: boolean
  readonly filterMatchKind: SidepanelFilterMatchKind
  readonly nodeVisualState: SidepanelRowVisualState
  readonly dropHintKind: SidepanelRowDropHintKind | null
  readonly dropHintLabel: string | null
  readonly inlineRenameActive: boolean
  readonly stamp: RowContentStamp
  readonly meta: TMeta
}

export interface ReconciledMountedRow<TMeta> {
  readonly row: HTMLDivElement
  readonly rowDomId: string
  node: LayerNode
  selected: boolean
  focused: boolean
  filterMatchKind: SidepanelFilterMatchKind
  readonly nodeVisualState: SidepanelRowVisualState
  readonly stamp: RowContentStamp
  meta: TMeta
  labelElement?: HTMLSpanElement | null
  metaHost?: HTMLDivElement | null
  firstActionButton?: HTMLButtonElement | null
  dirtyFromLivePreview?: boolean
}

export const buildRowContentStamp = (input: {
  readonly node: LayerNode
  readonly depth: number
  readonly nodeVisualState: SidepanelRowVisualState
  readonly dropHintKind: SidepanelRowDropHintKind | null
  readonly dropHintLabel: string | null
  readonly inlineRenameActive: boolean
  readonly hasActions: boolean
  readonly coverSelected?: boolean
  readonly containsSelectionCount?: number
}): RowContentStamp => ({
  nodeType: input.node.type,
  label: input.node.label,
  depth: input.depth,
  canExpand: input.node.canExpand,
  isExpanded: input.node.isExpanded,
  childCount: input.node.children.length,
  elementCount: input.node.elementIds.length,
  visibility: input.nodeVisualState.visibility,
  lock: input.nodeVisualState.lock,
  dropHintKind: input.dropHintKind,
  dropHintLabel: input.dropHintLabel,
  inlineRenameActive: input.inlineRenameActive,
  hasActions: input.hasActions,
  coverSelected: input.coverSelected === true,
  containsSelectionCount: input.containsSelectionCount ?? 0,
})

const areRowContentStampsEqual = (left: RowContentStamp, right: RowContentStamp): boolean => {
  return (
    left.nodeType === right.nodeType &&
    left.label === right.label &&
    left.depth === right.depth &&
    left.canExpand === right.canExpand &&
    left.isExpanded === right.isExpanded &&
    left.childCount === right.childCount &&
    left.elementCount === right.elementCount &&
    left.visibility === right.visibility &&
    left.lock === right.lock &&
    left.dropHintKind === right.dropHintKind &&
    left.dropHintLabel === right.dropHintLabel &&
    left.inlineRenameActive === right.inlineRenameActive &&
    left.hasActions === right.hasActions &&
    left.coverSelected === right.coverSelected &&
    left.containsSelectionCount === right.containsSelectionCount
  )
}

export interface ReconcileRowTreeDomInput<TMeta, TRecord extends ReconciledMountedRow<TMeta>> {
  readonly container: HTMLElement
  readonly ownerDocument: Document
  readonly nextEntries: readonly ReconciledRowEntry<TMeta>[]
  readonly mountedByNodeId: Map<string, TRecord>
  readonly indexOffset?: number
  readonly createRecord: (entry: ReconciledRowEntry<TMeta>) => TRecord
  readonly onReuseRecord: (record: TRecord, entry: ReconciledRowEntry<TMeta>) => void
  readonly onAfterInsertRecord?: (record: TRecord, entry: ReconciledRowEntry<TMeta>) => void
}

const insertRowAt = (container: HTMLElement, node: Node, referenceNode: Element | null): void => {
  if (typeof container.insertBefore === "function") {
    container.insertBefore(node, referenceNode)
    return
  }

  container.appendChild(node)
}

export const reconcileRowTreeDom = <TMeta, TRecord extends ReconciledMountedRow<TMeta>>(
  input: ReconcileRowTreeDomInput<TMeta, TRecord>,
): void => {
  const {
    container,
    ownerDocument,
    nextEntries,
    mountedByNodeId,
    indexOffset = 0,
    createRecord,
    onReuseRecord,
    onAfterInsertRecord,
  } = input

  const nextIds = new Set<string>()
  for (const entry of nextEntries) {
    nextIds.add(entry.node.id)
  }

  // Pass 1: prune disappeared rows before aligning surviving/new rows.
  for (const [nodeId, mounted] of Array.from(mountedByNodeId.entries())) {
    if (!nextIds.has(nodeId)) {
      mounted.row.remove()
      mountedByNodeId.delete(nodeId)
    }
  }

  const canBatchWithFragment =
    typeof ownerDocument.createDocumentFragment === "function" &&
    typeof container.insertBefore === "function"

  let index = 0
  while (index < nextEntries.length) {
    const entry = nextEntries[index] as ReconciledRowEntry<TMeta>
    const existing = mountedByNodeId.get(entry.node.id)

    if (
      existing &&
      existing.row.parentElement === container &&
      !existing.dirtyFromLivePreview &&
      !entry.inlineRenameActive &&
      (existing.filterMatchKind === entry.filterMatchKind || entry.dropHintKind === null) &&
      areRowContentStampsEqual(existing.stamp, entry.stamp)
    ) {
      if (existing.filterMatchKind !== entry.filterMatchKind) {
        existing.filterMatchKind = entry.filterMatchKind
        existing.selected = entry.selected
        existing.metaHost = patchRowFilterMatch({
          ownerDocument,
          row: existing.row,
          node: entry.node,
          nodeVisualState: entry.nodeVisualState,
          selected: entry.selected,
          filterMatchKind: entry.filterMatchKind,
          labelElement: existing.labelElement ?? null,
          metaHost: existing.metaHost ?? null,
          firstActionButton: existing.firstActionButton ?? null,
        })
      } else if (existing.selected !== entry.selected) {
        existing.selected = entry.selected
        paintRowSelection(existing.row, entry.selected, entry.filterMatchKind)
      }
      if (
        existing.focused !== entry.focused ||
        Boolean(existing.row.style.outline) !== entry.focused
      ) {
        existing.focused = entry.focused
        paintRowFocus(existing.row, entry.focused)
      }
      existing.node = entry.node
      existing.meta = entry.meta
      onReuseRecord(existing, entry)

      const currentChildAtIndex = container.children[index + indexOffset] ?? null
      if (currentChildAtIndex !== existing.row) {
        insertRowAt(container, existing.row, currentChildAtIndex)
      }
      index += 1
      continue
    }

    if (existing) {
      const replacement = createRecord(entry)
      mountedByNodeId.set(entry.node.id, replacement)
      if (existing.row.parentElement === container) {
        if (typeof container.replaceChild === "function") {
          container.replaceChild(replacement.row, existing.row)
        } else {
          insertRowAt(container, replacement.row, existing.row)
          existing.row.remove()
        }
        const currentChildAtIndex = container.children[index + indexOffset] ?? null
        if (currentChildAtIndex !== replacement.row) {
          insertRowAt(container, replacement.row, currentChildAtIndex)
        }
      } else {
        insertRowAt(container, replacement.row, container.children[index + indexOffset] ?? null)
      }
      onAfterInsertRecord?.(replacement, entry)
      index += 1
      continue
    }

    // Batch contiguous runs of brand-new rows into a single DocumentFragment insertion.
    if (canBatchWithFragment) {
      const batchAnchor = container.children[index + indexOffset] ?? null
      const fragment = ownerDocument.createDocumentFragment()
      const createdBatch: Array<{
        readonly record: TRecord
        readonly entry: ReconciledRowEntry<TMeta>
      }> = []

      while (index < nextEntries.length) {
        const candidate = nextEntries[index] as ReconciledRowEntry<TMeta>
        if (mountedByNodeId.has(candidate.node.id)) {
          break
        }

        const record = createRecord(candidate)
        mountedByNodeId.set(candidate.node.id, record)
        fragment.appendChild(record.row)
        createdBatch.push({ record, entry: candidate })
        index += 1
      }

      container.insertBefore(fragment, batchAnchor)
      for (const item of createdBatch) {
        onAfterInsertRecord?.(item.record, item.entry)
      }
      continue
    }

    const record = createRecord(entry)
    mountedByNodeId.set(entry.node.id, record)
    insertRowAt(container, record.row, container.children[index + indexOffset] ?? null)
    onAfterInsertRecord?.(record, entry)
    index += 1
  }
}
