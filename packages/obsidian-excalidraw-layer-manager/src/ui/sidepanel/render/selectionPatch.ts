import type { LayerNode } from "../../../model/tree.js"
import type { LayerManagerUiActions, RenderViewModel } from "../../renderer.js"
import {
  isDestinationFrameCompatible,
  type SidepanelQuickMoveDestinationProjection,
} from "../quickmove/destinationProjection.js"
import type { LastQuickMoveDestination } from "../quickmove/quickMovePersistenceService.js"
import type { ResolvedSelection } from "../selection/selectionResolution.js"
import { resolveStructuralSelectionIssue } from "../selection/structuralMoveSelection.js"
import type { SidepanelMountedQuickMoveControls } from "./quickMoveRenderer.js"
import {
  resolveSidepanelRowVisualState,
  type SidepanelFilterMatchKind,
  type SidepanelRowVisualState,
} from "./rowModel.js"
import {
  getTreeActiveDescendant,
  paintRowFocus,
  paintRowSelection,
  setTreeActiveDescendant,
} from "./rowRenderer.js"
import type { SidepanelMountedToolbarControls } from "./toolbarRenderer.js"

export interface SelectionPatchRequest {
  readonly previousFocusedNodeId: string | null
  readonly nextFocusedNodeId: string | null
  readonly requireTreeFocus?: boolean
}

interface SelectionPatchMountedRow {
  readonly row: HTMLDivElement
  readonly rowDomId: string
  readonly node: LayerNode
  selected: boolean
  focused?: boolean
  readonly filterMatchKind: SidepanelFilterMatchKind
  readonly nodeVisualState: SidepanelRowVisualState
}

interface SelectionPatchRenderState {
  readonly destinationProjection: SidepanelQuickMoveDestinationProjection
  readonly resolvedSelection: ResolvedSelection
  readonly rowFilter: {
    readonly active: boolean
    readonly matchKindByNodeId: ReadonlyMap<string, SidepanelFilterMatchKind>
  }
  readonly selectedNodeIds: ReadonlySet<string>
  readonly visibleNodes: readonly LayerNode[]
}

type QuickMovePatchMode = "unchanged" | "disabledInPlace" | "repopulate"

interface SelectionPatchResult {
  readonly patched: boolean
  readonly quickMovePatchMode: QuickMovePatchMode
}

function sameDestinationList(
  left: readonly LastQuickMoveDestination[],
  right: readonly LastQuickMoveDestination[],
): boolean {
  if (left === right) return true
  if (left.length !== right.length) return false
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false
  }
  return true
}

function isToolbarAttached(
  toolbar: SidepanelMountedToolbarControls | null,
  root: HTMLElement,
  hasActions: boolean,
): toolbar is SidepanelMountedToolbarControls {
  if (!toolbar || toolbar.container.parentElement !== root || toolbar.hasActions !== hasActions) {
    return false
  }
  if (!hasActions) return true
  if (
    !toolbar.groupButton ||
    toolbar.groupButton.parentElement !== toolbar.container ||
    !toolbar.moveOutOfGroupButton ||
    toolbar.moveOutOfGroupButton.parentElement !== toolbar.container ||
    (toolbar.focusInDrawingButton &&
      toolbar.focusInDrawingButton.parentElement !== toolbar.container) ||
    (toolbar.previewToggleButton &&
      toolbar.previewToggleButton.parentElement !== toolbar.container) ||
    (toolbar.autoRevealToggleButton &&
      toolbar.autoRevealToggleButton.parentElement !== toolbar.container) ||
    (toolbar.followCanvasToggleButton &&
      toolbar.followCanvasToggleButton.parentElement !== toolbar.container)
  ) {
    return false
  }
  for (const button of toolbar.reorderButtons) {
    if (button.parentElement !== toolbar.container) return false
  }
  return true
}

function isQuickMoveAttached(
  quickMove: SidepanelMountedQuickMoveControls | null,
  root: HTMLElement,
  state: SelectionPatchRenderState,
  lastDestination: LastQuickMoveDestination | null,
  recentDestinations: readonly LastQuickMoveDestination[],
): quickMove is SidepanelMountedQuickMoveControls {
  if (
    !quickMove ||
    !quickMove.hasActions ||
    quickMove.container.parentElement !== root ||
    quickMove.reviewScopeActive !== state.rowFilter.active ||
    quickMove.destinationProjection !== state.destinationProjection ||
    quickMove.lastQuickMoveDestination !== lastDestination ||
    !sameDestinationList(quickMove.recentQuickMoveDestinations, recentDestinations)
  ) {
    return false
  }
  if (quickMove.canPatchDisabledInPlace) {
    if (!quickMove.rootButton || quickMove.rootButton.parentElement !== quickMove.container) {
      return false
    }
    if (quickMove.presetSelect && quickMove.presetSelect.parentElement !== quickMove.container) {
      return false
    }
  }
  return true
}

export function patchSelection(input: {
  readonly request: SelectionPatchRequest
  readonly model: RenderViewModel
  readonly mountedActions: LayerManagerUiActions | undefined
  readonly state: SelectionPatchRenderState
  readonly currentFocusedNodeId: string | null
  readonly root: HTMLElement
  readonly tree: HTMLElement | null
  readonly mounted: ReadonlyMap<string, SelectionPatchMountedRow>
  readonly toolbar: SidepanelMountedToolbarControls | null
  readonly canFocusInDrawing?: boolean
  readonly quickMove: SidepanelMountedQuickMoveControls | null
  readonly lastQuickMoveDestination: LastQuickMoveDestination | null
  readonly recentQuickMoveDestinations: readonly LastQuickMoveDestination[]
}): SelectionPatchResult {
  const {
    request,
    model,
    mountedActions,
    state,
    currentFocusedNodeId,
    root,
    tree,
    mounted,
    toolbar,
    quickMove,
    lastQuickMoveDestination,
    recentQuickMoveDestinations,
  } = input

  const requireTreeFocus = request.requireTreeFocus !== false
  if (
    !tree ||
    !model.actions ||
    model.actions !== mountedActions ||
    tree.parentElement !== root ||
    (requireTreeFocus && root.ownerDocument.activeElement !== tree) ||
    (!requireTreeFocus && request.previousFocusedNodeId !== request.nextFocusedNodeId) ||
    request.nextFocusedNodeId !== currentFocusedNodeId ||
    mounted.size !== state.visibleNodes.length ||
    tree.children.length !== mounted.size ||
    !isToolbarAttached(toolbar, root, true) ||
    !isQuickMoveAttached(
      quickMove,
      root,
      state,
      lastQuickMoveDestination,
      recentQuickMoveDestinations,
    )
  ) {
    return { patched: false, quickMovePatchMode: "unchanged" }
  }

  const prevFocusId = request.previousFocusedNodeId
  const nextFocusId = request.nextFocusedNodeId
  const prevFocusView = prevFocusId ? (mounted.get(prevFocusId) ?? null) : null
  const nextFocusView = nextFocusId ? (mounted.get(nextFocusId) ?? null) : null
  const currentActiveDescendant = getTreeActiveDescendant(tree)

  if (prevFocusId !== null) {
    if (
      !prevFocusView ||
      !prevFocusView.row.style.outline ||
      currentActiveDescendant !== prevFocusView.rowDomId
    ) {
      return { patched: false, quickMovePatchMode: "unchanged" }
    }
  } else if (currentActiveDescendant) {
    return { patched: false, quickMovePatchMode: "unchanged" }
  }

  if (nextFocusId !== null) {
    if (!nextFocusView) {
      return { patched: false, quickMovePatchMode: "unchanged" }
    }
    if (nextFocusId !== prevFocusId && nextFocusView.row.style.outline) {
      return { patched: false, quickMovePatchMode: "unchanged" }
    }
  }

  const elementStateById = model.elementStateById
  const matchKindByNodeId = state.rowFilter.matchKindByNodeId
  const changedSelectionRows: {
    readonly view: SelectionPatchMountedRow
    readonly next: boolean
  }[] = []

  for (let index = 0; index < state.visibleNodes.length; index += 1) {
    const node = state.visibleNodes[index]
    if (!node) return { patched: false, quickMovePatchMode: "unchanged" }
    const view = mounted.get(node.id)
    if (
      !view ||
      view.node !== node ||
      view.row !== tree.children[index] ||
      view.row.id !== view.rowDomId ||
      view.filterMatchKind !== (matchKindByNodeId.get(node.id) ?? "none") ||
      view.row.ariaSelected !== (view.selected ? "true" : "false")
    ) {
      return { patched: false, quickMovePatchMode: "unchanged" }
    }
    if (!elementStateById) {
      if (
        view.nodeVisualState.visibility !== "visible" ||
        view.nodeVisualState.lock !== "unlocked"
      ) {
        return { patched: false, quickMovePatchMode: "unchanged" }
      }
    } else {
      const visual = resolveSidepanelRowVisualState(node, elementStateById)
      if (
        visual.visibility !== view.nodeVisualState.visibility ||
        visual.lock !== view.nodeVisualState.lock
      ) {
        return { patched: false, quickMovePatchMode: "unchanged" }
      }
    }

    const nextSelected = state.selectedNodeIds.has(node.id)
    if (view.selected !== nextSelected) {
      changedSelectionRows.push({ view, next: nextSelected })
    }
  }

  // All preconditions verified. Apply bounded in-place DOM patches.
  for (const entry of changedSelectionRows) {
    paintRowSelection(entry.view.row, entry.next, entry.view.filterMatchKind)
    entry.view.selected = entry.next
  }

  if (prevFocusId !== nextFocusId) {
    if (prevFocusView) {
      paintRowFocus(prevFocusView.row, false)
      prevFocusView.focused = false
    }
    if (nextFocusView) {
      paintRowFocus(nextFocusView.row, true)
      nextFocusView.focused = true
      setTreeActiveDescendant(tree, nextFocusView.rowDomId)
    } else {
      setTreeActiveDescendant(tree, null)
    }
  }

  const selection = state.resolvedSelection
  const selectedElementCount = selection.elementIds.length
  const selectionIssue = resolveStructuralSelectionIssue(selection)

  if (toolbar.groupButton) {
    toolbar.groupButton.disabled = selectedElementCount < 2
  }
  for (const button of toolbar.reorderButtons) {
    button.disabled = selectedElementCount === 0
  }
  if (toolbar.moveOutOfGroupButton) {
    toolbar.moveOutOfGroupButton.disabled = selectedElementCount === 0 || !!selectionIssue
  }
  if (toolbar.focusInDrawingButton) {
    toolbar.focusInDrawingButton.disabled =
      selectedElementCount === 0 || input.canFocusInDrawing === false
  }

  const nextHasSelection = selectedElementCount > 0
  const nextFrameOk = selection.frameResolution.ok
  const nextFrameId = selection.frameResolution.frameId

  if (
    quickMove.hasSelection === nextHasSelection &&
    quickMove.frameOk === nextFrameOk &&
    quickMove.frameId === nextFrameId &&
    quickMove.selectionIssue === selectionIssue
  ) {
    if (
      quickMove.presetSelect &&
      quickMove.presetSelect.value !== quickMove.presetSelectDefaultValue
    ) {
      quickMove.presetSelect.value = quickMove.presetSelectDefaultValue
      quickMove.syncDropdownApplyState?.(selectionIssue)
    }
    return { patched: true, quickMovePatchMode: "unchanged" }
  }

  if (
    quickMove.canPatchDisabledInPlace &&
    quickMove.frameOk === nextFrameOk &&
    quickMove.frameId === nextFrameId &&
    quickMove.rootButton
  ) {
    quickMove.rootButton.disabled =
      !!selectionIssue ||
      !isDestinationFrameCompatible(selection.frameResolution, {
        kind: "root",
        targetFrameId: nextFrameId,
      })
    if (quickMove.presetSelect) {
      if (quickMove.presetSelect.value !== quickMove.presetSelectDefaultValue) {
        quickMove.presetSelect.value = quickMove.presetSelectDefaultValue
      }
      quickMove.presetSelect.disabled =
        !!selectionIssue || quickMove.presetSelectCompatibleCount === 0
    }
    quickMove.syncDropdownApplyState?.(selectionIssue)
    quickMove.hasSelection = nextHasSelection
    quickMove.selectionIssue = selectionIssue
    return { patched: true, quickMovePatchMode: "disabledInPlace" }
  }

  return { patched: true, quickMovePatchMode: "repopulate" }
}
