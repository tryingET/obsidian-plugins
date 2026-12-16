import type {
  ObsidianAppLike,
  ObsidianLike,
  RawExcalidrawElement,
  SidepanelLeafLike,
} from "../adapter/excalidraw-types.js"
import { type LayerNode, resolveFrameRowElementId } from "../model/tree.js"
import type { SidepanelLifecycleCallbacks } from "../runtime/sidepanelLifecycleBinding.js"
import { didInteractionApply } from "./interactionOutcome.js"
import {
  ConsoleRenderer,
  type FocusElementsInDrawingOutcome,
  type LayerManagerRenderer,
  type LayerManagerUiActions,
  type RenderViewModel,
} from "./renderer.js"
import { SidepanelSelectionActionController } from "./sidepanel/actions/selectionActionController.js"
import {
  type DragDropBranchContext,
  type DragDropDestination,
  type DragDropHint,
  type DragDropIntentOptions,
  type NodeDropTarget,
  SidepanelDragDropController,
} from "./sidepanel/dragdrop/dragDropController.js"
import { SidepanelFocusOwnershipCoordinator } from "./sidepanel/focus/focusOwnershipCoordinator.js"
import type { DiscoveryId } from "./sidepanel/keyboard/discoveryStore.js"
import {
  isNavigationKey,
  isSpaceShortcutEvent,
  localShortcut,
  treeShortcuts,
} from "./sidepanel/keyboard/featureRegistry.js"
import { keyboardCopy, keyboardLocale } from "./sidepanel/keyboard/keyboardCopy.js"
import { keyboardPlatform } from "./sidepanel/keyboard/keyboardLabels.js"
import {
  type KeyboardShortcutContext,
  type RowSelectionGesture,
  SidepanelKeyboardShortcutController,
} from "./sidepanel/keyboard/keyboardShortcutController.js"
import { traceKeyboardEventIfRelevant } from "./sidepanel/keyboard/layerManagerKeyboardEventFlightRecorder.js"
import { bindingsFor } from "./sidepanel/keyboard/localBindings.js"
import { discoveryFor } from "./sidepanel/keyboard/shortcutDiscovery.js"
import {
  SIDEPANEL_ROOT_ID,
  type SidepanelMountHostLike,
  SidepanelMountManager,
  type SidepanelMountTabLike,
} from "./sidepanel/mount/sidepanelMountManager.js"
import { SidepanelPromptInteractionService } from "./sidepanel/prompt/promptInteractionService.js"
import {
  buildSidepanelQuickMoveDestinationProjection,
  projectQuickMoveDestination,
  projectQuickMoveDestinations,
  resolveProjectedQuickMovePreset,
} from "./sidepanel/quickmove/destinationProjection.js"
import { makePresetKey, makePresetOptionLabel } from "./sidepanel/quickmove/presetHelpers.js"
import {
  type LastQuickMoveDestination,
  SidepanelQuickMovePersistenceService,
} from "./sidepanel/quickmove/quickMovePersistenceService.js"
import { createRememberedDestinationReconcileActor } from "./sidepanel/quickmove/rememberedDestinationReconcileMachine.js"
import { SidepanelInlineRenameController } from "./sidepanel/rename/inlineRenameController.js"
import { InlineRenameDomSession } from "./sidepanel/rename/inlineRenameDomSession.js"
import { createExcalidrawLikeIconNode } from "./sidepanel/render/excalidrawIconNode.js"
import { type FocusMove, patchFocus } from "./sidepanel/render/focusPatch.js"
import { SidepanelFollowCanvasController } from "./sidepanel/render/followCanvasController.js"
import { SidepanelKeyboardHelp } from "./sidepanel/render/keyboardHelp.js"
import {
  renderSidepanelQuickMove,
  resolveQuickMoveShortcutTargets,
  type SidepanelMountedQuickMoveControls,
} from "./sidepanel/render/quickMoveRenderer.js"
import {
  resolveElementScrollTop,
  resolveElementViewportHeight,
  resolveScrollContainerWithMetrics,
} from "./sidepanel/render/revealLayout.js"
import { bindSidepanelRowInteractions } from "./sidepanel/render/rowInteractionBinder.js"
import {
  buildSidepanelVisibleRowTreeResult,
  resolveSidepanelRowVisualState,
  type SidepanelFilterMatchKind,
  type SidepanelRowVisualState,
} from "./sidepanel/render/rowModel.js"
import {
  buildRowContentStamp,
  type ReconciledRowEntry,
  type RowContentStamp,
  reconcileRowTreeDom,
} from "./sidepanel/render/rowReconciler.js"
import {
  paintRowSiblingPosition,
  renderSidepanelRow,
  type SidepanelInlineRenameRenderState,
  type SidepanelRowDropHintKind,
  setTreeActiveDescendant,
} from "./sidepanel/render/rowRenderer.js"
import { renderSidepanelRowTree } from "./sidepanel/render/rowTreeRenderer.js"
import { patchSelection, type SelectionPatchRequest } from "./sidepanel/render/selectionPatch.js"
import { SidepanelSelectionPreview } from "./sidepanel/render/selectionPreview.js"
import { acquireSidepanelStylesheet } from "./sidepanel/render/sidepanelStylesheet.js"
import {
  renderSidepanelToolbar,
  type SidepanelMountedToolbarControls,
} from "./sidepanel/render/toolbarRenderer.js"
import {
  computeVirtualRowWindow,
  computeVirtualScrollTopForIndex,
  DEFAULT_VIRTUAL_ROW_PITCH_PX,
  resolveVirtualScrollViewport,
  VIRTUALIZATION_ROW_THRESHOLD,
} from "./sidepanel/render/virtualRowWindow.js"
import {
  buildStructuralTreeIndex,
  computeSelectionCoverAndContainment,
  formatNodeBreadcrumb,
  planCanvasSelectionReveal,
  type SelectionCoverAndContainment,
  type StructuralTreeIndex,
} from "./sidepanel/selection/canvasSelectionReveal.js"
import { traceHostContextLifecycleEvent } from "./sidepanel/selection/hostContextFlightRecorder.js"
import { SidepanelHostSelectionBridge } from "./sidepanel/selection/hostSelectionBridge.js"
import {
  describeHostViewContext,
  ensureHostViewContextState,
  resolveActiveWorkspaceApp,
  type SidepanelHostViewContextDescription,
} from "./sidepanel/selection/hostViewContext.js"
import { collectVisibleNodeContext } from "./sidepanel/selection/nodeContext.js"
import { resolveRowClickSelection } from "./sidepanel/selection/rowClickSelection.js"
import {
  canMirrorSelectionToSceneBinding,
  resolveSceneBindingFromHost,
  type SidepanelSceneBinding,
} from "./sidepanel/selection/sceneBinding.js"
import { haveSameIds, haveSameIdsInSameOrder } from "./sidepanel/selection/selectionIds.js"
import { reconcileSelectedElementIds } from "./sidepanel/selection/selectionReconciler.js"
import {
  makeSidepanelSelectionNodeRef,
  type ResolvedSelection,
  resolveCurrentSidepanelSelectionNodes,
  resolveSidepanelSelection,
  type SidepanelSelectionOverrideState,
  type SidepanelSelectionResolution,
} from "./sidepanel/selection/selectionResolution.js"
import {
  resolveFocusedNodeStructuralMove,
  resolveStructuralSelectionIssue,
} from "./sidepanel/selection/structuralMoveSelection.js"
import {
  type ScriptSettingsLike,
  SidepanelSettingsWriteQueue,
} from "./sidepanel/settings/settingsWriteQueue.js"

type SidepanelTabLike = SidepanelMountTabLike

interface ReconciledRowMeta {
  readonly branchContext: DragDropBranchContext
  readonly siblingIndex: number
  readonly siblingCount: number
  readonly nodeFrameId: string | null
  readonly nodeDropTarget: NodeDropTarget
  readonly activeDropHint: DragDropHint | null
  readonly inlineRenameState: SidepanelInlineRenameRenderState | null
}

interface RenderedRowPreviewState {
  readonly row: HTMLDivElement
  readonly rowDomId: string
  node: LayerNode
  branchContext: DragDropBranchContext
  siblingIndex: number
  siblingCount: number
  selected: boolean
  focused: boolean
  filterMatchKind: SidepanelFilterMatchKind
  readonly nodeVisualState: SidepanelRowVisualState
  readonly stamp: RowContentStamp
  meta: ReconciledRowMeta
  labelElement: HTMLSpanElement | null
  metaHost: HTMLDivElement | null
  firstActionButton: HTMLButtonElement | null
  dirtyFromLivePreview: boolean
  renameInputForAutofocus: HTMLInputElement | null
  dropHintAssistiveLabel: HTMLSpanElement | null
  dropHintIndicator: HTMLSpanElement | null
}

interface SelectedElementLike {
  readonly id: string
}

interface SidepanelLiveRenderRoot {
  readonly contentRoot: HTMLElement
  readonly ownerDocument: Document
}

interface SidepanelLiveRenderState {
  readonly destinationProjection: ReturnType<typeof buildSidepanelQuickMoveDestinationProjection>
  readonly currentSelectedNodes: readonly LayerNode[]
  readonly hasKeyboardOwnership: boolean
  readonly parentById: ReturnType<typeof collectVisibleNodeContext>["parentById"]
  readonly resolvedSelection: ResolvedSelection
  readonly rowFilter: ReturnType<typeof buildSidepanelVisibleRowTreeResult>
  readonly selectedElementIds: readonly string[]
  readonly selectedNodeIds: ReadonlySet<string>
  readonly selectionResolution: SidepanelSelectionResolution
  readonly visibleNodes: readonly LayerNode[]
  readonly visibleRowTree: readonly LayerNode[]
}

export interface ExcalidrawSidepanelHost extends SidepanelMountHostLike {
  sidepanelTab?: SidepanelTabLike | null
  createSidepanelTab?: (
    title: string,
    persist?: boolean,
    reveal?: boolean,
  ) => SidepanelTabLike | Promise<SidepanelTabLike | null> | undefined
  persistSidepanelTab?: () => SidepanelTabLike | null
  getSidepanelLeaf?: () => SidepanelLeafLike | null
  getViewElements?: () => readonly RawExcalidrawElement[]
  getViewSelectedElements?: () => readonly SelectedElementLike[]
  setView?: (view?: unknown, reveal?: boolean) => unknown
  targetView?: unknown | null
  app?: ObsidianAppLike
  selectElementsInView?: (ids: string[]) => void
  viewZoomToElements?: (
    selectElements: boolean,
    elements: RawExcalidrawElement[],
    margin?: number,
  ) => void
  getExcalidrawAPI?: () => unknown
  getScriptSettings?: () => ScriptSettingsLike
  setScriptSettings?: (settings: ScriptSettingsLike) => Promise<void> | void
  obsidian?: ObsidianLike
}

const SIDEPANEL_TITLE = "Layer Manager"
const INDENT_STEP_PX = 12
const QUICK_PRESET_INLINE_MAX = 4
const QUICK_PRESET_TOTAL_MAX = 24
const ALL_DESTINATION_TOTAL_MAX = 64
const LAST_MOVE_LABEL_MAX = 26
const KEYBOARD_PROMPT_SUPPRESSION_MS = 160
const FOCUSOUT_SUPPRESSION_WINDOW_MS = 420
const KEYBOARD_STICKY_CAPTURE_MS = 1400
const ROW_MIN_HEIGHT_PX = 20
const REVIEW_CURSOR_COMFORT_MIN_MARGIN_ROWS = 2
const REVIEW_CURSOR_COMFORT_VIEWPORT_RATIO = 0.18
const REVIEW_CURSOR_COMFORT_MAX_VIEWPORT_RATIO = 0.3
const ROW_FONT_SIZE_PX = 11
const ICON_SIZE_PX = 13
const ICON_BUTTON_SIZE_PX = 16
const TOOLBAR_FONT_SIZE_PX = 11
const GROUP_ROW_DROP_EDGE_RATIO = 0.24
const GROUP_ROW_DROP_EDGE_MIN_PX = 4
const SIDEPANEL_INTERACTION_DEBUG_FLAG = "LMX_DEBUG_SIDEPANEL_INTERACTION"
const resolveRowSelectionDebugSemantics = (
  source: RowSelectionGesture["source"],
): {
  readonly selectionOrigin: "keyboard" | "mouse"
  readonly selectionSemantics: "replace" | "toggle" | "range" | "extend"
} => {
  switch (source) {
    case "keyboardToggle":
      return {
        selectionOrigin: "keyboard",
        selectionSemantics: "replace",
      }
    case "keyboardModifierToggle":
      return {
        selectionOrigin: "keyboard",
        selectionSemantics: "toggle",
      }
    case "keyboardRange":
      return {
        selectionOrigin: "keyboard",
        selectionSemantics: "range",
      }
    case "keyboardExtend":
      return {
        selectionOrigin: "keyboard",
        selectionSemantics: "extend",
      }
    case "mouseClick":
      return {
        selectionOrigin: "mouse",
        selectionSemantics: "replace",
      }
    case "mouseToggle":
      return {
        selectionOrigin: "mouse",
        selectionSemantics: "toggle",
      }
    case "mouseRange":
      return {
        selectionOrigin: "mouse",
        selectionSemantics: "range",
      }
  }
}

let nextSidepanelRendererInstanceId = 0

const ROW_STYLE_CONFIG = {
  indentStepPx: INDENT_STEP_PX,
  rowMinHeightPx: ROW_MIN_HEIGHT_PX,
  rowFontSizePx: ROW_FONT_SIZE_PX,
  iconButtonSizePx: ICON_BUTTON_SIZE_PX,
  iconSizePx: ICON_SIZE_PX,
} as const

const cloneDragDropHint = (hint: DragDropHint | null): DragDropHint | null => {
  if (!hint) {
    return null
  }

  return hint.kind === "reorder"
    ? {
        kind: "reorder",
        nodeId: hint.nodeId,
        placement: hint.placement,
      }
    : {
        kind: "reparent",
        nodeId: hint.nodeId,
      }
}

export const haveSameDragDropHint = (
  left: DragDropHint | null,
  right: DragDropHint | null,
): boolean => {
  if (!left || !right) {
    return left === right
  }

  if (left.nodeId !== right.nodeId || left.kind !== right.kind) {
    return false
  }

  if (left.kind === "reorder" && right.kind === "reorder") {
    return left.placement === right.placement
  }

  return true
}

const resolveSidepanelRowDropHintKind = (
  hint: DragDropHint | null,
): SidepanelRowDropHintKind | null => {
  if (!hint) {
    return null
  }

  if (hint.kind === "reorder") {
    return hint.placement === "before" ? "reorderBefore" : "reorderAfter"
  }

  return "reparent"
}

const resolveRowPreviewBoxShadow = (
  node: LayerNode,
  state: SidepanelRowVisualState,
  dropHintKind: SidepanelRowDropHintKind | null,
): string => {
  const shadows: string[] = []

  if (state.visibility === "hidden") {
    shadows.push("inset 3px 0 0 0 var(--text-faint, rgba(120,120,120,0.55))")
  } else if (state.visibility === "mixed") {
    shadows.push("inset 3px 0 0 0 var(--background-modifier-border-hover, rgba(120,120,120,0.45))")
  }

  if (state.lock === "locked") {
    shadows.push("inset -3px 0 0 0 var(--text-muted, rgba(120,120,120,0.6))")
  } else if (state.lock === "mixed") {
    shadows.push("inset -3px 0 0 0 var(--background-secondary-alt, rgba(120,120,120,0.45))")
  }

  if (dropHintKind === "reparent") {
    shadows.push("inset 0 0 0 2px var(--interactive-accent, rgba(120,120,120,0.68))")
    if (node.type === "group") {
      shadows.push("inset 0 0 0 999px var(--interactive-accent-hover, rgba(120,120,120,0.1))")
    }
  }

  if (dropHintKind === "reorderBefore") {
    shadows.push("inset 0 3px 0 0 var(--interactive-accent, rgba(120,120,120,0.92))")
  }

  if (dropHintKind === "reorderAfter") {
    shadows.push("inset 0 -3px 0 0 var(--interactive-accent, rgba(120,120,120,0.92))")
  }

  return shadows.join(", ")
}

const applyRenderedRowPreviewShellState = (
  row: HTMLDivElement,
  input: {
    readonly node: LayerNode
    readonly nodeVisualState: SidepanelRowVisualState
    readonly filterMatchKind: SidepanelFilterMatchKind
    readonly selected: boolean
    readonly dropHintKind: SidepanelRowDropHintKind | null
  },
): void => {
  row.style.boxShadow = resolveRowPreviewBoxShadow(
    input.node,
    input.nodeVisualState,
    input.dropHintKind,
  )
  row.style.background = ""
  row.style.borderColor = ""
  row.style.borderStyle = "solid"

  if (input.filterMatchKind === "self") {
    row.style.background = "var(--background-modifier-hover, rgba(120,120,120,0.12))"
    row.style.borderColor = "var(--background-modifier-border, rgba(120,120,120,0.16))"
  }

  if (input.selected) {
    row.style.background = "var(--interactive-accent-hover, rgba(120,120,120,0.2))"
    row.style.borderColor = "var(--interactive-accent, rgba(120,120,120,0.32))"
  }

  if (input.dropHintKind === "reparent" && !input.selected) {
    row.style.background =
      input.node.type === "group"
        ? "var(--interactive-accent-hover, rgba(120,120,120,0.22))"
        : "var(--interactive-accent-hover, rgba(120,120,120,0.16))"
    row.style.borderColor = "var(--interactive-accent, rgba(120,120,120,0.68))"
  }

  if (input.dropHintKind === "reparent" && input.node.type === "group") {
    row.style.borderColor = "var(--interactive-accent, rgba(120,120,120,0.78))"
    row.style.borderStyle = "dashed"
  }
}

const styleDropHintAssistiveLabel = (label: HTMLSpanElement): void => {
  label.style.position = "absolute"
  label.style.width = "1px"
  label.style.height = "1px"
  label.style.padding = "0"
  label.style.margin = "-1px"
  label.style.overflow = "hidden"
  label.style.clip = "rect(0 0 0 0)"
  label.style.clipPath = "inset(50%)"
  label.style.whiteSpace = "nowrap"
  label.style.border = "0"
}

const styleVisibleDropHintIndicator = (label: HTMLSpanElement): void => {
  label.style.position = "absolute"
  label.style.top = "50%"
  label.style.left = "50%"
  label.style.transform = "translate(-50%, -50%)"
  label.style.display = "inline-flex"
  label.style.alignItems = "center"
  label.style.justifyContent = "center"
  label.style.padding = "1px 6px"
  label.style.borderRadius = "999px"
  label.style.border = "1px solid var(--interactive-accent, rgba(120,120,120,0.72))"
  label.style.background = "var(--background-primary, rgba(24,24,24,0.92))"
  label.style.color = "var(--text-normal, inherit)"
  label.style.fontSize = "9px"
  label.style.lineHeight = "1.3"
  label.style.letterSpacing = "0.02em"
  label.style.whiteSpace = "nowrap"
  label.style.pointerEvents = "none"
  label.style.boxShadow = "0 0 0 1px rgba(0,0,0,0.12)"
}

const isDropHintAssistiveLabel = (element: Element): element is HTMLSpanElement => {
  return (
    element.tagName === "SPAN" &&
    (element as HTMLSpanElement).style.position === "absolute" &&
    (element as HTMLSpanElement).style.clipPath === "inset(50%)"
  )
}

const resolveVisibleDropHintIndicatorText = (
  hint: DragDropHint | null,
  node: LayerNode,
): string | null => {
  if (!hint || node.type !== "group") {
    return null
  }

  if (hint.kind === "reparent") {
    return "Into group"
  }

  return hint.placement === "before" ? "Before group" : "After group"
}

const findRenderedRowDropHintAssistiveLabel = (row: HTMLDivElement): HTMLSpanElement | null => {
  return Array.from(row.children).find(isDropHintAssistiveLabel) ?? null
}

const hasDom = (): boolean => {
  return typeof document !== "undefined"
}

const runUiAction = (
  action: () => Promise<unknown>,
  onError: (message: string) => void,
  fallbackMessage: string,
): void => {
  void action().catch((error: unknown) => {
    if (error instanceof Error) {
      onError(`${fallbackMessage}: ${error.message}`)
      return
    }

    onError(fallbackMessage)
  })
}

const isTextInputTarget = (target: EventTarget | null): boolean => {
  if (!target || typeof target !== "object") {
    return false
  }

  if ((target as { readonly isContentEditable?: unknown }).isContentEditable === true) {
    return true
  }

  if (!("tagName" in target)) {
    return false
  }

  const rawTagName = (target as { readonly tagName?: unknown }).tagName
  if (typeof rawTagName !== "string") {
    return false
  }

  const tagName = rawTagName.toLowerCase()
  return tagName === "input" || tagName === "textarea" || tagName === "select"
}

const isInteractiveControlTarget = (target: EventTarget | null): boolean => {
  let current: unknown = target
  for (let depth = 0; depth < 8 && current && typeof current === "object"; depth += 1) {
    const candidate = current as {
      readonly tagName?: unknown
      readonly role?: unknown
      readonly getAttribute?: (name: string) => string | null
      readonly parentElement?: unknown
    }
    const rawTagName = candidate.tagName
    if (typeof rawTagName === "string") {
      const tagName = rawTagName.toLowerCase()
      if (tagName === "button" || tagName === "a" || tagName === "summary") {
        return true
      }
    }
    const rawRole =
      typeof candidate.role === "string" && candidate.role.length > 0
        ? candidate.role
        : candidate.getAttribute?.("role")
    if (typeof rawRole === "string") {
      const role = rawRole.toLowerCase()
      if (role === "button" || role === "link" || role === "menuitem" || role === "option") {
        return true
      }
    }
    current = candidate.parentElement ?? null
  }
  return false
}

const styleStatusLiveRegion = (region: HTMLElement): void => {
  region.style.position = "absolute"
  region.style.width = "1px"
  region.style.height = "1px"
  region.style.padding = "0"
  region.style.margin = "-1px"
  region.style.overflow = "hidden"
  region.style.clip = "rect(0 0 0 0)"
  region.style.clipPath = "inset(50%)"
  region.style.whiteSpace = "nowrap"
  region.style.border = "0"
}

const isDocumentReroutableModifierSpaceShortcut = (event: KeyboardEvent): boolean => {
  return (event.ctrlKey || event.metaKey) && !event.altKey && isSpaceShortcutEvent(event)
}

const shouldClaimDocumentSpaceLikeEvent = (event: KeyboardEvent): boolean => {
  if (event.altKey || !isSpaceShortcutEvent(event)) {
    return false
  }

  return (!event.ctrlKey && !event.metaKey) || isDocumentReroutableModifierSpaceShortcut(event)
}

const isDocumentReroutableAltMovementShortcut = (event: KeyboardEvent): boolean => {
  if (!event.altKey) return false
  // Do not automatically grant document continuation to new tree shortcuts.
  switch (treeShortcuts(event)[0]?.feature.id) {
    case "order.forward":
    case "order.backward":
    case "move.root":
    case "move.destination":
    case "move.in":
    case "move.out":
      return true
    default:
      return false
  }
}

const isDocumentRoutingContinuationKey = (event: KeyboardEvent): boolean => {
  if (
    isDocumentReroutableModifierSpaceShortcut(event) ||
    isDocumentReroutableAltMovementShortcut(event)
  ) {
    return true
  }

  if (event.ctrlKey || event.metaKey || event.altKey) {
    return false
  }

  return (
    isNavigationKey(event.key) ||
    event.key === "Enter" ||
    event.key === "Delete" ||
    event.key === "Backspace"
  )
}

const claimHandledKeyboardEvent = (event: KeyboardEvent): void => {
  event.preventDefault()
  event.stopPropagation?.()
  ;(event as KeyboardEvent & { stopImmediatePropagation?: () => void }).stopImmediatePropagation?.()
}

class ExcalidrawSidepanelRenderer implements LayerManagerRenderer {
  readonly #host: ExcalidrawSidepanelHost
  readonly #fallbackRenderer: LayerManagerRenderer = new ConsoleRenderer()

  readonly #mountManager: SidepanelMountManager
  readonly #keyboardController: SidepanelKeyboardShortcutController
  readonly #inlineRenameController: SidepanelInlineRenameController
  readonly #inlineRenameDomSession = new InlineRenameDomSession()
  readonly #selectionPreview = new SidepanelSelectionPreview()
  readonly #followCanvasController: SidepanelFollowCanvasController
  readonly #dragDropController: SidepanelDragDropController
  readonly #settingsWriteQueue: SidepanelSettingsWriteQueue
  readonly #quickMovePersistenceService: SidepanelQuickMovePersistenceService
  readonly #rememberedDestinationReconcileActor: ReturnType<
    typeof createRememberedDestinationReconcileActor
  >
  readonly #promptInteractionService: SidepanelPromptInteractionService
  readonly #selectionActionController: SidepanelSelectionActionController
  readonly #hostSelectionBridge: SidepanelHostSelectionBridge
  readonly #focusOwnership = new SidepanelFocusOwnershipCoordinator({
    focusOutSuppressionWindowMs: FOCUSOUT_SUPPRESSION_WINDOW_MS,
    keyboardStickyCaptureMs: KEYBOARD_STICKY_CAPTURE_MS,
    onDomFocus: () => {
      this.markPendingFocusScrollSettlement()
    },
  })
  #contentRoot: HTMLElement | null = null
  #rowTreeRoot: HTMLDivElement | null = null
  #statusHeader: HTMLDivElement | null = null
  #statusLiveRegion: HTMLDivElement | null = null
  #lastFilterStatusAnnouncement: string | null = null
  #filterSection: HTMLDivElement | null = null
  #filterControlsRow: HTMLDivElement | null = null
  #filterInput: HTMLInputElement | null = null
  #filterClearButton: HTMLButtonElement | null = null
  #filterReviewScopeHint: HTMLDivElement | null = null
  #emptyStateElement: HTMLDivElement | null = null
  #mountedToolbar: SidepanelMountedToolbarControls | null = null
  #mountedQuickMove: SidepanelMountedQuickMoveControls | null = null
  #mountedActions: LayerManagerUiActions | undefined = undefined
  #latestVisibleNodes: readonly LayerNode[] = []
  #virtualWindowActive = false
  #virtualStartIndex = 0
  #virtualEndIndex = 0
  #virtualRowPitchPx = DEFAULT_VIRTUAL_ROW_PITCH_PX
  #virtualTopSpacer: HTMLDivElement | null = null
  #virtualBottomSpacer: HTMLDivElement | null = null
  #virtualEntries: readonly ReconciledRowEntry<ReconciledRowMeta>[] = []
  #virtualScrollContainer: HTMLElement | null = null
  #virtualScrollWindow: (Window & typeof globalThis) | null = null
  #virtualResizeObserver: ResizeObserver | null = null
  #virtualScrollRafId: number | null = null
  #virtualScrollTimeoutId: ReturnType<typeof setTimeout> | null = null
  #locatorRafId: number | null = null
  #locatorRafWindow: (Window & typeof globalThis) | null = null
  #autoRevealEnabled = true
  #lastAutoRevealExternalSeq = 0
  #lastLocalSelectionMirrorKey: string | null = null
  #pendingPassiveRevealNodeId: string | null = null
  #pendingFilterHiddenNotice: string | null = null
  #lastCoverAndContainment: SelectionCoverAndContainment = {
    coveredCollapsedNodeIds: new Set<string>(),
    containsSelectionCountByNodeId: new Map<string, number>(),
  }
  #cachedStructuralTreeIndex: {
    readonly tree: readonly LayerNode[]
    readonly index: StructuralTreeIndex
  } | null = null
  #cachedBoardElements: readonly RawExcalidrawElement[] | null = null
  #cachedBoardElementsSceneVersion: number | null = null
  #cachedBoardElementsSceneKey: string | null = null
  #iconTemplateCache = new WeakMap<Document, Map<string, Node>>()
  #renderedRowPreviewStateByNodeId = new Map<string, RenderedRowPreviewState>()
  #lastRenderedDragDropHint: DragDropHint | null = null
  #latestModel: RenderViewModel | null = null
  #focusedNodeId: string | null = null
  #keyboardContext: KeyboardShortcutContext | null = null
  #lastHandledContentKeydownEvent: KeyboardEvent | null = null
  #didPersistTab = false
  #keyboardSuppressedUntilMs = 0
  #ownerDocumentWithKeyCapture: Document | null = null
  #releaseStylesheet: (() => void) | null = null
  #selectionOverrideState: SidepanelSelectionOverrideState | null = null
  #selectionAnchorNodeId: string | null = null
  #latestSelectionResolution: SidepanelSelectionResolution | null = null
  #lastSnapshotSelectionIds: readonly string[] = []
  #pendingFocusedRowRevealNodeId: string | null = null
  #pendingFocusScrollSettlement = 0
  #lastRenderedSceneBinding: SidepanelSceneBinding | null = null
  #preserveSidepanelFocusForCurrentHostViewChange = false
  #disposed = false
  #rowFilterQuery = ""
  #showQuickMoveShortcutHints = false
  #quickMoveShortcutHintsRendered = false
  #shouldAutofocusRowFilterInput = false
  #cachedRowFilterResult: {
    readonly structuralTree: readonly LayerNode[]
    readonly query: string
    readonly result: ReturnType<typeof buildSidepanelVisibleRowTreeResult>
  } | null = null
  #cachedQuickMoveDestinationProjection: {
    readonly tree: readonly LayerNode[]
    readonly projection: ReturnType<typeof buildSidepanelQuickMoveDestinationProjection>
  } | null = null
  readonly #rowDomIdPrefix = `lmx-row-${++nextSidepanelRendererInstanceId}`
  readonly #discovery: ReturnType<typeof discoveryFor>
  readonly #keyboardHelp: SidepanelKeyboardHelp

  readonly #contentKeydownHandler = (event: KeyboardEvent): void => {
    if (this.#keyboardHelp.ownsTarget(event.target)) return
    if (isInteractiveControlTarget(event.target)) {
      this.#lastHandledContentKeydownEvent = event
      return
    }
    traceKeyboardEventIfRelevant("renderer:content-keydown", event, {
      keyboardRoutingActive: this.#focusOwnership.isKeyboardRoutingActive(),
      keyboardCaptureActive: this.#focusOwnership.isKeyboardCaptureActive(),
      focusedNodeId: this.#focusedNodeId,
    })
    this.updateQuickMoveShortcutHintVisibilityFromKeydown(event)
    this.#lastHandledContentKeydownEvent = event
    this.#focusOwnership.activateKeyboardCapture()
    this.#keyboardController.handleContentKeydown(event)
  }

  readonly #documentKeydownHandler = (event: KeyboardEvent): void => {
    if (this.#keyboardHelp.ownsTarget(event.target)) return
    traceKeyboardEventIfRelevant("renderer:document-keydown", event, {
      keyboardRoutingActive: this.#focusOwnership.isKeyboardRoutingActive(),
      keyboardCaptureActive: this.#focusOwnership.isKeyboardCaptureActive(),
      focusedNodeId: this.#focusedNodeId,
      sameAsLastContentEvent: event === this.#lastHandledContentKeydownEvent,
      documentReroutableAltMovement: isDocumentReroutableAltMovementShortcut(event),
    })

    if (event === this.#lastHandledContentKeydownEvent) {
      this.#lastHandledContentKeydownEvent = null
      return
    }

    if (!this.#focusOwnership.isKeyboardRoutingActive()) {
      return
    }

    const contentRoot = this.#contentRoot
    if (!contentRoot) {
      return
    }

    const eventTarget = event.target
    const hasNodeType =
      !!eventTarget &&
      typeof eventTarget === "object" &&
      (eventTarget as unknown as { readonly nodeType?: unknown }).nodeType !== undefined

    if (hasNodeType && contentRoot.contains(eventTarget as Node)) {
      return
    }

    if (
      isTextInputTarget(eventTarget) ||
      isInteractiveControlTarget(eventTarget) ||
      !isDocumentRoutingContinuationKey(event)
    ) {
      this.#focusOwnership.confirmOutsideFocusOut()
      return
    }

    if (event.altKey) {
      traceKeyboardEventIfRelevant("renderer:document-keydown-reroute", event, {
        focusedNodeId: this.#focusedNodeId,
      })
    }

    this.focusContentRootImmediate()
    this.#focusOwnership.activateKeyboardCapture()

    this.#keyboardController.handleContentKeydown(event)
  }

  readonly #documentKeypressHandler = (event: KeyboardEvent): void => {
    if (this.#keyboardHelp.ownsTarget(event.target)) return
    traceKeyboardEventIfRelevant("renderer:document-keypress", event, {
      keyboardRoutingActive: this.#focusOwnership.isKeyboardRoutingActive(),
      keyboardCaptureActive: this.#focusOwnership.isKeyboardCaptureActive(),
      focusedNodeId: this.#focusedNodeId,
    })

    if (!this.#focusOwnership.isKeyboardRoutingActive()) {
      return
    }

    if (
      isTextInputTarget(event.target) ||
      isInteractiveControlTarget(event.target) ||
      !shouldClaimDocumentSpaceLikeEvent(event)
    ) {
      return
    }

    claimHandledKeyboardEvent(event)
  }

  readonly #documentKeyupHandler = (event: KeyboardEvent): void => {
    if (this.#keyboardHelp.ownsTarget(event.target)) return
    traceKeyboardEventIfRelevant("renderer:document-keyup", event, {
      keyboardRoutingActive: this.#focusOwnership.isKeyboardRoutingActive(),
      keyboardCaptureActive: this.#focusOwnership.isKeyboardCaptureActive(),
      focusedNodeId: this.#focusedNodeId,
    })

    this.updateQuickMoveShortcutHintVisibilityFromKeyup(event)

    if (!this.#focusOwnership.isKeyboardRoutingActive()) {
      return
    }

    if (
      isTextInputTarget(event.target) ||
      isInteractiveControlTarget(event.target) ||
      !shouldClaimDocumentSpaceLikeEvent(event)
    ) {
      return
    }

    claimHandledKeyboardEvent(event)
  }

  readonly #contentFocusOutHandler = (event: FocusEvent): void => {
    this.setQuickMoveShortcutHintsVisible(false)
    this.#followCanvasController.cancel()

    if (this.#focusOwnership.isFocusOutSuppressed()) {
      this.debugInteraction("content focusout suppressed")
      return
    }

    this.#focusOwnership.handleContentFocusOut({
      contentRoot: this.#contentRoot,
      relatedTarget: event.relatedTarget,
      isContentRootCurrent: (contentRoot) => this.#contentRoot === contentRoot,
      onConfirmedFocusOut: () => {
        this.#keyboardController.handleContentFocusOut(event, this.#contentRoot)
      },
    })
  }

  readonly #contentFocusInHandler = (): void => {
    this.markPendingFocusScrollSettlement()
    this.#focusOwnership.cancelPendingFocusOut()
    this.#focusOwnership.activateKeyboardCapture()
    this.debugInteraction("content focusin", {
      keyboardCaptureActive: this.#focusOwnership.isKeyboardCaptureActive(),
      focusedNodeId: this.#focusedNodeId,
    })
  }

  readonly #contentPointerDownHandler = (): void => {
    this.#focusOwnership.cancelPendingFocusOut()
    this.#focusOwnership.activateKeyboardCapture()
    this.debugInteraction("content pointerdown", {
      keyboardCaptureActive: this.#focusOwnership.isKeyboardCaptureActive(),
      focusedNodeId: this.#focusedNodeId,
    })
  }

  constructor(
    host: ExcalidrawSidepanelHost,
    private readonly lifecycle?: SidepanelLifecycleCallbacks,
  ) {
    this.#host = host
    const app = resolveActiveWorkspaceApp(host) ?? undefined
    const bindings = bindingsFor(app)
    this.#discovery = discoveryFor(app)
    this.#keyboardHelp = new SidepanelKeyboardHelp(
      `${this.#rowDomIdPrefix}-help`,
      keyboardCopy(keyboardLocale(host.obsidian)),
      keyboardPlatform(host.obsidian),
      (query) => this.#keyboardController.inspectShortcut(query),
      { policy: this.#discovery, available: (id) => this.canTeachShortcut(id) },
      bindings,
    )
    this.#followCanvasController = new SidepanelFollowCanvasController({
      isAuthorizedForTarget: (target) => {
        if (
          this.#disposed ||
          !this.#latestModel?.actions?.panElementsInDrawing ||
          this.#lastRenderedSceneBinding?.state !== "live" ||
          this.#lastRenderedSceneBinding.sceneKey !== target.sceneKey ||
          this.#focusedNodeId !== target.nodeId ||
          this.#inlineRenameController.nodeId !== null ||
          this.#dragDropController.dragging ||
          this.#keyboardHelp.hasFocus()
        ) {
          return false
        }
        const contentRoot = this.#contentRoot
        if (!contentRoot) {
          return false
        }
        const activeElement = contentRoot.ownerDocument.activeElement
        return Boolean(activeElement && contentRoot.contains(activeElement as Node))
      },
      prefersReducedMotion: () => {
        const win = this.#contentRoot?.ownerDocument.defaultView
        try {
          return Boolean(win?.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
        } catch {
          return false
        }
      },
      panToElements: (elementIds, options) => {
        this.#latestModel?.actions?.panElementsInDrawing?.(elementIds, options)
      },
    })
    this.#settingsWriteQueue = new SidepanelSettingsWriteQueue({
      ...(host.getScriptSettings ? { getScriptSettings: host.getScriptSettings.bind(host) } : {}),
      ...(host.setScriptSettings ? { setScriptSettings: host.setScriptSettings.bind(host) } : {}),
      notify: (message) => {
        this.notify(message)
      },
    })
    this.#quickMovePersistenceService = new SidepanelQuickMovePersistenceService({
      ...(host.getScriptSettings ? { getScriptSettings: host.getScriptSettings.bind(host) } : {}),
      settingsWriteQueue: this.#settingsWriteQueue,
    })
    this.#rememberedDestinationReconcileActor = createRememberedDestinationReconcileActor({
      service: this.#quickMovePersistenceService,
      notify: (message) => {
        this.notify(message)
      },
    })
    this.#rememberedDestinationReconcileActor.start()

    this.#promptInteractionService = new SidepanelPromptInteractionService({
      getOwnerDocument: () => this.#contentRoot?.ownerDocument ?? null,
      notify: (message) => {
        this.notify(message)
      },
      suppressKeyboardAfterPrompt: () => {
        this.suppressKeyboardAfterPrompt()
      },
      setShouldAutofocusContentRoot: (value) => {
        this.#focusOwnership.setShouldAutofocusContentRoot(value)
      },
      focusContentRoot: () => {
        this.focusContentRootBestEffort()
      },
    })

    this.#selectionActionController = new SidepanelSelectionActionController({
      notify: (message) => {
        this.notify(message)
      },
      promptService: this.#promptInteractionService,
      setLastQuickMoveDestination: (destination) => {
        void this.setLastQuickMoveDestination(destination)
      },
    })

    this.#hostSelectionBridge = new SidepanelHostSelectionBridge({
      host,
      suppressContentFocusOut: () => {
        this.suppressContentFocusOut()
      },
      resolveCurrentSceneBinding: () => resolveSceneBindingFromHost(this.#host),
    })

    this.#mountManager = new SidepanelMountManager({
      host,
      title: SIDEPANEL_TITLE,
      notify: (message) => {
        this.notify(message)
      },
      debugLifecycle: (message) => {
        this.debugLifecycle(message)
      },
      onTabSwitched: () => {
        this.clearInteractiveBindings()
      },
      onAsyncTabResolved: () => {
        if (this.#latestModel) {
          this.render(this.#latestModel)
        }
      },
      onPersistedTabDetected: () => {
        this.#didPersistTab = true
      },
      lifecycle: {
        requestRefresh: () => {
          if (this.#disposed) return
          if (this.lifecycle) this.lifecycle.requestRefresh()
          else this.requestRenderFromLatestModel()
        },
        requestDispose: () => {
          this.dispose()
          this.lifecycle?.requestDispose()
        },
        onFocus: (view) => {
          this.lifecycle?.onFocus?.(view)
          this.handleSidepanelFocus()
        },
        onWindowMigrated: (win) => {
          this.attachOwnerDocumentKeyCapture(win.document)
        },
      },
    })

    this.#inlineRenameController = new SidepanelInlineRenameController({
      notify: (message) => {
        this.notify(message)
      },
      requestRenderFromLatestModel: () => {
        this.requestRenderFromLatestModel()
      },
      setShouldAutofocusContentRoot: (value) => {
        this.#focusOwnership.setShouldAutofocusContentRoot(value)
      },
      focusContentRoot: () => {
        this.focusContentRootImmediate()
      },
      suppressNextContentFocusOut: () => {
        this.suppressContentFocusOut()
      },
      getFocusedNodeId: () => this.#focusedNodeId,
      getKeyboardCaptureActive: () => this.#focusOwnership.isKeyboardCaptureActive(),
      debugInteraction: (message, payload) => {
        this.debugInteraction(message, payload)
      },
    })

    this.#dragDropController = new SidepanelDragDropController({
      notify: (message) => {
        this.notify(message)
      },
      requestRenderFromLatestModel: () => {
        this.requestDragDropPreviewRender()
      },
      getLatestStructuralTree: () => {
        return this.#latestModel?.tree ?? null
      },
      getActiveStructuralMoveSelection: (draggedNodeId) => {
        const selection = this.#latestSelectionResolution?.selection
        if (!selection?.structuralMove || resolveStructuralSelectionIssue(selection)) {
          return null
        }

        return selection.structuralMove.nodeIds.includes(draggedNodeId)
          ? selection.structuralMove
          : null
      },
    })

    this.#keyboardController = new SidepanelKeyboardShortcutController({
      bindings,
      getKeyboardContext: () => this.#keyboardContext,
      resolveKeyboardContext: (context) => this.resolveKeyboardContext(context),
      getFocusedNodeId: () => this.#focusedNodeId,
      setFocusedNodeIdSilently: (nodeId) => {
        this.#focusedNodeId = nodeId
      },
      navigateFocus: (nodeId, context) => this.setFocusedNode(nodeId, context),
      setFocusedNode: (nodeId) => {
        this.setFocusedNode(nodeId)
      },
      getInlineRenameNodeId: () => this.#inlineRenameController.nodeId,
      beginInlineRename: (nodeId, initialValue) => {
        this.beginInlineRenameFromInteraction(nodeId, initialValue)
      },
      commitInlineRename: (actions, nodeId) =>
        this.#inlineRenameController.commitInlineRename(actions, nodeId),
      setSelectionOverride: (elementIds) => {
        this.setSelectionOverride(elementIds)
      },
      setSelectionOverrideWithNodes: (elementIds, nodes) => {
        this.setSelectionOverrideFromNodes(elementIds, nodes)
      },
      setSelectionAnchorNodeId: (nodeId) => {
        this.#selectionAnchorNodeId = nodeId
      },
      applyResolvedRowSelection: (input) => {
        this.applyResolvedRowSelectionGesture(input)
      },
      applyRowSelectionGesture: (input, nextFocusedNodeId) => {
        this.applyKeyboardRowSelectionGesture(input, nextFocusedNodeId)
      },
      mirrorSelectionToHost: (elementIds) => {
        this.#hostSelectionBridge.mirrorSelectionToHost(
          elementIds,
          this.#lastRenderedSceneBinding ?? undefined,
        )
      },
      getPageNavigationStep: () => this.resolveKeyboardPageNavigationStep(),
      ensureHostViewContext: () => ensureHostViewContextState(this.#host).ok,
      ...(this.#host.selectElementsInView
        ? { selectElementsInView: this.#host.selectElementsInView }
        : {}),
      moveSelectionToRoot: (actions, selection, targetFrameId) =>
        this.#selectionActionController.moveSelectionToRoot(actions, selection, targetFrameId),
      setLastQuickMoveDestinationToRoot: (targetFrameId) => {
        void this.setLastQuickMoveDestination({
          kind: "root",
          targetFrameId,
        })
      },
      runNumberedQuickMoveDestination: (index, context) =>
        this.runNumberedQuickMoveDestination(index, context),
      runAltStructuralMove: (direction, context) => this.runAltStructuralMove(direction, context),
      focusSelectionInDrawing: async (context) => {
        await this.focusSelectionInDrawing(context.actions, context.selection)
      },
      toggleSelectionPreview: (event) => this.toggleSelectionPreview(event),
      toggleBoardLocator: (event) => this.toggleBoardLocator(event),
      toggleFollowOnCanvas: (event) => this.toggleFollowOnCanvas(event),
      revealSelectionInTree: () => {
        this.revealSelectionInTreeOnDemand()
      },
      focusRowFilterInput: () => this.focusRowFilterInput(),
      isTextInputTarget,
      isInteractiveControlTarget,
      isKeyboardSuppressed: () => this.isKeyboardSuppressed(),
      releaseKeyboardCapture: () => {
        this.#focusOwnership.releaseKeyboardCapture()
      },
      confirmOutsideFocusOut: () => {
        this.#focusOwnership.confirmOutsideFocusOut()
      },
      suppressTransientFocusOut: () => {
        this.suppressContentFocusOut()
      },
      notify: (message) => {
        this.notify(message)
      },
      runUiAction: (action, fallbackMessage) => {
        runUiAction(action, (message) => this.notify(message), fallbackMessage)
      },
      requestRenderFromLatestModel: () => {
        this.requestRenderFromLatestModel()
      },
      requestRowTreeAutofocus: () => {
        this.requestRowTreeAutofocus()
      },
      debugInteraction: (message, payload) => {
        this.debugInteraction(message, payload)
      },
    })

    this.#lastRenderedSceneBinding = resolveSceneBindingFromHost(this.#host)
    this.syncFocusOwnershipHostAuthority(this.#lastRenderedSceneBinding)
  }

  render(model: RenderViewModel): void {
    this.renderPanel(model)
  }

  renderSelectionUpdate(model: RenderViewModel): void {
    if (
      this.#latestModel &&
      this.#latestModel.tree === model.tree &&
      this.#latestModel.actions === model.actions &&
      this.#latestModel.elementStateById === model.elementStateById &&
      !this.#inlineRenameController.nodeId &&
      !this.#inlineRenameDomSession.restoringFocus
    ) {
      this.renderPanel(model, undefined, {
        previousFocusedNodeId: this.#focusedNodeId,
        nextFocusedNodeId: this.#focusedNodeId,
        requireTreeFocus: false,
      })
      return
    }

    this.renderPanel(model)
  }

  hasMatchingRenderedSelection(selectedIds: ReadonlySet<string>): boolean {
    if (this.#disposed || this.#hostSelectionBridge.hasPendingSelectionMirror()) {
      return false
    }
    const renderedIds = this.#latestSelectionResolution?.selection.elementIds
    if (!renderedIds || renderedIds.length !== selectedIds.size) {
      return false
    }
    for (const id of renderedIds) {
      if (!selectedIds.has(id)) {
        return false
      }
    }
    return true
  }

  notifyViewportChanged(info: {
    readonly geometryChanged: boolean
    readonly cameraChanged: boolean
    readonly manualCameraInput?: boolean
  }): void {
    if (this.#disposed) {
      return
    }
    if (info.manualCameraInput) {
      this.#followCanvasController.cancel()
    }
    if (info.geometryChanged) {
      this.#cachedBoardElements = null
      this.#cachedBoardElementsSceneVersion = null
      this.#cachedBoardElementsSceneKey = null
    }
    if (info.cameraChanged || info.geometryChanged) {
      this.scheduleLocatorCameraRefresh()
    }
  }

  private renderPanel(
    model: RenderViewModel,
    move?: FocusMove,
    selectionPatch?: SelectionPatchRequest,
  ): void {
    if (this.#disposed) return
    this.#latestModel = model
    const renameRender = this.#inlineRenameDomSession.beforeRender(
      this.#host,
      this.#inlineRenameController.nodeId,
      model.tree,
      this.#contentRoot,
    )
    if (renameRender.discard) this.#inlineRenameController.clear()
    else if (renameRender.focusedDraft !== null) {
      this.#inlineRenameController.updateInlineRenameDraft(renameRender.focusedDraft)
      this.cancelDeferredFocusRestore()
      this.#focusOwnership.setShouldAutofocusContentRoot(false)
    }

    const sceneBinding = resolveSceneBindingFromHost(this.#host)
    const hostViewContext = describeHostViewContext(this.#host)
    this.syncFocusOwnershipHostAuthority(sceneBinding)
    this.reconcileHostViewContextBeforeRender(sceneBinding)
    this.#lastRenderedSceneBinding = sceneBinding

    if (sceneBinding.state !== "live") {
      this.renderInactiveHostState(hostViewContext, model)
      return
    }

    const focusReuse = !!(
      !this.#virtualWindowActive &&
      move &&
      move.context === this.#keyboardContext &&
      !this.#rowFilterQuery &&
      !this.#hostSelectionBridge.hasPendingSelectionMirror() &&
      !this.#dragDropController.dragging &&
      !this.#dragDropController.dropHint &&
      !this.#lastRenderedDragDropHint
    )
    const selectionReuse = !!(
      !this.#virtualWindowActive &&
      !focusReuse &&
      selectionPatch &&
      !this.#inlineRenameController.nodeId &&
      !this.#inlineRenameDomSession.restoringFocus &&
      !this.#dragDropController.dragging &&
      !this.#dragDropController.dropHint &&
      !this.#lastRenderedDragDropHint
    )
    const shellReusableBeforeRender = this.canReuseLiveShell(this.#contentRoot, model.actions)
    const deferClear = focusReuse || selectionReuse || shellReusableBeforeRender
    const liveRenderRoot = this.beginLiveRender(deferClear)
    if (!liveRenderRoot) {
      this.#fallbackRenderer.render(model)
      return
    }

    const liveRenderState = this.prepareLiveRenderState(model, liveRenderRoot)
    const nextCoverAndContainment = computeSelectionCoverAndContainment({
      tree: model.tree,
      selectedElementIds: liveRenderState.selectedElementIds,
      editingGroupId: model.externalSelectionContext?.editingGroupId ?? null,
    })
    const coverContainmentChanged = !this.haveSameCoverAndContainment(
      this.#lastCoverAndContainment,
      nextCoverAndContainment,
    )
    this.#lastCoverAndContainment = nextCoverAndContainment
    this.evaluateExternalCanvasSelectionReveal(model, liveRenderState)

    // Prepare from the host even on plain arrows: selection can change without a new snapshot.
    let patched = !!(
      focusReuse &&
      !coverContainmentChanged &&
      move &&
      move.context === this.#keyboardContext &&
      move.to === this.#focusedNodeId &&
      move.context.anchorNodeId === this.#selectionAnchorNodeId &&
      patchFocus(
        move,
        model,
        liveRenderState,
        liveRenderRoot.contentRoot,
        this.#rowTreeRoot,
        this.#renderedRowPreviewStateByNodeId,
      )
    )
    if (patched) {
      this.syncSelectionPreview(liveRenderRoot, model, liveRenderState)
    }
    if (!patched && selectionReuse && !coverContainmentChanged && selectionPatch) {
      const selectionResult = patchSelection({
        request: selectionPatch,
        model,
        mountedActions: this.#mountedActions,
        state: liveRenderState,
        currentFocusedNodeId: this.#focusedNodeId,
        root: liveRenderRoot.contentRoot,
        tree: this.#rowTreeRoot,
        mounted: this.#renderedRowPreviewStateByNodeId,
        toolbar: this.#mountedToolbar,
        canFocusInDrawing: this.canFocusSelectionInDrawing(model.actions),
        quickMove: this.#mountedQuickMove,
        lastQuickMoveDestination: this.#quickMovePersistenceService.lastQuickMoveDestination,
        recentQuickMoveDestinations: this.#quickMovePersistenceService.recentQuickMoveDestinations,
      })
      if (selectionResult.patched) {
        patched = true
        this.#latestVisibleNodes = liveRenderState.visibleNodes
        this.renderLiveStatusHeader(
          liveRenderRoot.contentRoot,
          liveRenderRoot.ownerDocument,
          model.sceneVersion,
        )
        this.updateKeyboardContextFromRender(model, liveRenderState, true)
        if (selectionResult.quickMovePatchMode === "repopulate" && this.#mountedQuickMove) {
          this.renderLiveQuickMove(
            liveRenderRoot.contentRoot,
            liveRenderRoot.ownerDocument,
            model.actions,
            liveRenderState,
            this.#mountedQuickMove.container,
          )
          this.#quickMoveShortcutHintsRendered = false
        }
        this.syncSelectionPreview(liveRenderRoot, model, liveRenderState)
      }
    }
    let reconciled = false
    if (!patched && this.canReuseLiveShell(liveRenderRoot.contentRoot, model.actions)) {
      reconciled = true
      this.updateKeyboardContextFromRender(model, liveRenderState)
      this.#latestVisibleNodes = liveRenderState.visibleNodes
      this.renderLiveStatusHeader(
        liveRenderRoot.contentRoot,
        liveRenderRoot.ownerDocument,
        model.sceneVersion,
      )
      this.ensureStatusLiveRegion(liveRenderRoot.contentRoot, liveRenderRoot.ownerDocument)
      this.renderRowFilterControls(
        liveRenderRoot.contentRoot,
        liveRenderRoot.ownerDocument,
        liveRenderState.rowFilter,
      )
      this.reconcileLiveToolbar(liveRenderState, model.actions)
      this.reconcileLiveQuickMove(
        liveRenderRoot.contentRoot,
        liveRenderRoot.ownerDocument,
        model.actions,
        liveRenderState,
      )
      this.syncSelectionPreview(liveRenderRoot, model, liveRenderState)
      this.reconcileLiveRows(liveRenderRoot, model.actions, liveRenderState)
    } else if (!patched) {
      if (deferClear) this.clearLiveRows(liveRenderRoot.contentRoot)
      this.updateKeyboardContextFromRender(model, liveRenderState)
      this.#latestVisibleNodes = liveRenderState.visibleNodes
      this.renderLivePanelChrome(liveRenderRoot, model.actions, liveRenderState)
      this.renderLiveRows(liveRenderRoot, model.actions, liveRenderState)
      this.syncSelectionPreview(liveRenderRoot, model, liveRenderState)
    }
    this.finalizeLiveRender(liveRenderRoot.contentRoot, patched || reconciled)
    this.#inlineRenameDomSession.restoreFocus()
    this.#keyboardHelp.restoreFocus()
  }

  private canReuseLiveShell(
    contentRoot: HTMLElement | null,
    actions: LayerManagerUiActions | undefined,
  ): boolean {
    if (!contentRoot || !this.#statusHeader || this.#statusHeader.parentElement !== contentRoot) {
      return false
    }
    if (
      !this.#filterSection ||
      this.#filterSection.parentElement !== contentRoot ||
      !this.#filterControlsRow ||
      this.#filterControlsRow.parentElement !== this.#filterSection ||
      !this.#filterInput ||
      this.#filterInput.parentElement !== this.#filterControlsRow
    ) {
      return false
    }
    if (
      !this.#mountedToolbar ||
      this.#mountedToolbar.container.parentElement !== contentRoot ||
      this.#mountedToolbar.hasActions !== !!actions
    ) {
      return false
    }
    if (this.#mountedToolbar.hasActions) {
      if (
        !this.#mountedToolbar.groupButton ||
        this.#mountedToolbar.groupButton.parentElement !== this.#mountedToolbar.container ||
        !this.#mountedToolbar.moveOutOfGroupButton ||
        this.#mountedToolbar.moveOutOfGroupButton.parentElement !==
          this.#mountedToolbar.container ||
        (this.#mountedToolbar.focusInDrawingButton &&
          this.#mountedToolbar.focusInDrawingButton.parentElement !==
            this.#mountedToolbar.container) ||
        (this.#mountedToolbar.previewToggleButton &&
          this.#mountedToolbar.previewToggleButton.parentElement !==
            this.#mountedToolbar.container) ||
        (this.#mountedToolbar.autoRevealToggleButton &&
          this.#mountedToolbar.autoRevealToggleButton.parentElement !==
            this.#mountedToolbar.container) ||
        (this.#mountedToolbar.followCanvasToggleButton &&
          this.#mountedToolbar.followCanvasToggleButton.parentElement !==
            this.#mountedToolbar.container)
      ) {
        return false
      }
      for (const button of this.#mountedToolbar.reorderButtons) {
        if (button.parentElement !== this.#mountedToolbar.container) {
          return false
        }
      }
    }
    if (this.#mountedActions !== actions) {
      return false
    }
    if (
      actions &&
      (!this.#mountedQuickMove || this.#mountedQuickMove.container.parentElement !== contentRoot)
    ) {
      return false
    }
    if (!this.#rowTreeRoot || this.#rowTreeRoot.parentElement !== contentRoot) {
      return false
    }
    if (this.#emptyStateElement) {
      return (
        this.#renderedRowPreviewStateByNodeId.size === 0 &&
        this.#rowTreeRoot.children.length === 1 &&
        this.#rowTreeRoot.children[0] === this.#emptyStateElement
      )
    }
    if (this.#virtualWindowActive) {
      if (
        !this.#virtualTopSpacer ||
        this.#virtualTopSpacer.parentElement !== this.#rowTreeRoot ||
        !this.#virtualBottomSpacer ||
        this.#virtualBottomSpacer.parentElement !== this.#rowTreeRoot ||
        this.#rowTreeRoot.children.length !== this.#renderedRowPreviewStateByNodeId.size + 2
      ) {
        return false
      }
    } else if (this.#rowTreeRoot.children.length !== this.#renderedRowPreviewStateByNodeId.size) {
      return false
    }
    for (const mounted of this.#renderedRowPreviewStateByNodeId.values()) {
      if (
        mounted.row.parentElement !== this.#rowTreeRoot ||
        mounted.row.id !== mounted.rowDomId ||
        mounted.row.ariaSelected !== (mounted.selected ? "true" : "false")
      ) {
        return false
      }
    }
    return true
  }

  private reconcileLiveToolbar(
    liveRenderState: SidepanelLiveRenderState,
    actions: LayerManagerUiActions | undefined,
  ): void {
    const toolbar = this.#mountedToolbar
    if (!toolbar || !toolbar.hasActions) {
      return
    }
    const selectedCount = liveRenderState.resolvedSelection.elementIds.length
    const ungroupIssue = resolveStructuralSelectionIssue(liveRenderState.resolvedSelection)
    if (toolbar.groupButton) {
      toolbar.groupButton.disabled = selectedCount < 2
    }
    for (const button of toolbar.reorderButtons) {
      button.disabled = selectedCount === 0
    }
    if (toolbar.moveOutOfGroupButton) {
      toolbar.moveOutOfGroupButton.disabled = selectedCount === 0 || !!ungroupIssue
    }
    if (toolbar.focusInDrawingButton) {
      toolbar.focusInDrawingButton.disabled =
        selectedCount === 0 || !this.canFocusSelectionInDrawing(actions)
    }
    if (toolbar.previewToggleButton) {
      toolbar.previewToggleButton.disabled = !this.canPreviewSelection(actions)
      toolbar.previewToggleButton.setAttribute?.(
        "aria-pressed",
        String(this.#selectionPreview.enabled),
      )
    }
    if (toolbar.autoRevealToggleButton) {
      toolbar.autoRevealToggleButton.setAttribute?.("aria-pressed", String(this.#autoRevealEnabled))
    }
    if (toolbar.followCanvasToggleButton) {
      toolbar.followCanvasToggleButton.disabled = !this.canFollowOnCanvas(actions)
      toolbar.followCanvasToggleButton.setAttribute?.(
        "aria-pressed",
        String(this.#followCanvasController.enabled),
      )
    }
  }

  private reconcileLiveQuickMove(
    container: HTMLElement,
    ownerDocument: Document,
    actions: LayerManagerUiActions | undefined,
    liveRenderState: SidepanelLiveRenderState,
  ): void {
    if (!actions) {
      return
    }
    const mounted = this.#mountedQuickMove
    const lastDestination = this.#quickMovePersistenceService.lastQuickMoveDestination
    const recentDestinations = this.#quickMovePersistenceService.recentQuickMoveDestinations
    const hasSelection = liveRenderState.resolvedSelection.elementIds.length > 0
    const frameResolution = liveRenderState.resolvedSelection.frameResolution
    const selectionIssue = resolveStructuralSelectionIssue(liveRenderState.resolvedSelection)

    const sameRecent =
      !!mounted &&
      mounted.recentQuickMoveDestinations.length === recentDestinations.length &&
      mounted.recentQuickMoveDestinations.every((entry, idx) => entry === recentDestinations[idx])

    if (
      mounted &&
      mounted.container.parentElement === container &&
      mounted.hasActions &&
      mounted.reviewScopeActive === liveRenderState.rowFilter.active &&
      mounted.destinationProjection === liveRenderState.destinationProjection &&
      mounted.lastQuickMoveDestination === lastDestination &&
      sameRecent &&
      mounted.hasSelection === hasSelection &&
      mounted.frameOk === frameResolution.ok &&
      mounted.frameId === frameResolution.frameId &&
      mounted.selectionIssue === selectionIssue
    ) {
      if (mounted.presetSelect && mounted.presetSelect.value !== mounted.presetSelectDefaultValue) {
        mounted.presetSelect.value = mounted.presetSelectDefaultValue
        mounted.syncDropdownApplyState?.(selectionIssue)
      }
      return
    }

    this.renderLiveQuickMove(
      container,
      ownerDocument,
      actions,
      liveRenderState,
      mounted?.container ?? null,
    )
    this.#quickMoveShortcutHintsRendered = false
  }

  private beginLiveRender(deferClear: boolean): SidepanelLiveRenderRoot | null {
    const contentRoot = this.ensureContentRoot()
    if (!contentRoot) {
      return null
    }

    const ownerDocument = contentRoot.ownerDocument
    const activeElementBeforeRender = ownerDocument.activeElement
    if (this.#keyboardHelp.beforeRender(contentRoot)) {
      this.cancelDeferredFocusRestore()
      this.#focusOwnership.setShouldAutofocusContentRoot(false)
    }
    const previousRowTreeRoot = this.#rowTreeRoot
    const shouldRestoreRowTreeFocus = !!(
      activeElementBeforeRender &&
      previousRowTreeRoot &&
      (activeElementBeforeRender === previousRowTreeRoot ||
        previousRowTreeRoot.contains(activeElementBeforeRender as HTMLElement))
    )

    this.#quickMovePersistenceService.loadFromSettingsOnce()
    if (shouldRestoreRowTreeFocus && !this.#inlineRenameDomSession.restoringFocus) {
      this.requestRowTreeAutofocus()
    }

    if (!deferClear) this.clearLiveRows(contentRoot)
    return { contentRoot, ownerDocument }
  }

  private clearLiveRows(contentRoot: HTMLElement): void {
    // Keep native button activation and the ARIA live region alive across refreshes.
    const previewEl = this.#selectionPreview.element
    for (const child of Array.from(contentRoot.children)) {
      if (child !== this.#statusHeader && child !== this.#statusLiveRegion && child !== previewEl) {
        child.remove()
      }
    }
    this.#filterSection = null
    this.#filterControlsRow = null
    this.#filterInput = null
    this.#filterClearButton = null
    this.#filterReviewScopeHint = null
    this.#emptyStateElement = null
    this.#rowTreeRoot = null
    this.#mountedToolbar = null
    this.#mountedQuickMove = null
    this.#mountedActions = undefined
    this.#quickMoveShortcutHintsRendered = false
    this.clearVirtualScrollState()
    this.clearRenderedRowPreviewState()
  }

  private prepareLiveRenderState(
    model: RenderViewModel,
    liveRenderRoot: SidepanelLiveRenderRoot,
  ): SidepanelLiveRenderState {
    const { contentRoot, ownerDocument } = liveRenderRoot
    const structuralTree = model.tree
    const selectedElementIds = this.resolveSelectedElementIds(model.selectedIds)
    const selectionResolution = this.resolveSelection(structuralTree, selectedElementIds)
    this.#latestSelectionResolution = selectionResolution
    const resolvedSelection = selectionResolution.selection
    const currentSelectedNodes = resolveCurrentSidepanelSelectionNodes(selectionResolution)
    const selectedNodeIds = new Set(currentSelectedNodes.map((node) => node.id))
    this.reconcileSelectionAnchor(currentSelectedNodes)

    const rowFilter = this.getRowFilterResult(structuralTree)
    const destinationProjection = this.getQuickMoveDestinationProjection(structuralTree)
    this.scheduleRememberedDestinationReconciliation(destinationProjection)
    const visibleRowTree = rowFilter.visibleTree
    const { visibleNodes, parentById } = collectVisibleNodeContext(visibleRowTree)
    const activeElement = ownerDocument.activeElement
    const hasKeyboardOwnership = this.resolveHasKeyboardOwnership(contentRoot, activeElement)

    if (hasKeyboardOwnership) {
      this.activateKeyboardCapture()
    }

    this.reconcileFocusedNodeForVisibleRows(visibleNodes, hasKeyboardOwnership)
    this.logRenderOwnership({
      activeElement,
      hasKeyboardOwnership,
      model,
      rowFilter,
      selectedElementCount: selectedElementIds.length,
      visibleNodeCount: visibleNodes.length,
    })

    return {
      destinationProjection,
      currentSelectedNodes,
      hasKeyboardOwnership,
      parentById,
      resolvedSelection,
      rowFilter,
      selectedElementIds,
      selectedNodeIds,
      selectionResolution,
      visibleNodes,
      visibleRowTree,
    }
  }

  private resolveHasKeyboardOwnership(
    contentRoot: HTMLElement,
    activeElement: Element | null,
  ): boolean {
    return (
      this.#focusOwnership.shouldAutofocusContentRoot ||
      !!(activeElement && contentRoot.contains(activeElement as Node))
    )
  }

  private reconcileFocusedNodeForVisibleRows(
    visibleNodes: readonly LayerNode[],
    hasKeyboardOwnership: boolean,
  ): void {
    const focusedNodeIdBeforeVisibleReconcile = this.#focusedNodeId

    if (visibleNodes.length === 0) {
      this.#focusedNodeId = null
    } else if (
      this.#focusedNodeId &&
      !visibleNodes.some((node) => node.id === this.#focusedNodeId)
    ) {
      this.#focusedNodeId = hasKeyboardOwnership ? (visibleNodes[0]?.id ?? null) : null
    } else if (!this.#focusedNodeId && hasKeyboardOwnership) {
      this.#focusedNodeId = visibleNodes[0]?.id ?? null
    }

    if (
      hasKeyboardOwnership &&
      this.#focusedNodeId &&
      this.#focusedNodeId !== focusedNodeIdBeforeVisibleReconcile
    ) {
      this.requestFocusedRowReveal(this.#focusedNodeId)
    }
  }

  private logRenderOwnership(input: {
    readonly activeElement: Element | null
    readonly hasKeyboardOwnership: boolean
    readonly model: RenderViewModel
    readonly rowFilter: ReturnType<typeof buildSidepanelVisibleRowTreeResult>
    readonly selectedElementCount: number
    readonly visibleNodeCount: number
  }): void {
    const activeTagName =
      input.activeElement &&
      typeof input.activeElement === "object" &&
      "tagName" in input.activeElement
        ? `${(input.activeElement as { readonly tagName?: unknown }).tagName ?? ""}`
        : null

    this.debugInteraction("render ownership", {
      sceneVersion: input.model.sceneVersion,
      hasKeyboardOwnership: input.hasKeyboardOwnership,
      keyboardCaptureActive: this.#focusOwnership.isKeyboardCaptureActive(),
      shouldAutofocusContentRoot: this.#focusOwnership.shouldAutofocusContentRoot,
      focusedNodeId: this.#focusedNodeId,
      activeTagName,
      visibleNodeCount: input.visibleNodeCount,
      selectedElementCount: input.selectedElementCount,
      filterActive: input.rowFilter.active,
      filterQuery: input.rowFilter.query,
    })
  }

  private updateKeyboardContextFromRender(
    model: RenderViewModel,
    liveRenderState: SidepanelLiveRenderState,
    reuseExistingNodeById = false,
  ): void {
    if (!model.actions) {
      this.#keyboardContext = null
      return
    }

    const nodeById =
      reuseExistingNodeById && this.#keyboardContext
        ? this.#keyboardContext.nodeById
        : (() => {
            const nextNodeById = new Map<string, LayerNode>()
            for (const node of liveRenderState.visibleNodes) {
              nextNodeById.set(node.id, node)
            }
            return nextNodeById
          })()

    this.#keyboardContext = {
      actions: model.actions,
      selection: liveRenderState.resolvedSelection,
      explicitSelectedNodes: liveRenderState.selectionResolution.explicitSelectedNodes,
      anchorNodeId: this.#selectionAnchorNodeId,
      visibleNodes: liveRenderState.visibleNodes,
      nodeById,
      parentById: liveRenderState.parentById,
    }
  }

  private renderLivePanelChrome(
    liveRenderRoot: SidepanelLiveRenderRoot,
    actions: LayerManagerUiActions | undefined,
    liveRenderState: SidepanelLiveRenderState,
  ): void {
    const { contentRoot, ownerDocument } = liveRenderRoot

    this.renderLiveStatusHeader(contentRoot, ownerDocument, this.#latestModel?.sceneVersion ?? 0)
    this.ensureStatusLiveRegion(contentRoot, ownerDocument)
    this.renderRowFilterControls(contentRoot, ownerDocument, liveRenderState.rowFilter)

    const toolbar = this.renderLiveToolbar(contentRoot, ownerDocument, actions, liveRenderState)
    if (!actions) {
      toolbar.style.background = ""
    }

    this.renderLiveQuickMove(contentRoot, ownerDocument, actions, liveRenderState)
  }

  private renderLiveStatusHeader(
    container: HTMLElement,
    ownerDocument: Document,
    sceneVersion: number,
  ): void {
    if (this.#statusHeader?.parentElement === container) {
      const title = this.#statusHeader.children[0]
      if (title) title.textContent = `Layer Manager · v${sceneVersion}`
      return
    }
    const header = ownerDocument.createElement("div")
    this.#statusHeader = header
    header.setAttribute?.("class", "lmx-header")

    const title = ownerDocument.createElement("div")
    title.setAttribute?.("class", "lmx-title")
    title.textContent = `Layer Manager · v${sceneVersion}`
    header.appendChild(title)
    const help = this.#keyboardHelp.render(ownerDocument, () =>
      this.createIconNode(ownerDocument, "help-circle", "?"),
    )
    header.appendChild(help.button)
    header.appendChild(help.panel)

    container.appendChild(header)
  }

  private ensureStatusLiveRegion(container: HTMLElement, ownerDocument: Document): void {
    if (this.#statusLiveRegion?.parentElement === container) {
      return
    }
    const liveRegion = ownerDocument.createElement("div")
    liveRegion.role = "status"
    liveRegion.setAttribute?.("aria-live", "polite")
    liveRegion.setAttribute?.("aria-atomic", "true")
    styleStatusLiveRegion(liveRegion)
    container.appendChild(liveRegion)
    this.#statusLiveRegion = liveRegion
  }

  private announceStatus(message: string): void {
    if (!this.#statusLiveRegion) {
      return
    }
    this.#statusLiveRegion.textContent = message
  }

  private hasHostZoomCapability(): boolean {
    if (typeof this.#host.viewZoomToElements === "function") {
      return true
    }
    const api = this.#host.getExcalidrawAPI?.() as
      | { readonly zoomToFit?: unknown; readonly scrollToContent?: unknown }
      | undefined
    return typeof api?.zoomToFit === "function" || typeof api?.scrollToContent === "function"
  }

  private canFocusSelectionInDrawing(actions: LayerManagerUiActions | undefined): boolean {
    if (!actions || this.#lastRenderedSceneBinding?.state !== "live") {
      return false
    }
    if (this.hasHostZoomCapability()) {
      return true
    }
    return (
      typeof actions.focusElementsInDrawing === "function" &&
      this.#host.targetView === undefined &&
      this.#host.getExcalidrawAPI === undefined
    )
  }

  private focusElementsViaHostFallback(
    elementIds: readonly string[],
  ): FocusElementsInDrawingOutcome {
    if (elementIds.length === 0) {
      return { ok: false, reason: "emptySelection" }
    }
    if (this.#lastRenderedSceneBinding?.state !== "live") {
      return { ok: false, reason: "hostUnavailable" }
    }
    if (!ensureHostViewContextState(this.#host).ok) {
      return { ok: false, reason: "hostUnavailable" }
    }
    const idSet = new Set(elementIds)
    const viewElements = this.#host.getViewElements?.() ?? []
    const matched = viewElements.filter(
      (element) => !!element && !element.isDeleted && idSet.has(element.id),
    )
    if (matched.length === 0) {
      return { ok: false, reason: "elementsNotFound" }
    }
    if (typeof this.#host.viewZoomToElements === "function") {
      this.#host.viewZoomToElements(false, matched)
      return { ok: true, focusedCount: matched.length }
    }
    const api = this.#host.getExcalidrawAPI?.() as
      | {
          readonly zoomToFit?: (
            elements?: readonly RawExcalidrawElement[],
            maxZoom?: number,
            margin?: number,
          ) => void
          readonly scrollToContent?: (
            target?: RawExcalidrawElement | readonly RawExcalidrawElement[],
            opts?: { fitToContent?: boolean; fitToViewport?: boolean; animate?: boolean },
          ) => void
        }
      | undefined
    if (typeof api?.zoomToFit === "function") {
      api.zoomToFit(matched, undefined, 0.05)
      return { ok: true, focusedCount: matched.length }
    }
    if (typeof api?.scrollToContent === "function") {
      api.scrollToContent(matched, { fitToViewport: true, animate: true })
      return { ok: true, focusedCount: matched.length }
    }
    return { ok: false, reason: "capabilityMissing" }
  }

  private async focusSelectionInDrawing(
    actions: LayerManagerUiActions,
    selection: ResolvedSelection,
    explicitElementIds?: readonly string[],
  ): Promise<void> {
    this.#followCanvasController.cancel()
    const targetIds = explicitElementIds ?? selection.elementIds
    if (targetIds.length === 0) {
      this.notify("Focus in drawing requires an active selection.")
      return
    }

    const outcome = actions.focusElementsInDrawing
      ? actions.focusElementsInDrawing(targetIds)
      : this.focusElementsViaHostFallback(targetIds)

    if (outcome.ok) {
      this.announceStatus(
        outcome.focusedCount === 1
          ? "Focused 1 element in drawing."
          : `Focused ${outcome.focusedCount} elements in drawing.`,
      )
      return
    }

    if (outcome.reason === "emptySelection") {
      this.notify("Focus in drawing requires an active selection.")
      return
    }
    if (outcome.reason === "hostUnavailable") {
      this.notify("Focus in drawing failed: no active Excalidraw view.")
      return
    }
    if (outcome.reason === "elementsNotFound") {
      this.notify(
        "Focus in drawing failed: selected elements were not found in the active drawing.",
      )
      return
    }
    this.notify("Focus in drawing is unavailable in this Excalidraw version.")
  }

  private focusRowFilterInput(): boolean {
    const input = this.#filterInput
    if (!input || !this.#contentRoot?.contains(input)) {
      return false
    }
    this.cancelDeferredFocusRestore()
    this.#focusOwnership.setShouldAutofocusContentRoot(false)
    try {
      input.focus()
    } catch {
      return false
    }
    return true
  }

  private getStructuralTreeIndex(tree: readonly LayerNode[]): StructuralTreeIndex {
    if (this.#cachedStructuralTreeIndex && this.#cachedStructuralTreeIndex.tree === tree) {
      return this.#cachedStructuralTreeIndex.index
    }
    const index = buildStructuralTreeIndex(tree)
    this.#cachedStructuralTreeIndex = { tree, index }
    return index
  }

  private haveSameCoverAndContainment(
    left: SelectionCoverAndContainment,
    right: SelectionCoverAndContainment,
  ): boolean {
    if (
      left.coveredCollapsedNodeIds.size !== right.coveredCollapsedNodeIds.size ||
      left.containsSelectionCountByNodeId.size !== right.containsSelectionCountByNodeId.size
    ) {
      return false
    }
    for (const id of left.coveredCollapsedNodeIds) {
      if (!right.coveredCollapsedNodeIds.has(id)) {
        return false
      }
    }
    for (const [id, count] of left.containsSelectionCountByNodeId) {
      if (right.containsSelectionCountByNodeId.get(id) !== count) {
        return false
      }
    }
    return true
  }

  private buildSelectionEchoKey(elementIds: readonly string[]): string {
    return [...elementIds].sort().join("\0")
  }

  private isMatchingLocalSelectionEcho(elementIds: readonly string[]): boolean {
    if (this.#lastLocalSelectionMirrorKey === null) {
      return false
    }
    const matches = this.#lastLocalSelectionMirrorKey === this.buildSelectionEchoKey(elementIds)
    if (matches) {
      this.#lastLocalSelectionMirrorKey = null
    }
    return matches
  }

  private evaluateExternalCanvasSelectionReveal(
    model: RenderViewModel,
    liveRenderState: SidepanelLiveRenderState,
  ): void {
    const extCtx = model.externalSelectionContext
    if (!extCtx) {
      return
    }
    if (extCtx.isMarqueeSelecting) {
      // Wait for rubber-band marquee drag to settle before revealing.
      return
    }
    if (extCtx.changeSeq <= this.#lastAutoRevealExternalSeq) {
      return
    }
    this.#lastAutoRevealExternalSeq = extCtx.changeSeq

    if (
      this.#hostSelectionBridge.hasPendingSelectionMirror() ||
      this.isMatchingLocalSelectionEcho(liveRenderState.selectedElementIds) ||
      this.#inlineRenameController.nodeId !== null ||
      this.#dragDropController.dragging ||
      this.#keyboardHelp.hasFocus()
    ) {
      return
    }

    if (liveRenderState.selectedElementIds.length === 0) {
      this.#pendingFilterHiddenNotice = null
      this.#pendingPassiveRevealNodeId = null
      return
    }

    const visibleNodeIds = new Set(liveRenderState.visibleNodes.map((node) => node.id))
    const structuralIndex = this.getStructuralTreeIndex(model.tree)
    const plan = planCanvasSelectionReveal({
      tree: model.tree,
      structuralIndex,
      visibleNodeIds,
      selectedElementIds: liveRenderState.selectedElementIds,
      editingGroupId: extCtx.editingGroupId,
      filterActive: liveRenderState.rowFilter.active,
    })

    if (plan.kind === "hiddenByFilter") {
      this.#pendingFilterHiddenNotice =
        plan.selectedCount === 1
          ? "Selected item is hidden by active filter."
          : `${plan.selectedCount} selected items are hidden by active filter.`
      return
    }

    this.#pendingFilterHiddenNotice = null
    if (!this.#autoRevealEnabled) {
      return
    }

    if (plan.kind === "guardrailBlocked") {
      if (plan.fallbackNodeId) {
        this.#pendingPassiveRevealNodeId = plan.fallbackNodeId
      }
      return
    }

    if (plan.kind === "reveal") {
      this.#pendingPassiveRevealNodeId = plan.targetNodeId
      if (plan.ancestorIdsToExpand.length > 0 && model.actions?.expandNodes) {
        const ancestorIds = [...plan.ancestorIdsToExpand]
        const sceneKey = this.#lastRenderedSceneBinding?.sceneKey ?? ""
        Promise.resolve().then(() => {
          if (
            this.#disposed ||
            this.#lastRenderedSceneBinding?.sceneKey !== sceneKey ||
            this.#inlineRenameController.nodeId !== null ||
            this.#dragDropController.dragging
          ) {
            return
          }
          this.#latestModel?.actions?.expandNodes?.(ancestorIds)
        })
      }
    }
  }

  private revealSelectionInTreeOnDemand(): void {
    const model = this.#latestModel
    if (!model) {
      return
    }
    const selectedElementIds = this.#latestSelectionResolution?.selection.elementIds ?? []
    if (selectedElementIds.length === 0) {
      this.announceStatus("No active selection to reveal in layer tree.")
      return
    }
    const visibleNodeIds = new Set(this.#latestVisibleNodes.map((node) => node.id))
    const structuralIndex = this.getStructuralTreeIndex(model.tree)
    const plan = planCanvasSelectionReveal({
      tree: model.tree,
      structuralIndex,
      visibleNodeIds,
      selectedElementIds,
      editingGroupId: model.externalSelectionContext?.editingGroupId ?? null,
      filterActive: this.#rowFilterQuery.trim().length > 0,
      maxExpandAncestors: 12,
      maxAddedRows: 500,
    })

    if (plan.kind === "hiddenByFilter") {
      this.#pendingFilterHiddenNotice = "Selected item is hidden by active filter."
      this.announceStatus("Selection is hidden by the active filter.")
      this.requestRenderFromLatestModel()
      return
    }

    if (plan.kind === "guardrailBlocked") {
      if (plan.fallbackNodeId) {
        this.#pendingPassiveRevealNodeId = plan.fallbackNodeId
        this.requestRenderFromLatestModel()
      }
      this.announceStatus("Selection is inside a large collapsed group.")
      return
    }

    if (plan.kind === "reveal") {
      this.#pendingFilterHiddenNotice = null
      this.#pendingPassiveRevealNodeId = plan.targetNodeId
      if (plan.ancestorIdsToExpand.length > 0 && model.actions?.expandNodes) {
        model.actions.expandNodes(plan.ancestorIdsToExpand)
      } else {
        this.requestRenderFromLatestModel()
      }
      this.announceStatus("Revealed selection in layer tree.")
    }
  }

  private canFollowOnCanvas(actions: LayerManagerUiActions | undefined): boolean {
    if (!actions?.panElementsInDrawing || this.#lastRenderedSceneBinding?.state !== "live") {
      return false
    }
    const api = this.#host.getExcalidrawAPI?.() as
      | { readonly setViewport?: unknown; readonly scrollToContent?: unknown }
      | undefined
    if (typeof api?.setViewport === "function" || typeof api?.scrollToContent === "function") {
      return true
    }
    return this.#host.targetView === undefined && this.#host.getExcalidrawAPI === undefined
  }

  private toggleAutoReveal(): void {
    this.#autoRevealEnabled = !this.#autoRevealEnabled
    this.#mountedToolbar?.autoRevealToggleButton?.setAttribute?.(
      "aria-pressed",
      String(this.#autoRevealEnabled),
    )
    this.announceStatus(
      this.#autoRevealEnabled
        ? "Auto-reveal canvas selection enabled."
        : "Auto-reveal canvas selection disabled.",
    )
  }

  private canTeachShortcut(id: DiscoveryId): boolean {
    if (
      this.#lastRenderedSceneBinding?.state !== "live" ||
      !this.#renderedRowPreviewStateByNodeId.size
    )
      return false
    if (id === "preview.locator") return this.#selectionPreview.locatorVisible
    const button =
      id === "preview.selection"
        ? this.#mountedToolbar?.previewToggleButton
        : this.#mountedToolbar?.followCanvasToggleButton
    return !!button && !button.disabled
  }

  private toggleFollowOnCanvas(event?: KeyboardEvent): void {
    if (!this.canFollowOnCanvas(this.#latestModel?.actions)) {
      this.notify("Follow on canvas is unavailable in this Excalidraw version.")
      return
    }
    const enabled = this.#followCanvasController.toggle()
    this.#mountedToolbar?.followCanvasToggleButton?.setAttribute?.("aria-pressed", String(enabled))
    this.announceStatus(
      enabled ? "Follow on canvas enabled (keeps zoom)." : "Follow on canvas disabled.",
    )
    this.refreshSelectionPreviewFromLatestState()
    if (enabled && this.#focusedNodeId) {
      this.scheduleFollowForNodeId(this.#focusedNodeId)
    }
    if (event?.isTrusted && !event.repeat) this.#discovery.confirmed("canvas.follow")
  }

  private toggleBoardLocator(event: KeyboardEvent): void {
    const visible = this.#selectionPreview.locatorVisible
    const enabled = this.#selectionPreview.toggleLocator()
    this.announceStatus(enabled ? "Board locator shown." : "Board locator hidden.")
    this.refreshSelectionPreviewFromLatestState()
    if (
      event.isTrusted &&
      !event.repeat &&
      this.#lastRenderedSceneBinding?.state === "live" &&
      visible !== this.#selectionPreview.locatorVisible
    )
      this.#discovery.confirmed("preview.locator")
  }

  private scheduleFollowForNodeId(nodeId: string | null): void {
    if (!nodeId || !this.#followCanvasController.enabled || !this.#latestModel) {
      return
    }
    const structuralIndex = this.getStructuralTreeIndex(this.#latestModel.tree)
    const node = structuralIndex.nodeById.get(nodeId)
    if (!node || node.elementIds.length === 0) {
      return
    }
    this.#followCanvasController.schedule({
      nodeId,
      elementIds: node.elementIds,
      sceneKey: this.#lastRenderedSceneBinding?.sceneKey ?? "",
    })
  }

  private cancelLocatorCameraRefresh(): void {
    if (this.#locatorRafId !== null) {
      this.#locatorRafWindow?.cancelAnimationFrame?.(this.#locatorRafId)
      this.#locatorRafId = null
      this.#locatorRafWindow = null
    }
  }

  private clearCachedBoardElements(): void {
    this.#cachedBoardElements = null
    this.#cachedBoardElementsSceneVersion = null
    this.#cachedBoardElementsSceneKey = null
  }

  private readCachedBoardElements(
    sceneVersion: number,
    sceneKey: string,
  ): readonly RawExcalidrawElement[] | null {
    if (
      !this.#selectionPreview.locatorEnabled ||
      typeof this.#host.getViewElements !== "function"
    ) {
      return null
    }
    if (
      this.#cachedBoardElements !== null &&
      this.#cachedBoardElementsSceneVersion === sceneVersion &&
      this.#cachedBoardElementsSceneKey === sceneKey
    ) {
      return this.#cachedBoardElements
    }
    const rawElements = this.#host.getViewElements() ?? null
    this.#cachedBoardElements = rawElements
    this.#cachedBoardElementsSceneVersion = sceneVersion
    this.#cachedBoardElementsSceneKey = sceneKey
    return rawElements
  }

  private scheduleLocatorCameraRefresh(): void {
    if (this.#disposed || this.#locatorRafId !== null || !this.#contentRoot) {
      return
    }
    const ownerDocument = this.#contentRoot.ownerDocument
    const win = ownerDocument.defaultView ?? null
    const run = (): void => {
      this.#locatorRafId = null
      this.#locatorRafWindow = null
      if (this.#disposed || !this.#contentRoot || !this.#latestModel) {
        return
      }
      const rawElements = this.readCachedBoardElements(
        this.#latestModel.sceneVersion,
        this.#lastRenderedSceneBinding?.sceneKey ?? "",
      )
      if (!rawElements || rawElements.length === 0) {
        return
      }
      const api = this.#host.getExcalidrawAPI?.() as
        | {
            readonly getAppState?: () => Record<string, unknown> | undefined
            readonly getViewportOffsets?: () =>
              | { top?: number; bottom?: number; left?: number; right?: number }
              | undefined
          }
        | undefined
      const selectedIds = this.#latestSelectionResolution?.selection.elementIds ?? []
      const cursorNode = this.#focusedNodeId
        ? this.getStructuralTreeIndex(this.#latestModel.tree).nodeById.get(this.#focusedNodeId)
        : undefined
      this.#selectionPreview.updateLocatorOnly({
        ownerDocument,
        elements: rawElements,
        appState: api?.getAppState?.(),
        viewportOffsets: api?.getViewportOffsets?.() ?? null,
        selectedElementIds: selectedIds,
        cursorElementIds: cursorNode?.elementIds ?? [],
        canFocusInDrawing: this.canFocusSelectionInDrawing(this.#latestModel.actions),
        onFocusInDrawing: (elementIds) => {
          const actions = this.#latestModel?.actions
          const selection = this.#latestSelectionResolution?.selection
          if (actions && selection) {
            void this.focusSelectionInDrawing(actions, selection, elementIds)
          }
        },
      })
    }
    if (win && typeof win.requestAnimationFrame === "function") {
      this.#locatorRafWindow = win
      this.#locatorRafId = win.requestAnimationFrame(run)
    } else {
      run()
    }
  }

  private refreshSelectionPreviewFromLatestState(): void {
    if (!this.#latestModel || !this.#contentRoot || !this.#latestSelectionResolution) {
      return
    }
    const selectedNodes = resolveCurrentSidepanelSelectionNodes(this.#latestSelectionResolution)
    this.syncSelectionPreviewPayload({
      contentRoot: this.#contentRoot,
      ownerDocument: this.#contentRoot.ownerDocument,
      model: this.#latestModel,
      selectedElementIds: this.#latestSelectionResolution.selection.elementIds,
      selectedNodes,
    })
  }

  private canPreviewSelection(actions: LayerManagerUiActions | undefined): boolean {
    return (
      typeof actions?.exportSelectionPreviewSvg === "function" &&
      this.#lastRenderedSceneBinding?.state === "live"
    )
  }

  private toggleSelectionPreview(event?: KeyboardEvent): void {
    if (!this.canPreviewSelection(this.#latestModel?.actions)) {
      this.notify("Selection preview is unavailable in this Excalidraw version.")
      return
    }
    const enabled = this.#selectionPreview.toggle()
    this.#mountedToolbar?.previewToggleButton?.setAttribute?.("aria-pressed", String(enabled))
    this.announceStatus(enabled ? "Selection preview shown." : "Selection preview hidden.")
    this.refreshSelectionPreviewFromLatestState()
    if (event?.isTrusted && !event.repeat) this.#discovery.confirmed("preview.selection")
  }

  private syncSelectionPreviewPayload(input: {
    readonly contentRoot: HTMLElement
    readonly ownerDocument: Document
    readonly model: RenderViewModel
    readonly selectedElementIds: readonly string[]
    readonly selectedNodes: readonly LayerNode[]
  }): void {
    const canPreview = this.canPreviewSelection(input.model.actions)
    const structuralIndex = this.getStructuralTreeIndex(input.model.tree)
    const cursorNode = this.#focusedNodeId
      ? (structuralIndex.nodeById.get(this.#focusedNodeId) ?? null)
      : null
    const breadcrumbTargetId =
      input.selectedElementIds.length > 0
        ? (input.selectedNodes[0]?.id ?? null)
        : (cursorNode?.id ?? null)
    const breadcrumb = formatNodeBreadcrumb(breadcrumbTargetId, structuralIndex)
    const sceneKey = this.#lastRenderedSceneBinding?.sceneKey ?? ""
    const rawElements = this.readCachedBoardElements(input.model.sceneVersion, sceneKey)
    const api = this.#host.getExcalidrawAPI?.() as
      | {
          readonly getAppState?: () => Record<string, unknown> | undefined
          readonly getViewportOffsets?: () =>
            | { top?: number; bottom?: number; left?: number; right?: number }
            | undefined
        }
      | undefined

    this.#selectionPreview.sync({
      container: input.contentRoot,
      insertBeforeNode: this.#rowTreeRoot,
      ownerDocument: input.ownerDocument,
      selectedElementIds: input.selectedElementIds,
      selectedNodes: input.selectedNodes,
      cursorNode,
      breadcrumb,
      sceneVersion: input.model.sceneVersion,
      sceneKey: this.#lastRenderedSceneBinding?.sceneKey ?? "",
      canFocusInDrawing: this.canFocusSelectionInDrawing(input.model.actions),
      followActive: this.#followCanvasController.enabled,
      filterHiddenNotice: this.#pendingFilterHiddenNotice,
      onClearFilter: () => {
        this.clearRowFilterAndFocusRows()
      },
      ...(input.selectedElementIds.length > 0
        ? {
            onRevealInTree: () => {
              this.revealSelectionInTreeOnDemand()
            },
          }
        : {}),
      boardElements: rawElements,
      boardAppState: api?.getAppState?.(),
      boardViewportOffsets: api?.getViewportOffsets?.() ?? null,
      exportSvg: canPreview ? (input.model.actions?.exportSelectionPreviewSvg ?? null) : null,
      onFocusInDrawing: (explicitElementIds) => {
        const actions = this.#latestModel?.actions ?? input.model.actions
        const selection = this.#latestSelectionResolution?.selection
        if (actions && selection) {
          void this.focusSelectionInDrawing(actions, selection, explicitElementIds)
        }
      },
    })
  }

  private syncSelectionPreview(
    liveRenderRoot: SidepanelLiveRenderRoot,
    model: RenderViewModel,
    liveRenderState: SidepanelLiveRenderState,
  ): void {
    this.syncSelectionPreviewPayload({
      contentRoot: liveRenderRoot.contentRoot,
      ownerDocument: liveRenderRoot.ownerDocument,
      model,
      selectedElementIds: liveRenderState.resolvedSelection.elementIds,
      selectedNodes: liveRenderState.currentSelectedNodes,
    })
  }

  private renderLiveToolbar(
    container: HTMLElement,
    ownerDocument: Document,
    actions: LayerManagerUiActions | undefined,
    liveRenderState: SidepanelLiveRenderState,
  ): HTMLElement {
    return renderSidepanelToolbar({
      container,
      ownerDocument,
      hasActions: !!actions,
      selectedElementCount: liveRenderState.resolvedSelection.elementIds.length,
      reviewScopeActive: liveRenderState.rowFilter.active,
      ungroupLikeIssue: resolveStructuralSelectionIssue(liveRenderState.resolvedSelection),
      canFocusInDrawing: this.canFocusSelectionInDrawing(actions),
      canPreviewSelection: this.canPreviewSelection(actions),
      previewEnabled: this.#selectionPreview.enabled,
      autoRevealEnabled: this.#autoRevealEnabled,
      canFollowOnCanvas: this.canFollowOnCanvas(actions),
      followOnCanvasEnabled: this.#followCanvasController.enabled,
      canPersistTab: !!this.#host.persistSidepanelTab,
      didPersistTab: this.#didPersistTab,
      canCloseTab:
        this.#mountManager.mountCapabilities?.canClose ??
        (!!this.#host.closeSidepanelTab || !!this.#host.sidepanelTab?.close),
      canPersistLastMovePreference: this.#quickMovePersistenceService.canPersistSettings,
      persistLastMoveAcrossRestarts:
        this.#quickMovePersistenceService.persistLastMoveAcrossRestarts,
      createToolbarButton: (nextOwnerDocument, label, action) =>
        this.createToolbarButton(nextOwnerDocument, label, action),
      createToolbarIconButton: (nextOwnerDocument, icon, action) =>
        this.createIconActionButton(nextOwnerDocument, icon, action),
      onGroupSelected: async () => {
        if (!actions) {
          return
        }

        await this.#selectionActionController.groupSelected(
          actions,
          this.#latestSelectionResolution?.selection ?? liveRenderState.resolvedSelection,
        )
      },
      onReorderSelected: async (mode) => {
        if (!actions) {
          return
        }

        await this.#selectionActionController.reorderSelected(
          actions,
          this.#latestSelectionResolution?.selection ?? liveRenderState.resolvedSelection,
          mode,
        )
      },
      onUngroupLikeSelection: async () => {
        if (!actions) {
          return
        }

        await this.#selectionActionController.ungroupLikeSelection(
          actions,
          this.#latestSelectionResolution?.selection ?? liveRenderState.resolvedSelection,
        )
      },
      onFocusSelectionInDrawing: async () => {
        if (!actions) {
          return
        }

        await this.focusSelectionInDrawing(
          actions,
          this.#latestSelectionResolution?.selection ?? liveRenderState.resolvedSelection,
        )
      },
      onToggleSelectionPreview: async () => {
        this.toggleSelectionPreview()
      },
      onToggleAutoReveal: async () => {
        this.toggleAutoReveal()
      },
      onToggleFollowOnCanvas: async () => {
        this.toggleFollowOnCanvas()
      },
      onTogglePersistLastMoveAcrossRestarts: async (nextPreference) => {
        return await this.#quickMovePersistenceService.setPersistLastMoveAcrossRestarts(
          nextPreference,
        )
      },
      onNotify: (message) => {
        this.notify(message)
      },
      onPersistTab: () => {
        const persistedTab = this.#host.persistSidepanelTab?.()
        if (!persistedTab) {
          return false
        }

        this.#didPersistTab = true
        this.#mountManager.adoptPersistedTab(persistedTab)
        return true
      },
      onCloseTab: () => {
        if (this.#host.closeSidepanelTab) {
          this.#host.closeSidepanelTab()
        } else {
          this.#host.sidepanelTab?.close?.()
        }

        this.clearMountedOutput()
        this.dispose()
        this.lifecycle?.requestDispose()
      },
      onMountedControls: (controls) => {
        this.#mountedToolbar = controls
      },
    })
  }

  private renderLiveQuickMove(
    container: HTMLElement,
    ownerDocument: Document,
    actions: LayerManagerUiActions | undefined,
    liveRenderState: SidepanelLiveRenderState,
    existingRow?: HTMLDivElement | null,
  ): void {
    this.#mountedQuickMove = null
    renderSidepanelQuickMove({
      container,
      ownerDocument,
      hasActions: !!actions,
      selection: liveRenderState.resolvedSelection,
      reviewScope: {
        active: liveRenderState.rowFilter.active,
        matchingRowCount: liveRenderState.rowFilter.matchingRowCount,
        contextRowCount: liveRenderState.rowFilter.contextRowCount,
      },
      destinationProjection: liveRenderState.destinationProjection,
      lastQuickMoveDestination: this.#quickMovePersistenceService.lastQuickMoveDestination,
      recentQuickMoveDestinations: this.#quickMovePersistenceService.recentQuickMoveDestinations,
      quickPresetInlineMax: QUICK_PRESET_INLINE_MAX,
      lastMoveLabelMax: LAST_MOVE_LABEL_MAX,
      showShortcutHints: false,
      existingRow: existingRow ?? null,
      createToolbarButton: (nextOwnerDocument, label, action) =>
        this.createToolbarButton(nextOwnerDocument, label, action),
      onMoveSelectionToRoot: async (targetFrameId) => {
        if (!actions) {
          return
        }

        await this.#selectionActionController.moveSelectionToRoot(
          actions,
          this.#latestSelectionResolution?.selection ?? liveRenderState.resolvedSelection,
          targetFrameId,
        )
      },
      onApplyGroupPreset: async (preset) => {
        if (!actions) {
          return
        }

        await this.#selectionActionController.applyGroupPreset(
          actions,
          this.#latestSelectionResolution?.selection ?? liveRenderState.resolvedSelection,
          preset,
        )
      },
      onNotify: (message) => {
        this.notify(message)
      },
      onMountedControls: (controls) => {
        this.#mountedQuickMove = controls
      },
    })
  }

  private resolveStructuralNodeLocation(
    targetNodeId: string,
    nodes: readonly LayerNode[] = this.#latestModel?.tree ?? [],
    parentPath: readonly string[] = [],
    frameId: string | null = null,
  ): {
    readonly node: LayerNode
    readonly parentPath: readonly string[]
    readonly frameId: string | null
  } | null {
    for (const node of nodes) {
      const nodeFrameId = resolveFrameRowElementId(node) ?? node.frameId ?? frameId
      if (node.id === targetNodeId) {
        return {
          node,
          parentPath: [...parentPath],
          frameId: nodeFrameId,
        }
      }

      if (node.children.length === 0) {
        continue
      }

      const childParentPath =
        node.type === "group" && node.groupId ? [...parentPath, node.groupId] : parentPath
      const nestedMatch = this.resolveStructuralNodeLocation(
        targetNodeId,
        node.children,
        childParentPath,
        nodeFrameId,
      )
      if (nestedMatch) {
        return nestedMatch
      }
    }

    return null
  }

  private resolveQuickMoveShortcutTargets(selection: ResolvedSelection) {
    const latestStructuralTree = this.#latestModel?.tree ?? []
    const destinationProjection = this.getQuickMoveDestinationProjection(latestStructuralTree)

    return resolveQuickMoveShortcutTargets({
      frameResolution: selection.frameResolution,
      topLevelPresets: destinationProjection.topLevelPresets,
      lastQuickMoveDestination: projectQuickMoveDestination(
        this.#quickMovePersistenceService.lastQuickMoveDestination,
        destinationProjection.destinationByKey,
        destinationProjection.liveFrameIds,
      ),
      recentQuickMoveDestinations: projectQuickMoveDestinations(
        this.#quickMovePersistenceService.recentQuickMoveDestinations,
        destinationProjection.destinationByKey,
        destinationProjection.liveFrameIds,
      ),
      quickPresetInlineMax: QUICK_PRESET_INLINE_MAX,
    })
  }

  private async rememberStructuralMoveDestination(
    targetParentPath: readonly string[],
    targetFrameId: string | null,
  ): Promise<void> {
    if (targetParentPath.length === 0) {
      await this.setLastQuickMoveDestination({
        kind: "root",
        targetFrameId,
      })
      return
    }

    await this.setLastQuickMoveDestination({
      kind: "preset",
      preset: {
        key: makePresetKey(targetParentPath, targetFrameId),
        label: makePresetOptionLabel(targetParentPath),
        targetParentPath: [...targetParentPath],
        targetFrameId,
      },
    })
  }

  private async runSelectionReparentToPath(
    actions: LayerManagerUiActions,
    selection: ResolvedSelection,
    targetParentPath: readonly string[],
    targetFrameId: string | null,
  ) {
    if (selection.structuralMove) {
      return actions.reparentFromNodeIds({
        nodeIds: selection.structuralMove.nodeIds,
        sourceGroupId: selection.structuralMove.sourceGroupId,
        targetParentPath,
        targetFrameId,
      })
    }

    return actions.commands.reparent({
      elementIds: selection.elementIds,
      sourceGroupId: null,
      targetParentPath,
      targetFrameId,
    })
  }

  private async runAltStructuralMove(
    direction: "in" | "out",
    context: KeyboardShortcutContext,
  ): Promise<void> {
    if (direction === "in") {
      if (context.selection.elementIds.length === 0) {
        this.notify(
          "Keyboard move into group failed: select rows first, then focus a target group.",
        )
        return
      }

      const targetGroupNodeId = this.#focusedNodeId
      if (!targetGroupNodeId) {
        this.notify("Keyboard move into group failed: focus a target group row first.")
        return
      }

      const targetGroup = context.nodeById.get(targetGroupNodeId)
      if (!targetGroup || targetGroup.type !== "group" || !targetGroup.groupId) {
        this.notify("Keyboard move into group failed: focused row is not a group target.")
        return
      }

      if (context.selection.nodes.some((node) => node.id === targetGroupNodeId)) {
        this.notify(
          "Keyboard move into group failed: target group must differ from the current selection.",
        )
        return
      }

      const targetLocation = this.resolveStructuralNodeLocation(targetGroupNodeId)
      if (!targetLocation) {
        this.notify("Keyboard move into group failed: target group is stale.")
        return
      }

      const targetParentPath = [...targetLocation.parentPath, targetGroup.groupId]
      const targetFrameId = targetLocation.frameId
      const outcome = await this.runSelectionReparentToPath(
        context.actions,
        context.selection,
        targetParentPath,
        targetFrameId,
      )

      if (didInteractionApply(outcome)) {
        await this.rememberStructuralMoveDestination(targetParentPath, targetFrameId)
      }
      return
    }

    if (context.selection.elementIds.length > 0) {
      const selectionIssue = resolveStructuralSelectionIssue(context.selection)
      if (selectionIssue) {
        this.notify(`Move out of group failed: ${selectionIssue}`)
        return
      }

      const sourceNode = context.selection.nodes[0] ?? null
      if (!sourceNode) {
        this.notify("Move out of group failed: selected rows are unavailable.")
        return
      }

      const sourceLocation = this.resolveStructuralNodeLocation(sourceNode.id)
      if (!sourceLocation) {
        this.notify("Move out of group failed: selected rows are stale.")
        return
      }

      if (sourceLocation.parentPath.length === 0) {
        this.notify("Move out of group failed: selection is already at the outermost level.")
        return
      }

      const targetParentPath = sourceLocation.parentPath.slice(0, -1)
      const targetFrameId = context.selection.frameResolution.frameId ?? sourceLocation.frameId
      const outcome = await this.runSelectionReparentToPath(
        context.actions,
        context.selection,
        targetParentPath,
        targetFrameId,
      )

      if (didInteractionApply(outcome)) {
        await this.rememberStructuralMoveDestination(targetParentPath, targetFrameId)
      }
      return
    }

    const focusedNodeId = this.#focusedNodeId ?? context.visibleNodes[0]?.id ?? null
    if (!focusedNodeId) {
      this.notify("Keyboard move out of group failed: focused row is unavailable.")
      return
    }

    if (!this.#focusedNodeId) {
      this.#focusedNodeId = focusedNodeId
    }

    const focusedNode = context.nodeById.get(focusedNodeId)
    if (!focusedNode) {
      this.notify("Keyboard move out of group failed: focused row is stale.")
      return
    }

    const structuralMove = resolveFocusedNodeStructuralMove(focusedNode)
    if (!structuralMove) {
      this.notify("Keyboard move out of group failed: frame rows cannot be structurally moved.")
      return
    }

    const sourceLocation = this.resolveStructuralNodeLocation(focusedNode.id)
    if (!sourceLocation) {
      this.notify("Keyboard move out of group failed: focused row is stale.")
      return
    }

    if (sourceLocation.parentPath.length === 0) {
      this.notify(
        "Keyboard move out of group failed: focused row is already at the outermost level.",
      )
      return
    }

    const targetParentPath = sourceLocation.parentPath.slice(0, -1)
    const targetFrameId = focusedNode.frameId ?? sourceLocation.frameId ?? null
    const outcome = await context.actions.reparentFromNodeIds({
      nodeIds: structuralMove.nodeIds,
      sourceGroupId: structuralMove.sourceGroupId,
      targetParentPath,
      targetFrameId,
    })

    if (didInteractionApply(outcome)) {
      await this.rememberStructuralMoveDestination(targetParentPath, targetFrameId)
    }
  }

  private async runNumberedQuickMoveDestination(
    index: number,
    context: KeyboardShortcutContext,
  ): Promise<void> {
    const destination = this.resolveQuickMoveShortcutTargets(context.selection).find(
      (target) => target.digit === index,
    )?.destination

    if (!destination) {
      this.notify(`No move target is mapped to Alt+${index}.`)
      return
    }

    if (context.selection.elementIds.length > 0) {
      if (destination.kind === "root") {
        await this.#selectionActionController.moveSelectionToRoot(
          context.actions,
          context.selection,
          destination.targetFrameId,
        )
        return
      }

      await this.#selectionActionController.applyGroupPreset(
        context.actions,
        context.selection,
        destination.preset,
      )
      return
    }

    const focusedNodeId = this.#focusedNodeId ?? context.visibleNodes[0]?.id ?? null
    if (!focusedNodeId) {
      this.notify("Keyboard move failed: focused row is unavailable.")
      return
    }

    if (!this.#focusedNodeId) {
      this.#focusedNodeId = focusedNodeId
    }

    const focusedNode = context.nodeById.get(focusedNodeId)
    if (!focusedNode) {
      this.notify("Keyboard move failed: focused row is stale.")
      return
    }

    const structuralMove = resolveFocusedNodeStructuralMove(focusedNode)
    if (!structuralMove) {
      this.notify("Keyboard move failed: frame rows cannot be structurally moved.")
      return
    }

    if (destination.kind === "root") {
      const targetFrameId = destination.targetFrameId ?? focusedNode.frameId ?? null
      const outcome = await context.actions.reparentFromNodeIds({
        nodeIds: structuralMove.nodeIds,
        sourceGroupId: structuralMove.sourceGroupId,
        targetParentPath: [],
        targetFrameId,
      })

      if (didInteractionApply(outcome)) {
        await this.setLastQuickMoveDestination({
          kind: "root",
          targetFrameId,
        })
      }
      return
    }

    if (focusedNode.frameId !== destination.preset.targetFrameId) {
      this.notify("Keyboard move failed: focused row is in a different frame.")
      return
    }

    const outcome = await context.actions.reparentFromNodeIds({
      nodeIds: structuralMove.nodeIds,
      sourceGroupId: structuralMove.sourceGroupId,
      targetParentPath: destination.preset.targetParentPath,
      targetFrameId: destination.preset.targetFrameId,
    })

    if (didInteractionApply(outcome)) {
      await this.setLastQuickMoveDestination({
        kind: "preset",
        preset: destination.preset,
      })
    }
  }

  private renderLiveRows(
    liveRenderRoot: SidepanelLiveRenderRoot,
    actions: LayerManagerUiActions | undefined,
    liveRenderState: SidepanelLiveRenderState,
  ): void {
    const rows = this.createRowTreeRoot(liveRenderRoot.ownerDocument)
    this.#rowTreeRoot = rows
    this.#mountedActions = actions
    this.#emptyStateElement = null

    if (liveRenderState.visibleRowTree.length === 0) {
      this.clearVirtualScrollState()
      this.renderEmptyRowTreeState(rows, liveRenderState.rowFilter)
    } else {
      this.reconcileNodesIntoContainer(
        rows,
        liveRenderRoot.contentRoot,
        liveRenderState.visibleRowTree,
        liveRenderState.selectedNodeIds,
        actions,
        liveRenderState.rowFilter.matchKindByNodeId,
      )
    }

    this.syncRowTreeActiveDescendant(rows)
    // Attach populated row tree once so initial mount avoids per-row live DOM mutations.
    liveRenderRoot.contentRoot.appendChild(rows)
    this.focusPendingInlineRenameInputIfNeeded()
  }

  private reconcileLiveRows(
    liveRenderRoot: SidepanelLiveRenderRoot,
    actions: LayerManagerUiActions | undefined,
    liveRenderState: SidepanelLiveRenderState,
  ): void {
    const rows = this.#rowTreeRoot
    if (!rows || rows.parentElement !== liveRenderRoot.contentRoot) {
      this.renderLiveRows(liveRenderRoot, actions, liveRenderState)
      return
    }

    this.#mountedActions = actions
    if (liveRenderState.visibleRowTree.length === 0) {
      this.clearVirtualScrollState()
      if (typeof rows.replaceChildren === "function") {
        rows.replaceChildren()
      } else {
        for (const mounted of this.#renderedRowPreviewStateByNodeId.values()) {
          mounted.row.remove()
        }
      }
      this.clearRenderedRowPreviewState()
      this.renderEmptyRowTreeState(rows, liveRenderState.rowFilter)
    } else {
      if (this.#emptyStateElement) {
        this.#emptyStateElement.remove()
        this.#emptyStateElement = null
      }
      this.reconcileNodesIntoContainer(
        rows,
        liveRenderRoot.contentRoot,
        liveRenderState.visibleRowTree,
        liveRenderState.selectedNodeIds,
        actions,
        liveRenderState.rowFilter.matchKindByNodeId,
      )
    }

    this.syncRowTreeActiveDescendant(rows)
    this.focusPendingInlineRenameInputIfNeeded()
  }

  private syncRowTreeActiveDescendant(rows: HTMLDivElement): void {
    if (this.#focusedNodeId && this.#renderedRowPreviewStateByNodeId.has(this.#focusedNodeId)) {
      setTreeActiveDescendant(
        rows,
        this.#renderedRowPreviewStateByNodeId.get(this.#focusedNodeId)?.rowDomId ??
          this.resolveRowDomId(this.#focusedNodeId),
      )
    } else {
      setTreeActiveDescendant(rows, null)
    }
  }

  private focusPendingInlineRenameInputIfNeeded(): void {
    const renameState = this.#inlineRenameController.state
    if (!renameState) {
      return
    }
    const mounted = this.#renderedRowPreviewStateByNodeId.get(renameState.nodeId)
    const renameInput = mounted?.renameInputForAutofocus ?? null
    if (!renameInput) {
      return
    }
    this.#inlineRenameDomSession.setInput(renameInput)
    if (renameState.shouldAutofocusInput) {
      try {
        renameInput.focus()
      } catch {
        // no-op; best-effort autofocus
      }
      this.#inlineRenameController.markAutofocusHandled(renameState.nodeId)
    }
  }

  private createRowTreeRoot(ownerDocument: Document): HTMLDivElement {
    const rows = ownerDocument.createElement("div")
    rows.setAttribute?.("class", "lmx-tree")
    rows.style.display = "flex"
    rows.style.flexDirection = "column"
    rows.style.gap = "2px"
    rows.tabIndex = 0
    rows.role = "tree"
    rows.ariaLabel = "Layer rows"
    rows.ariaMultiSelectable = "true"
    return rows
  }

  private renderEmptyRowTreeState(
    rows: HTMLDivElement,
    rowFilter: ReturnType<typeof buildSidepanelVisibleRowTreeResult>,
  ): void {
    const nextText = rowFilter.active
      ? `No rows match “${this.#rowFilterQuery.trim()}”.`
      : "No layer rows available."
    if (this.#emptyStateElement?.parentElement === rows) {
      this.#emptyStateElement.textContent = nextText
      return
    }
    const emptyState = rows.ownerDocument.createElement("div")
    emptyState.style.opacity = "0.75"
    emptyState.style.fontSize = "11px"
    emptyState.style.padding = "6px 0"
    emptyState.textContent = nextText
    this.#emptyStateElement = emptyState
    rows.appendChild(emptyState)
  }

  private finalizeLiveRender(contentRoot: HTMLElement, patched: boolean): void {
    const focusTargetRoot = this.getFocusTargetRoot(contentRoot)
    if (focusTargetRoot) {
      this.autofocusContentRootIfNeeded(focusTargetRoot)
    }

    this.applyQuickMoveShortcutHintVisibility(this.#showQuickMoveShortcutHints)
    this.#lastRenderedDragDropHint = cloneDragDropHint(this.#dragDropController.dropHint)
    this.revealFocusedRowWithinComfortBandIfNeeded()
    this.revealPendingPassiveRowWithinComfortBandIfNeeded()
    if (!patched || this.#pendingFocusScrollSettlement > 0) {
      this.scheduleDeferredFocusedRowReveal(contentRoot)
    }
  }

  private renderRowFilterControls(
    container: HTMLElement,
    ownerDocument: Document,
    rowFilter: ReturnType<typeof buildSidepanelVisibleRowTreeResult>,
  ): void {
    const reuseFilter =
      this.#filterSection?.parentElement === container &&
      this.#filterControlsRow?.parentElement === this.#filterSection &&
      this.#filterInput?.parentElement === this.#filterControlsRow

    let section: HTMLDivElement
    let controls: HTMLDivElement
    let searchInput: HTMLInputElement

    if (reuseFilter && this.#filterSection && this.#filterControlsRow && this.#filterInput) {
      section = this.#filterSection
      controls = this.#filterControlsRow
      searchInput = this.#filterInput
      if (searchInput.value !== this.#rowFilterQuery) {
        searchInput.value = this.#rowFilterQuery
      }
    } else {
      section = ownerDocument.createElement("div")
      controls = ownerDocument.createElement("div")
      controls.setAttribute?.("class", "lmx-filter-controls")

      searchInput = ownerDocument.createElement("input")
      searchInput.type = "text"
      searchInput.setAttribute?.("class", "lmx-filter-input")
      searchInput.value = this.#rowFilterQuery
      searchInput.placeholder = "Search layer rows"
      searchInput.ariaLabel = "Search layer rows"
      searchInput.spellcheck = false

      searchInput.addEventListener("click", (event) => {
        event.stopPropagation()
      })

      searchInput.addEventListener("input", () => {
        this.updateRowFilterQuery(searchInput.value, true)
      })

      searchInput.addEventListener("keydown", (event) => {
        if (event.isComposing || event.keyCode === 229) {
          event.stopPropagation()
          return
        }

        if (localShortcut("filter", event.key) === "filter.clear") {
          event.preventDefault()
          event.stopPropagation()
          this.clearRowFilterAndFocusRows()
          return
        }

        event.stopPropagation()
      })

      controls.appendChild(searchInput)
      section.appendChild(controls)
      container.appendChild(section)

      this.#filterSection = section
      this.#filterControlsRow = controls
      this.#filterInput = searchInput
      this.#filterClearButton = null
      this.#filterReviewScopeHint = null
    }

    if (rowFilter.active) {
      if (!this.#filterClearButton || this.#filterClearButton.parentElement !== controls) {
        const clearButton = this.createToolbarButton(ownerDocument, "Clear filter", async () => {
          this.updateRowFilterQuery("", true)
        })
        controls.appendChild(clearButton)
        this.#filterClearButton = clearButton
      }
      if (!this.#filterReviewScopeHint || this.#filterReviewScopeHint.parentElement !== section) {
        const reviewScopeHint = ownerDocument.createElement("div")
        reviewScopeHint.id = `${this.#rowDomIdPrefix}-filter-scope-hint`
        reviewScopeHint.setAttribute?.("class", "lmx-filter-hint")
        reviewScopeHint.textContent =
          "Review scope only — move and toolbar commands still act on canonical selected rows."
        section.appendChild(reviewScopeHint)
        this.#filterReviewScopeHint = reviewScopeHint
      }
      searchInput.setAttribute?.("aria-describedby", this.#filterReviewScopeHint.id)

      let matchedCount = 0
      for (const kind of rowFilter.matchKindByNodeId.values()) {
        if (kind === "self") {
          matchedCount += 1
        }
      }
      const trimmedQuery = this.#rowFilterQuery.trim()
      const announcement =
        matchedCount === 0
          ? `No matching layers for "${trimmedQuery}".`
          : matchedCount === 1
            ? "Showing 1 matching layer."
            : `Showing ${matchedCount} matching layers.`
      if (this.#lastFilterStatusAnnouncement !== announcement) {
        this.#lastFilterStatusAnnouncement = announcement
        this.announceStatus(announcement)
      }
    } else {
      if (this.#filterClearButton) {
        this.#filterClearButton.remove()
        this.#filterClearButton = null
      }
      if (this.#filterReviewScopeHint) {
        this.#filterReviewScopeHint.remove()
        this.#filterReviewScopeHint = null
      }
      searchInput.removeAttribute?.("aria-describedby")
      if (this.#lastFilterStatusAnnouncement !== null) {
        this.#lastFilterStatusAnnouncement = null
        this.announceStatus("Filter cleared.")
      }
    }

    if (this.#shouldAutofocusRowFilterInput) {
      if (ownerDocument.activeElement !== searchInput) {
        try {
          searchInput.focus()
        } catch {
          // no-op; best-effort focus restoration for live filtering
        }
      }

      this.#shouldAutofocusRowFilterInput = false
    }
  }

  private updateRowFilterQuery(nextQuery: string, shouldAutofocusInput = false): void {
    this.#rowFilterQuery = nextQuery
    this.#shouldAutofocusRowFilterInput = shouldAutofocusInput
    this.requestRenderFromLatestModel()
  }

  private requestRowTreeAutofocus(): void {
    this.#shouldAutofocusRowFilterInput = false
    this.#focusOwnership.setShouldAutofocusContentRoot(true)
  }

  private clearRowFilterAndFocusRows(): void {
    this.#rowFilterQuery = ""
    this.#pendingFilterHiddenNotice = null
    this.requestRowTreeAutofocus()
    this.requestRenderFromLatestModel()
    this.focusContentRootBestEffort()
  }

  notify(message: string): void {
    this.announceStatus(message)
    const Notice = this.#host.obsidian?.Notice
    if (Notice) {
      new Notice(message)
      return
    }

    console.log(`[LMX] ${message}`)
  }

  dispose(): void {
    if (this.#disposed) return
    this.#disposed = true
    this.#hostSelectionBridge.invalidatePendingSelectionMirror()
    if (this.#contentRoot) {
      this.clearMountedOutput()
    }

    this.clearInteractiveBindings()
    this.#settingsWriteQueue.dispose()
    this.#rememberedDestinationReconcileActor.stop()
    this.#promptInteractionService.dispose()
    this.#inlineRenameController.dispose()
    this.#selectionPreview.dispose()
    this.#followCanvasController.dispose()
    this.cancelLocatorCameraRefresh()
    this.#mountManager.dispose()
    this.#focusOwnership.dispose()
    this.#latestModel = null
  }

  private resolveSelectedElementIds(
    snapshotSelectedIds: ReadonlySet<string>,
    options: {
      readonly trustProvidedSelection?: boolean
    } = {},
  ): readonly string[] {
    const snapshotSelection = [...snapshotSelectedIds]
    const selectionOverride = this.#selectionOverrideState?.elementIds ?? null
    const snapshotSelectionChanged = !haveSameIdsInSameOrder(
      snapshotSelection,
      this.#lastSnapshotSelectionIds,
    )

    if (
      options.trustProvidedSelection === true &&
      snapshotSelection.length > 0 &&
      !this.#hostSelectionBridge.hasPendingSelectionMirror()
    ) {
      this.#lastSnapshotSelectionIds = snapshotSelection
      return snapshotSelection
    }

    if (
      snapshotSelectionChanged &&
      snapshotSelection.length > 0 &&
      !this.#hostSelectionBridge.hasPendingSelectionMirror()
    ) {
      const clearSelectionOverride =
        !!selectionOverride && !haveSameIds(selectionOverride, snapshotSelection)

      if (clearSelectionOverride) {
        this.#hostSelectionBridge.invalidatePendingSelectionMirror()
        this.#selectionOverrideState = null
      }
      this.#lastSnapshotSelectionIds = snapshotSelection

      this.debugInteraction("selection resolution", {
        source: clearSelectionOverride
          ? "snapshotSupersedesStaleOverride"
          : "snapshotChangePreferred",
        snapshotSize: snapshotSelection.length,
        overrideSize: selectionOverride?.length ?? 0,
        resolvedSize: snapshotSelection.length,
        clearSelectionOverride,
        ...this.buildHostViewDebugPayload(),
      })

      return snapshotSelection
    }

    const hostViewEnsureResult = ensureHostViewContextState(this.#host)

    const result = reconcileSelectedElementIds({
      snapshotSelection,
      selectionOverride,
      ...(this.#host.getViewSelectedElements
        ? {
            getViewSelectedElements: () => {
              return this.#host.getViewSelectedElements?.() ?? []
            },
          }
        : {}),
      hasSelectionBridge: !!this.#host.selectElementsInView,
      hasPendingSelectionMirror: this.#hostSelectionBridge.hasPendingSelectionMirror(),
      hostViewRebound: hostViewEnsureResult.rebound,
      ensureHostViewContext: () => hostViewEnsureResult.ok,
    })

    if (result.clearSelectionOverride) {
      this.#hostSelectionBridge.invalidatePendingSelectionMirror()
      this.#selectionOverrideState = null
    }

    if (result.readErrorMessage) {
      this.debugInteraction("selection read failed", {
        errorMessage: result.readErrorMessage,
        ...this.buildHostViewDebugPayload(),
      })
    }

    this.debugInteraction("selection resolution", {
      source: result.source,
      snapshotSize: snapshotSelection.length,
      overrideSize: selectionOverride?.length ?? 0,
      resolvedSize: result.resolvedSelection.length,
      clearSelectionOverride: result.clearSelectionOverride,
      ...this.buildHostViewDebugPayload(),
    })

    this.#lastSnapshotSelectionIds = snapshotSelection
    return result.resolvedSelection
  }

  private autofocusContentRootIfNeeded(contentRoot: HTMLElement): void {
    this.#focusOwnership.autofocusContentRootIfNeeded(contentRoot, isTextInputTarget)
  }

  private async setLastQuickMoveDestination(
    destination: LastQuickMoveDestination | null,
  ): Promise<boolean> {
    const persisted =
      await this.#quickMovePersistenceService.setLastQuickMoveDestination(destination)

    if (!persisted) {
      this.notify("Last move destination reverted because persistence failed.")
    }

    return persisted
  }

  private buildRememberedDestinationCandidate(
    destinationProjection: ReturnType<typeof buildSidepanelQuickMoveDestinationProjection>,
  ): {
    readonly lastQuickMoveDestination: LastQuickMoveDestination | null
    readonly recentQuickMoveDestinations: readonly LastQuickMoveDestination[]
  } {
    return {
      lastQuickMoveDestination: projectQuickMoveDestination(
        this.#quickMovePersistenceService.lastQuickMoveDestination,
        destinationProjection.destinationByKey,
        destinationProjection.liveFrameIds,
      ),
      recentQuickMoveDestinations: projectQuickMoveDestinations(
        this.#quickMovePersistenceService.recentQuickMoveDestinations,
        destinationProjection.destinationByKey,
        destinationProjection.liveFrameIds,
      ),
    }
  }

  private scheduleRememberedDestinationReconciliation(
    destinationProjection: ReturnType<typeof buildSidepanelQuickMoveDestinationProjection>,
  ): void {
    this.#rememberedDestinationReconcileActor.send({
      type: "PROJECTION_UPDATED",
      candidate: this.buildRememberedDestinationCandidate(destinationProjection),
    })
  }

  private debugLifecycle(message: string, payload?: Record<string, unknown>): void {
    traceHostContextLifecycleEvent("renderer", message, payload)
  }

  private isInteractionDebugEnabled(): boolean {
    const runtime = globalThis as Record<string, unknown>
    return runtime[SIDEPANEL_INTERACTION_DEBUG_FLAG] === true
  }

  private debugInteraction(message: string, payload?: Record<string, unknown>): void {
    if (!this.isInteractionDebugEnabled()) {
      return
    }

    if (payload) {
      console.log(`[LMX:interaction] ${message}`, payload)
      return
    }

    console.log(`[LMX:interaction] ${message}`)
  }

  private attachOwnerDocumentKeyCapture(ownerDocument: Document): void {
    if (this.#ownerDocumentWithKeyCapture === ownerDocument) {
      return
    }

    this.detachOwnerDocumentKeyCapture()

    const addEventListener = (
      ownerDocument as unknown as {
        readonly addEventListener?: (
          type: string,
          listener: EventListenerOrEventListenerObject,
          options?: boolean | AddEventListenerOptions,
        ) => void
      }
    ).addEventListener

    if (!addEventListener) {
      return
    }

    addEventListener.call(ownerDocument, "keydown", this.#documentKeydownHandler as EventListener, {
      capture: true,
    })
    addEventListener.call(
      ownerDocument,
      "keypress",
      this.#documentKeypressHandler as EventListener,
      {
        capture: true,
      },
    )
    addEventListener.call(ownerDocument, "keyup", this.#documentKeyupHandler as EventListener, {
      capture: true,
    })
    this.#ownerDocumentWithKeyCapture = ownerDocument
    this.#releaseStylesheet?.()
    this.#releaseStylesheet = acquireSidepanelStylesheet(ownerDocument)
  }

  private detachOwnerDocumentKeyCapture(): void {
    this.#releaseStylesheet?.()
    this.#releaseStylesheet = null
    const ownerDocument = this.#ownerDocumentWithKeyCapture
    if (!ownerDocument) {
      return
    }

    const removeEventListener = (
      ownerDocument as unknown as {
        readonly removeEventListener?: (
          type: string,
          listener: EventListenerOrEventListenerObject,
          options?: boolean | EventListenerOptions,
        ) => void
      }
    ).removeEventListener

    if (removeEventListener) {
      removeEventListener.call(
        ownerDocument,
        "keydown",
        this.#documentKeydownHandler as EventListener,
        {
          capture: true,
        },
      )
      removeEventListener.call(
        ownerDocument,
        "keypress",
        this.#documentKeypressHandler as EventListener,
        {
          capture: true,
        },
      )
      removeEventListener.call(
        ownerDocument,
        "keyup",
        this.#documentKeyupHandler as EventListener,
        {
          capture: true,
        },
      )
    }

    this.#ownerDocumentWithKeyCapture = null
  }

  private markPendingFocusScrollSettlement(): void {
    this.#pendingFocusScrollSettlement += 1
    Promise.resolve()
      .then(() => Promise.resolve())
      .then(() => {
        this.#pendingFocusScrollSettlement = Math.max(0, this.#pendingFocusScrollSettlement - 1)
      })
  }

  private clearRenderedRowPreviewState(): void {
    this.#renderedRowPreviewStateByNodeId.clear()
    this.#lastRenderedDragDropHint = null
  }

  private handleSidepanelFocus(): void {
    const sceneBinding = resolveSceneBindingFromHost(this.#host)
    const hostViewContext = describeHostViewContext(this.#host)
    const preserveSidepanelFocus =
      sceneBinding.state === "live" && !sceneBinding.shouldAttemptRebind
    this.debugLifecycle("sidepanel onFocus received", {
      sceneBindingSource: sceneBinding.source,
      sceneBindingState: sceneBinding.state,
      sceneBindingRefreshKey: sceneBinding.refreshKey,
      sceneBindingShouldAttemptRebind: sceneBinding.shouldAttemptRebind,
      preserveSidepanelFocus,
      activeFilePath: hostViewContext.activeFilePath,
      activeLeafIdentity: hostViewContext.activeWorkspaceLeafIdentity,
      activeViewType: hostViewContext.activeWorkspaceViewType,
      targetViewIdentity: hostViewContext.targetViewIdentity,
      targetViewFilePath: hostViewContext.targetViewFilePath,
      hostEligible: hostViewContext.hostEligible,
    })
    this.syncFocusOwnershipHostAuthority(sceneBinding)
    this.runWithCurrentHostViewChangeFocusPreservation(preserveSidepanelFocus, () => {
      this.requestRenderFromLatestModel()
    })
  }

  private clearInteractiveBindings(): void {
    this.#keyboardHelp.reset()
    this.#selectionPreview.reset()
    this.#followCanvasController.resetForContextBoundary()
    this.cancelLocatorCameraRefresh()
    this.#pendingPassiveRevealNodeId = null
    this.#pendingFilterHiddenNotice = null
    this.#lastLocalSelectionMirrorKey = null
    this.#lastAutoRevealExternalSeq = 0
    this.#cachedStructuralTreeIndex = null
    this.clearCachedBoardElements()
    this.#statusHeader = null
    this.#statusLiveRegion = null
    this.#lastFilterStatusAnnouncement = null
    this.#filterSection = null
    this.#filterControlsRow = null
    this.#filterInput = null
    this.#filterClearButton = null
    this.#filterReviewScopeHint = null
    this.#emptyStateElement = null
    this.#mountedToolbar = null
    this.#mountedQuickMove = null
    this.#mountedActions = undefined
    this.#latestVisibleNodes = []
    this.#inlineRenameDomSession.clear()
    this.#contentRoot?.removeEventListener("keydown", this.#contentKeydownHandler)
    this.#contentRoot?.removeEventListener("focusout", this.#contentFocusOutHandler)
    this.#contentRoot?.removeEventListener("focusin", this.#contentFocusInHandler)
    this.#contentRoot?.removeEventListener("pointerdown", this.#contentPointerDownHandler)
    this.detachOwnerDocumentKeyCapture()
    this.#contentRoot = null
    this.#rowTreeRoot = null
    this.#mountedToolbar = null
    this.#mountedQuickMove = null
    this.#mountedActions = undefined
    this.#quickMoveShortcutHintsRendered = false
    this.clearVirtualScrollState()
    this.clearRenderedRowPreviewState()
    this.#keyboardContext = null
    this.#focusedNodeId = null
    this.#selectionOverrideState = null
    this.#selectionAnchorNodeId = null
    this.#latestSelectionResolution = null
    this.#lastSnapshotSelectionIds = []
    this.#lastHandledContentKeydownEvent = null
    this.#pendingFocusedRowRevealNodeId = null
    this.#pendingFocusScrollSettlement = 0
    this.#showQuickMoveShortcutHints = false
    this.#quickMoveShortcutHintsRendered = false
    this.#cachedRowFilterResult = null
    this.#cachedQuickMoveDestinationProjection = null
    this.#focusOwnership.reset()
    this.#inlineRenameController.clear()
    this.#dragDropController.clear()
  }

  private clearMountedOutput(): void {
    this.#showQuickMoveShortcutHints = false

    const sidepanelTab = this.#host.sidepanelTab
    const contentRoot = this.#contentRoot
    const attachedRootParent = contentRoot?.parentElement as HTMLElement | null

    if (contentRoot?.remove) {
      contentRoot.remove()
      return
    }

    if (attachedRootParent) {
      attachedRootParent.innerHTML = ""
      return
    }

    if (sidepanelTab?.contentEl) {
      sidepanelTab.contentEl.innerHTML = ""
      return
    }

    sidepanelTab?.setContent?.("")
  }

  private syncFocusOwnershipHostAuthority(
    sceneBinding: SidepanelSceneBinding = resolveSceneBindingFromHost(this.#host),
  ): void {
    this.#focusOwnership.setHostDocumentAuthority(
      sceneBinding.state === "live" && !sceneBinding.shouldAttemptRebind,
    )
  }

  private resolveInactiveHostPresentation(hostViewContext: SidepanelHostViewContextDescription): {
    readonly title: string
    readonly detail: string
    readonly hint: string
  } {
    if (hostViewContext.activeWorkspaceDefinitelyInactive) {
      return {
        title: "Layer Manager inactive",
        detail: "Active leaf is not Excalidraw.",
        hint: "Focus an Excalidraw view to resume live Layer Manager interaction.",
      }
    }

    if (
      hostViewContext.activeFileMetadataAvailable &&
      hostViewContext.activeFileExcalidrawCapable === false
    ) {
      return {
        title: "Layer Manager inactive",
        detail: "Active leaf is not Excalidraw.",
        hint: "Focus an Excalidraw view to resume live Layer Manager interaction.",
      }
    }

    if (
      hostViewContext.targetViewMetadataAvailable &&
      hostViewContext.targetViewExcalidrawCapable === false
    ) {
      return {
        title: "Layer Manager inactive",
        detail: "Bound host view is not Excalidraw.",
        hint: "Focus an Excalidraw view to resume live Layer Manager interaction.",
      }
    }

    return {
      title: "Layer Manager unbound",
      detail: "No active Excalidraw view is currently bound.",
      hint: "Focus an Excalidraw view to resume live Layer Manager interaction.",
    }
  }

  private renderInactiveHostState(
    hostViewContext: SidepanelHostViewContextDescription,
    model: RenderViewModel,
  ): void {
    const presentation = this.resolveInactiveHostPresentation(hostViewContext)
    this.debugLifecycle("rendering inactive sidepanel state", {
      title: presentation.title,
      detail: presentation.detail,
      activeFilePath: hostViewContext.activeFilePath,
      activeLeafIdentity: hostViewContext.activeWorkspaceLeafIdentity,
      activeViewType: hostViewContext.activeWorkspaceViewType,
      targetViewIdentity: hostViewContext.targetViewIdentity,
      targetViewFilePath: hostViewContext.targetViewFilePath,
      hostEligible: hostViewContext.hostEligible,
    })
    this.resetForInactiveHostState()

    const contentRoot = this.ensureContentRoot()
    if (!contentRoot) {
      this.#fallbackRenderer.render({
        ...model,
        tree: [],
        selectedIds: new Set<string>(),
      })
      return
    }

    const ownerDocument = contentRoot.ownerDocument
    contentRoot.innerHTML = ""
    this.#rowTreeRoot = null

    const statusCard = ownerDocument.createElement("div")
    statusCard.style.display = "flex"
    statusCard.style.flexDirection = "column"
    statusCard.style.gap = "6px"
    statusCard.style.padding = "10px"
    statusCard.style.border = "1px solid rgba(127, 127, 127, 0.35)"
    statusCard.style.borderRadius = "8px"
    statusCard.style.background = "rgba(127, 127, 127, 0.08)"

    const title = ownerDocument.createElement("div")
    title.textContent = presentation.title
    title.style.fontSize = "12px"
    title.style.fontWeight = "600"

    const detail = ownerDocument.createElement("div")
    detail.textContent = presentation.detail
    detail.style.fontSize = "11px"
    detail.style.lineHeight = "1.4"

    const hint = ownerDocument.createElement("div")
    hint.textContent = presentation.hint
    hint.style.fontSize = "11px"
    hint.style.lineHeight = "1.4"
    hint.style.opacity = "0.85"

    statusCard.appendChild(title)
    statusCard.appendChild(detail)
    statusCard.appendChild(hint)
    contentRoot.appendChild(statusCard)
  }

  private ensureContentRoot(): HTMLElement | null {
    const mountPreparation = this.#mountManager.prepareMount({
      resolveExistingContentRoot: () => this.#contentRoot,
      onSetContentFailure: () => {
        this.notify("Failed to attach Layer Manager content to sidepanel tab.")
      },
    })

    // prepareMount may synchronously open the host tab and invoke terminal
    // close. Never attach a root or document listeners after that callback.
    if (this.#disposed || mountPreparation.status !== "ready") {
      return null
    }

    const { mountStrategy, ownerDocument } = mountPreparation

    if (!this.#contentRoot || this.#contentRoot.ownerDocument !== ownerDocument) {
      this.#contentRoot?.removeEventListener("keydown", this.#contentKeydownHandler)
      this.#contentRoot?.removeEventListener("focusout", this.#contentFocusOutHandler)
      this.#contentRoot?.removeEventListener("focusin", this.#contentFocusInHandler)
      this.#contentRoot?.removeEventListener("pointerdown", this.#contentPointerDownHandler)
      this.#focusOwnership.cancelPendingFocusOut()

      const nextContentRoot = ownerDocument.createElement("div")
      nextContentRoot.id = SIDEPANEL_ROOT_ID
      nextContentRoot.style.display = "flex"
      nextContentRoot.style.flexDirection = "column"
      nextContentRoot.style.gap = "6px"
      nextContentRoot.style.padding = "8px"
      nextContentRoot.tabIndex = 0
      nextContentRoot.addEventListener("keydown", this.#contentKeydownHandler)
      nextContentRoot.addEventListener("focusout", this.#contentFocusOutHandler)
      nextContentRoot.addEventListener("focusin", this.#contentFocusInHandler)
      nextContentRoot.addEventListener("pointerdown", this.#contentPointerDownHandler)

      this.attachOwnerDocumentKeyCapture(ownerDocument)
      this.#contentRoot = nextContentRoot
      this.#focusOwnership.setShouldAutofocusContentRoot(true)
    }

    this.attachOwnerDocumentKeyCapture(ownerDocument)

    const attached = mountStrategy.attach(this.#contentRoot)
    if (this.#disposed || !this.#mountManager.finalizeMountAttach(attached)) {
      return null
    }

    return this.#contentRoot
  }

  private requestRenderFromLatestModel(): void {
    if (this.#latestModel) {
      this.render(this.#latestModel)
    }
  }

  private requestDragDropPreviewRender(): void {
    if (this.refreshRenderedDragDropPreview()) {
      return
    }

    this.requestRenderFromLatestModel()
  }

  private refreshRenderedDragDropPreview(): boolean {
    const rowTreeRoot = this.#rowTreeRoot
    if (!rowTreeRoot) {
      return false
    }

    const nextHint = cloneDragDropHint(this.#dragDropController.dropHint)
    if (haveSameDragDropHint(this.#lastRenderedDragDropHint, nextHint)) {
      return true
    }

    if (nextHint && !this.#renderedRowPreviewStateByNodeId.has(nextHint.nodeId)) {
      return false
    }

    const affectedNodeIds = new Set<string>()
    if (this.#lastRenderedDragDropHint) {
      affectedNodeIds.add(this.#lastRenderedDragDropHint.nodeId)
    }
    if (nextHint) {
      affectedNodeIds.add(nextHint.nodeId)
    }

    for (const nodeId of affectedNodeIds) {
      const renderedRow = this.#renderedRowPreviewStateByNodeId.get(nodeId)
      if (!renderedRow) {
        continue
      }

      if (!rowTreeRoot.contains(renderedRow.row)) {
        return false
      }

      this.updateRenderedRowPreview(renderedRow, nextHint?.nodeId === nodeId ? nextHint : null)
    }

    this.#lastRenderedDragDropHint = nextHint
    return true
  }

  private updateRenderedRowPreview(
    renderedRow: RenderedRowPreviewState,
    activeDropHint: DragDropHint | null,
  ): void {
    renderedRow.dirtyFromLivePreview = true
    const dropHintKind = resolveSidepanelRowDropHintKind(activeDropHint)

    applyRenderedRowPreviewShellState(renderedRow.row, {
      node: renderedRow.node,
      nodeVisualState: renderedRow.nodeVisualState,
      filterMatchKind: renderedRow.filterMatchKind,
      selected: renderedRow.selected,
      dropHintKind,
    })

    if (!activeDropHint || !dropHintKind) {
      if (renderedRow.dropHintAssistiveLabel) {
        renderedRow.dropHintAssistiveLabel.textContent = ""
        renderedRow.dropHintAssistiveLabel.style.display = "none"
      }
      if (renderedRow.dropHintIndicator) {
        renderedRow.dropHintIndicator.textContent = ""
        renderedRow.dropHintIndicator.style.display = "none"
      }
      return
    }

    const assistiveLabel =
      renderedRow.dropHintAssistiveLabel ??
      findRenderedRowDropHintAssistiveLabel(renderedRow.row) ??
      this.createDropHintAssistiveLabel(renderedRow.row)

    assistiveLabel.textContent = this.describeDropHint(
      activeDropHint,
      renderedRow.node,
      this.resolveDropTargetForNode(
        renderedRow.node,
        renderedRow.branchContext,
        renderedRow.siblingIndex,
      ),
    )
    assistiveLabel.style.display = ""
    renderedRow.dropHintAssistiveLabel = assistiveLabel

    const visibleIndicatorText = resolveVisibleDropHintIndicatorText(
      activeDropHint,
      renderedRow.node,
    )
    if (!visibleIndicatorText) {
      if (renderedRow.dropHintIndicator) {
        renderedRow.dropHintIndicator.textContent = ""
        renderedRow.dropHintIndicator.style.display = "none"
      }
      return
    }

    const indicator = renderedRow.dropHintIndicator ?? this.createDropHintIndicator(renderedRow.row)
    indicator.textContent = visibleIndicatorText
    indicator.style.display = "inline-flex"
    renderedRow.dropHintIndicator = indicator
  }

  private createDropHintAssistiveLabel(row: HTMLDivElement): HTMLSpanElement {
    const assistiveLabel = row.ownerDocument.createElement("span")
    styleDropHintAssistiveLabel(assistiveLabel)
    row.appendChild(assistiveLabel)
    return assistiveLabel
  }

  private createDropHintIndicator(row: HTMLDivElement): HTMLSpanElement {
    const indicator = row.ownerDocument.createElement("span")
    styleVisibleDropHintIndicator(indicator)
    row.appendChild(indicator)
    return indicator
  }

  private resetForViewContextBoundary(): void {
    this.#keyboardHelp.reset()
    this.#selectionPreview.reset()
    this.#followCanvasController.resetForContextBoundary()
    this.cancelLocatorCameraRefresh()
    this.#pendingPassiveRevealNodeId = null
    this.#pendingFilterHiddenNotice = null
    this.#lastLocalSelectionMirrorKey = null
    this.#lastAutoRevealExternalSeq = 0
    this.#cachedStructuralTreeIndex = null
    this.clearCachedBoardElements()
    this.#statusHeader = null
    this.#statusLiveRegion = null
    this.#lastFilterStatusAnnouncement = null
    this.#filterSection = null
    this.#filterControlsRow = null
    this.#filterInput = null
    this.#filterClearButton = null
    this.#filterReviewScopeHint = null
    this.#emptyStateElement = null
    this.#rowTreeRoot = null
    this.#mountedToolbar = null
    this.#mountedQuickMove = null
    this.#mountedActions = undefined
    this.#latestVisibleNodes = []
    this.#inlineRenameDomSession.clear()
    this.#hostSelectionBridge.invalidatePendingSelectionMirror()
    this.cancelDeferredFocusRestore()
    this.#keyboardContext = null
    this.#focusedNodeId = null
    this.#selectionOverrideState = null
    this.#selectionAnchorNodeId = null
    this.#latestSelectionResolution = null
    this.#lastSnapshotSelectionIds = []
    this.#pendingFocusedRowRevealNodeId = null
    this.#pendingFocusScrollSettlement = 0
    this.#showQuickMoveShortcutHints = false
    this.#quickMoveShortcutHintsRendered = false
    this.#rowFilterQuery = ""
    this.#shouldAutofocusRowFilterInput = false
    this.#cachedRowFilterResult = null
    this.#cachedQuickMoveDestinationProjection = null
    this.#lastHandledContentKeydownEvent = null
    this.#keyboardSuppressedUntilMs = 0
    this.clearVirtualScrollState()
    this.clearRenderedRowPreviewState()
    this.#inlineRenameController.clear()
    this.#dragDropController.clear()
    this.#focusOwnership.reset()
  }

  private shouldPreserveSidepanelFocusAcrossHostViewContextChange(): boolean {
    if (this.#preserveSidepanelFocusForCurrentHostViewChange) {
      return true
    }

    const contentRoot = this.#contentRoot
    if (!contentRoot) {
      return false
    }

    const activeElement = contentRoot.ownerDocument.activeElement
    return !!(activeElement && contentRoot.contains(activeElement as HTMLElement))
  }

  private runWithCurrentHostViewChangeFocusPreservation<T>(
    preserveSidepanelFocus: boolean,
    action: () => T,
  ): T {
    const previous = this.#preserveSidepanelFocusForCurrentHostViewChange
    this.#preserveSidepanelFocusForCurrentHostViewChange = preserveSidepanelFocus

    try {
      return action()
    } finally {
      this.#preserveSidepanelFocusForCurrentHostViewChange = previous
    }
  }

  private resetForHostViewContextChange(preserveSidepanelFocus: boolean): void {
    this.resetForViewContextBoundary()

    if (preserveSidepanelFocus) {
      this.requestRowTreeAutofocus()
      return
    }

    this.#focusOwnership.setShouldAutofocusContentRoot(false)
  }

  private resetForInactiveHostState(): void {
    this.resetForViewContextBoundary()
  }

  private reconcileHostViewContextBeforeRender(sceneBinding: SidepanelSceneBinding): void {
    if (this.#lastRenderedSceneBinding === null) {
      return
    }

    if (this.#lastRenderedSceneBinding.refreshKey === sceneBinding.refreshKey) {
      return
    }

    const preserveSidepanelFocus = this.shouldPreserveSidepanelFocusAcrossHostViewContextChange()
    this.resetForHostViewContextChange(preserveSidepanelFocus)

    this.debugInteraction("host view context changed", {
      previousSceneBindingRefreshKey: this.#lastRenderedSceneBinding.refreshKey,
      nextSceneBindingRefreshKey: sceneBinding.refreshKey,
      previousSceneBindingSource: this.#lastRenderedSceneBinding.source,
      nextSceneBindingSource: sceneBinding.source,
      previousSceneBindingState: this.#lastRenderedSceneBinding.state,
      nextSceneBindingState: sceneBinding.state,
      preserveSidepanelFocus,
      ...this.buildHostViewDebugPayload(),
    })
  }

  private getRowFilterResult(
    structuralTree: readonly LayerNode[],
  ): ReturnType<typeof buildSidepanelVisibleRowTreeResult> {
    const cached = this.#cachedRowFilterResult
    if (
      cached &&
      cached.structuralTree === structuralTree &&
      cached.query === this.#rowFilterQuery
    ) {
      return cached.result
    }

    const result = buildSidepanelVisibleRowTreeResult(structuralTree, this.#rowFilterQuery)
    this.#cachedRowFilterResult = {
      structuralTree,
      query: this.#rowFilterQuery,
      result,
    }
    return result
  }

  private getQuickMoveDestinationProjection(
    tree: readonly LayerNode[],
  ): ReturnType<typeof buildSidepanelQuickMoveDestinationProjection> {
    const cached = this.#cachedQuickMoveDestinationProjection
    if (cached && cached.tree === tree) {
      return cached.projection
    }

    const projection = buildSidepanelQuickMoveDestinationProjection(
      tree,
      QUICK_PRESET_TOTAL_MAX,
      ALL_DESTINATION_TOTAL_MAX,
    )
    this.#cachedQuickMoveDestinationProjection = {
      tree,
      projection,
    }
    return projection
  }

  private resolveSelection(
    tree: readonly LayerNode[],
    selectedElementIds: readonly string[],
  ): SidepanelSelectionResolution {
    return resolveSidepanelSelection({
      tree,
      selectedElementIds,
      selectionOverride: this.#selectionOverrideState,
    })
  }

  private setSelectionOverrideState(
    selectionOverride: SidepanelSelectionOverrideState | null,
  ): void {
    if (!selectionOverride) {
      this.#hostSelectionBridge.invalidatePendingSelectionMirror()
    }

    this.#selectionOverrideState = selectionOverride

    if (!selectionOverride) {
      this.debugInteraction("selection override cleared")
      return
    }

    this.debugInteraction("selection override updated", {
      size: selectionOverride.elementIds.length,
      nodeRefCount: selectionOverride.nodeRefs?.length ?? 0,
    })
  }

  private setSelectionOverride(elementIds: readonly string[] | null): void {
    if (!elementIds) {
      this.setSelectionOverrideState(null)
      return
    }

    this.setSelectionOverrideState({
      elementIds: [...elementIds],
      nodeRefs: elementIds.length === 0 ? [] : null,
    })
  }

  private setSelectionOverrideFromNodes(
    elementIds: readonly string[],
    nodes: readonly LayerNode[],
  ): void {
    if (elementIds.length === 0 || nodes.length === 0) {
      this.setSelectionOverride(elementIds)
      return
    }

    const nodeRefs = nodes.map((node) => makeSidepanelSelectionNodeRef(node))
    this.setSelectionOverrideState({
      elementIds: [...elementIds],
      nodeRefs,
    })
  }

  private buildHostViewDebugPayload(): Record<string, unknown> {
    return {
      ...describeHostViewContext(this.#host),
    }
  }

  private applyResolvedRowSelectionGesture(input: RowSelectionGesture): void {
    this.#selectionAnchorNodeId = input.anchorNodeId

    if (input.selectedNodes.length > 0) {
      this.setSelectionOverrideFromNodes(input.selectedElementIds, input.selectedNodes)
    } else {
      this.setSelectionOverride([])
    }

    this.debugInteraction("row selection gesture", {
      source: input.source,
      ...resolveRowSelectionDebugSemantics(input.source),
      selectedNodeIds: input.selectedNodes.map((node) => node.id),
      selectedElementIds: [...input.selectedElementIds],
      anchorNodeId: input.anchorNodeId,
      focusedNodeId: this.#focusedNodeId,
      ...this.buildHostViewDebugPayload(),
    })

    const expectedSceneBinding =
      input.source.startsWith("keyboard") &&
      this.#lastRenderedSceneBinding &&
      !canMirrorSelectionToSceneBinding(this.#lastRenderedSceneBinding)
        ? undefined
        : (this.#lastRenderedSceneBinding ?? undefined)

    this.#lastLocalSelectionMirrorKey = this.buildSelectionEchoKey(input.selectedElementIds)
    this.#hostSelectionBridge.mirrorSelectionToHost(input.selectedElementIds, expectedSceneBinding)
  }

  private applyKeyboardRowSelectionGesture(
    input: RowSelectionGesture,
    nextFocusedNodeId?: string | null,
  ): void {
    const previousFocusedNodeId = this.#focusedNodeId
    this.applyResolvedRowSelectionGesture(input)
    if (nextFocusedNodeId !== undefined) {
      this.#focusedNodeId = nextFocusedNodeId
    }
    this.requestFocusedRowReveal(this.#focusedNodeId)
    this.requestRowTreeAutofocus()
    if (nextFocusedNodeId !== undefined && nextFocusedNodeId !== previousFocusedNodeId) {
      this.scheduleFollowForNodeId(this.#focusedNodeId)
    }
    if (!this.#latestModel) {
      return
    }

    this.renderPanel(this.#latestModel, undefined, {
      previousFocusedNodeId,
      nextFocusedNodeId: this.#focusedNodeId,
    })
  }

  private reconcileSelectionAnchor(selectedNodes: readonly LayerNode[]): void {
    if (selectedNodes.length === 0) {
      this.#selectionAnchorNodeId = null
      return
    }

    if (this.#selectionOverrideState && this.#selectionAnchorNodeId) {
      return
    }

    if (
      this.#selectionAnchorNodeId &&
      selectedNodes.some((node) => node.id === this.#selectionAnchorNodeId)
    ) {
      return
    }

    if (this.#focusedNodeId && selectedNodes.some((node) => node.id === this.#focusedNodeId)) {
      this.#selectionAnchorNodeId = this.#focusedNodeId
      return
    }

    this.#selectionAnchorNodeId = selectedNodes.length === 1 ? (selectedNodes[0]?.id ?? null) : null
  }

  private beginInlineRename(nodeId: string, initialValue: string): void {
    const current = this.#inlineRenameController.state
    if (current?.nodeId !== nodeId || current.draft !== initialValue) {
      this.#inlineRenameDomSession.begin(this.#host)
    }
    this.cancelDeferredFocusRestore()
    this.#inlineRenameController.beginInlineRename(nodeId, initialValue)
  }

  private beginInlineRenameFromInteraction(nodeId: string, initialValue: string): void {
    this.#followCanvasController.cancel()
    this.activateKeyboardCapture()
    this.#focusedNodeId = nodeId
    this.suppressContentFocusOut()
    this.focusContentRootImmediate()
    this.beginInlineRename(nodeId, initialValue)
  }

  private updateInlineRenameDraft(nextDraft: string): void {
    this.#inlineRenameController.updateInlineRenameDraft(nextDraft)
  }

  private cancelInlineRename(): void {
    this.#inlineRenameController.cancelInlineRename()
  }

  private async commitInlineRename(actions: LayerManagerUiActions, nodeId: string): Promise<void> {
    await this.#inlineRenameController.commitInlineRename(actions, nodeId)
  }

  private resolveKeyboardContext(context: KeyboardShortcutContext): KeyboardShortcutContext {
    const latestModel = this.#latestModel
    if (!latestModel) {
      return context
    }

    const resolvedElementIds = this.resolveSelectedElementIds(
      new Set(context.selection.elementIds),
      {
        trustProvidedSelection: true,
      },
    )
    const selectionResolution = this.resolveSelection(latestModel.tree, resolvedElementIds)
    const explicitSelectedNodeIds = (selectionResolution.explicitSelectedNodes ?? []).map(
      (node) => node.id,
    )
    const contextExplicitNodeIds = (context.explicitSelectedNodes ?? []).map((node) => node.id)

    if (
      haveSameIdsInSameOrder(resolvedElementIds, context.selection.elementIds) &&
      haveSameIds(explicitSelectedNodeIds, contextExplicitNodeIds) &&
      context.anchorNodeId === this.#selectionAnchorNodeId
    ) {
      return context
    }

    return {
      ...context,
      selection: selectionResolution.selection,
      explicitSelectedNodes: selectionResolution.explicitSelectedNodes,
      anchorNodeId: this.#selectionAnchorNodeId,
    }
  }

  private suppressKeyboardAfterPrompt(): void {
    this.#keyboardSuppressedUntilMs = Date.now() + KEYBOARD_PROMPT_SUPPRESSION_MS
  }

  private styleLiveQuickMoveShortcutBadge(label: HTMLSpanElement): void {
    label.style.position = "absolute"
    label.style.top = "-5px"
    label.style.right = "-5px"
    label.style.display = "inline-flex"
    label.style.alignItems = "center"
    label.style.justifyContent = "center"
    label.style.minWidth = "12px"
    label.style.height = "12px"
    label.style.padding = "0 2px"
    label.style.borderRadius = "999px"
    label.style.border = "1px solid var(--background-modifier-border, rgba(120,120,120,0.28))"
    label.style.background = "var(--background-primary, rgba(24,24,24,0.95))"
    label.style.color = "var(--text-muted, inherit)"
    label.style.fontSize = "8px"
    label.style.fontWeight = "700"
    label.style.lineHeight = "1"
    label.style.pointerEvents = "none"
  }

  private collectQuickMoveShortcutButtons(root: HTMLElement | null): HTMLButtonElement[] {
    if (!root) {
      return []
    }

    const rowTreeRoot = this.#rowTreeRoot
    const collected: HTMLButtonElement[] = []
    const walk = (element: HTMLElement): void => {
      if (rowTreeRoot && element === rowTreeRoot) {
        return
      }
      const buttonCandidate = element as HTMLButtonElement & {
        readonly __lmxQuickMoveShortcutDigit?: unknown
      }
      if (
        element.tagName === "BUTTON" &&
        typeof buttonCandidate.__lmxQuickMoveShortcutDigit === "number"
      ) {
        collected.push(buttonCandidate)
      }

      for (const child of Array.from(element.children) as HTMLElement[]) {
        walk(child)
      }
    }

    walk(root)
    return collected
  }

  private findLiveQuickMoveShortcutBadge(button: HTMLButtonElement): HTMLSpanElement | null {
    return (
      (Array.from(button.children).find((child) => {
        return (
          (child as HTMLElement & { __lmxQuickMoveShortcutBadge?: unknown })
            .__lmxQuickMoveShortcutBadge === true
        )
      }) as HTMLSpanElement | undefined) ?? null
    )
  }

  private applyQuickMoveShortcutHintVisibility(visible: boolean): void {
    if (visible === this.#quickMoveShortcutHintsRendered) {
      return
    }

    const buttons = this.collectQuickMoveShortcutButtons(this.#contentRoot)

    for (const button of buttons) {
      const digit = (
        button as HTMLButtonElement & { readonly __lmxQuickMoveShortcutDigit?: number }
      ).__lmxQuickMoveShortcutDigit
      if (typeof digit !== "number") {
        continue
      }

      const existingBadge = this.findLiveQuickMoveShortcutBadge(button)
      if (!visible) {
        existingBadge?.remove()
        continue
      }

      if (existingBadge) {
        continue
      }

      const badge = button.ownerDocument.createElement("span")
      ;(
        badge as HTMLSpanElement & { __lmxQuickMoveShortcutBadge?: true }
      ).__lmxQuickMoveShortcutBadge = true
      badge.textContent = `${digit}`
      badge.ariaHidden = "true"
      this.styleLiveQuickMoveShortcutBadge(badge)
      button.appendChild(badge)
    }

    this.#quickMoveShortcutHintsRendered = visible
  }

  private setQuickMoveShortcutHintsVisible(visible: boolean): void {
    if (this.#showQuickMoveShortcutHints === visible) {
      return
    }

    this.#showQuickMoveShortcutHints = visible
    this.applyQuickMoveShortcutHintVisibility(visible)
  }

  private updateQuickMoveShortcutHintVisibilityFromKeydown(event: KeyboardEvent): void {
    if (event.key === "Alt" || event.altKey) {
      this.setQuickMoveShortcutHintsVisible(true)
      return
    }

    if (this.#showQuickMoveShortcutHints) {
      this.setQuickMoveShortcutHintsVisible(false)
    }
  }

  private updateQuickMoveShortcutHintVisibilityFromKeyup(event: KeyboardEvent): void {
    if ((event.key === "Alt" || !event.altKey) && this.#showQuickMoveShortcutHints) {
      this.setQuickMoveShortcutHintsVisible(false)
    }
  }

  private isKeyboardSuppressed(): boolean {
    return Date.now() < this.#keyboardSuppressedUntilMs
  }

  private activateKeyboardCapture(): void {
    this.#focusOwnership.activateKeyboardCapture()
  }

  private suppressContentFocusOut(): void {
    this.#focusOwnership.suppressTransientFocusOut()
  }

  private getFocusTargetRoot(
    contentRoot: HTMLElement | null = this.#contentRoot,
  ): HTMLElement | null {
    if (this.#rowTreeRoot && contentRoot && contentRoot.contains(this.#rowTreeRoot)) {
      return this.#rowTreeRoot
    }

    return contentRoot
  }

  private resolveRowDomId(nodeId: string): string {
    const safeNodeId = encodeURIComponent(nodeId).replace(/%/g, "_")
    return `${this.#rowDomIdPrefix}-${safeNodeId}`
  }

  private focusContentRootImmediate(): void {
    this.#focusOwnership.focusContentRootImmediate(this.getFocusTargetRoot())
  }

  private cancelDeferredFocusRestore(): void {
    this.#focusOwnership.cancelDeferredFocusRestore()
  }

  private focusContentRootBestEffort(): void {
    this.#focusOwnership.focusContentRootBestEffort({
      contentRoot: this.getFocusTargetRoot(),
      isContentRootCurrent: (contentRoot) => this.getFocusTargetRoot() === contentRoot,
    })
  }

  private requestFocusedRowReveal(nodeId: string | null): void {
    this.#pendingFocusedRowRevealNodeId = nodeId
  }

  private scheduleDeferredFocusedRowReveal(contentRoot: HTMLElement): void {
    const focusedNodeId = this.#focusedNodeId
    if (!focusedNodeId) {
      return
    }

    this.requestFocusedRowReveal(focusedNodeId)

    Promise.resolve().then(() => {
      if (this.#contentRoot !== contentRoot || this.#focusedNodeId !== focusedNodeId) {
        return
      }

      this.revealFocusedRowWithinComfortBandIfNeeded()
    })
  }

  private resolveKeyboardPageNavigationStep(): number {
    const focusTargetRoot = this.getFocusTargetRoot()
    if (!focusTargetRoot) {
      return 1
    }

    const metrics = resolveScrollContainerWithMetrics(focusTargetRoot)
    const viewportHeight = metrics
      ? metrics.viewportHeight
      : resolveElementViewportHeight(focusTargetRoot)

    if (viewportHeight <= 0) {
      return 1
    }

    const stickyHeight = this.#selectionPreview.getStickyHeightPx()
    const usableHeight =
      stickyHeight > 0 ? Math.max(ROW_MIN_HEIGHT_PX, viewportHeight - stickyHeight) : viewportHeight
    return Math.max(1, Math.floor(usableHeight / ROW_MIN_HEIGHT_PX) - 1)
  }

  private resolveTopComfortInset(viewportHeight: number): number {
    const base = this.resolveReviewCursorComfortInset(viewportHeight)
    const sticky = this.#selectionPreview.getStickyHeightPx()
    if (sticky <= 0) {
      return base
    }
    return Math.min(Math.floor(viewportHeight * 0.65), Math.round(sticky + base))
  }

  private scrollMountedRowIntoComfortBand(nodeId: string): void {
    const mountedRow = this.#renderedRowPreviewStateByNodeId.get(nodeId)
    const rowElement = mountedRow?.row
    if (
      !mountedRow ||
      !rowElement ||
      rowElement.parentElement !== this.#rowTreeRoot ||
      this.#rowTreeRoot?.parentElement !== this.#contentRoot ||
      rowElement.id !== mountedRow.rowDomId
    ) {
      return
    }

    const metrics = resolveScrollContainerWithMetrics(rowElement)
    const scrollContainer = metrics?.container ?? null
    const viewportHeight = metrics?.viewportHeight ?? 0
    const scrollHeight = metrics?.scrollHeight ?? 0

    if (!scrollContainer || viewportHeight <= 0) {
      rowElement.scrollIntoView?.({
        block: "nearest",
      })
      return
    }

    const currentScrollTop = resolveElementScrollTop(scrollContainer)
    const rowRect = rowElement.getBoundingClientRect?.()
    const containerRect = scrollContainer.getBoundingClientRect?.()
    if (!rowRect || !containerRect) {
      return
    }

    const rowViewportTop = rowRect.top - containerRect.top
    const rowViewportBottom = rowRect.bottom - containerRect.top
    const containerHeight = containerRect.bottom - containerRect.top

    const topInset = this.resolveTopComfortInset(viewportHeight)
    const bottomInset = this.resolveReviewCursorComfortInset(viewportHeight)
    const comfortBottom = Math.max(topInset + ROW_MIN_HEIGHT_PX, containerHeight - bottomInset)
    let nextScrollTop = currentScrollTop

    if (rowViewportTop < topInset) {
      nextScrollTop -= topInset - rowViewportTop
    } else if (rowViewportBottom > comfortBottom) {
      nextScrollTop += rowViewportBottom - comfortBottom
    }

    const maxScrollTop = Math.max(0, scrollHeight - viewportHeight)
    const clampedScrollTop = Math.max(0, Math.min(maxScrollTop, nextScrollTop))

    if (Math.abs(clampedScrollTop - currentScrollTop) < 1) {
      return
    }
    ;(scrollContainer as unknown as { scrollTop: number }).scrollTop = clampedScrollTop
  }

  private revealPendingPassiveRowWithinComfortBandIfNeeded(): void {
    if (
      this.#keyboardHelp.hasFocus() ||
      this.#inlineRenameController.nodeId !== null ||
      this.#dragDropController.dragging
    ) {
      return
    }
    const pendingPassiveId = this.#pendingPassiveRevealNodeId
    if (!pendingPassiveId) {
      return
    }
    if (!this.#renderedRowPreviewStateByNodeId.has(pendingPassiveId)) {
      return
    }
    this.#pendingPassiveRevealNodeId = null
    this.scrollMountedRowIntoComfortBand(pendingPassiveId)
  }

  private revealFocusedRowWithinComfortBandIfNeeded(): void {
    if (this.#keyboardHelp.hasFocus()) {
      this.#pendingFocusedRowRevealNodeId = null
      return
    }
    const pendingNodeId = this.#pendingFocusedRowRevealNodeId
    if (!pendingNodeId || !this.#focusedNodeId || pendingNodeId !== this.#focusedNodeId) {
      return
    }

    this.#pendingFocusedRowRevealNodeId = null
    this.scrollMountedRowIntoComfortBand(pendingNodeId)
  }

  private resolveReviewCursorComfortInset(viewportHeight: number): number {
    const desiredInset = Math.max(
      ROW_MIN_HEIGHT_PX * REVIEW_CURSOR_COMFORT_MIN_MARGIN_ROWS,
      Math.floor(viewportHeight * REVIEW_CURSOR_COMFORT_VIEWPORT_RATIO),
    )
    const maxInset = Math.floor(viewportHeight * REVIEW_CURSOR_COMFORT_MAX_VIEWPORT_RATIO)

    return Math.max(0, Math.min(desiredInset, maxInset))
  }

  private setFocusedNode(nodeId: string | null, context?: KeyboardShortcutContext): void {
    if (nodeId === this.#focusedNodeId) {
      return
    }

    const from = this.#focusedNodeId
    this.#focusedNodeId = nodeId
    this.requestFocusedRowReveal(nodeId)
    this.requestRowTreeAutofocus()
    this.scheduleFollowForNodeId(nodeId)
    if (context && from && nodeId && this.#latestModel && !this.#inlineRenameController.nodeId) {
      this.renderPanel(this.#latestModel, { context, from, to: nodeId })
    } else this.requestRenderFromLatestModel()
  }

  private resolveRowDragDropIntentOptions(
    row: HTMLDivElement,
    node: LayerNode,
    event: DragEvent,
  ): DragDropIntentOptions | undefined {
    if (node.type !== "group") {
      return undefined
    }

    const clientY = (event as DragEvent & { readonly clientY?: unknown }).clientY
    if (typeof clientY !== "number" || !Number.isFinite(clientY)) {
      return undefined
    }

    const rowRect = row.getBoundingClientRect?.()
    if (!rowRect || !Number.isFinite(rowRect.top) || !Number.isFinite(rowRect.height)) {
      return undefined
    }

    const rowHeight = rowRect.height
    if (rowHeight <= 0) {
      return undefined
    }

    const offsetY = clientY - rowRect.top
    if (!Number.isFinite(offsetY)) {
      return undefined
    }

    const edgeZoneHeight = Math.min(
      Math.max(rowHeight * GROUP_ROW_DROP_EDGE_RATIO, GROUP_ROW_DROP_EDGE_MIN_PX),
      rowHeight / 2,
    )

    if (offsetY <= edgeZoneHeight) {
      return {
        zone: "before",
      }
    }

    if (offsetY >= rowHeight - edgeZoneHeight) {
      return {
        zone: "after",
      }
    }

    return {
      zone: "inside",
    }
  }

  private resolveNodeFrameId(node: LayerNode, branchContext: DragDropBranchContext): string | null {
    return this.#dragDropController.resolveNodeFrameId(node, branchContext)
  }

  private resolveDropTargetForNode(
    node: LayerNode,
    branchContext: DragDropBranchContext,
    siblingIndex: number,
  ): NodeDropTarget {
    return this.#dragDropController.resolveDropTargetForNode(node, branchContext, siblingIndex)
  }

  private describeDropHint(
    preview: DragDropHint,
    node: LayerNode,
    dropTarget: NodeDropTarget,
  ): string {
    if (preview.kind === "reorder") {
      return preview.placement === "before" ? "reorder before row" : "reorder after row"
    }

    if (node.type === "group") {
      return "drop into group"
    }

    if (node.type === "frame") {
      return "drop into frame"
    }

    if (dropTarget.targetParentPath.length > 0) {
      return "drop into parent group"
    }

    if (dropTarget.targetFrameId) {
      return "drop to frame root"
    }

    return "drop to root"
  }

  private applyDragDropDestination(destination: DragDropDestination): void {
    if (destination.kind === "root") {
      void this.setLastQuickMoveDestination({
        kind: "root",
        targetFrameId: destination.targetFrameId,
      })
      return
    }

    const latestStructuralTree = this.#latestModel?.tree ?? []
    const destinationProjection = this.getQuickMoveDestinationProjection(latestStructuralTree)
    const projectedPreset = resolveProjectedQuickMovePreset(
      destination.targetParentPath,
      destination.targetFrameId,
      destinationProjection.destinationByKey,
    )

    void this.setLastQuickMoveDestination({
      kind: "preset",
      preset: projectedPreset ?? {
        key: makePresetKey(destination.targetParentPath, destination.targetFrameId),
        label: makePresetOptionLabel(destination.targetParentPath),
        targetParentPath: [...destination.targetParentPath],
        targetFrameId: destination.targetFrameId,
      },
    })
  }

  private async runDragDropMove(
    actions: LayerManagerUiActions,
    targetNodeId: string,
    dropTarget: NodeDropTarget,
    options?: DragDropIntentOptions,
  ): Promise<void> {
    const outcome = await this.#dragDropController.runDragDropMove(
      actions,
      targetNodeId,
      dropTarget,
      options,
    )
    if (outcome.status !== "applied") {
      return
    }

    if (outcome.effect.kind === "reparent") {
      this.applyDragDropDestination(outcome.effect.destination)
    }
  }

  private async handleRowDrop(
    actions: LayerManagerUiActions,
    targetNodeId: string,
    dropTarget: NodeDropTarget,
    options?: DragDropIntentOptions,
  ): Promise<void> {
    try {
      await this.runDragDropMove(actions, targetNodeId, dropTarget, options)
    } catch (error: unknown) {
      if (error instanceof Error) {
        this.notify(`Drag and drop move failed: ${error.message}`)
      } else {
        this.notify("Drag and drop move failed")
      }
    } finally {
      this.#dragDropController.resetDragState()
      this.requestRowTreeAutofocus()
      this.focusContentRootBestEffort()
    }
  }

  readonly #virtualScrollEventHandler = (): void => {
    this.scheduleVirtualScrollSync()
  }

  private clearVirtualScrollState(): void {
    if (this.#virtualScrollRafId !== null) {
      this.#virtualScrollWindow?.cancelAnimationFrame?.(this.#virtualScrollRafId)
      this.#virtualScrollRafId = null
    }
    if (this.#virtualScrollTimeoutId !== null) {
      clearTimeout(this.#virtualScrollTimeoutId)
      this.#virtualScrollTimeoutId = null
    }
    if (this.#virtualScrollContainer) {
      this.#virtualScrollContainer.removeEventListener?.("scroll", this.#virtualScrollEventHandler)
      this.#virtualScrollContainer = null
    }
    if (this.#virtualScrollWindow) {
      this.#virtualScrollWindow.removeEventListener?.("resize", this.#virtualScrollEventHandler)
      this.#virtualScrollWindow = null
    }
    if (this.#virtualResizeObserver) {
      this.#virtualResizeObserver.disconnect()
      this.#virtualResizeObserver = null
    }
    this.#virtualTopSpacer?.remove()
    this.#virtualTopSpacer = null
    this.#virtualBottomSpacer?.remove()
    this.#virtualBottomSpacer = null
    this.#virtualWindowActive = false
    this.#virtualStartIndex = 0
    this.#virtualEndIndex = 0
    this.#virtualEntries = []
  }

  private ensureVirtualScrollListener(scrollContainer: HTMLElement): void {
    if (this.#virtualScrollContainer === scrollContainer) {
      return
    }
    if (this.#virtualScrollContainer) {
      this.#virtualScrollContainer.removeEventListener?.("scroll", this.#virtualScrollEventHandler)
    }
    if (this.#virtualScrollWindow) {
      this.#virtualScrollWindow.removeEventListener?.("resize", this.#virtualScrollEventHandler)
      this.#virtualScrollWindow = null
    }
    if (this.#virtualResizeObserver) {
      this.#virtualResizeObserver.disconnect()
      this.#virtualResizeObserver = null
    }
    this.#virtualScrollContainer = scrollContainer
    scrollContainer.addEventListener?.("scroll", this.#virtualScrollEventHandler, { passive: true })
    const defaultView = scrollContainer.ownerDocument?.defaultView ?? null
    if (defaultView && typeof defaultView.addEventListener === "function") {
      this.#virtualScrollWindow = defaultView
      defaultView.addEventListener("resize", this.#virtualScrollEventHandler, { passive: true })
    }
    const ResizeObserverCtor = defaultView?.ResizeObserver
    if (typeof ResizeObserverCtor === "function") {
      const observer = new ResizeObserverCtor(() => {
        this.scheduleVirtualScrollSync()
      })
      observer.observe(scrollContainer)
      this.#virtualResizeObserver = observer
    }
  }

  private scheduleVirtualScrollSync(): void {
    if (
      this.#disposed ||
      !this.#virtualWindowActive ||
      this.#virtualScrollRafId !== null ||
      this.#virtualScrollTimeoutId !== null
    ) {
      return
    }
    const win = this.#virtualScrollContainer?.ownerDocument?.defaultView ?? null
    if (win && typeof win.requestAnimationFrame === "function") {
      this.#virtualScrollRafId = win.requestAnimationFrame(() => {
        this.#virtualScrollRafId = null
        this.syncVirtualRowWindowOnScroll()
      })
      return
    }
    this.#virtualScrollTimeoutId = setTimeout(() => {
      this.#virtualScrollTimeoutId = null
      this.syncVirtualRowWindowOnScroll()
    }, 16)
  }

  private updateMeasuredVirtualRowPitch(): void {
    const samples: number[] = []
    for (const mounted of this.#renderedRowPreviewStateByNodeId.values()) {
      if (mounted.node.id === this.#inlineRenameController.nodeId) {
        continue
      }
      const rect = mounted.row.getBoundingClientRect?.()
      const height = rect && Number.isFinite(rect.height) ? rect.height : 0
      if (height >= 16 && height <= 64) {
        samples.push(height)
        if (samples.length >= 16) {
          break
        }
      }
    }
    if (samples.length === 0) {
      return
    }
    samples.sort((a, b) => a - b)
    const medianHeight = samples[Math.floor(samples.length / 2)] ?? samples[0] ?? 22
    // Account for the 2px flex gap between sibling rows in #rowTreeRoot.
    this.#virtualRowPitchPx = medianHeight + 2
  }

  private resolveVirtualTreeOffsetTop(
    container: HTMLElement,
    scrollContainer: HTMLElement,
    scrollTop: number,
  ): number {
    if (!container.parentElement || container === scrollContainer) {
      return 0
    }
    const treeRect = container.getBoundingClientRect?.()
    const scrollRect = scrollContainer.getBoundingClientRect?.()
    if (
      !treeRect ||
      !scrollRect ||
      !Number.isFinite(treeRect.top) ||
      !Number.isFinite(scrollRect.top)
    ) {
      return 0
    }
    return Math.max(0, treeRect.top - scrollRect.top + scrollTop)
  }

  private applyVirtualSpacers(
    container: HTMLElement,
    ownerDocument: Document,
    topPx: number,
    bottomPx: number,
  ): void {
    if (!this.#virtualTopSpacer || this.#virtualTopSpacer.ownerDocument !== ownerDocument) {
      this.#virtualTopSpacer?.remove()
      const spacer = ownerDocument.createElement("div")
      spacer.setAttribute?.("class", "lmx-virtual-spacer")
      spacer.setAttribute?.("role", "presentation")
      spacer.setAttribute?.("aria-hidden", "true")
      spacer.style.flexShrink = "0"
      spacer.style.pointerEvents = "none"
      this.#virtualTopSpacer = spacer
    }
    this.#virtualTopSpacer.style.height = `${topPx}px`
    this.#virtualTopSpacer.style.display = topPx > 0 ? "block" : "none"
    if (container.children[0] !== this.#virtualTopSpacer) {
      if (typeof container.insertBefore === "function") {
        container.insertBefore(this.#virtualTopSpacer, container.children[0] ?? null)
      } else {
        container.appendChild(this.#virtualTopSpacer)
      }
    }

    if (!this.#virtualBottomSpacer || this.#virtualBottomSpacer.ownerDocument !== ownerDocument) {
      this.#virtualBottomSpacer?.remove()
      const spacer = ownerDocument.createElement("div")
      spacer.setAttribute?.("class", "lmx-virtual-spacer")
      spacer.setAttribute?.("role", "presentation")
      spacer.setAttribute?.("aria-hidden", "true")
      spacer.style.flexShrink = "0"
      spacer.style.pointerEvents = "none"
      this.#virtualBottomSpacer = spacer
    }
    this.#virtualBottomSpacer.style.height = `${bottomPx}px`
    this.#virtualBottomSpacer.style.display = bottomPx > 0 ? "block" : "none"
    const lastChild = container.children[container.children.length - 1]
    if (lastChild !== this.#virtualBottomSpacer) {
      container.appendChild(this.#virtualBottomSpacer)
    }
  }

  private syncVirtualRowWindowOnScroll(): void {
    if (
      this.#disposed ||
      !this.#virtualWindowActive ||
      !this.#rowTreeRoot ||
      !this.#contentRoot ||
      this.#virtualEntries.length === 0
    ) {
      return
    }
    const container = this.#rowTreeRoot
    const viewport = resolveVirtualScrollViewport(this.#contentRoot)
    if (!viewport) {
      return
    }
    this.updateMeasuredVirtualRowPitch()
    const treeOffsetTop = this.resolveVirtualTreeOffsetTop(
      container,
      viewport.container,
      viewport.scrollTop,
    )
    const nextWindow = computeVirtualRowWindow({
      totalRows: this.#virtualEntries.length,
      scrollTop: viewport.scrollTop,
      viewportHeight: viewport.viewportHeight,
      treeOffsetTop,
      rowPitchPx: this.#virtualRowPitchPx,
    })
    if (
      !nextWindow.active ||
      (nextWindow.startIndex === this.#virtualStartIndex &&
        nextWindow.endIndex === this.#virtualEndIndex)
    ) {
      return
    }

    this.#virtualStartIndex = nextWindow.startIndex
    this.#virtualEndIndex = nextWindow.endIndex
    const ownerDocument = container.ownerDocument
    const actions = this.#mountedActions
    const renameGeneration = this.#inlineRenameDomSession.generation
    this.applyVirtualSpacers(
      container,
      ownerDocument,
      nextWindow.topSpacerPx,
      nextWindow.bottomSpacerPx,
    )
    reconcileRowTreeDom<ReconciledRowMeta, RenderedRowPreviewState>({
      container,
      ownerDocument,
      nextEntries: this.#virtualEntries.slice(nextWindow.startIndex, nextWindow.endIndex),
      mountedByNodeId: this.#renderedRowPreviewStateByNodeId,
      indexOffset: 1,
      createRecord: (entry) =>
        this.createRenderedRowRecord(ownerDocument, entry, actions, renameGeneration),
      onReuseRecord: (record, entry) => {
        record.branchContext = entry.meta.branchContext
        if (
          record.siblingIndex !== entry.meta.siblingIndex ||
          record.siblingCount !== entry.meta.siblingCount
        ) {
          record.siblingIndex = entry.meta.siblingIndex
          record.siblingCount = entry.meta.siblingCount
          paintRowSiblingPosition(record.row, entry.meta.siblingIndex, entry.meta.siblingCount)
        }
        record.renameInputForAutofocus = null
      },
    })
    this.syncRowTreeActiveDescendant(container)
  }

  private reconcileNodesIntoContainer(
    container: HTMLElement,
    viewportAnchor: HTMLElement,
    nodes: readonly LayerNode[],
    selectedNodeIds: ReadonlySet<string>,
    actions: LayerManagerUiActions | undefined,
    matchKindByNodeId: ReadonlyMap<string, SidepanelFilterMatchKind>,
  ): void {
    const ownerDocument = container.ownerDocument
    const currentInlineRenameState = this.#inlineRenameController.state
    const nextEntries: ReconciledRowEntry<ReconciledRowMeta>[] = []

    renderSidepanelRowTree({
      nodes,
      depth: 0,
      branchContext: {
        frameId: null,
        groupPath: [],
      },
      resolveNodeFrameId: (node, nodeBranchContext) =>
        this.resolveNodeFrameId(node, nodeBranchContext),
      visitNode: ({
        node,
        depth: nodeDepth,
        branchContext: nodeBranchContext,
        siblingIndex,
        siblingCount,
        nodeFrameId,
      }) => {
        const nodeDropTarget = this.resolveDropTargetForNode(node, nodeBranchContext, siblingIndex)
        const activeDropHint =
          this.#dragDropController.dropHint?.nodeId === node.id
            ? this.#dragDropController.dropHint
            : null
        const inlineRenameState: SidepanelInlineRenameRenderState | null =
          currentInlineRenameState?.nodeId === node.id ? currentInlineRenameState : null
        const selected = selectedNodeIds.has(node.id)
        const focused = this.#focusedNodeId === node.id
        const filterMatchKind = matchKindByNodeId.get(node.id) ?? "none"
        const nodeVisualState = resolveSidepanelRowVisualState(
          node,
          this.#latestModel?.elementStateById,
        )
        const dropHintKind = resolveSidepanelRowDropHintKind(activeDropHint)
        const dropHintLabel = activeDropHint
          ? this.describeDropHint(activeDropHint, node, nodeDropTarget)
          : null
        const rowDomId = this.resolveRowDomId(node.id)
        const inlineRenameActive = inlineRenameState !== null

        nextEntries.push({
          node,
          rowDomId,
          depth: nodeDepth,
          selected,
          focused,
          filterMatchKind,
          nodeVisualState,
          dropHintKind,
          dropHintLabel,
          inlineRenameActive,
          stamp: buildRowContentStamp({
            node,
            depth: nodeDepth,
            nodeVisualState,
            dropHintKind,
            dropHintLabel,
            inlineRenameActive,
            hasActions: !!actions,
            coverSelected: this.#lastCoverAndContainment.coveredCollapsedNodeIds.has(node.id),
            containsSelectionCount:
              this.#lastCoverAndContainment.containsSelectionCountByNodeId.get(node.id) ?? 0,
          }),
          meta: {
            branchContext: nodeBranchContext,
            siblingIndex,
            siblingCount,
            nodeFrameId,
            nodeDropTarget,
            activeDropHint,
            inlineRenameState,
          },
        })
      },
    })

    const renameGeneration = this.#inlineRenameDomSession.generation
    const reuseRecord = (
      record: RenderedRowPreviewState,
      entry: ReconciledRowEntry<ReconciledRowMeta>,
    ) => {
      record.branchContext = entry.meta.branchContext
      if (
        record.siblingIndex !== entry.meta.siblingIndex ||
        record.siblingCount !== entry.meta.siblingCount
      ) {
        record.siblingIndex = entry.meta.siblingIndex
        record.siblingCount = entry.meta.siblingCount
        paintRowSiblingPosition(record.row, entry.meta.siblingIndex, entry.meta.siblingCount)
      }
      record.renameInputForAutofocus = null
    }

    const viewport =
      nextEntries.length >= VIRTUALIZATION_ROW_THRESHOLD
        ? resolveVirtualScrollViewport(viewportAnchor)
        : null

    if (viewport) {
      this.updateMeasuredVirtualRowPitch()
      const treeOffsetTop = this.resolveVirtualTreeOffsetTop(
        container,
        viewport.container,
        viewport.scrollTop,
      )
      let effectiveScrollTop = viewport.scrollTop
      let pendingScrollTopToApply: number | null = null
      const targetRevealNodeId =
        this.#pendingFocusedRowRevealNodeId ??
        this.#pendingPassiveRevealNodeId ??
        currentInlineRenameState?.nodeId
      if (targetRevealNodeId) {
        const targetIndex = nextEntries.findIndex((entry) => entry.node.id === targetRevealNodeId)
        if (targetIndex >= 0) {
          const comfortInsetPx = this.resolveReviewCursorComfortInset(viewport.viewportHeight)
          const topInsetPx = this.resolveTopComfortInset(viewport.viewportHeight)
          const targetScrollTop = computeVirtualScrollTopForIndex({
            totalRows: nextEntries.length,
            targetIndex,
            currentScrollTop: effectiveScrollTop,
            viewportHeight: viewport.viewportHeight,
            treeOffsetTop,
            rowPitchPx: this.#virtualRowPitchPx,
            comfortInsetPx,
            topInsetPx,
            bottomInsetPx: comfortInsetPx,
          })
          if (targetScrollTop !== null) {
            pendingScrollTopToApply = targetScrollTop
            effectiveScrollTop = targetScrollTop
          }
        }
      }

      const virtualWindow = computeVirtualRowWindow({
        totalRows: nextEntries.length,
        scrollTop: effectiveScrollTop,
        viewportHeight: viewport.viewportHeight,
        treeOffsetTop,
        rowPitchPx: this.#virtualRowPitchPx,
      })

      if (virtualWindow.active) {
        this.#virtualWindowActive = true
        this.#virtualStartIndex = virtualWindow.startIndex
        this.#virtualEndIndex = virtualWindow.endIndex
        this.#virtualEntries = nextEntries
        this.applyVirtualSpacers(
          container,
          ownerDocument,
          virtualWindow.topSpacerPx,
          virtualWindow.bottomSpacerPx,
        )
        this.ensureVirtualScrollListener(viewport.container)
        reconcileRowTreeDom<ReconciledRowMeta, RenderedRowPreviewState>({
          container,
          ownerDocument,
          nextEntries: nextEntries.slice(virtualWindow.startIndex, virtualWindow.endIndex),
          mountedByNodeId: this.#renderedRowPreviewStateByNodeId,
          indexOffset: 1,
          createRecord: (entry) =>
            this.createRenderedRowRecord(ownerDocument, entry, actions, renameGeneration),
          onReuseRecord: reuseRecord,
        })
        // Apply scrollTop AFTER spacers & rows mount so Chromium never clamps against old scrollHeight.
        if (pendingScrollTopToApply !== null) {
          ;(viewport.container as unknown as { scrollTop: number }).scrollTop =
            pendingScrollTopToApply
        }
        return
      }
    }

    if (this.#virtualWindowActive || this.#virtualTopSpacer || this.#virtualBottomSpacer) {
      this.clearVirtualScrollState()
    }

    reconcileRowTreeDom<ReconciledRowMeta, RenderedRowPreviewState>({
      container,
      ownerDocument,
      nextEntries,
      mountedByNodeId: this.#renderedRowPreviewStateByNodeId,
      createRecord: (entry) =>
        this.createRenderedRowRecord(ownerDocument, entry, actions, renameGeneration),
      onReuseRecord: reuseRecord,
    })
  }

  private createRenderedRowRecord(
    ownerDocument: Document,
    entry: ReconciledRowEntry<ReconciledRowMeta>,
    actions: LayerManagerUiActions | undefined,
    renameGeneration: number,
  ): RenderedRowPreviewState {
    const nodeId = entry.node.id
    const canHandleRename = () =>
      !this.#disposed &&
      this.#inlineRenameDomSession.owns(renameGeneration, this.#host) &&
      !!this.#contentRoot?.contains(record.row)

    const { row, renameInputForAutofocus, labelElement, metaHost, firstActionButton } =
      renderSidepanelRow({
        ownerDocument,
        rowDomId: entry.rowDomId,
        node: entry.node,
        depth: entry.depth,
        siblingIndex: entry.meta.siblingIndex,
        siblingCount: entry.meta.siblingCount,
        selected: entry.selected,
        focused: entry.focused,
        coverSelected: entry.stamp.coverSelected,
        containsSelectionCount: entry.stamp.containsSelectionCount,
        dropHintKind: entry.dropHintKind,
        dropHintLabel: entry.dropHintLabel,
        actions,
        styleConfig: ROW_STYLE_CONFIG,
        nodeVisualState: entry.nodeVisualState,
        filterMatchKind: entry.filterMatchKind,
        inlineRenameState: entry.meta.inlineRenameState,
        onToggleExpanded: (targetNodeId) => {
          this.#latestModel?.actions?.toggleExpanded(targetNodeId)
        },
        onInlineRenameDraftChange: (nextDraft) => {
          if (canHandleRename()) this.updateInlineRenameDraft(nextDraft)
        },
        onInlineRenameCommit: (targetNodeId) => {
          const liveActions = this.#latestModel?.actions
          if (!liveActions || !canHandleRename()) {
            return
          }

          runUiAction(
            () => this.commitInlineRename(liveActions, targetNodeId),
            (message) => this.notify(message),
            "Rename failed",
          )
        },
        onInlineRenameCancel: () => {
          if (canHandleRename()) this.cancelInlineRename()
        },
        isInlineRenameActiveForNode: (targetNodeId) =>
          canHandleRename() && this.#inlineRenameController.nodeId === targetNodeId,
        onRenameNodeFromAction: (targetNodeId) => {
          const liveNode =
            this.#renderedRowPreviewStateByNodeId.get(targetNodeId)?.node ?? entry.node
          this.beginInlineRenameFromInteraction(targetNodeId, liveNode.label)
        },
        createIconActionButton: (nextOwnerDocument, icon, action) =>
          this.createIconActionButton(nextOwnerDocument, icon, action),
      })

    const record: RenderedRowPreviewState = {
      row,
      rowDomId: entry.rowDomId,
      node: entry.node,
      branchContext: entry.meta.branchContext,
      siblingIndex: entry.meta.siblingIndex,
      siblingCount: entry.meta.siblingCount,
      selected: entry.selected,
      focused: entry.focused,
      filterMatchKind: entry.filterMatchKind,
      nodeVisualState: entry.nodeVisualState,
      stamp: entry.stamp,
      meta: entry.meta,
      labelElement,
      metaHost,
      firstActionButton,
      dirtyFromLivePreview: false,
      renameInputForAutofocus,
      dropHintAssistiveLabel: findRenderedRowDropHintAssistiveLabel(row),
      dropHintIndicator: null,
    }

    if (entry.meta.activeDropHint) {
      this.updateRenderedRowPreview(record, entry.meta.activeDropHint)
    }

    if (actions) {
      bindSidepanelRowInteractions({
        row,
        draggable: entry.node.type !== "frame",
        onRowClick: (event) => {
          const liveNode = record.node
          const previousFocusedNodeId = this.#focusedNodeId
          this.activateKeyboardCapture()
          this.#focusedNodeId = nodeId
          const liveSelectedNodes = this.#latestSelectionResolution
            ? resolveCurrentSidepanelSelectionNodes(this.#latestSelectionResolution)
            : []

          const nextSelection = resolveRowClickSelection({
            clickedNode: liveNode,
            visibleNodes: this.#latestVisibleNodes,
            currentSelectedNodes: liveSelectedNodes,
            currentAnchorNodeId: this.#selectionAnchorNodeId,
            fallbackAnchorNodeId: previousFocusedNodeId,
            modifiers: {
              shiftKey: event.shiftKey,
              toggleKey: event.ctrlKey || event.metaKey,
            },
          })

          this.applyResolvedRowSelectionGesture({
            source: event.shiftKey
              ? "mouseRange"
              : event.ctrlKey || event.metaKey
                ? "mouseToggle"
                : "mouseClick",
            ...nextSelection,
          })

          this.focusContentRootBestEffort()
          this.requestFocusedRowReveal(nodeId)
          this.scheduleFollowForNodeId(nodeId)
          if (this.#latestModel) {
            this.renderPanel(this.#latestModel, undefined, {
              previousFocusedNodeId,
              nextFocusedNodeId: nodeId,
            })
          }
        },
        onRowDoubleClick: () => {
          this.beginInlineRenameFromInteraction(nodeId, record.node.label)
        },
        onDragStart: (event) => {
          this.#followCanvasController.cancel()
          this.#dragDropController.startRowDrag({
            node: record.node,
            nodeFrameId: record.meta.nodeFrameId,
            branchGroupPath: record.branchContext.groupPath,
            rowScope: record.branchContext,
            siblingIndex: record.siblingIndex,
            dragEvent: event,
          })
        },
        onDragEnd: () => {
          this.#dragDropController.endRowDrag()
        },
        onDragEnter: (event) => {
          this.#dragDropController.handleDragEnter(
            nodeId,
            record.meta.nodeDropTarget,
            event,
            this.resolveRowDragDropIntentOptions(row, record.node, event),
          )
        },
        onDragOver: (event) => {
          this.#dragDropController.handleDragOver(
            nodeId,
            record.meta.nodeDropTarget,
            event,
            this.resolveRowDragDropIntentOptions(row, record.node, event),
          )
        },
        onDragLeave: (relatedTarget) => {
          this.#dragDropController.handleDragLeave(
            nodeId,
            !!(relatedTarget && row.contains(relatedTarget)),
          )
        },
        onDrop: (event) => {
          const liveActions = this.#latestModel?.actions ?? actions
          // Architecture seam note:
          // Drag/drop emits reorder-or-reparent intent through UI actions only.
          // The actual mutation path remains command facade -> executeIntent -> adapter.
          void this.handleRowDrop(
            liveActions,
            nodeId,
            record.meta.nodeDropTarget,
            this.resolveRowDragDropIntentOptions(row, record.node, event),
          )
        },
      })
    }

    return record
  }

  private createIconNode(ownerDocument: Document, iconName: string, fallbackLabel: string): Node {
    let docCache = this.#iconTemplateCache.get(ownerDocument)
    const cacheKey = `${iconName}:${ICON_SIZE_PX}`
    const cachedTemplate = docCache?.get(cacheKey)
    if (cachedTemplate) {
      return cachedTemplate.cloneNode(true)
    }

    const excalidrawLikeIcon = createExcalidrawLikeIconNode(
      ownerDocument,
      iconName,
      fallbackLabel,
      ICON_SIZE_PX,
    )
    if (excalidrawLikeIcon) {
      if (typeof excalidrawLikeIcon.cloneNode === "function") {
        if (!docCache) {
          docCache = new Map<string, Node>()
          this.#iconTemplateCache.set(ownerDocument, docCache)
        }
        docCache.set(cacheKey, excalidrawLikeIcon)
        return excalidrawLikeIcon.cloneNode(true)
      }
      return excalidrawLikeIcon
    }

    const iconFactory = this.#host.obsidian?.getIcon
    if (iconFactory) {
      try {
        const icon = iconFactory(iconName)
        if (icon) {
          const clone = icon.cloneNode(true)
          const viewHtmlElement = ownerDocument.defaultView?.HTMLElement
          if (viewHtmlElement && clone instanceof viewHtmlElement) {
            clone.style.width = `${ICON_SIZE_PX}px`
            clone.style.height = `${ICON_SIZE_PX}px`
            clone.style.display = "inline-block"
          }

          return clone
        }
      } catch {
        // no-op: fallback to text glyph
      }
    }

    const fallback = ownerDocument.createElement("span")
    fallback.textContent = fallbackLabel
    fallback.style.fontSize = `${ICON_SIZE_PX}px`
    fallback.style.lineHeight = "1"
    return fallback
  }

  private createIconActionButton(
    ownerDocument: Document,
    icon: {
      readonly iconName: string
      readonly fallbackLabel: string
      readonly title?: string
    },
    action: () => Promise<unknown>,
  ): HTMLButtonElement {
    const button = ownerDocument.createElement("button")
    button.type = "button"
    button.style.minWidth = `${ICON_BUTTON_SIZE_PX}px`
    button.style.minHeight = `${ICON_BUTTON_SIZE_PX}px`
    button.style.display = "inline-flex"
    button.style.alignItems = "center"
    button.style.justifyContent = "center"
    button.style.lineHeight = "1"
    button.style.padding = "0"
    button.style.border = "none"
    button.style.borderRadius = "4px"
    button.style.background = "transparent"
    button.style.boxShadow = "none"
    button.style.fontSize = `${TOOLBAR_FONT_SIZE_PX}px`
    if (icon.title) {
      button.ariaLabel = icon.title
    }

    const iconNode = this.createIconNode(ownerDocument, icon.iconName, icon.fallbackLabel)
    button.appendChild(iconNode)

    button.addEventListener("click", (event) => {
      event.preventDefault()
      event.stopPropagation()
      runUiAction(action, (message) => this.notify(message), "LayerManager action failed")
    })

    return button
  }

  private createToolbarButton(
    ownerDocument: Document,
    label: string,
    action: () => Promise<unknown>,
  ): HTMLButtonElement {
    const button = ownerDocument.createElement("button")
    button.type = "button"
    button.setAttribute?.("class", "lmx-btn")
    button.textContent = label
    button.style.fontSize = `${TOOLBAR_FONT_SIZE_PX}px`
    button.style.lineHeight = "1.2"
    button.style.minHeight = "20px"
    button.style.padding = "2px 7px"
    button.style.borderRadius = "5px"
    button.style.border = "1px solid var(--background-modifier-border, rgba(120,120,120,0.18))"
    button.style.background = "var(--background-primary-alt, rgba(120,120,120,0.04))"
    button.style.boxShadow = "none"
    button.addEventListener("click", () => {
      runUiAction(action, (message) => this.notify(message), "LayerManager toolbar action failed")
    })

    return button
  }
}

export const createExcalidrawSidepanelRenderer = (
  host: ExcalidrawSidepanelHost,
  lifecycle?: SidepanelLifecycleCallbacks,
): LayerManagerRenderer | null => {
  if (!hasDom()) {
    return null
  }

  const canCreateOrReuseTab =
    !!host.createSidepanelTab || !!host.sidepanelTab || !!host.checkForActiveSidepanelTabForScript

  if (!canCreateOrReuseTab) {
    return null
  }

  const hostViewContext = describeHostViewContext(host)

  if (
    (hostViewContext.activeFileMetadataAvailable &&
      hostViewContext.activeFileExcalidrawCapable === false) ||
    (hostViewContext.targetViewMetadataAvailable &&
      hostViewContext.targetViewExcalidrawCapable === false)
  ) {
    return null
  }

  return new ExcalidrawSidepanelRenderer(host, lifecycle)
}
