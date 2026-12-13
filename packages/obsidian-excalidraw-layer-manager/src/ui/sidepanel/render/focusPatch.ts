import type { LayerNode } from "../../../model/tree.js"
import type { RenderViewModel } from "../../renderer.js"
import type { KeyboardShortcutContext } from "../keyboard/keyboardShortcutController.js"
import type { SidepanelSelectionResolution } from "../selection/selectionResolution.js"
import { matchesRowGeometryStamp, type RowGeometryStamp } from "./revealLayout.js"
import { resolveSidepanelRowVisualState, type SidepanelRowVisualState } from "./rowModel.js"
import { getTreeActiveDescendant, paintRowFocus, setTreeActiveDescendant } from "./rowRenderer.js"

export interface FocusMove {
  readonly context: KeyboardShortcutContext
  readonly from: string
  readonly to: string
}

interface MountedRow {
  readonly row: HTMLDivElement
  readonly rowDomId: string
  readonly geometryStamp: RowGeometryStamp
  readonly node: LayerNode
  readonly selected: boolean
  readonly nodeVisualState: SidepanelRowVisualState
}

interface FocusRenderState {
  readonly visibleNodes: readonly LayerNode[]
  readonly parentById: ReadonlyMap<string, string | null>
  readonly selectedNodeIds: ReadonlySet<string>
  readonly selectionResolution: SidepanelSelectionResolution
}

function sameItems<T>(
  a: readonly T[] | null | undefined,
  b: readonly T[] | null | undefined,
): boolean {
  return a === b || (!!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]))
}

// Only the renderer's own immutable snapshot can take this path. A new host render,
// even with identical IDs, must replace all closures and presentation normally.
export function patchFocus(
  move: FocusMove,
  model: RenderViewModel,
  state: FocusRenderState,
  root: HTMLElement,
  tree: HTMLElement | null,
  mounted: ReadonlyMap<string, MountedRow>,
): boolean {
  const { context, from, to } = move
  const { selection, explicitSelectedNodes } = state.selectionResolution
  const previousView = mounted.get(from)
  const nextView = mounted.get(to)
  if (
    !tree ||
    !previousView ||
    !nextView ||
    tree.parentElement !== root ||
    root.ownerDocument.activeElement !== tree ||
    getTreeActiveDescendant(tree) !== previousView.rowDomId ||
    context.actions !== model.actions ||
    !sameItems(context.selection.elementIds, selection.elementIds) ||
    !sameItems(context.selection.nodes, selection.nodes) ||
    !sameItems(context.explicitSelectedNodes, explicitSelectedNodes) ||
    !sameItems(context.visibleNodes, state.visibleNodes) ||
    mounted.size !== state.visibleNodes.length ||
    tree.children.length !== mounted.size
  )
    return false

  const previous = previousView.row
  const next = nextView.row
  if (!previous.style.outline || next.style.outline) return false
  const elementStateById = model.elementStateById
  for (const [index, node] of state.visibleNodes.entries()) {
    const view = mounted.get(node.id)
    if (
      !view ||
      view.node !== node ||
      view.row !== tree.children[index] ||
      view.row.id !== view.rowDomId ||
      view.selected !== state.selectedNodeIds.has(node.id) ||
      view.row.ariaSelected !== (view.selected ? "true" : "false") ||
      context.parentById.get(node.id) !== state.parentById.get(node.id) ||
      !matchesRowGeometryStamp(view.row, view.geometryStamp)
    )
      return false
    if (!elementStateById) {
      if (view.nodeVisualState.visibility !== "visible" || view.nodeVisualState.lock !== "unlocked")
        return false
    } else {
      const visual = resolveSidepanelRowVisualState(node, elementStateById)
      if (
        visual.visibility !== view.nodeVisualState.visibility ||
        visual.lock !== view.nodeVisualState.lock
      )
        return false
    }
  }

  paintRowFocus(previous, false)
  paintRowFocus(next, true)
  setTreeActiveDescendant(tree, next.id)
  return true
}
