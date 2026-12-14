import type { ReorderMode, ReorderPlacement } from "../commands/reorderNode.js"
import type { LayerNode } from "../model/tree.js"
import type { LayerManagerCommandFacade } from "../runtime/commandFacade.js"
import type { ExecuteIntentOutcome } from "../runtime/intentExecution.js"

export interface CreateGroupFromNodeIdsInput {
  readonly nodeIds: readonly string[]
  readonly nameSeed?: string
}

export interface ReparentFromNodeIdsInput {
  readonly nodeIds: readonly string[]
  readonly sourceGroupId: string | null
  readonly targetParentPath: readonly string[]
  readonly targetFrameId: string | null
  readonly notifyOnFailure?: boolean
}

export interface ReorderRelativeToNodeIdsInput {
  readonly nodeIds: readonly string[]
  readonly anchorNodeId: string
  readonly placement: ReorderPlacement
  readonly notifyOnFailure?: boolean
}

export type FocusElementsInDrawingOutcome =
  | {
      readonly ok: true
      readonly focusedCount: number
    }
  | {
      readonly ok: false
      readonly reason:
        | "emptySelection"
        | "hostUnavailable"
        | "elementsNotFound"
        | "capabilityMissing"
    }

export type PanElementsInDrawingOutcome =
  | {
      readonly ok: true
      readonly panned: boolean
      readonly matchedCount: number
    }
  | {
      readonly ok: false
      readonly reason:
        | "emptySelection"
        | "hostUnavailable"
        | "elementsNotFound"
        | "capabilityMissing"
        | "viewportInvalid"
    }

export interface ExternalCanvasSelectionContext {
  readonly editingGroupId: string | null
  readonly selectedGroupIds: readonly string[]
  readonly isMarqueeSelecting: boolean
  readonly changeSeq: number
}

export interface LayerManagerUiActions {
  readonly beginInteraction: () => void
  readonly endInteraction: () => void
  readonly toggleExpanded: (nodeId: string) => void
  readonly expandNodes?: (nodeIds: readonly string[]) => void
  readonly expandAll?: () => void
  readonly collapseAll?: () => void
  readonly focusElementsInDrawing?: (elementIds: readonly string[]) => FocusElementsInDrawingOutcome
  readonly panElementsInDrawing?: (
    elementIds: readonly string[],
    options?: { readonly onlyIfOutsideViewport?: boolean; readonly animate?: boolean },
  ) => PanElementsInDrawingOutcome
  readonly exportSelectionPreviewSvg?: (elementIds: readonly string[]) => Promise<SVGElement | null>
  readonly toggleVisibilityNode: (nodeId: string) => Promise<ExecuteIntentOutcome>
  readonly toggleLockNode: (nodeId: string) => Promise<ExecuteIntentOutcome>
  readonly renameNode: (nodeId: string, nextName: string) => Promise<ExecuteIntentOutcome>
  readonly deleteNode: (nodeId: string) => Promise<ExecuteIntentOutcome>
  readonly createGroupFromNodeIds: (
    input: CreateGroupFromNodeIdsInput,
  ) => Promise<ExecuteIntentOutcome>
  readonly reorderFromNodeIds: (
    nodeIds: readonly string[],
    mode?: ReorderMode,
  ) => Promise<ExecuteIntentOutcome>
  readonly reorderRelativeToNodeIds: (
    input: ReorderRelativeToNodeIdsInput,
  ) => Promise<ExecuteIntentOutcome>
  readonly reparentFromNodeIds: (input: ReparentFromNodeIdsInput) => Promise<ExecuteIntentOutcome>
  readonly commands: LayerManagerCommandFacade
}

export interface ElementVisualState {
  readonly opacity: number
  readonly locked: boolean
}

export interface RenderViewModel {
  /** Authoritative full structural tree; visible rows are derived in the renderer layer. */
  readonly tree: readonly LayerNode[]
  readonly selectedIds: ReadonlySet<string>
  readonly sceneVersion: number
  readonly elementStateById?: ReadonlyMap<string, ElementVisualState>
  readonly externalSelectionContext?: ExternalCanvasSelectionContext | null
  readonly actions?: LayerManagerUiActions
}

export interface LayerManagerRenderer {
  render(model: RenderViewModel): void
  renderSelectionUpdate?(model: RenderViewModel): void
  hasMatchingRenderedSelection?(selectedIds: ReadonlySet<string>): boolean
  notifyViewportChanged?(info: {
    readonly geometryChanged: boolean
    readonly cameraChanged: boolean
    readonly manualCameraInput?: boolean
  }): void
  notify?(message: string): void
  dispose?(): void
}

export class ConsoleRenderer implements LayerManagerRenderer {
  render(model: RenderViewModel): void {
    const lines: string[] = []

    const walk = (nodes: readonly LayerNode[], level: number): void => {
      for (const node of nodes) {
        const indent = "  ".repeat(level)
        lines.push(`${indent}- [${node.type}] ${node.label} (${node.elementIds.length})`)
        if (node.isExpanded && node.children.length > 0) {
          walk(node.children, level + 1)
        }
      }
    }

    walk(model.tree, 0)
    console.log(`[LMX] render@${model.sceneVersion}\n${lines.join("\n")}`)
  }

  notify(message: string): void {
    console.log(`[LMX] ${message}`)
  }
}
