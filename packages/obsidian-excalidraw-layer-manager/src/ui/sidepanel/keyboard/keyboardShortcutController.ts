import type { ReorderMode } from "../../../commands/reorderNode.js"
import type { LayerNode } from "../../../model/tree.js"
import { didInteractionApply } from "../../interactionOutcome.js"
import type { LayerManagerUiActions } from "../../renderer.js"
import { resolveRowClickSelection } from "../selection/rowClickSelection.js"
import type { ResolvedSelection } from "../selection/selectionResolution.js"
import {
  resolveExplicitSelectionNodeIds,
  resolveFocusedNodeStructuralMove,
} from "../selection/structuralMoveSelection.js"
import { isFeatureAvailable, type TreeShortcut, treeShortcuts } from "./featureRegistry.js"
import {
  lookupShortcut,
  type ShortcutDiagnostic,
  type ShortcutQuery,
} from "./keyboardDiagnostics.js"
import { traceKeyboardEventIfRelevant } from "./layerManagerKeyboardEventFlightRecorder.js"
import type { LocalBindings } from "./localBindings.js"

export interface KeyboardShortcutContext {
  readonly actions: LayerManagerUiActions
  readonly selection: ResolvedSelection
  readonly explicitSelectedNodes?: readonly LayerNode[] | null
  readonly anchorNodeId?: string | null
  readonly visibleNodes: readonly LayerNode[]
  readonly nodeById: ReadonlyMap<string, LayerNode>
  readonly parentById: ReadonlyMap<string, string | null>
}

export type RowSelectionGestureSource =
  | "keyboardToggle"
  | "keyboardModifierToggle"
  | "keyboardRange"
  | "keyboardExtend"
  | "mouseClick"
  | "mouseToggle"
  | "mouseRange"

export interface RowSelectionGesture {
  readonly source: RowSelectionGestureSource
  readonly selectedNodes: readonly LayerNode[]
  readonly selectedElementIds: readonly string[]
  readonly anchorNodeId: string | null
}

interface KeyboardInteractionLogPayload {
  readonly [key: string]: unknown
}

const renderKeyboardSelectionRequirementMessage = (actionLabel: string): string => {
  return `Keyboard ${actionLabel} requires an active selection or a focused row.`
}

const claimHandledKeyboardEvent = (event: KeyboardEvent): void => {
  event.preventDefault()
  event.stopPropagation?.()
  ;(event as KeyboardEvent & { stopImmediatePropagation?: () => void }).stopImmediatePropagation?.()
}

const findVisibleNodeIndex = (nodes: readonly LayerNode[], targetId: string | null): number => {
  if (!targetId) {
    return -1
  }

  for (let index = 0; index < nodes.length; index += 1) {
    if (nodes[index]?.id === targetId) {
      return index
    }
  }

  return -1
}

interface SidepanelKeyboardShortcutControllerHost {
  readonly bindings?: LocalBindings
  getKeyboardContext: () => KeyboardShortcutContext | null
  resolveKeyboardContext: (context: KeyboardShortcutContext) => KeyboardShortcutContext

  getFocusedNodeId: () => string | null
  setFocusedNodeIdSilently: (nodeId: string | null) => void
  setFocusedNode: (nodeId: string | null) => void
  navigateFocus?: (nodeId: string, context: KeyboardShortcutContext) => void

  getInlineRenameNodeId: () => string | null
  beginInlineRename: (nodeId: string, initialValue: string) => void
  commitInlineRename: (actions: LayerManagerUiActions, nodeId: string) => Promise<void>

  setSelectionOverride: (elementIds: readonly string[] | null) => void
  setSelectionOverrideWithNodes?: (
    elementIds: readonly string[],
    nodes: readonly LayerNode[],
  ) => void
  setSelectionAnchorNodeId?: (nodeId: string | null) => void
  applyResolvedRowSelection?: (input: RowSelectionGesture) => void
  applyRowSelectionGesture?: (input: RowSelectionGesture, nextFocusedNodeId?: string | null) => void
  mirrorSelectionToHost?: (elementIds: readonly string[]) => void
  getPageNavigationStep?: () => number
  ensureHostViewContext: () => boolean
  selectElementsInView?: (ids: string[]) => void

  moveSelectionToRoot: (
    actions: LayerManagerUiActions,
    selection: ResolvedSelection,
    targetFrameId?: string | null,
  ) => Promise<void>
  setLastQuickMoveDestinationToRoot: (targetFrameId: string | null) => void
  runNumberedQuickMoveDestination?: (
    index: number,
    context: KeyboardShortcutContext,
  ) => Promise<void>
  runAltStructuralMove?: (
    direction: "in" | "out",
    context: KeyboardShortcutContext,
  ) => Promise<void>
  focusSelectionInDrawing?: (context: KeyboardShortcutContext) => Promise<void>
  toggleSelectionPreview?: (event: KeyboardEvent) => void
  toggleBoardLocator?: (event: KeyboardEvent) => void
  toggleFollowOnCanvas?: (event: KeyboardEvent) => void
  revealSelectionInTree?: () => void
  focusRowFilterInput?: () => boolean

  isTextInputTarget: (target: EventTarget | null) => boolean
  isInteractiveControlTarget?: (target: EventTarget | null) => boolean
  isKeyboardSuppressed: () => boolean
  releaseKeyboardCapture: () => void
  confirmOutsideFocusOut?: () => void
  suppressTransientFocusOut: () => void

  notify: (message: string) => void
  runUiAction: (action: () => Promise<unknown>, fallbackMessage: string) => void
  requestRenderFromLatestModel: () => void
  requestRowTreeAutofocus?: () => void

  debugInteraction?: (message: string, payload?: KeyboardInteractionLogPayload) => void
}

export class SidepanelKeyboardShortcutController {
  readonly #host: SidepanelKeyboardShortcutControllerHost

  constructor(host: SidepanelKeyboardShortcutControllerHost) {
    this.#host = host
  }

  inspectShortcut(chord: ShortcutQuery): ShortcutDiagnostic {
    const context = this.#host.getKeyboardContext()
    return lookupShortcut(
      chord,
      context && { host: this.#host, actions: context.actions },
      this.#host.bindings?.overrides,
    )
  }

  handleContentKeydown(event: KeyboardEvent): void {
    const targetTagName = this.resolveTargetTagName(event.target)

    this.#host.debugInteraction?.("keydown received", {
      key: event.key,
      code: event.code ?? "",
      shiftKey: event.shiftKey,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      altKey: event.altKey,
      focusedNodeId: this.#host.getFocusedNodeId(),
      targetTagName,
    })
    traceKeyboardEventIfRelevant("controller:keydown-received", event, {
      focusedNodeId: this.#host.getFocusedNodeId(),
      targetTagName,
    })

    if (event.isComposing || event.keyCode === 229) {
      this.traceIgnoredKeydown(event, "imeComposing")
      return
    }

    if (this.isAltModifierStateKey(event)) {
      return
    }

    const baseContext = this.#host.getKeyboardContext()
    if (!baseContext) {
      this.traceIgnoredKeydown(
        event,
        "keyboardContextUnavailable",
        "keydown ignored: keyboard context unavailable",
      )
      return
    }

    const candidates = treeShortcuts(event, this.#host.bindings?.overrides)
    if (this.shouldIgnoreKeydown(event, candidates.length > 0)) return

    const context = this.#host.resolveKeyboardContext(baseContext)
    const shortcut = candidates.find(({ feature }) =>
      isFeatureAvailable(feature, { context: "tree", host: this.#host, actions: context.actions }),
    )
    if (shortcut) this.dispatchShortcut(event, context, shortcut)
  }

  private resolveTargetTagName(target: EventTarget | null): string | null {
    return target && typeof target === "object" && "tagName" in target
      ? `${(target as { readonly tagName?: unknown }).tagName ?? ""}`
      : null
  }

  private traceIgnoredKeydown(event: KeyboardEvent, reason: string, debugMessage?: string): void {
    if (debugMessage) {
      this.#host.debugInteraction?.(debugMessage)
    }

    traceKeyboardEventIfRelevant("controller:keydown-ignored", event, {
      reason,
    })
  }

  private shouldIgnoreKeydown(event: KeyboardEvent, matched: boolean): boolean {
    if (this.#host.isTextInputTarget(event.target)) {
      this.traceIgnoredKeydown(event, "textInputTarget")
      return true
    }

    if (this.#host.isInteractiveControlTarget?.(event.target)) {
      this.traceIgnoredKeydown(event, "interactiveControlTarget")
      return true
    }

    if (this.#host.isKeyboardSuppressed()) {
      this.traceIgnoredKeydown(event, "keyboardSuppressed")
      return true
    }

    if (!matched && event.altKey) {
      this.traceIgnoredKeydown(event, "altShortcutNotAuthorized")
      return true
    }

    if (!matched && (event.ctrlKey || event.metaKey)) {
      this.traceIgnoredKeydown(event, "modifierShortcutNotAuthorized")
      return true
    }

    return false
  }

  private isAltModifierStateKey(event: KeyboardEvent): boolean {
    if (event.ctrlKey || event.metaKey || event.shiftKey) {
      return false
    }

    return event.key === "Alt" || event.code === "AltLeft" || event.code === "AltRight"
  }

  private claimKeyboardShortcut(event: KeyboardEvent): void {
    this.#host.suppressTransientFocusOut()
    claimHandledKeyboardEvent(event)
  }

  private runClaimedKeyboardUiAction(
    event: KeyboardEvent,
    fallbackMessage: string,
    action: () => Promise<void>,
  ): void {
    this.claimKeyboardShortcut(event)
    this.#host.runUiAction(action, fallbackMessage)
  }

  private dispatchShortcut(
    event: KeyboardEvent,
    context: KeyboardShortcutContext,
    shortcut: TreeShortcut,
  ): void {
    const id = shortcut.feature.id
    switch (id) {
      case "focus.previous":
      case "focus.next":
        this.claimKeyboardShortcut(event)
        this.moveFocusedNode(context, id === "focus.previous" ? -1 : 1)
        break
      case "select.previous":
      case "select.next":
        this.claimKeyboardShortcut(event)
        this.extendSelectionWithKeyboard(context, id === "select.previous" ? -1 : 1)
        break
      case "focus.first":
      case "focus.last":
        this.claimKeyboardShortcut(event)
        this.moveFocusedNodeToBoundary(context, id === "focus.first" ? "start" : "end")
        break
      case "focus.pageUp":
      case "focus.pageDown":
        this.claimKeyboardShortcut(event)
        this.moveFocusedNodeByPage(context, id === "focus.pageUp" ? -1 : 1)
        break
      case "select.pageUp":
      case "select.pageDown":
        this.claimKeyboardShortcut(event)
        this.extendSelectionByPage(context, id === "select.pageUp" ? -1 : 1)
        break
      case "tree.expandAll":
        this.claimKeyboardShortcut(event)
        context.actions.expandAll?.()
        break
      case "tree.collapseAll":
        this.claimKeyboardShortcut(event)
        context.actions.collapseAll?.()
        break
      case "tree.expand":
        this.claimKeyboardShortcut(event)
        this.handleArrowRight(context)
        break
      case "tree.collapse":
        this.claimKeyboardShortcut(event)
        this.handleArrowLeft(context)
        break
      case "select.range":
      case "select.addRange":
        this.claimKeyboardShortcut(event)
        traceKeyboardEventIfRelevant("controller:selection-alias", event, { action: "rangeAdd" })
        this.selectVisibleRangeToFocusedNode(context, id === "select.addRange")
        break
      case "select.toggle":
        this.claimKeyboardShortcut(event)
        traceKeyboardEventIfRelevant("controller:selection-alias", event, {
          action: "toggleFocusedNodeSelection",
        })
        this.toggleFocusedNodeSelection(context)
        break
      case "select.row":
        this.claimKeyboardShortcut(event)
        this.selectFocusedNodeLikePlainClick(context)
        break
      case "move.root":
      case "move.destination": {
        const digit = Number(shortcut.binding.key)
        this.runClaimedKeyboardUiAction(
          event,
          "Keyboard move failed",
          () => this.#host.runNumberedQuickMoveDestination?.(digit, context) ?? Promise.resolve(),
        )
        break
      }
      case "move.in":
      case "move.out": {
        const direction = id === "move.in" ? "in" : "out"
        traceKeyboardEventIfRelevant("controller:alt-structural-move", event, {
          direction,
          focusedNodeId: this.#host.getFocusedNodeId(),
        })
        this.runClaimedKeyboardUiAction(
          event,
          direction === "in"
            ? "Keyboard move into group failed"
            : "Keyboard move out of group failed",
          () => this.#host.runAltStructuralMove?.(direction, context) ?? Promise.resolve(),
        )
        break
      }
      case "order.forward":
      case "order.backward":
      case "order.front":
      case "order.back": {
        const mode = {
          "order.forward": "forward",
          "order.backward": "backward",
          "order.front": "front",
          "order.back": "back",
        } as const
        this.runClaimedKeyboardUiAction(event, "Keyboard reorder failed", () =>
          this.runKeyboardReorder(context, mode[id]),
        )
        break
      }
      case "layer.rename":
        this.runClaimedKeyboardUiAction(event, "Keyboard rename failed", () =>
          this.runKeyboardRenameFocused(context),
        )
        break
      case "layer.delete":
        this.runClaimedKeyboardUiAction(event, "Keyboard delete failed", () =>
          this.runKeyboardDeleteSelectionOrFocused(context),
        )
        break
      case "filter.focus":
        if (this.#host.focusRowFilterInput?.()) this.claimKeyboardShortcut(event)
        return
      case "layer.visibility":
        this.runClaimedKeyboardUiAction(event, "Keyboard visibility toggle failed", () =>
          this.runKeyboardToggleVisibility(context),
        )
        break
      case "layer.lock":
        this.runClaimedKeyboardUiAction(event, "Keyboard lock toggle failed", () =>
          this.runKeyboardToggleLock(context),
        )
        break
      case "canvas.follow":
        if (event.repeat) return
        this.claimKeyboardShortcut(event)
        this.#host.toggleFollowOnCanvas?.(event)
        break
      case "canvas.fit":
        this.runClaimedKeyboardUiAction(
          event,
          "Focus in drawing failed",
          () => this.#host.focusSelectionInDrawing?.(context) ?? Promise.resolve(),
        )
        break
      case "tree.reveal":
        this.claimKeyboardShortcut(event)
        this.#host.revealSelectionInTree?.()
        break
      case "preview.selection":
        this.claimKeyboardShortcut(event)
        this.#host.toggleSelectionPreview?.(event)
        break
      case "preview.locator":
        this.claimKeyboardShortcut(event)
        this.#host.toggleBoardLocator?.(event)
        break
      case "group.create":
        this.runClaimedKeyboardUiAction(event, "Keyboard grouping failed", () =>
          this.runKeyboardGroupSelection(context),
        )
        break
      case "group.toRoot":
        this.runClaimedKeyboardUiAction(event, "Keyboard move out of group failed", () =>
          this.runKeyboardUngroupLike(context),
        )
        break
      default:
        id satisfies never
    }
  }

  handleContentFocusOut(event: FocusEvent, contentRoot: HTMLElement | null): void {
    if (!contentRoot) {
      return
    }

    const nextTarget = event.relatedTarget as HTMLElement | null
    if (nextTarget && contentRoot.contains(nextTarget)) {
      return
    }

    this.#host.releaseKeyboardCapture()
    this.#host.confirmOutsideFocusOut?.()

    this.#host.debugInteraction?.("content focusout", {
      focusedNodeId: this.#host.getFocusedNodeId(),
      nextTargetTagName:
        nextTarget && typeof nextTarget === "object" && "tagName" in nextTarget
          ? `${(nextTarget as { readonly tagName?: unknown }).tagName ?? ""}`
          : null,
    })
  }

  private navigate(context: KeyboardShortcutContext, nodeId: string | null): void {
    if (nodeId && this.#host.navigateFocus) this.#host.navigateFocus(nodeId, context)
    else this.#host.setFocusedNode(nodeId)
  }

  private moveFocusedNode(context: KeyboardShortcutContext, delta: -1 | 1): void {
    const visibleNodes = context.visibleNodes
    if (visibleNodes.length === 0) {
      this.#host.setFocusedNodeIdSilently(null)
      return
    }

    const currentFocusedNodeId = this.#host.getFocusedNodeId()
    const currentIndex = findVisibleNodeIndex(visibleNodes, currentFocusedNodeId)

    if (currentIndex === -1) {
      const fallbackIndex = delta > 0 ? 0 : visibleNodes.length - 1
      const fallbackNodeId = visibleNodes[fallbackIndex]?.id ?? null
      this.#host.setFocusedNode(fallbackNodeId)
      return
    }

    const boundedNextIndex = Math.min(visibleNodes.length - 1, Math.max(0, currentIndex + delta))

    const nextFocusedNodeId = visibleNodes[boundedNextIndex]?.id ?? null
    this.navigate(context, nextFocusedNodeId)
  }

  private moveFocusedNodeToBoundary(
    context: KeyboardShortcutContext,
    boundary: "start" | "end",
  ): void {
    if (context.visibleNodes.length === 0) {
      this.#host.setFocusedNodeIdSilently(null)
      return
    }

    const targetIndex = boundary === "start" ? 0 : context.visibleNodes.length - 1
    const targetNodeId = context.visibleNodes[targetIndex]?.id ?? null
    this.navigate(context, targetNodeId)
  }

  private moveFocusedNodeByPage(context: KeyboardShortcutContext, direction: -1 | 1): void {
    const visibleNodes = context.visibleNodes
    if (visibleNodes.length === 0) {
      this.#host.setFocusedNodeIdSilently(null)
      return
    }

    const currentFocusedNodeId = this.#host.getFocusedNodeId()
    const currentIndex = findVisibleNodeIndex(visibleNodes, currentFocusedNodeId)

    if (currentIndex === -1) {
      const fallbackIndex = direction > 0 ? 0 : visibleNodes.length - 1
      const fallbackNodeId = visibleNodes[fallbackIndex]?.id ?? null
      this.#host.setFocusedNode(fallbackNodeId)
      return
    }

    const step = this.resolvePageNavigationStep(context)
    const boundedNextIndex = Math.min(
      visibleNodes.length - 1,
      Math.max(0, currentIndex + step * direction),
    )

    const nextFocusedNodeId = visibleNodes[boundedNextIndex]?.id ?? null
    this.navigate(context, nextFocusedNodeId)
  }

  private extendSelectionWithKeyboard(context: KeyboardShortcutContext, delta: -1 | 1): void {
    this.extendSelectionToRelativeTarget(context, delta)
  }

  private extendSelectionByPage(context: KeyboardShortcutContext, direction: -1 | 1): void {
    this.extendSelectionToRelativeTarget(
      context,
      this.resolvePageNavigationStep(context) * direction,
    )
  }

  private extendSelectionToRelativeTarget(context: KeyboardShortcutContext, delta: number): void {
    const navigationTarget = this.resolveRelativeSelectionTarget(context, delta)
    if (!navigationTarget) {
      return
    }

    const nextSelection = resolveRowClickSelection({
      clickedNode: navigationTarget.nextNode,
      visibleNodes: context.visibleNodes,
      currentSelectedNodes: this.resolveCurrentSelectionNodes(context),
      currentAnchorNodeId: context.anchorNodeId ?? null,
      fallbackAnchorNodeId: navigationTarget.currentNode.id,
      modifiers: {
        shiftKey: true,
        toggleKey: false,
      },
    })

    if (this.#host.applyRowSelectionGesture) {
      this.#host.applyRowSelectionGesture(
        {
          source: "keyboardExtend",
          ...nextSelection,
        },
        navigationTarget.nextNode.id,
      )
      return
    }

    this.applyResolvedRowSelection("keyboardExtend", nextSelection)
    this.#host.setFocusedNode(navigationTarget.nextNode.id)
  }

  private resolveRelativeSelectionTarget(
    context: KeyboardShortcutContext,
    delta: number,
  ): {
    readonly currentNode: LayerNode
    readonly nextNode: LayerNode
  } | null {
    const visibleNodes = context.visibleNodes
    if (visibleNodes.length === 0) {
      this.#host.setFocusedNodeIdSilently(null)
      return null
    }

    const currentFocusedNodeId = this.#host.getFocusedNodeId()
    const currentIndex = findVisibleNodeIndex(visibleNodes, currentFocusedNodeId)
    const fallbackIndex = delta >= 0 ? 0 : visibleNodes.length - 1
    const resolvedCurrentIndex = currentIndex === -1 ? fallbackIndex : currentIndex
    const boundedNextIndex = Math.min(
      visibleNodes.length - 1,
      Math.max(0, resolvedCurrentIndex + delta),
    )

    const currentNode = visibleNodes[resolvedCurrentIndex]
    const nextNode = visibleNodes[boundedNextIndex]
    if (!currentNode || !nextNode) {
      return null
    }

    return {
      currentNode,
      nextNode,
    }
  }

  private resolvePageNavigationStep(context: KeyboardShortcutContext): number {
    const hostStep = this.#host.getPageNavigationStep?.() ?? 0
    if (hostStep > 0) {
      return Math.max(1, Math.min(context.visibleNodes.length, Math.floor(hostStep)))
    }

    return Math.max(1, Math.floor(Math.max(1, context.visibleNodes.length) / 2))
  }

  private resolveFocusedNodeForSelectionGesture(
    context: KeyboardShortcutContext,
  ): LayerNode | null {
    if (context.visibleNodes.length === 0) {
      this.#host.setFocusedNodeIdSilently(null)
      this.#host.notify("Keyboard selection requires at least one visible row.")
      return null
    }

    return this.resolveFocusedNodeForHorizontalNavigation(context)
  }

  private resolveCurrentSelectionNodes(context: KeyboardShortcutContext): readonly LayerNode[] {
    const currentSelectionNodes = context.explicitSelectedNodes ?? context.selection.nodes
    if (currentSelectionNodes.length > 0) {
      return currentSelectionNodes
    }

    if (!context.anchorNodeId) {
      return currentSelectionNodes
    }

    const anchorNode = context.nodeById.get(context.anchorNodeId)
    return anchorNode ? [anchorNode] : currentSelectionNodes
  }

  private applyResolvedRowSelection(
    source: RowSelectionGestureSource,
    input: {
      readonly selectedNodes: readonly LayerNode[]
      readonly selectedElementIds: readonly string[]
      readonly anchorNodeId: string | null
    },
  ): void {
    if (this.#host.applyRowSelectionGesture) {
      this.#host.applyRowSelectionGesture({
        source,
        ...input,
      })
      return
    }

    if (this.#host.applyResolvedRowSelection) {
      this.#host.applyResolvedRowSelection({
        source,
        ...input,
      })
    } else {
      this.#host.setSelectionAnchorNodeId?.(input.anchorNodeId)

      if (input.selectedNodes.length > 0 && this.#host.setSelectionOverrideWithNodes) {
        this.#host.setSelectionOverrideWithNodes(input.selectedElementIds, input.selectedNodes)
      } else if (input.selectedElementIds.length > 0) {
        this.#host.setSelectionOverride(input.selectedElementIds)
      } else {
        this.#host.setSelectionOverride([])
      }

      if (this.#host.mirrorSelectionToHost) {
        this.#host.mirrorSelectionToHost(input.selectedElementIds)
      } else if (this.#host.selectElementsInView) {
        this.#host.ensureHostViewContext()

        try {
          this.#host.selectElementsInView([...input.selectedElementIds])
        } catch {
          // no-op: keep keyboard selection mutation fail-soft when host bridge throws
        }
      }
    }

    this.#host.requestRowTreeAutofocus?.()
    this.#host.requestRenderFromLatestModel()
  }

  private selectFocusedNodeLikePlainClick(context: KeyboardShortcutContext): void {
    const focusedNode = this.resolveFocusedNodeForSelectionGesture(context)
    if (!focusedNode) {
      return
    }

    const currentSelectedNodes = this.resolveCurrentSelectionNodes(context)
    const focusedNodeIsSelected = currentSelectedNodes.some((node) => node.id === focusedNode.id)

    this.applyResolvedRowSelection(
      focusedNodeIsSelected ? "keyboardModifierToggle" : "keyboardToggle",
      resolveRowClickSelection({
        clickedNode: focusedNode,
        visibleNodes: context.visibleNodes,
        currentSelectedNodes,
        currentAnchorNodeId: context.anchorNodeId ?? null,
        fallbackAnchorNodeId: focusedNode.id,
        modifiers: {
          shiftKey: false,
          toggleKey: focusedNodeIsSelected,
        },
      }),
    )
  }

  private toggleFocusedNodeSelection(context: KeyboardShortcutContext): void {
    const focusedNode = this.resolveFocusedNodeForSelectionGesture(context)
    if (!focusedNode) {
      return
    }

    this.applyResolvedRowSelection(
      "keyboardModifierToggle",
      resolveRowClickSelection({
        clickedNode: focusedNode,
        visibleNodes: context.visibleNodes,
        currentSelectedNodes: this.resolveCurrentSelectionNodes(context),
        currentAnchorNodeId: context.anchorNodeId ?? null,
        fallbackAnchorNodeId: focusedNode.id,
        modifiers: {
          shiftKey: false,
          toggleKey: true,
        },
      }),
    )
  }

  private selectVisibleRangeToFocusedNode(
    context: KeyboardShortcutContext,
    toggleKey = false,
  ): void {
    const focusedNode = this.resolveFocusedNodeForSelectionGesture(context)
    if (!focusedNode) {
      return
    }

    this.applyResolvedRowSelection(
      "keyboardRange",
      resolveRowClickSelection({
        clickedNode: focusedNode,
        visibleNodes: context.visibleNodes,
        currentSelectedNodes: this.resolveCurrentSelectionNodes(context),
        currentAnchorNodeId: context.anchorNodeId ?? null,
        fallbackAnchorNodeId: focusedNode.id,
        modifiers: {
          shiftKey: true,
          toggleKey,
        },
      }),
    )
  }

  private resolveFocusedNodeForHorizontalNavigation(
    context: KeyboardShortcutContext,
  ): LayerNode | null {
    const focusedNodeId = this.#host.getFocusedNodeId()
    if (focusedNodeId) {
      const focusedNode = context.nodeById.get(focusedNodeId)
      if (focusedNode) {
        return focusedNode
      }

      this.#host.notify("Keyboard focus is stale. Refreshing row focus.")
    }

    const fallbackNode = context.visibleNodes[0] ?? null
    if (!fallbackNode) {
      this.#host.setFocusedNodeIdSilently(null)
      return null
    }

    this.#host.setFocusedNode(fallbackNode.id)
    return fallbackNode
  }

  private handleArrowRight(context: KeyboardShortcutContext): void {
    const focusedNode = this.resolveFocusedNodeForHorizontalNavigation(context)
    if (!focusedNode) {
      return
    }

    if (focusedNode.canExpand && !focusedNode.isExpanded) {
      context.actions.toggleExpanded(focusedNode.id)
      return
    }

    this.focusFirstVisibleChild(context, focusedNode.id)
  }

  private handleArrowLeft(context: KeyboardShortcutContext): void {
    const focusedNode = this.resolveFocusedNodeForHorizontalNavigation(context)
    if (!focusedNode) {
      return
    }

    if (focusedNode.canExpand && focusedNode.isExpanded) {
      context.actions.toggleExpanded(focusedNode.id)
      return
    }

    this.focusParentNode(context, focusedNode.id)
  }

  private focusParentNode(context: KeyboardShortcutContext, nodeId: string): void {
    const parentNodeId = context.parentById.get(nodeId)
    if (!parentNodeId) {
      return
    }

    this.#host.setFocusedNode(parentNodeId)
  }

  private focusFirstVisibleChild(context: KeyboardShortcutContext, nodeId: string): void {
    const nodeIndex = context.visibleNodes.findIndex((node) => node.id === nodeId)
    if (nodeIndex === -1) {
      return
    }

    for (let index = nodeIndex + 1; index < context.visibleNodes.length; index += 1) {
      const candidate = context.visibleNodes[index]
      if (!candidate) {
        continue
      }

      if (context.parentById.get(candidate.id) === nodeId) {
        this.#host.setFocusedNode(candidate.id)
        return
      }
    }
  }

  /**
   * Keyboard-first tree selection command precedence:
   * explicit row selection -> canonical element selection -> focused-row fallback.
   */
  private resolveFocusedNodeIdOrNotify(
    context: KeyboardShortcutContext,
    emptyMessage: string,
  ): string | null {
    let focusedNodeId = this.#host.getFocusedNodeId()

    if (!focusedNodeId) {
      focusedNodeId = context.visibleNodes[0]?.id ?? null
      this.#host.setFocusedNodeIdSilently(focusedNodeId)
    }

    if (!focusedNodeId) {
      this.#host.notify(emptyMessage)
      return null
    }

    return focusedNodeId
  }

  private async runKeyboardRenameFocused(context: KeyboardShortcutContext): Promise<void> {
    const focusedNodeId = this.resolveFocusedNodeIdOrNotify(
      context,
      "Keyboard rename requires at least one visible row.",
    )
    if (!focusedNodeId) {
      return
    }

    const focusedNode = context.nodeById.get(focusedNodeId)
    if (!focusedNode) {
      this.#host.notify("Keyboard rename failed: focused row is stale.")
      return
    }

    if (this.#host.getInlineRenameNodeId() === focusedNode.id) {
      await this.#host.commitInlineRename(context.actions, focusedNode.id)
      return
    }

    this.#host.beginInlineRename(focusedNode.id, focusedNode.label)
  }

  private async runKeyboardToggleVisibility(context: KeyboardShortcutContext): Promise<void> {
    const explicitSelectedNodeIds = resolveExplicitSelectionNodeIds({
      explicitSelectedNodes: context.explicitSelectedNodes,
    })
    const explicitSelectedNodeId =
      explicitSelectedNodeIds.length === 1 ? (explicitSelectedNodeIds[0] ?? null) : null
    if (explicitSelectedNodeId) {
      await context.actions.toggleVisibilityNode(explicitSelectedNodeId)
      return
    }

    if (context.selection.elementIds.length > 0) {
      await context.actions.commands.toggleVisibility({
        elementIds: context.selection.elementIds,
      })
      return
    }

    const focusedNodeId = this.resolveFocusedNodeIdOrNotify(
      context,
      renderKeyboardSelectionRequirementMessage("visibility toggle"),
    )
    if (!focusedNodeId) {
      return
    }

    await context.actions.toggleVisibilityNode(focusedNodeId)
  }

  private async runKeyboardToggleLock(context: KeyboardShortcutContext): Promise<void> {
    const explicitSelectedNodeIds = resolveExplicitSelectionNodeIds({
      explicitSelectedNodes: context.explicitSelectedNodes,
    })
    const explicitSelectedNodeId =
      explicitSelectedNodeIds.length === 1 ? (explicitSelectedNodeIds[0] ?? null) : null
    if (explicitSelectedNodeId) {
      await context.actions.toggleLockNode(explicitSelectedNodeId)
      return
    }

    if (context.selection.elementIds.length > 0) {
      await context.actions.commands.toggleLock({
        elementIds: context.selection.elementIds,
      })
      return
    }

    const focusedNodeId = this.resolveFocusedNodeIdOrNotify(
      context,
      renderKeyboardSelectionRequirementMessage("lock toggle"),
    )
    if (!focusedNodeId) {
      return
    }

    await context.actions.toggleLockNode(focusedNodeId)
  }

  private async runKeyboardDeleteSelectionOrFocused(
    context: KeyboardShortcutContext,
  ): Promise<void> {
    const explicitSelectedNodeIds = resolveExplicitSelectionNodeIds({
      explicitSelectedNodes: context.explicitSelectedNodes,
    })
    const explicitSelectedNodeId =
      explicitSelectedNodeIds.length === 1 ? (explicitSelectedNodeIds[0] ?? null) : null
    if (explicitSelectedNodeId) {
      await context.actions.deleteNode(explicitSelectedNodeId)
      return
    }

    if (context.selection.elementIds.length > 0) {
      await context.actions.commands.deleteNode({
        elementIds: context.selection.elementIds,
      })
      return
    }

    const focusedNodeId = this.#host.getFocusedNodeId()
    if (!focusedNodeId) {
      this.#host.notify(renderKeyboardSelectionRequirementMessage("delete"))
      return
    }

    await context.actions.deleteNode(focusedNodeId)
  }

  private async runKeyboardGroupSelection(context: KeyboardShortcutContext): Promise<void> {
    const explicitSelectedNodeIds = resolveExplicitSelectionNodeIds({
      explicitSelectedNodes: context.explicitSelectedNodes,
    })
    if (explicitSelectedNodeIds.length > 0) {
      await context.actions.createGroupFromNodeIds({
        nodeIds: explicitSelectedNodeIds,
      })
      return
    }

    if (context.selection.elementIds.length > 0) {
      await context.actions.commands.createGroup({
        elementIds: context.selection.elementIds,
      })
      return
    }

    const focusedNodeId = this.resolveFocusedNodeIdOrNotify(
      context,
      renderKeyboardSelectionRequirementMessage("group"),
    )
    if (!focusedNodeId) {
      return
    }

    await context.actions.createGroupFromNodeIds({
      nodeIds: [focusedNodeId],
    })
  }

  private async runKeyboardReorder(
    context: KeyboardShortcutContext,
    mode: ReorderMode,
  ): Promise<void> {
    const explicitSelectedNodeIds = resolveExplicitSelectionNodeIds({
      explicitSelectedNodes: context.explicitSelectedNodes,
    })
    if (explicitSelectedNodeIds.length > 0) {
      await context.actions.reorderFromNodeIds(explicitSelectedNodeIds, mode)
      return
    }

    if (context.selection.elementIds.length > 0) {
      await context.actions.commands.reorder({
        orderedElementIds: context.selection.elementIds,
        mode,
      })
      return
    }

    const focusedNodeId = this.resolveFocusedNodeIdOrNotify(
      context,
      renderKeyboardSelectionRequirementMessage("reorder"),
    )
    if (!focusedNodeId) {
      return
    }

    await context.actions.reorderFromNodeIds([focusedNodeId], mode)
  }

  private async runKeyboardUngroupLike(context: KeyboardShortcutContext): Promise<void> {
    if (context.selection.elementIds.length > 0) {
      await this.#host.moveSelectionToRoot(context.actions, context.selection)
      return
    }

    const focusedNodeId = this.resolveFocusedNodeIdOrNotify(
      context,
      renderKeyboardSelectionRequirementMessage("move out of group"),
    )
    if (!focusedNodeId) {
      return
    }

    const focusedNode = context.nodeById.get(focusedNodeId)
    if (!focusedNode) {
      this.#host.notify("Keyboard move out of group failed: focused row is stale.")
      return
    }

    const structuralMove = resolveFocusedNodeStructuralMove(focusedNode)
    if (!structuralMove) {
      this.#host.notify(
        "Keyboard move out of group failed: frame rows cannot be structurally moved.",
      )
      return
    }

    const targetFrameId = focusedNode.frameId ?? null

    const outcome = await context.actions.reparentFromNodeIds({
      nodeIds: structuralMove.nodeIds,
      sourceGroupId: structuralMove.sourceGroupId,
      targetParentPath: [],
      targetFrameId,
    })

    if (didInteractionApply(outcome)) {
      this.#host.setLastQuickMoveDestinationToRoot(targetFrameId)
    }
  }
}
