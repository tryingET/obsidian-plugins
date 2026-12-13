import type { ObsidianAppLike, SidepanelLeafLike } from "../adapter/excalidraw-types.js"
import { type LayerNode, resolveFrameRowElementId } from "../model/tree.js"
import type { SidepanelLifecycleCallbacks } from "../runtime/sidepanelLifecycleBinding.js"
import { didInteractionApply } from "./interactionOutcome.js"
import {
  ConsoleRenderer,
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
import {
  type KeyboardShortcutContext,
  type RowSelectionGesture,
  SidepanelKeyboardShortcutController,
} from "./sidepanel/keyboard/keyboardShortcutController.js"
import { traceKeyboardEventIfRelevant } from "./sidepanel/keyboard/layerManagerKeyboardEventFlightRecorder.js"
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
import { SidepanelKeyboardHelp } from "./sidepanel/render/keyboardHelp.js"
import {
  renderSidepanelQuickMove,
  resolveQuickMoveShortcutTargets,
  type SidepanelMountedQuickMoveControls,
} from "./sidepanel/render/quickMoveRenderer.js"
import {
  captureRowGeometryStamp,
  createStableRevealLayoutSnapshot,
  isStableRevealLayoutValid,
  type RowGeometryStamp,
  resolveElementScrollTop,
  resolveElementViewportHeight,
  resolveScrollContainerWithMetrics,
  resolveStableRowBounds,
  type StableRevealLayoutSnapshot,
} from "./sidepanel/render/revealLayout.js"
import { bindSidepanelRowInteractions } from "./sidepanel/render/rowInteractionBinder.js"
import {
  buildSidepanelVisibleRowTreeResult,
  resolveSidepanelRowVisualState,
  type SidepanelFilterMatchKind,
  type SidepanelRowVisualState,
} from "./sidepanel/render/rowModel.js"
import {
  renderSidepanelRow,
  type SidepanelInlineRenameRenderState,
  type SidepanelRowDropHintKind,
  setTreeActiveDescendant,
} from "./sidepanel/render/rowRenderer.js"
import { renderSidepanelRowTree } from "./sidepanel/render/rowTreeRenderer.js"
import { patchSelection, type SelectionPatchRequest } from "./sidepanel/render/selectionPatch.js"
import {
  renderSidepanelToolbar,
  type SidepanelMountedToolbarControls,
} from "./sidepanel/render/toolbarRenderer.js"
import { traceHostContextLifecycleEvent } from "./sidepanel/selection/hostContextFlightRecorder.js"
import { SidepanelHostSelectionBridge } from "./sidepanel/selection/hostSelectionBridge.js"
import {
  describeHostViewContext,
  ensureHostViewContextState,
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

interface ObsidianLike {
  Notice?: new (message: string, timeout?: number) => unknown
  getIcon?: (iconName: string) => HTMLElement | null
  app?: ObsidianAppLike
}

interface RenderedRowPreviewState {
  readonly row: HTMLDivElement
  readonly rowDomId: string
  readonly geometryStamp: RowGeometryStamp
  readonly node: LayerNode
  readonly branchContext: DragDropBranchContext
  readonly siblingIndex: number
  selected: boolean
  readonly filterMatchKind: SidepanelFilterMatchKind
  readonly nodeVisualState: SidepanelRowVisualState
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
  getViewSelectedElements?: () => readonly SelectedElementLike[]
  setView?: (view?: unknown, reveal?: boolean) => unknown
  targetView?: unknown | null
  app?: ObsidianAppLike
  selectElementsInView?: (ids: string[]) => void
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

const isSpaceLikeKey = (key: string): boolean => {
  return key === " " || key === "Space" || key === "Spacebar"
}

const isSpaceShortcutEvent = (event: KeyboardEvent): boolean => {
  return event.code === "Space" || isSpaceLikeKey(event.key)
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

const resolveDocumentAltMoveDigit = (event: KeyboardEvent): number | null => {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
    return null
  }

  if (typeof event.code === "string") {
    const match = /^Digit([0-9])$/.exec(event.code)
    if (match) {
      return Number(match[1])
    }
  }

  return /^[0-9]$/.test(event.key) ? Number(event.key) : null
}

const resolveDocumentAltStructuralMoveDirection = (event: KeyboardEvent): "in" | "out" | null => {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
    return null
  }

  if (event.code === "BracketLeft" || event.key === "[") {
    return "out"
  }

  if (event.code === "BracketRight" || event.key === "]") {
    return "in"
  }

  return null
}

const isDocumentReroutableAltMovementShortcut = (event: KeyboardEvent): boolean => {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
    return false
  }

  return (
    event.key === "ArrowDown" ||
    event.key === "ArrowUp" ||
    resolveDocumentAltStructuralMoveDirection(event) !== null ||
    resolveDocumentAltMoveDigit(event) !== null
  )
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

  switch (event.key) {
    case "ArrowDown":
    case "ArrowUp":
    case "ArrowLeft":
    case "ArrowRight":
    case "Home":
    case "End":
    case "PageDown":
    case "PageUp":
    case "Enter":
    case "Delete":
    case "Backspace":
      return true
    default:
      return false
  }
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
  #mountedToolbar: SidepanelMountedToolbarControls | null = null
  #mountedQuickMove: SidepanelMountedQuickMoveControls | null = null
  #mountedActions: LayerManagerUiActions | undefined = undefined
  #renderedRowPreviewStateByNodeId = new Map<string, RenderedRowPreviewState>()
  #lastRenderedDragDropHint: DragDropHint | null = null
  #latestModel: RenderViewModel | null = null
  #focusedNodeId: string | null = null
  #keyboardContext: KeyboardShortcutContext | null = null
  #lastHandledContentKeydownEvent: KeyboardEvent | null = null
  #didPersistTab = false
  #keyboardSuppressedUntilMs = 0
  #ownerDocumentWithKeyCapture: Document | null = null
  #windowWithResizeListener: Window | null = null
  #selectionOverrideState: SidepanelSelectionOverrideState | null = null
  #selectionAnchorNodeId: string | null = null
  #latestSelectionResolution: SidepanelSelectionResolution | null = null
  #lastSnapshotSelectionIds: readonly string[] = []
  #pendingFocusedRowRevealNodeId: string | null = null
  #pendingFocusScrollSettlement = 0
  #stableRevealLayout: StableRevealLayoutSnapshot | null = null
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
  readonly #keyboardHelp = new SidepanelKeyboardHelp(`${this.#rowDomIdPrefix}-help`)

  readonly #contentKeydownHandler = (event: KeyboardEvent): void => {
    if (this.#keyboardHelp.ownsTarget(event.target)) return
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

    if (isTextInputTarget(eventTarget) || !isDocumentRoutingContinuationKey(event)) {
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

    if (isTextInputTarget(event.target) || !shouldClaimDocumentSpaceLikeEvent(event)) {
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

    if (isTextInputTarget(event.target) || !shouldClaimDocumentSpaceLikeEvent(event)) {
      return
    }

    claimHandledKeyboardEvent(event)
  }

  readonly #contentFocusOutHandler = (event: FocusEvent): void => {
    this.setQuickMoveShortcutHintsVisible(false)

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

  readonly #windowResizeHandler = (): void => {
    this.invalidateStableRevealLayout()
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
      isTextInputTarget,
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
      move &&
      move.context === this.#keyboardContext &&
      !this.#rowFilterQuery &&
      !this.#hostSelectionBridge.hasPendingSelectionMirror() &&
      !this.#dragDropController.dragging &&
      !this.#dragDropController.dropHint &&
      !this.#lastRenderedDragDropHint
    )
    const selectionReuse = !!(
      !focusReuse &&
      selectionPatch &&
      !this.#inlineRenameController.nodeId &&
      !this.#inlineRenameDomSession.restoringFocus &&
      !this.#dragDropController.dragging &&
      !this.#dragDropController.dropHint &&
      !this.#lastRenderedDragDropHint
    )
    const deferClear = focusReuse || selectionReuse
    const liveRenderRoot = this.beginLiveRender(deferClear)
    if (!liveRenderRoot) {
      this.#fallbackRenderer.render(model)
      return
    }

    const liveRenderState = this.prepareLiveRenderState(model, liveRenderRoot)
    // Prepare from the host even on plain arrows: selection can change without a new snapshot.
    let patched = !!(
      focusReuse &&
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
    if (!patched && selectionReuse && selectionPatch) {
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
        quickMove: this.#mountedQuickMove,
        lastQuickMoveDestination: this.#quickMovePersistenceService.lastQuickMoveDestination,
        recentQuickMoveDestinations: this.#quickMovePersistenceService.recentQuickMoveDestinations,
      })
      if (selectionResult.patched) {
        patched = true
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
          this.invalidateStableRevealLayout()
        }
      }
    }
    if (!patched) {
      if (deferClear) this.clearLiveRows(liveRenderRoot.contentRoot)
      this.updateKeyboardContextFromRender(model, liveRenderState)
      this.renderLivePanelChrome(liveRenderRoot, model.actions, liveRenderState)
      this.renderLiveRows(liveRenderRoot, model.actions, liveRenderState)
    }
    this.finalizeLiveRender(liveRenderRoot.contentRoot, patched)
    this.#inlineRenameDomSession.restoreFocus()
    this.#keyboardHelp.restoreFocus()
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
    // Keep native button activation alive across a refresh between Space down/up.
    for (const child of Array.from(contentRoot.children)) {
      if (child !== this.#statusHeader) child.remove()
    }
    this.#rowTreeRoot = null
    this.#mountedToolbar = null
    this.#mountedQuickMove = null
    this.#mountedActions = undefined
    this.#quickMoveShortcutHintsRendered = false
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
    header.style.display = "flex"
    header.style.alignItems = "center"
    header.style.justifyContent = "space-between"
    header.style.flexWrap = "wrap"
    header.style.gap = "8px"
    header.style.marginBottom = "6px"

    const title = ownerDocument.createElement("div")
    title.style.fontWeight = "600"
    title.textContent = `Layer Manager · v${sceneVersion}`
    header.appendChild(title)
    const help = this.#keyboardHelp.render(ownerDocument, () =>
      this.createIconNode(ownerDocument, "help-circle", "?"),
    )
    header.appendChild(help.button)
    header.appendChild(help.panel)

    container.appendChild(header)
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
    liveRenderRoot.contentRoot.appendChild(rows)

    if (liveRenderState.visibleRowTree.length === 0) {
      this.renderEmptyRowTreeState(rows, liveRenderState.rowFilter)
    } else {
      this.renderNodes(
        rows,
        liveRenderState.visibleRowTree,
        liveRenderState.visibleNodes,
        liveRenderState.currentSelectedNodes,
        0,
        liveRenderState.selectedNodeIds,
        actions,
        {
          frameId: null,
          groupPath: [],
        },
        liveRenderState.rowFilter.matchKindByNodeId,
      )
    }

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

  private createRowTreeRoot(ownerDocument: Document): HTMLDivElement {
    const rows = ownerDocument.createElement("div")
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
    const emptyState = rows.ownerDocument.createElement("div")
    emptyState.style.opacity = "0.75"
    emptyState.style.fontSize = "11px"
    emptyState.style.padding = "6px 0"
    emptyState.textContent = rowFilter.active
      ? `No rows match “${this.#rowFilterQuery.trim()}”.`
      : "No layer rows available."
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
    if (!patched || this.#pendingFocusScrollSettlement > 0) {
      this.scheduleDeferredFocusedRowReveal(contentRoot)
    }
  }

  private renderRowFilterControls(
    container: HTMLElement,
    ownerDocument: Document,
    rowFilter: ReturnType<typeof buildSidepanelVisibleRowTreeResult>,
  ): void {
    const controls = ownerDocument.createElement("div")
    controls.style.display = "flex"
    controls.style.alignItems = "center"
    controls.style.gap = "6px"
    controls.style.marginBottom = "6px"

    const searchInput = ownerDocument.createElement("input")
    searchInput.type = "text"
    searchInput.value = this.#rowFilterQuery
    searchInput.placeholder = "Search layer rows"
    searchInput.ariaLabel = "Search layer rows"
    searchInput.spellcheck = false
    searchInput.style.flex = "1"
    searchInput.style.minWidth = "0"
    searchInput.style.fontSize = "12px"
    searchInput.style.padding = "3px 6px"

    searchInput.addEventListener("click", (event) => {
      event.stopPropagation()
    })

    searchInput.addEventListener("input", () => {
      this.updateRowFilterQuery(searchInput.value, true)
    })

    searchInput.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault()
        event.stopPropagation()
        this.clearRowFilterAndFocusRows()
        return
      }

      event.stopPropagation()
    })

    controls.appendChild(searchInput)

    if (rowFilter.active) {
      const clearButton = this.createToolbarButton(ownerDocument, "Clear filter", async () => {
        this.updateRowFilterQuery("", true)
      })
      controls.appendChild(clearButton)
    }

    container.appendChild(controls)

    if (rowFilter.active) {
      const reviewScopeHint = ownerDocument.createElement("div")
      reviewScopeHint.style.opacity = "0.65"
      reviewScopeHint.style.fontSize = "11px"
      reviewScopeHint.style.marginBottom = "6px"
      reviewScopeHint.textContent =
        "Review scope only — move and toolbar commands still act on canonical selected rows."
      container.appendChild(reviewScopeHint)
    }

    if (this.#shouldAutofocusRowFilterInput) {
      try {
        searchInput.focus()
      } catch {
        // no-op; best-effort focus restoration for live filtering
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
    this.requestRowTreeAutofocus()
    this.requestRenderFromLatestModel()
    this.focusContentRootBestEffort()
  }

  notify(message: string): void {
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
    const ownerWindow = ownerDocument.defaultView
    if (ownerWindow && typeof ownerWindow.addEventListener === "function") {
      ownerWindow.addEventListener("resize", this.#windowResizeHandler, { passive: true })
      this.#windowWithResizeListener = ownerWindow
    }
    this.#ownerDocumentWithKeyCapture = ownerDocument
  }

  private detachOwnerDocumentKeyCapture(): void {
    if (
      this.#windowWithResizeListener &&
      typeof this.#windowWithResizeListener.removeEventListener === "function"
    ) {
      this.#windowWithResizeListener.removeEventListener("resize", this.#windowResizeHandler)
    }
    this.#windowWithResizeListener = null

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

  private invalidateStableRevealLayout(): void {
    this.#stableRevealLayout = null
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
    this.invalidateStableRevealLayout()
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
    this.#statusHeader = null
    this.#mountedToolbar = null
    this.#mountedQuickMove = null
    this.#mountedActions = undefined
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
    this.#statusHeader = null
    this.#mountedToolbar = null
    this.#mountedQuickMove = null
    this.#mountedActions = undefined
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
    this.invalidateStableRevealLayout()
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

    const helpExpanded = this.#keyboardHelp.isExpanded()
    let viewportHeight: number
    if (
      focusTargetRoot === this.#rowTreeRoot &&
      isStableRevealLayoutValid(
        this.#stableRevealLayout,
        this.#rowTreeRoot,
        this.#contentRoot,
        helpExpanded,
      )
    ) {
      if (this.#stableRevealLayout.scrollContainer) {
        viewportHeight = this.#stableRevealLayout.viewportHeight
      } else {
        if (this.#stableRevealLayout.focusTargetViewportHeight === null) {
          this.#stableRevealLayout.focusTargetViewportHeight =
            resolveElementViewportHeight(focusTargetRoot)
        }
        viewportHeight = this.#stableRevealLayout.focusTargetViewportHeight
      }
    } else {
      const metrics = resolveScrollContainerWithMetrics(focusTargetRoot)
      if (focusTargetRoot === this.#rowTreeRoot && this.#contentRoot) {
        const snapshot = createStableRevealLayoutSnapshot({
          rowTreeRoot: focusTargetRoot,
          contentRoot: this.#contentRoot,
          helpExpanded,
          metrics,
        })
        if (!metrics) {
          snapshot.focusTargetViewportHeight = resolveElementViewportHeight(focusTargetRoot)
          viewportHeight = snapshot.focusTargetViewportHeight
        } else {
          viewportHeight = metrics.viewportHeight
        }
        this.#stableRevealLayout = snapshot
      } else {
        this.invalidateStableRevealLayout()
        viewportHeight = metrics
          ? metrics.viewportHeight
          : resolveElementViewportHeight(focusTargetRoot)
      }
    }

    if (viewportHeight <= 0) {
      return 1
    }

    return Math.max(1, Math.floor(viewportHeight / ROW_MIN_HEIGHT_PX) - 1)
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

    const mountedRow = this.#renderedRowPreviewStateByNodeId.get(pendingNodeId)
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

    const helpExpanded = this.#keyboardHelp.isExpanded()
    let snapshot: StableRevealLayoutSnapshot | null = isStableRevealLayoutValid(
      this.#stableRevealLayout,
      this.#rowTreeRoot,
      this.#contentRoot,
      helpExpanded,
    )
      ? this.#stableRevealLayout
      : null

    let scrollContainer: HTMLElement | null
    let viewportHeight: number
    let scrollHeight: number
    if (snapshot) {
      scrollContainer = snapshot.scrollContainer
      viewportHeight = snapshot.viewportHeight
      scrollHeight = snapshot.scrollHeight
    } else {
      const metrics = resolveScrollContainerWithMetrics(rowElement)
      scrollContainer = metrics?.container ?? null
      viewportHeight = metrics?.viewportHeight ?? 0
      scrollHeight = metrics?.scrollHeight ?? 0
      if (this.#rowTreeRoot && this.#contentRoot && scrollContainer !== rowElement) {
        snapshot = createStableRevealLayoutSnapshot({
          rowTreeRoot: this.#rowTreeRoot,
          contentRoot: this.#contentRoot,
          helpExpanded,
          metrics,
        })
        this.#stableRevealLayout = snapshot
      } else {
        this.invalidateStableRevealLayout()
      }
    }

    if (!scrollContainer || viewportHeight <= 0) {
      rowElement.scrollIntoView?.({
        block: "nearest",
      })
      return
    }

    const currentScrollTop = resolveElementScrollTop(scrollContainer)
    let rowViewportTop: number
    let rowViewportBottom: number
    let containerHeight: number
    if (snapshot) {
      const resolved = resolveStableRowBounds(snapshot, pendingNodeId, rowElement, currentScrollTop)
      if (!resolved) {
        return
      }
      rowViewportTop = resolved.bounds.top - currentScrollTop
      rowViewportBottom = resolved.bounds.bottom - currentScrollTop
      containerHeight = resolved.containerHeight
    } else {
      const rowRect = rowElement.getBoundingClientRect?.()
      const containerRect = scrollContainer.getBoundingClientRect?.()
      if (!rowRect || !containerRect) {
        return
      }
      rowViewportTop = rowRect.top - containerRect.top
      rowViewportBottom = rowRect.bottom - containerRect.top
      containerHeight = containerRect.bottom - containerRect.top
    }

    const comfortInset = this.resolveReviewCursorComfortInset(viewportHeight)
    const comfortBottom = containerHeight - comfortInset
    let nextScrollTop = currentScrollTop

    if (rowViewportTop < comfortInset) {
      nextScrollTop -= comfortInset - rowViewportTop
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

  private renderNodes(
    container: HTMLElement,
    nodes: readonly LayerNode[],
    visibleNodes: readonly LayerNode[],
    currentSelectedNodes: readonly LayerNode[],
    depth: number,
    selectedNodeIds: ReadonlySet<string>,
    actions: LayerManagerUiActions | undefined,
    branchContext: DragDropBranchContext,
    matchKindByNodeId: ReadonlyMap<string, SidepanelFilterMatchKind>,
  ): void {
    const ownerDocument = container.ownerDocument

    renderSidepanelRowTree({
      nodes,
      depth,
      branchContext,
      resolveNodeFrameId: (node, nodeBranchContext) =>
        this.resolveNodeFrameId(node, nodeBranchContext),
      visitNode: ({
        node,
        depth: nodeDepth,
        branchContext: nodeBranchContext,
        siblingIndex,
        nodeFrameId,
      }) => {
        const nodeDropTarget = this.resolveDropTargetForNode(node, nodeBranchContext, siblingIndex)
        const activeDropHint =
          this.#dragDropController.dropHint?.nodeId === node.id
            ? this.#dragDropController.dropHint
            : null

        const currentInlineRenameState = this.#inlineRenameController.state
        const renameGeneration = this.#inlineRenameDomSession.generation
        const canHandleRename = () =>
          !this.#disposed &&
          this.#inlineRenameDomSession.owns(renameGeneration, this.#host) &&
          !!this.#contentRoot?.contains(row)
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
        const rowDomId = this.resolveRowDomId(node.id)
        const { row, renameInputForAutofocus } = renderSidepanelRow({
          ownerDocument,
          rowDomId,
          node,
          depth: nodeDepth,
          selected,
          focused,
          dropHintKind,
          dropHintLabel: activeDropHint
            ? this.describeDropHint(activeDropHint, node, nodeDropTarget)
            : null,
          actions,
          styleConfig: ROW_STYLE_CONFIG,
          nodeVisualState,
          filterMatchKind,
          inlineRenameState,
          onToggleExpanded: (targetNodeId) => {
            actions?.toggleExpanded(targetNodeId)
          },
          onInlineRenameDraftChange: (nextDraft) => {
            if (canHandleRename()) this.updateInlineRenameDraft(nextDraft)
          },
          onInlineRenameCommit: (targetNodeId) => {
            if (!actions || !canHandleRename()) {
              return
            }

            runUiAction(
              () => this.commitInlineRename(actions, targetNodeId),
              (message) => this.notify(message),
              "Rename failed",
            )
          },
          onInlineRenameCancel: () => {
            if (canHandleRename()) this.cancelInlineRename()
          },
          isInlineRenameActiveForNode: (targetNodeId) =>
            canHandleRename() && this.#inlineRenameController.nodeId === targetNodeId,
          onRenameNodeFromAction: (targetNodeId, initialValue) => {
            this.beginInlineRenameFromInteraction(targetNodeId, initialValue)
          },
          createIconActionButton: (nextOwnerDocument, icon, action) =>
            this.createIconActionButton(nextOwnerDocument, icon, action),
        })

        const renderedRowPreviewState: RenderedRowPreviewState = {
          row,
          rowDomId,
          geometryStamp: captureRowGeometryStamp(row),
          node,
          branchContext: nodeBranchContext,
          siblingIndex,
          selected,
          filterMatchKind,
          nodeVisualState,
          dropHintAssistiveLabel: findRenderedRowDropHintAssistiveLabel(row),
          dropHintIndicator: null,
        }

        this.#renderedRowPreviewStateByNodeId.set(node.id, renderedRowPreviewState)

        if (activeDropHint) {
          this.updateRenderedRowPreview(renderedRowPreviewState, activeDropHint)
        }

        if (actions) {
          bindSidepanelRowInteractions({
            row,
            draggable: node.type !== "frame",
            onRowClick: (event) => {
              const previousFocusedNodeId = this.#focusedNodeId
              this.activateKeyboardCapture()
              this.#focusedNodeId = node.id
              const liveSelectedNodes = this.#latestSelectionResolution
                ? resolveCurrentSidepanelSelectionNodes(this.#latestSelectionResolution)
                : currentSelectedNodes

              const nextSelection = resolveRowClickSelection({
                clickedNode: node,
                visibleNodes,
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
              this.requestFocusedRowReveal(node.id)
              if (this.#latestModel) {
                this.renderPanel(this.#latestModel, undefined, {
                  previousFocusedNodeId,
                  nextFocusedNodeId: node.id,
                })
              }
            },
            onRowDoubleClick: () => {
              this.beginInlineRenameFromInteraction(node.id, node.label)
            },
            onDragStart: (event) => {
              this.#dragDropController.startRowDrag({
                node,
                nodeFrameId,
                branchGroupPath: nodeBranchContext.groupPath,
                rowScope: nodeBranchContext,
                siblingIndex,
                dragEvent: event,
              })
            },
            onDragEnd: () => {
              this.#dragDropController.endRowDrag()
            },
            onDragEnter: (event) => {
              this.#dragDropController.handleDragEnter(
                node.id,
                nodeDropTarget,
                event,
                this.resolveRowDragDropIntentOptions(row, node, event),
              )
            },
            onDragOver: (event) => {
              this.#dragDropController.handleDragOver(
                node.id,
                nodeDropTarget,
                event,
                this.resolveRowDragDropIntentOptions(row, node, event),
              )
            },
            onDragLeave: (relatedTarget) => {
              this.#dragDropController.handleDragLeave(
                node.id,
                !!(relatedTarget && row.contains(relatedTarget)),
              )
            },
            onDrop: (event) => {
              // Architecture seam note:
              // Drag/drop emits reorder-or-reparent intent through UI actions only.
              // The actual mutation path remains command facade -> executeIntent -> adapter.
              void this.handleRowDrop(
                actions,
                node.id,
                nodeDropTarget,
                this.resolveRowDragDropIntentOptions(row, node, event),
              )
            },
          })
        }

        container.appendChild(row)
        if (renameInputForAutofocus) {
          this.#inlineRenameDomSession.setInput(renameInputForAutofocus)
        }

        if (inlineRenameState?.shouldAutofocusInput && renameInputForAutofocus) {
          try {
            renameInputForAutofocus.focus()
          } catch {
            // no-op; best-effort autofocus
          }

          this.#inlineRenameController.markAutofocusHandled(node.id)
        }
      },
    })
  }

  private createIconNode(ownerDocument: Document, iconName: string, fallbackLabel: string): Node {
    const excalidrawLikeIcon = createExcalidrawLikeIconNode(
      ownerDocument,
      iconName,
      fallbackLabel,
      ICON_SIZE_PX,
    )
    if (excalidrawLikeIcon) {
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
