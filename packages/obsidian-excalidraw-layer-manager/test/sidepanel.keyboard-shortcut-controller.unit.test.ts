import { describe, expect, it, vi } from "vitest"

import type { LayerNode } from "../src/model/tree.js"
import type { LayerManagerUiActions } from "../src/ui/renderer.js"
import { keyboardFeatures } from "../src/ui/sidepanel/keyboard/featureRegistry.js"
import {
  type KeyboardShortcutContext,
  SidepanelKeyboardShortcutController,
} from "../src/ui/sidepanel/keyboard/keyboardShortcutController.js"

const makeFrameResolution = (frameId: string | null) => ({
  ok: true as const,
  frameId,
})

const makeNode = (id: string, label = id): LayerNode => ({
  id,
  type: "element",
  elementIds: [id],
  primaryElementId: id,
  children: [],
  canExpand: false,
  isExpanded: false,
  groupId: null,
  frameId: null,
  label,
})

const makeGroupNode = (groupId: string, frameId: string | null = null): LayerNode => ({
  id: `group:${groupId}`,
  type: "group",
  elementIds: ["A", "B"],
  primaryElementId: "A",
  children: [],
  canExpand: true,
  isExpanded: true,
  groupId,
  frameId,
  label: groupId,
})

const makeKeyboardEvent = (
  key: string,
  options?: {
    readonly shiftKey?: boolean
    readonly ctrlKey?: boolean
    readonly metaKey?: boolean
    readonly altKey?: boolean
    readonly code?: string
  },
): KeyboardEvent => {
  return {
    key,
    code: options?.code ?? "",
    shiftKey: options?.shiftKey ?? false,
    ctrlKey: options?.ctrlKey ?? false,
    metaKey: options?.metaKey ?? false,
    altKey: options?.altKey ?? false,
    target: null,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    stopImmediatePropagation: vi.fn(),
  } as unknown as KeyboardEvent
}

describe("sidepanel keyboard shortcut controller", () => {
  it("releases keyboard capture when confirmed focusout leaves content root", () => {
    const releaseKeyboardCapture = vi.fn<() => void>()

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => null,
      resolveKeyboardContext: (context) => context,
      getFocusedNodeId: () => null,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture,
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRenderFromLatestModel: () => {},
    })

    const outsideTarget = { nodeType: 1 } as unknown as EventTarget
    const contentRoot = {
      contains: () => false,
    } as unknown as HTMLElement

    controller.handleContentFocusOut(
      {
        relatedTarget: outsideTarget,
      } as FocusEvent,
      contentRoot,
    )

    expect(releaseKeyboardCapture).toHaveBeenCalledTimes(1)
  })

  it("keeps keyboard capture when focusout stays within content root", () => {
    const releaseKeyboardCapture = vi.fn<() => void>()
    const insideTarget = { nodeType: 1 } as unknown as EventTarget

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => null,
      resolveKeyboardContext: (context) => context,
      getFocusedNodeId: () => null,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture,
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRenderFromLatestModel: () => {},
    })

    const contentRoot = {
      contains: (target: EventTarget | null) => target === insideTarget,
    } as unknown as HTMLElement

    controller.handleContentFocusOut(
      {
        relatedTarget: insideTarget,
      } as FocusEvent,
      contentRoot,
    )

    expect(releaseKeyboardCapture).not.toHaveBeenCalled()
  })

  it("fails closed for keyboard ungroup-like on focused frame rows", async () => {
    const reparentFromNodeIds = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const setLastQuickMoveDestinationToRoot = vi.fn<(targetFrameId: string | null) => void>()
    const notify = vi.fn<(message: string) => void>()
    const runUiAction = vi.fn<(action: () => Promise<unknown>, fallbackMessage: string) => void>(
      (action) => {
        void action()
      },
    )

    const frameNode: LayerNode = {
      id: "frame:F1",
      type: "frame",
      elementIds: ["F1", "A"],
      primaryElementId: "F1",
      children: [],
      canExpand: false,
      isExpanded: false,
      groupId: null,
      frameId: null,
      label: "Frame 1",
    }

    const context: KeyboardShortcutContext = {
      actions: {
        reparentFromNodeIds,
      } as unknown as LayerManagerUiActions,
      selection: {
        elementIds: [],
        nodes: [],
        frameResolution: makeFrameResolution(null),
      },
      visibleNodes: [frameNode],
      nodeById: new Map([[frameNode.id, frameNode]]),
      parentById: new Map([[frameNode.id, null]]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => frameNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot,
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify,
      runUiAction,
      requestRenderFromLatestModel: () => {},
    })

    const event = makeKeyboardEvent("u")
    controller.handleContentKeydown(event)
    await Promise.resolve()
    await Promise.resolve()

    expect(reparentFromNodeIds).not.toHaveBeenCalled()
    expect(setLastQuickMoveDestinationToRoot).not.toHaveBeenCalled()
    expect(notify).toHaveBeenCalledWith(
      "Keyboard move out of group failed: frame rows cannot be structurally moved.",
    )
  })

  it("preserves group structural intent for keyboard ungroup-like on focused group rows", async () => {
    const reparentFromNodeIds = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const setLastQuickMoveDestinationToRoot = vi.fn<(targetFrameId: string | null) => void>()
    const runUiAction = vi.fn<(action: () => Promise<unknown>, fallbackMessage: string) => void>(
      (action) => {
        void action()
      },
    )

    const groupNode = makeGroupNode("G", "Frame-A")
    const context: KeyboardShortcutContext = {
      actions: {
        reparentFromNodeIds,
      } as unknown as LayerManagerUiActions,
      selection: {
        elementIds: [],
        nodes: [],
        frameResolution: makeFrameResolution("Frame-A"),
      },
      visibleNodes: [groupNode],
      nodeById: new Map([[groupNode.id, groupNode]]),
      parentById: new Map([[groupNode.id, null]]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => groupNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot,
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction,
      requestRenderFromLatestModel: () => {},
    })

    controller.handleContentKeydown(makeKeyboardEvent("u"))
    await Promise.resolve()
    await Promise.resolve()

    expect(reparentFromNodeIds).toHaveBeenCalledWith({
      nodeIds: ["group:G"],
      sourceGroupId: "G",
      targetParentPath: [],
      targetFrameId: "Frame-A",
    })
    expect(setLastQuickMoveDestinationToRoot).toHaveBeenCalledWith("Frame-A")
  })

  it("uses explicit row selection before other keyboard reorder targets", async () => {
    const selectedNode = makeGroupNode("G", "Frame-A")
    const focusedNode = makeNode("el:B", "Beta")
    const reorderFromNodeIds = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const reorder = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const runUiAction = vi.fn<(action: () => Promise<unknown>, fallbackMessage: string) => void>(
      (action) => {
        void action()
      },
    )

    const context: KeyboardShortcutContext = {
      actions: {
        reorderFromNodeIds,
        commands: {
          reorder,
        },
      } as unknown as LayerManagerUiActions,
      selection: {
        elementIds: ["A", "B"],
        nodes: [selectedNode],
        explicitSelectedNodes: [selectedNode],
        frameResolution: makeFrameResolution("Frame-A"),
        structuralMove: {
          nodeIds: [selectedNode.id],
          sourceGroupId: "G",
        },
      },
      explicitSelectedNodes: [selectedNode],
      visibleNodes: [selectedNode, focusedNode],
      nodeById: new Map([
        [selectedNode.id, selectedNode],
        [focusedNode.id, focusedNode],
      ]),
      parentById: new Map([
        [selectedNode.id, null],
        [focusedNode.id, null],
      ]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => focusedNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction,
      requestRenderFromLatestModel: () => {},
    })

    controller.handleContentKeydown(makeKeyboardEvent("f"))
    await Promise.resolve()
    await Promise.resolve()

    expect(reorderFromNodeIds).toHaveBeenCalledWith([selectedNode.id], "forward")
    expect(reorderFromNodeIds).not.toHaveBeenCalledWith([focusedNode.id], "forward")
    expect(reorder).not.toHaveBeenCalled()
  })

  it("normalizes uppercase single-letter reorder shortcuts", async () => {
    const selectedNode = makeNode("el:A", "Alpha")
    const reorder = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const runUiAction = vi.fn<(action: () => Promise<unknown>, fallbackMessage: string) => void>(
      (action) => {
        void action()
      },
    )

    const context: KeyboardShortcutContext = {
      actions: {
        reorderFromNodeIds: vi.fn(async () => ({ status: "applied", attempts: 1 as const })),
        commands: {
          reorder,
        },
      } as unknown as LayerManagerUiActions,
      selection: {
        elementIds: [selectedNode.id],
        nodes: [selectedNode],
        frameResolution: makeFrameResolution(null),
      },
      visibleNodes: [selectedNode],
      nodeById: new Map([[selectedNode.id, selectedNode]]),
      parentById: new Map([[selectedNode.id, null]]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => selectedNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction,
      requestRenderFromLatestModel: () => {},
    })

    controller.handleContentKeydown(makeKeyboardEvent("F"))
    await Promise.resolve()
    await Promise.resolve()

    expect(reorder).toHaveBeenCalledWith({
      orderedElementIds: [selectedNode.id],
      mode: "forward",
    })
  })

  it("uses canonical element selection before focused-row fallback when tree selection is absent", async () => {
    const selectedNode = makeNode("el:A", "Alpha")
    const focusedNode = makeNode("el:B", "Beta")
    const reorderFromNodeIds = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const reorder = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const runUiAction = vi.fn<(action: () => Promise<unknown>, fallbackMessage: string) => void>(
      (action) => {
        void action()
      },
    )

    const context: KeyboardShortcutContext = {
      actions: {
        reorderFromNodeIds,
        commands: {
          reorder,
        },
      } as unknown as LayerManagerUiActions,
      selection: {
        elementIds: ["A"],
        nodes: [selectedNode],
        explicitSelectedNodes: null,
        frameResolution: makeFrameResolution(null),
      },
      explicitSelectedNodes: null,
      visibleNodes: [selectedNode, focusedNode],
      nodeById: new Map([
        [selectedNode.id, selectedNode],
        [focusedNode.id, focusedNode],
      ]),
      parentById: new Map([
        [selectedNode.id, null],
        [focusedNode.id, null],
      ]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => focusedNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction,
      requestRenderFromLatestModel: () => {},
    })

    controller.handleContentKeydown(makeKeyboardEvent("f"))
    await Promise.resolve()
    await Promise.resolve()

    expect(reorder).toHaveBeenCalledWith({
      orderedElementIds: ["A"],
      mode: "forward",
    })
    expect(reorderFromNodeIds).not.toHaveBeenCalled()
  })

  it("routes delete, group, and ungroup-like through explicit row selection before focused-row fallback", async () => {
    const selectedNode = makeGroupNode("G", "Frame-A")
    const focusedNode = makeNode("el:B", "Beta")
    const commandDeleteNode = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const commandCreateGroup = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const explicitDeleteAction = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const explicitGroupAction = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const focusedUngroupFallback = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const moveSelectionToRoot = vi.fn(async () => {})
    const runUiAction = vi.fn<(action: () => Promise<unknown>, fallbackMessage: string) => void>(
      (action) => {
        void action()
      },
    )

    const context: KeyboardShortcutContext = {
      actions: {
        deleteNode: explicitDeleteAction,
        createGroupFromNodeIds: explicitGroupAction,
        reparentFromNodeIds: focusedUngroupFallback,
        commands: {
          deleteNode: commandDeleteNode,
          createGroup: commandCreateGroup,
        },
      } as unknown as LayerManagerUiActions,
      selection: {
        elementIds: ["A", "B"],
        nodes: [selectedNode],
        explicitSelectedNodes: [selectedNode],
        frameResolution: makeFrameResolution("Frame-A"),
        structuralMove: {
          nodeIds: [selectedNode.id],
          sourceGroupId: "G",
        },
      },
      explicitSelectedNodes: [selectedNode],
      visibleNodes: [selectedNode, focusedNode],
      nodeById: new Map([
        [selectedNode.id, selectedNode],
        [focusedNode.id, focusedNode],
      ]),
      parentById: new Map([
        [selectedNode.id, null],
        [focusedNode.id, null],
      ]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => focusedNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      ensureHostViewContext: () => true,
      moveSelectionToRoot,
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction,
      requestRenderFromLatestModel: () => {},
    })

    controller.handleContentKeydown(makeKeyboardEvent("Delete"))
    controller.handleContentKeydown(makeKeyboardEvent("g"))
    controller.handleContentKeydown(makeKeyboardEvent("u"))
    await Promise.resolve()
    await Promise.resolve()

    expect(explicitDeleteAction).toHaveBeenCalledWith(selectedNode.id)
    expect(commandDeleteNode).not.toHaveBeenCalled()
    expect(explicitGroupAction).toHaveBeenCalledWith({
      nodeIds: [selectedNode.id],
    })
    expect(commandCreateGroup).not.toHaveBeenCalled()
    expect(moveSelectionToRoot).toHaveBeenCalledWith(context.actions, context.selection)
    expect(focusedUngroupFallback).not.toHaveBeenCalled()
  })

  it("routes delete, group, and ungroup-like through canonical element selection before focused-row fallback", async () => {
    const selectedNode = makeNode("el:A", "Alpha")
    const focusedNode = makeNode("el:B", "Beta")
    const commandDeleteNode = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const commandCreateGroup = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const focusedDeleteFallback = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const focusedGroupFallback = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const focusedUngroupFallback = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const moveSelectionToRoot = vi.fn(async () => {})
    const runUiAction = vi.fn<(action: () => Promise<unknown>, fallbackMessage: string) => void>(
      (action) => {
        void action()
      },
    )

    const context: KeyboardShortcutContext = {
      actions: {
        deleteNode: focusedDeleteFallback,
        createGroupFromNodeIds: focusedGroupFallback,
        reparentFromNodeIds: focusedUngroupFallback,
        commands: {
          deleteNode: commandDeleteNode,
          createGroup: commandCreateGroup,
        },
      } as unknown as LayerManagerUiActions,
      selection: {
        elementIds: ["A"],
        nodes: [selectedNode],
        explicitSelectedNodes: null,
        frameResolution: makeFrameResolution(null),
      },
      explicitSelectedNodes: null,
      visibleNodes: [selectedNode, focusedNode],
      nodeById: new Map([
        [selectedNode.id, selectedNode],
        [focusedNode.id, focusedNode],
      ]),
      parentById: new Map([
        [selectedNode.id, null],
        [focusedNode.id, null],
      ]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => focusedNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      ensureHostViewContext: () => true,
      moveSelectionToRoot,
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction,
      requestRenderFromLatestModel: () => {},
    })

    controller.handleContentKeydown(makeKeyboardEvent("Delete"))
    controller.handleContentKeydown(makeKeyboardEvent("g"))
    controller.handleContentKeydown(makeKeyboardEvent("u"))
    await Promise.resolve()
    await Promise.resolve()

    expect(commandDeleteNode).toHaveBeenCalledWith({
      elementIds: ["A"],
    })
    expect(focusedDeleteFallback).not.toHaveBeenCalled()
    expect(commandCreateGroup).toHaveBeenCalledWith({
      elementIds: ["A"],
    })
    expect(focusedGroupFallback).not.toHaveBeenCalled()
    expect(moveSelectionToRoot).toHaveBeenCalledWith(context.actions, context.selection)
    expect(focusedUngroupFallback).not.toHaveBeenCalled()
  })

  it("falls back to the focused row when keyboard reorder has no tree or canonical selection", async () => {
    const focusedNode = makeNode("el:B", "Beta")
    const reorderFromNodeIds = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const reorder = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const runUiAction = vi.fn<(action: () => Promise<unknown>, fallbackMessage: string) => void>(
      (action) => {
        void action()
      },
    )

    const context: KeyboardShortcutContext = {
      actions: {
        reorderFromNodeIds,
        commands: {
          reorder,
        },
      } as unknown as LayerManagerUiActions,
      selection: {
        elementIds: [],
        nodes: [],
        explicitSelectedNodes: null,
        frameResolution: makeFrameResolution(null),
      },
      explicitSelectedNodes: null,
      visibleNodes: [focusedNode],
      nodeById: new Map([[focusedNode.id, focusedNode]]),
      parentById: new Map([[focusedNode.id, null]]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => focusedNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction,
      requestRenderFromLatestModel: () => {},
    })

    controller.handleContentKeydown(makeKeyboardEvent("f"))
    await Promise.resolve()
    await Promise.resolve()

    expect(reorderFromNodeIds).toHaveBeenCalledWith([focusedNode.id], "forward")
    expect(reorder).not.toHaveBeenCalled()
  })

  it("fails closed with active-selection messaging when keyboard commands have no selection or visible focus target", async () => {
    const deleteNode = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const createGroup = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const reorder = vi.fn(async () => ({ status: "applied", attempts: 1 as const }))
    const moveSelectionToRoot = vi.fn(async () => {})
    const notify = vi.fn<(message: string) => void>()
    const runUiAction = vi.fn<(action: () => Promise<unknown>, fallbackMessage: string) => void>(
      (action) => {
        void action()
      },
    )

    const context: KeyboardShortcutContext = {
      actions: {
        deleteNode: vi.fn(async () => ({ status: "applied", attempts: 1 as const })),
        createGroupFromNodeIds: vi.fn(async () => ({ status: "applied", attempts: 1 as const })),
        reorderFromNodeIds: vi.fn(async () => ({ status: "applied", attempts: 1 as const })),
        commands: {
          deleteNode,
          createGroup,
          reorder,
        },
      } as unknown as LayerManagerUiActions,
      selection: {
        elementIds: [],
        nodes: [],
        explicitSelectedNodes: null,
        frameResolution: makeFrameResolution(null),
      },
      explicitSelectedNodes: null,
      visibleNodes: [],
      nodeById: new Map(),
      parentById: new Map(),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => null,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      ensureHostViewContext: () => true,
      moveSelectionToRoot,
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify,
      runUiAction,
      requestRenderFromLatestModel: () => {},
    })

    controller.handleContentKeydown(makeKeyboardEvent("Delete"))
    controller.handleContentKeydown(makeKeyboardEvent("g"))
    controller.handleContentKeydown(makeKeyboardEvent("f"))
    controller.handleContentKeydown(makeKeyboardEvent("u"))
    await Promise.resolve()
    await Promise.resolve()

    expect(notify.mock.calls.map(([message]) => message)).toEqual([
      "Keyboard delete requires an active selection or a focused row.",
      "Keyboard group requires an active selection or a focused row.",
      "Keyboard reorder requires an active selection or a focused row.",
      "Keyboard move out of group requires an active selection or a focused row.",
    ])
    expect(deleteNode).not.toHaveBeenCalled()
    expect(createGroup).not.toHaveBeenCalled()
    expect(reorder).not.toHaveBeenCalled()
    expect(moveSelectionToRoot).not.toHaveBeenCalled()
  })

  it("claims keyboard event ownership and requests row-tree autofocus for Space selection", () => {
    const focusedNode = makeNode("el:B", "Beta")
    const setSelectionOverrideWithNodes =
      vi.fn<(elementIds: readonly string[], nodes: readonly LayerNode[]) => void>()
    const requestRowTreeAutofocus = vi.fn<() => void>()
    const requestRenderFromLatestModel = vi.fn<() => void>()

    const context: KeyboardShortcutContext = {
      actions: {} as LayerManagerUiActions,
      selection: {
        elementIds: [],
        nodes: [],
        explicitSelectedNodes: null,
        frameResolution: makeFrameResolution(null),
      },
      explicitSelectedNodes: null,
      anchorNodeId: null,
      visibleNodes: [focusedNode],
      nodeById: new Map([[focusedNode.id, focusedNode]]),
      parentById: new Map([[focusedNode.id, null]]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => focusedNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      setSelectionOverrideWithNodes,
      setSelectionAnchorNodeId: () => {},
      requestRowTreeAutofocus,
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRenderFromLatestModel,
    })

    const event = makeKeyboardEvent("Space") as KeyboardEvent & {
      preventDefault: ReturnType<typeof vi.fn>
      stopPropagation: ReturnType<typeof vi.fn>
      stopImmediatePropagation: ReturnType<typeof vi.fn>
    }

    controller.handleContentKeydown(event)

    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(event.stopPropagation).toHaveBeenCalledTimes(1)
    expect(event.stopImmediatePropagation).toHaveBeenCalledTimes(1)
    expect(setSelectionOverrideWithNodes).toHaveBeenCalledWith([focusedNode.id], [focusedNode])
    expect(requestRowTreeAutofocus).toHaveBeenCalledTimes(1)
    expect(requestRenderFromLatestModel).toHaveBeenCalledTimes(1)
  })

  it("delegates keyboard row-selection mutations with source provenance when the host provides a shared selection applicator", () => {
    const focusedNode = makeNode("el:B", "Beta")
    const applyResolvedRowSelection =
      vi.fn<
        (input: {
          source: string
          selectedNodes: readonly LayerNode[]
          selectedElementIds: readonly string[]
          anchorNodeId: string | null
        }) => void
      >()
    const requestRowTreeAutofocus = vi.fn<() => void>()
    const requestRenderFromLatestModel = vi.fn<() => void>()

    const context: KeyboardShortcutContext = {
      actions: {} as LayerManagerUiActions,
      selection: {
        elementIds: [],
        nodes: [],
        explicitSelectedNodes: null,
        frameResolution: makeFrameResolution(null),
      },
      explicitSelectedNodes: null,
      anchorNodeId: null,
      visibleNodes: [focusedNode],
      nodeById: new Map([[focusedNode.id, focusedNode]]),
      parentById: new Map([[focusedNode.id, null]]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => focusedNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      applyResolvedRowSelection,
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRowTreeAutofocus,
      requestRenderFromLatestModel,
    })

    controller.handleContentKeydown(makeKeyboardEvent("Space"))

    expect(applyResolvedRowSelection).toHaveBeenCalledWith({
      source: "keyboardToggle",
      selectedNodes: [focusedNode],
      selectedElementIds: [focusedNode.id],
      anchorNodeId: focusedNode.id,
    })
    expect(requestRowTreeAutofocus).toHaveBeenCalledTimes(1)
    expect(requestRenderFromLatestModel).toHaveBeenCalledTimes(1)
  })

  it("clears the focused row selection on Space when it is already selected", () => {
    const focusedNode = makeNode("el:A", "Alpha")
    const setSelectionOverride = vi.fn<(elementIds: readonly string[] | null) => void>()
    const setSelectionOverrideWithNodes =
      vi.fn<(elementIds: readonly string[], nodes: readonly LayerNode[]) => void>()
    const setSelectionAnchorNodeId = vi.fn<(nodeId: string | null) => void>()
    const mirrorSelectionToHost = vi.fn<(elementIds: readonly string[]) => void>()
    const requestRowTreeAutofocus = vi.fn<() => void>()
    const requestRenderFromLatestModel = vi.fn<() => void>()

    const context: KeyboardShortcutContext = {
      actions: {} as LayerManagerUiActions,
      selection: {
        elementIds: [focusedNode.id],
        nodes: [focusedNode],
        explicitSelectedNodes: [focusedNode],
        frameResolution: makeFrameResolution(null),
      },
      explicitSelectedNodes: [focusedNode],
      anchorNodeId: focusedNode.id,
      visibleNodes: [focusedNode],
      nodeById: new Map([[focusedNode.id, focusedNode]]),
      parentById: new Map([[focusedNode.id, null]]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => focusedNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride,
      setSelectionOverrideWithNodes,
      setSelectionAnchorNodeId,
      mirrorSelectionToHost,
      requestRowTreeAutofocus,
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRenderFromLatestModel,
    })

    controller.handleContentKeydown(makeKeyboardEvent("Space"))

    expect(setSelectionAnchorNodeId).toHaveBeenCalledWith(null)
    expect(setSelectionOverrideWithNodes).not.toHaveBeenCalled()
    expect(setSelectionOverride).toHaveBeenCalledWith([])
    expect(mirrorSelectionToHost).toHaveBeenCalledWith([])
    expect(requestRowTreeAutofocus).toHaveBeenCalledTimes(1)
    expect(requestRenderFromLatestModel).toHaveBeenCalledTimes(1)
  })

  it("adds or removes the focused row on Ctrl+Space to mirror mouse toggle semantics", () => {
    const selectedNode = makeNode("el:A", "Alpha")
    const focusedNode = makeNode("el:B", "Beta")
    const applyResolvedRowSelection =
      vi.fn<
        (input: {
          source: string
          selectedNodes: readonly LayerNode[]
          selectedElementIds: readonly string[]
          anchorNodeId: string | null
        }) => void
      >()
    const requestRowTreeAutofocus = vi.fn<() => void>()
    const requestRenderFromLatestModel = vi.fn<() => void>()

    const context: KeyboardShortcutContext = {
      actions: {} as LayerManagerUiActions,
      selection: {
        elementIds: [selectedNode.id],
        nodes: [selectedNode],
        explicitSelectedNodes: [selectedNode],
        frameResolution: makeFrameResolution(null),
      },
      explicitSelectedNodes: [selectedNode],
      anchorNodeId: selectedNode.id,
      visibleNodes: [selectedNode, focusedNode],
      nodeById: new Map([
        [selectedNode.id, selectedNode],
        [focusedNode.id, focusedNode],
      ]),
      parentById: new Map([
        [selectedNode.id, null],
        [focusedNode.id, null],
      ]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => focusedNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      applyResolvedRowSelection,
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRowTreeAutofocus,
      requestRenderFromLatestModel,
    })

    controller.handleContentKeydown(makeKeyboardEvent("Space", { ctrlKey: true }))

    expect(applyResolvedRowSelection).toHaveBeenCalledWith({
      source: "keyboardModifierToggle",
      selectedNodes: [selectedNode, focusedNode],
      selectedElementIds: [selectedNode.id, focusedNode.id],
      anchorNodeId: focusedNode.id,
    })
    expect(requestRowTreeAutofocus).toHaveBeenCalledTimes(1)
    expect(requestRenderFromLatestModel).toHaveBeenCalledTimes(1)
  })

  it("treats Ctrl+Space with key=Unidentified and code=Space as the same toggle-selection shortcut", () => {
    const selectedNode = makeNode("el:A", "Alpha")
    const focusedNode = makeNode("el:B", "Beta")
    const applyResolvedRowSelection =
      vi.fn<
        (input: {
          source: string
          selectedNodes: readonly LayerNode[]
          selectedElementIds: readonly string[]
          anchorNodeId: string | null
        }) => void
      >()
    const requestRowTreeAutofocus = vi.fn<() => void>()
    const requestRenderFromLatestModel = vi.fn<() => void>()

    const context: KeyboardShortcutContext = {
      actions: {} as LayerManagerUiActions,
      selection: {
        elementIds: [selectedNode.id],
        nodes: [selectedNode],
        explicitSelectedNodes: [selectedNode],
        frameResolution: makeFrameResolution(null),
      },
      explicitSelectedNodes: [selectedNode],
      anchorNodeId: selectedNode.id,
      visibleNodes: [selectedNode, focusedNode],
      nodeById: new Map([
        [selectedNode.id, selectedNode],
        [focusedNode.id, focusedNode],
      ]),
      parentById: new Map([
        [selectedNode.id, null],
        [focusedNode.id, null],
      ]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => focusedNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      applyResolvedRowSelection,
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRowTreeAutofocus,
      requestRenderFromLatestModel,
    })

    controller.handleContentKeydown(
      makeKeyboardEvent("Unidentified", { ctrlKey: true, code: "Space" }),
    )

    expect(applyResolvedRowSelection).toHaveBeenCalledWith({
      source: "keyboardModifierToggle",
      selectedNodes: [selectedNode, focusedNode],
      selectedElementIds: [selectedNode.id, focusedNode.id],
      anchorNodeId: focusedNode.id,
    })
    expect(requestRowTreeAutofocus).toHaveBeenCalledTimes(1)
    expect(requestRenderFromLatestModel).toHaveBeenCalledTimes(1)
  })

  it("does not treat T as a selection shortcut anymore", () => {
    const focusedNode = makeNode("el:B", "Beta")
    const setSelectionOverrideWithNodes =
      vi.fn<(elementIds: readonly string[], nodes: readonly LayerNode[]) => void>()
    const requestRowTreeAutofocus = vi.fn<() => void>()
    const requestRenderFromLatestModel = vi.fn<() => void>()

    const context: KeyboardShortcutContext = {
      actions: {} as LayerManagerUiActions,
      selection: {
        elementIds: [],
        nodes: [],
        explicitSelectedNodes: null,
        frameResolution: makeFrameResolution(null),
      },
      explicitSelectedNodes: null,
      anchorNodeId: null,
      visibleNodes: [focusedNode],
      nodeById: new Map([[focusedNode.id, focusedNode]]),
      parentById: new Map([[focusedNode.id, null]]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => focusedNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      setSelectionOverrideWithNodes,
      setSelectionAnchorNodeId: () => {},
      requestRowTreeAutofocus,
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRenderFromLatestModel,
    })

    controller.handleContentKeydown(makeKeyboardEvent("t"))

    expect(setSelectionOverrideWithNodes).not.toHaveBeenCalled()
    expect(requestRowTreeAutofocus).not.toHaveBeenCalled()
    expect(requestRenderFromLatestModel).not.toHaveBeenCalled()
  })

  it("does not treat Alt+T as a toggle shortcut anymore", () => {
    const selectedNode = makeNode("el:A", "Alpha")
    const focusedNode = makeNode("el:B", "Beta")
    const applyResolvedRowSelection =
      vi.fn<
        (input: {
          source: string
          selectedNodes: readonly LayerNode[]
          selectedElementIds: readonly string[]
          anchorNodeId: string | null
        }) => void
      >()

    const context: KeyboardShortcutContext = {
      actions: {} as LayerManagerUiActions,
      selection: {
        elementIds: [selectedNode.id],
        nodes: [selectedNode],
        explicitSelectedNodes: [selectedNode],
        frameResolution: makeFrameResolution(null),
      },
      explicitSelectedNodes: [selectedNode],
      anchorNodeId: selectedNode.id,
      visibleNodes: [selectedNode, focusedNode],
      nodeById: new Map([
        [selectedNode.id, selectedNode],
        [focusedNode.id, focusedNode],
      ]),
      parentById: new Map([
        [selectedNode.id, null],
        [focusedNode.id, null],
      ]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => focusedNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      applyResolvedRowSelection,
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRenderFromLatestModel: () => {},
    })

    controller.handleContentKeydown(makeKeyboardEvent("†", { altKey: true, code: "KeyT" }))

    expect(applyResolvedRowSelection).not.toHaveBeenCalled()
  })

  it("selects only the focused row on Space to match mouse plain-click semantics", () => {
    const anchorNode = makeNode("el:A", "Alpha")
    const focusedNode = makeNode("el:B", "Beta")
    const setSelectionOverrideWithNodes =
      vi.fn<(elementIds: readonly string[], nodes: readonly LayerNode[]) => void>()
    const setSelectionAnchorNodeId = vi.fn<(nodeId: string | null) => void>()
    const mirrorSelectionToHost = vi.fn<(elementIds: readonly string[]) => void>()
    const requestRenderFromLatestModel = vi.fn<() => void>()
    const setFocusedNode = vi.fn<(nodeId: string | null) => void>()

    const context: KeyboardShortcutContext = {
      actions: {} as LayerManagerUiActions,
      selection: {
        elementIds: ["el:A"],
        nodes: [anchorNode],
        frameResolution: makeFrameResolution(null),
      },
      explicitSelectedNodes: [anchorNode],
      anchorNodeId: anchorNode.id,
      visibleNodes: [anchorNode, focusedNode],
      nodeById: new Map([
        [anchorNode.id, anchorNode],
        [focusedNode.id, focusedNode],
      ]),
      parentById: new Map([
        [anchorNode.id, null],
        [focusedNode.id, null],
      ]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => focusedNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode,
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      setSelectionOverrideWithNodes,
      setSelectionAnchorNodeId,
      mirrorSelectionToHost,
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRenderFromLatestModel,
    })

    controller.handleContentKeydown(makeKeyboardEvent("Space"))

    expect(setSelectionAnchorNodeId).toHaveBeenCalledWith(focusedNode.id)
    expect(setSelectionOverrideWithNodes).toHaveBeenCalledWith(["el:B"], [focusedNode])
    expect(mirrorSelectionToHost).toHaveBeenCalledWith(["el:B"])
    expect(requestRenderFromLatestModel).toHaveBeenCalledTimes(1)
    expect(setFocusedNode).not.toHaveBeenCalled()
  })

  it("deselects the focused row on Space when it is already selected", () => {
    const focusedNode = makeNode("el:B", "Beta")
    const setSelectionOverride = vi.fn<(elementIds: readonly string[] | null) => void>()
    const setSelectionAnchorNodeId = vi.fn<(nodeId: string | null) => void>()
    const mirrorSelectionToHost = vi.fn<(elementIds: readonly string[]) => void>()
    const requestRenderFromLatestModel = vi.fn<() => void>()

    const context: KeyboardShortcutContext = {
      actions: {} as LayerManagerUiActions,
      selection: {
        elementIds: ["el:B"],
        nodes: [focusedNode],
        explicitSelectedNodes: [focusedNode],
        frameResolution: makeFrameResolution(null),
      },
      explicitSelectedNodes: [focusedNode],
      anchorNodeId: focusedNode.id,
      visibleNodes: [focusedNode],
      nodeById: new Map([[focusedNode.id, focusedNode]]),
      parentById: new Map([[focusedNode.id, null]]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => focusedNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride,
      setSelectionAnchorNodeId,
      mirrorSelectionToHost,
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRenderFromLatestModel,
    })

    controller.handleContentKeydown(makeKeyboardEvent("Space"))

    expect(setSelectionAnchorNodeId).toHaveBeenCalledWith(null)
    expect(setSelectionOverride).toHaveBeenCalledWith([])
    expect(mirrorSelectionToHost).toHaveBeenCalledWith([])
    expect(requestRenderFromLatestModel).toHaveBeenCalledTimes(1)
  })

  it("selects only the focused row on N alias to match mouse plain-click semantics", () => {
    const anchorNode = makeNode("el:A", "Alpha")
    const focusedNode = makeNode("el:B", "Beta")
    const setSelectionOverrideWithNodes =
      vi.fn<(elementIds: readonly string[], nodes: readonly LayerNode[]) => void>()
    const setSelectionAnchorNodeId = vi.fn<(nodeId: string | null) => void>()
    const mirrorSelectionToHost = vi.fn<(elementIds: readonly string[]) => void>()
    const requestRenderFromLatestModel = vi.fn<() => void>()

    const context: KeyboardShortcutContext = {
      actions: {} as LayerManagerUiActions,
      selection: {
        elementIds: ["el:A"],
        nodes: [anchorNode],
        frameResolution: makeFrameResolution(null),
      },
      explicitSelectedNodes: [anchorNode],
      anchorNodeId: anchorNode.id,
      visibleNodes: [anchorNode, focusedNode],
      nodeById: new Map([
        [anchorNode.id, anchorNode],
        [focusedNode.id, focusedNode],
      ]),
      parentById: new Map([
        [anchorNode.id, null],
        [focusedNode.id, null],
      ]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => focusedNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      setSelectionOverrideWithNodes,
      setSelectionAnchorNodeId,
      mirrorSelectionToHost,
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRenderFromLatestModel,
    })

    controller.handleContentKeydown(makeKeyboardEvent("n"))

    expect(setSelectionAnchorNodeId).toHaveBeenCalledWith(focusedNode.id)
    expect(setSelectionOverrideWithNodes).toHaveBeenCalledWith(["el:B"], [focusedNode])
    expect(mirrorSelectionToHost).toHaveBeenCalledWith(["el:B"])
    expect(requestRenderFromLatestModel).toHaveBeenCalledTimes(1)
  })

  it("selects the visible range from the current anchor on Shift+Space", () => {
    const anchorNode = makeNode("el:A", "Alpha")
    const middleNode = makeNode("el:B", "Beta")
    const focusedNode = makeNode("el:C", "Gamma")
    const setSelectionOverrideWithNodes =
      vi.fn<(elementIds: readonly string[], nodes: readonly LayerNode[]) => void>()
    const setSelectionAnchorNodeId = vi.fn<(nodeId: string | null) => void>()
    const mirrorSelectionToHost = vi.fn<(elementIds: readonly string[]) => void>()
    const requestRenderFromLatestModel = vi.fn<() => void>()
    const setFocusedNode = vi.fn<(nodeId: string | null) => void>()

    const context: KeyboardShortcutContext = {
      actions: {} as LayerManagerUiActions,
      selection: {
        elementIds: ["el:A"],
        nodes: [anchorNode],
        frameResolution: makeFrameResolution(null),
      },
      explicitSelectedNodes: [anchorNode],
      anchorNodeId: anchorNode.id,
      visibleNodes: [anchorNode, middleNode, focusedNode],
      nodeById: new Map([
        [anchorNode.id, anchorNode],
        [middleNode.id, middleNode],
        [focusedNode.id, focusedNode],
      ]),
      parentById: new Map([
        [anchorNode.id, null],
        [middleNode.id, null],
        [focusedNode.id, null],
      ]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => focusedNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode,
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      setSelectionOverrideWithNodes,
      setSelectionAnchorNodeId,
      mirrorSelectionToHost,
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRenderFromLatestModel,
    })

    controller.handleContentKeydown(makeKeyboardEvent("Space", { shiftKey: true }))

    expect(setSelectionAnchorNodeId).toHaveBeenCalledWith(anchorNode.id)
    expect(setSelectionOverrideWithNodes).toHaveBeenCalledWith(
      ["el:A", "el:B", "el:C"],
      [anchorNode, middleNode, focusedNode],
    )
    expect(mirrorSelectionToHost).toHaveBeenCalledWith(["el:A", "el:B", "el:C"])
    expect(requestRenderFromLatestModel).toHaveBeenCalledTimes(1)
    expect(setFocusedNode).not.toHaveBeenCalled()
  })

  it("preserves explicit row node refs when Shift+Arrow extends keyboard selection", () => {
    const setSelectionOverrideWithNodes =
      vi.fn<(elementIds: readonly string[], nodes: readonly LayerNode[]) => void>()
    const selectElementsInView = vi.fn<(ids: string[]) => void>()
    const groupNode = makeGroupNode("G", "Frame-A")
    const leafNode = makeNode("el:C", "Gamma")

    const context: KeyboardShortcutContext = {
      actions: {} as LayerManagerUiActions,
      selection: {
        elementIds: ["A", "B"],
        nodes: [groupNode],
        frameResolution: makeFrameResolution("Frame-A"),
        structuralMove: {
          nodeIds: [groupNode.id],
          sourceGroupId: "G",
        },
      },
      explicitSelectedNodes: [groupNode],
      visibleNodes: [groupNode, leafNode],
      nodeById: new Map([
        [groupNode.id, groupNode],
        [leafNode.id, leafNode],
      ]),
      parentById: new Map([
        [groupNode.id, null],
        [leafNode.id, null],
      ]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => groupNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      setSelectionOverrideWithNodes,
      ensureHostViewContext: () => true,
      selectElementsInView,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRenderFromLatestModel: () => {},
    })

    controller.handleContentKeydown(makeKeyboardEvent("ArrowDown", { shiftKey: true }))

    expect(setSelectionOverrideWithNodes).toHaveBeenCalledWith(
      ["A", "B", "el:C"],
      [groupNode, leafNode],
    )
    expect(selectElementsInView).toHaveBeenCalledWith(["A", "B", "el:C"])
  })

  it("restores first-row focus when ArrowDown starts without a focused row", () => {
    const setFocusedNode = vi.fn<(nodeId: string | null) => void>()
    const firstNode = makeNode("el:A", "Alpha")
    const secondNode = makeNode("el:B", "Beta")

    const context: KeyboardShortcutContext = {
      actions: {} as LayerManagerUiActions,
      selection: {
        elementIds: [],
        nodes: [],
        frameResolution: makeFrameResolution(null),
      },
      visibleNodes: [firstNode, secondNode],
      nodeById: new Map([
        [firstNode.id, firstNode],
        [secondNode.id, secondNode],
      ]),
      parentById: new Map([
        [firstNode.id, null],
        [secondNode.id, null],
      ]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => null,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode,
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRenderFromLatestModel: () => {},
    })

    controller.handleContentKeydown(makeKeyboardEvent("ArrowDown"))

    expect(setFocusedNode).toHaveBeenCalledWith(firstNode.id)
  })

  it("restores last-row focus when ArrowUp starts without a focused row", () => {
    const setFocusedNode = vi.fn<(nodeId: string | null) => void>()
    const firstNode = makeNode("el:A", "Alpha")
    const secondNode = makeNode("el:B", "Beta")

    const context: KeyboardShortcutContext = {
      actions: {} as LayerManagerUiActions,
      selection: {
        elementIds: [],
        nodes: [],
        frameResolution: makeFrameResolution(null),
      },
      visibleNodes: [firstNode, secondNode],
      nodeById: new Map([
        [firstNode.id, firstNode],
        [secondNode.id, secondNode],
      ]),
      parentById: new Map([
        [firstNode.id, null],
        [secondNode.id, null],
      ]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => null,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode,
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRenderFromLatestModel: () => {},
    })

    controller.handleContentKeydown(makeKeyboardEvent("ArrowUp"))

    expect(setFocusedNode).toHaveBeenCalledWith(secondNode.id)
  })

  it("moves focus to the first and last visible row with Home and End", () => {
    const setFocusedNode = vi.fn<(nodeId: string | null) => void>()
    const firstNode = makeNode("el:A", "Alpha")
    const middleNode = makeNode("el:B", "Beta")
    const lastNode = makeNode("el:C", "Gamma")

    const context: KeyboardShortcutContext = {
      actions: {} as LayerManagerUiActions,
      selection: {
        elementIds: [],
        nodes: [],
        frameResolution: makeFrameResolution(null),
      },
      visibleNodes: [firstNode, middleNode, lastNode],
      nodeById: new Map([
        [firstNode.id, firstNode],
        [middleNode.id, middleNode],
        [lastNode.id, lastNode],
      ]),
      parentById: new Map([
        [firstNode.id, null],
        [middleNode.id, null],
        [lastNode.id, null],
      ]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => middleNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode,
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRenderFromLatestModel: () => {},
    })

    controller.handleContentKeydown(makeKeyboardEvent("Home"))
    controller.handleContentKeydown(makeKeyboardEvent("End"))

    expect(setFocusedNode).toHaveBeenNthCalledWith(1, firstNode.id)
    expect(setFocusedNode).toHaveBeenNthCalledWith(2, lastNode.id)
  })

  it("moves focus by a page with PageDown and PageUp", () => {
    const setFocusedNode = vi.fn<(nodeId: string | null) => void>()
    const firstNode = makeNode("el:A", "Alpha")
    const secondNode = makeNode("el:B", "Beta")
    const thirdNode = makeNode("el:C", "Gamma")
    const fourthNode = makeNode("el:D", "Delta")
    const fifthNode = makeNode("el:E", "Epsilon")

    const context: KeyboardShortcutContext = {
      actions: {} as LayerManagerUiActions,
      selection: {
        elementIds: [],
        nodes: [],
        frameResolution: makeFrameResolution(null),
      },
      visibleNodes: [firstNode, secondNode, thirdNode, fourthNode, fifthNode],
      nodeById: new Map([
        [firstNode.id, firstNode],
        [secondNode.id, secondNode],
        [thirdNode.id, thirdNode],
        [fourthNode.id, fourthNode],
        [fifthNode.id, fifthNode],
      ]),
      parentById: new Map([
        [firstNode.id, null],
        [secondNode.id, null],
        [thirdNode.id, null],
        [fourthNode.id, null],
        [fifthNode.id, null],
      ]),
    }

    const focusedNodeIds = [secondNode.id, fourthNode.id]
    let focusedIndex = 0

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => focusedNodeIds[focusedIndex] ?? null,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: (nodeId) => {
        setFocusedNode(nodeId)
        focusedIndex += 1
      },
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      getPageNavigationStep: () => 2,
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRenderFromLatestModel: () => {},
    })

    controller.handleContentKeydown(makeKeyboardEvent("PageDown"))
    controller.handleContentKeydown(makeKeyboardEvent("PageUp"))

    expect(setFocusedNode).toHaveBeenNthCalledWith(1, fourthNode.id)
    expect(setFocusedNode).toHaveBeenNthCalledWith(2, secondNode.id)
  })

  it("extends explicit selection across a page range on Shift+PageDown", () => {
    const firstNode = makeNode("el:A", "Alpha")
    const secondNode = makeNode("el:B", "Beta")
    const thirdNode = makeNode("el:C", "Gamma")
    const fourthNode = makeNode("el:D", "Delta")
    const fifthNode = makeNode("el:E", "Epsilon")
    const setSelectionOverrideWithNodes =
      vi.fn<(elementIds: readonly string[], nodes: readonly LayerNode[]) => void>()
    const setSelectionAnchorNodeId = vi.fn<(nodeId: string | null) => void>()
    const mirrorSelectionToHost = vi.fn<(elementIds: readonly string[]) => void>()
    const requestRenderFromLatestModel = vi.fn<() => void>()
    const setFocusedNode = vi.fn<(nodeId: string | null) => void>()

    const context: KeyboardShortcutContext = {
      actions: {} as LayerManagerUiActions,
      selection: {
        elementIds: [firstNode.id],
        nodes: [firstNode],
        frameResolution: makeFrameResolution(null),
      },
      explicitSelectedNodes: [firstNode],
      anchorNodeId: firstNode.id,
      visibleNodes: [firstNode, secondNode, thirdNode, fourthNode, fifthNode],
      nodeById: new Map([
        [firstNode.id, firstNode],
        [secondNode.id, secondNode],
        [thirdNode.id, thirdNode],
        [fourthNode.id, fourthNode],
        [fifthNode.id, fifthNode],
      ]),
      parentById: new Map([
        [firstNode.id, null],
        [secondNode.id, null],
        [thirdNode.id, null],
        [fourthNode.id, null],
        [fifthNode.id, null],
      ]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => secondNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode,
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      setSelectionOverrideWithNodes,
      setSelectionAnchorNodeId,
      mirrorSelectionToHost,
      getPageNavigationStep: () => 2,
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRenderFromLatestModel,
    })

    controller.handleContentKeydown(makeKeyboardEvent("PageDown", { shiftKey: true }))

    expect(setSelectionAnchorNodeId).toHaveBeenCalledWith(firstNode.id)
    expect(setSelectionOverrideWithNodes).toHaveBeenCalledWith(
      [firstNode.id, secondNode.id, thirdNode.id, fourthNode.id],
      [firstNode, secondNode, thirdNode, fourthNode],
    )
    expect(mirrorSelectionToHost).toHaveBeenCalledWith([
      firstNode.id,
      secondNode.id,
      thirdNode.id,
      fourthNode.id,
    ])
    expect(requestRenderFromLatestModel).toHaveBeenCalledTimes(1)
    expect(setFocusedNode).toHaveBeenCalledWith(fourthNode.id)
  })

  it("restores first-row focus and expands collapsed groups when ArrowRight starts without a focused row", () => {
    const toggleExpanded = vi.fn<(nodeId: string) => void>()
    const setFocusedNode = vi.fn<(nodeId: string | null) => void>()
    const groupNode = makeGroupNode("G")
    const collapsedGroupNode = {
      ...groupNode,
      isExpanded: false,
    }

    const context: KeyboardShortcutContext = {
      actions: {
        toggleExpanded,
      } as unknown as LayerManagerUiActions,
      selection: {
        elementIds: [],
        nodes: [],
        frameResolution: makeFrameResolution(null),
      },
      visibleNodes: [collapsedGroupNode],
      nodeById: new Map([[collapsedGroupNode.id, collapsedGroupNode]]),
      parentById: new Map([[collapsedGroupNode.id, null]]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => null,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode,
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRenderFromLatestModel: () => {},
    })

    controller.handleContentKeydown(makeKeyboardEvent("ArrowRight"))

    expect(setFocusedNode).toHaveBeenCalledWith(collapsedGroupNode.id)
    expect(toggleExpanded).toHaveBeenCalledWith(collapsedGroupNode.id)
  })

  it("restores first-row focus and collapses expanded groups when ArrowLeft starts without a focused row", () => {
    const toggleExpanded = vi.fn<(nodeId: string) => void>()
    const setFocusedNode = vi.fn<(nodeId: string | null) => void>()
    const groupNode = makeGroupNode("G")

    const context: KeyboardShortcutContext = {
      actions: {
        toggleExpanded,
      } as unknown as LayerManagerUiActions,
      selection: {
        elementIds: [],
        nodes: [],
        frameResolution: makeFrameResolution(null),
      },
      visibleNodes: [groupNode],
      nodeById: new Map([[groupNode.id, groupNode]]),
      parentById: new Map([[groupNode.id, null]]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => null,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode,
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify: () => {},
      runUiAction: () => {},
      requestRenderFromLatestModel: () => {},
    })

    controller.handleContentKeydown(makeKeyboardEvent("ArrowLeft"))

    expect(setFocusedNode).toHaveBeenCalledWith(groupNode.id)
    expect(toggleExpanded).toHaveBeenCalledWith(groupNode.id)
  })

  it("rebinds stale focus once and still expands collapsed groups on ArrowRight", () => {
    const toggleExpanded = vi.fn<(nodeId: string) => void>()
    const setFocusedNode = vi.fn<(nodeId: string | null) => void>()
    const notify = vi.fn<(message: string) => void>()
    const groupNode = makeGroupNode("G")
    const collapsedGroupNode = {
      ...groupNode,
      isExpanded: false,
    }

    const context: KeyboardShortcutContext = {
      actions: {
        toggleExpanded,
      } as unknown as LayerManagerUiActions,
      selection: {
        elementIds: [],
        nodes: [],
        frameResolution: makeFrameResolution(null),
      },
      visibleNodes: [collapsedGroupNode],
      nodeById: new Map([[collapsedGroupNode.id, collapsedGroupNode]]),
      parentById: new Map([[collapsedGroupNode.id, null]]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => "stale",
      setFocusedNodeIdSilently: () => {},
      setFocusedNode,
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify,
      runUiAction: () => {},
      requestRenderFromLatestModel: () => {},
    })

    controller.handleContentKeydown(makeKeyboardEvent("ArrowRight"))

    expect(notify).toHaveBeenCalledWith("Keyboard focus is stale. Refreshing row focus.")
    expect(setFocusedNode).toHaveBeenCalledWith(collapsedGroupNode.id)
    expect(toggleExpanded).toHaveBeenCalledWith(collapsedGroupNode.id)
  })

  it("rebinds stale focus once and still collapses expanded groups on ArrowLeft", () => {
    const toggleExpanded = vi.fn<(nodeId: string) => void>()
    const setFocusedNode = vi.fn<(nodeId: string | null) => void>()
    const notify = vi.fn<(message: string) => void>()
    const groupNode = makeGroupNode("G")

    const context: KeyboardShortcutContext = {
      actions: {
        toggleExpanded,
      } as unknown as LayerManagerUiActions,
      selection: {
        elementIds: [],
        nodes: [],
        frameResolution: makeFrameResolution(null),
      },
      visibleNodes: [groupNode],
      nodeById: new Map([[groupNode.id, groupNode]]),
      parentById: new Map([[groupNode.id, null]]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => "stale",
      setFocusedNodeIdSilently: () => {},
      setFocusedNode,
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: () => {},
      notify,
      runUiAction: () => {},
      requestRenderFromLatestModel: () => {},
    })

    controller.handleContentKeydown(makeKeyboardEvent("ArrowLeft"))

    expect(notify).toHaveBeenCalledWith("Keyboard focus is stale. Refreshing row focus.")
    expect(setFocusedNode).toHaveBeenCalledWith(groupNode.id)
    expect(toggleExpanded).toHaveBeenCalledWith(groupNode.id)
  })

  it("suppresses transient blur before handling Enter rename shortcut", () => {
    const suppressTransientFocusOut = vi.fn<() => void>()
    const beginInlineRename = vi.fn<(nodeId: string, initialValue: string) => void>()
    const runUiAction = vi.fn<(action: () => Promise<unknown>, fallbackMessage: string) => void>(
      (action) => {
        void action()
      },
    )

    const focusedNode = makeNode("el:A", "Alpha")
    const context: KeyboardShortcutContext = {
      actions: {} as LayerManagerUiActions,
      selection: {
        elementIds: [],
        nodes: [],
        frameResolution: makeFrameResolution(null),
      },
      visibleNodes: [focusedNode],
      nodeById: new Map([[focusedNode.id, focusedNode]]),
      parentById: new Map([[focusedNode.id, null]]),
    }

    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (resolvedContext) => resolvedContext,
      getFocusedNodeId: () => focusedNode.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: () => {},
      getInlineRenameNodeId: () => null,
      beginInlineRename,
      commitInlineRename: vi.fn(async () => {}),
      setSelectionOverride: () => {},
      ensureHostViewContext: () => true,
      moveSelectionToRoot: vi.fn(async () => {}),
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut,
      notify: () => {},
      runUiAction,
      requestRenderFromLatestModel: () => {},
    })

    const event = makeKeyboardEvent("Enter")
    controller.handleContentKeydown(event)

    expect(suppressTransientFocusOut).toHaveBeenCalledTimes(1)
    expect(event.preventDefault as unknown as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(1)
    expect(runUiAction).toHaveBeenCalledTimes(1)
    expect(beginInlineRename).toHaveBeenCalledWith("el:A", "Alpha")
  })
})

describe("Given tree shortcuts with optional host capabilities", () => {
  function fixture(withOptionalHandlers = true) {
    const group = makeGroupNode("G")
    const child = makeNode("A")
    const toggleExpanded = vi.fn()
    const collapseAll = vi.fn()
    const context: KeyboardShortcutContext = {
      actions: {
        toggleExpanded,
        ...(withOptionalHandlers ? { collapseAll, expandAll: vi.fn() } : {}),
      } as unknown as LayerManagerUiActions,
      selection: { elementIds: [], nodes: [], frameResolution: makeFrameResolution(null) },
      visibleNodes: [group, child],
      nodeById: new Map([
        [group.id, group],
        [child.id, child],
      ]),
      parentById: new Map([
        [group.id, null],
        [child.id, group.id],
      ]),
    }
    const quickMove = vi.fn(async () => {})
    const structural = vi.fn(async () => {})
    const runUiAction = vi.fn((action: () => Promise<unknown>) => {
      void action()
    })
    const focusFilter = vi.fn(() => false)
    const follow = vi.fn()
    const setFocus = vi.fn()
    const applyRowSelectionGesture = vi.fn()
    const suppress = vi.fn()
    const controller = new SidepanelKeyboardShortcutController({
      getKeyboardContext: () => context,
      resolveKeyboardContext: (value) => value,
      getFocusedNodeId: () => group.id,
      setFocusedNodeIdSilently: () => {},
      setFocusedNode: setFocus,
      getInlineRenameNodeId: () => null,
      beginInlineRename: () => {},
      commitInlineRename: async () => {},
      setSelectionOverride: () => {},
      applyRowSelectionGesture,
      ensureHostViewContext: () => true,
      moveSelectionToRoot: async () => {},
      setLastQuickMoveDestinationToRoot: () => {},
      isTextInputTarget: () => false,
      isKeyboardSuppressed: () => false,
      releaseKeyboardCapture: () => {},
      suppressTransientFocusOut: suppress,
      notify: () => {},
      runUiAction,
      requestRenderFromLatestModel: () => {},
      ...(withOptionalHandlers
        ? {
            focusSelectionInDrawing: async () => {},
            revealSelectionInTree: vi.fn(),
            toggleSelectionPreview: vi.fn(),
            toggleBoardLocator: vi.fn(),
            runNumberedQuickMoveDestination: quickMove,
            runAltStructuralMove: structural,
            focusRowFilterInput: focusFilter,
            toggleFollowOnCanvas: follow,
          }
        : {}),
    })
    function press(
      key: string,
      options?: Parameters<typeof makeKeyboardEvent>[1] & { repeat?: boolean },
    ) {
      const event = makeKeyboardEvent(key, options)
      Object.assign(event, { repeat: options?.repeat ?? false })
      controller.handleContentKeydown(event)
      return event.preventDefault
    }
    return {
      press,
      runUiAction,
      quickMove,
      structural,
      focusFilter,
      follow,
      setFocus,
      applyRowSelectionGesture,
      suppress,
      toggleExpanded,
      collapseAll,
    }
  }

  it("When all handlers exist Then every registered tree binding is claimed exactly once", () => {
    const h = fixture()
    h.focusFilter.mockReturnValue(true)
    // Exercise the real dispatcher but stop at the action boundary, before any layer mutations.
    h.runUiAction.mockImplementation(() => {})
    for (const { context, id, bindings } of keyboardFeatures) {
      if (context !== "tree") continue
      for (const { key, modifier } of bindings) {
        const claim = h.press(key, {
          altKey: modifier === "alt",
          ctrlKey: modifier === "toggle" || modifier === "toggleShift",
          shiftKey: modifier === "shift" || modifier === "toggleShift",
        })
        expect(claim, `${id} ${modifier}:${key}`).toHaveBeenCalledOnce()
      }
    }
  })

  it("When physical and logical keys disagree Then retain movement and navigation precedence", () => {
    const h = fixture()
    h.press("[", { altKey: true, code: "Digit9" })
    h.press("0", { altKey: true, code: "BracketRight" })
    h.press("[", { altKey: true, code: "BracketRight" })
    h.press("´", { altKey: true, code: "BracketRight" })
    h.press("ArrowDown", { code: "Space" })
    expect(h.quickMove.mock.calls).toEqual([
      [9, expect.anything()],
      [0, expect.anything()],
    ])
    expect(h.structural.mock.calls).toEqual([
      ["out", expect.anything()],
      ["in", expect.anything()],
    ])
    expect(h.setFocus).toHaveBeenCalledWith("A")
    expect(h.applyRowSelectionGesture).not.toHaveBeenCalled()
    expect(h.suppress).toHaveBeenCalledTimes(5)
  })

  it("When a host hook is missing Then leave optional commands alone but retain horizontal fallback", () => {
    const h = fixture(false)
    for (const key of ["/", "z", "p", "s"]) expect(h.press(key)).not.toHaveBeenCalled()
    for (const key of ["[", "0"]) expect(h.press(key, { altKey: true })).not.toHaveBeenCalled()
    expect(h.press("ArrowLeft", { shiftKey: true })).toHaveBeenCalledOnce()
    expect(h.toggleExpanded).toHaveBeenCalledWith("group:G")
    expect(h.suppress).toHaveBeenCalledOnce()
    const full = fixture()
    full.press("ArrowLeft", { shiftKey: true })
    expect(full.collapseAll).toHaveBeenCalledOnce()
    expect(full.toggleExpanded).not.toHaveBeenCalled()
  })

  it("When filter focus fails or Follow repeats Then do not claim the event", () => {
    const h = fixture()
    expect(h.press("/")).not.toHaveBeenCalled()
    expect(h.focusFilter).toHaveBeenCalledOnce()
    expect(h.press("Z", { shiftKey: true, repeat: true })).not.toHaveBeenCalled()
    expect(h.follow).not.toHaveBeenCalled()
    expect(h.suppress).not.toHaveBeenCalled()
    expect(h.press("Z", { shiftKey: true })).toHaveBeenCalledOnce()
    expect(h.follow).toHaveBeenCalledOnce()
  })
})
