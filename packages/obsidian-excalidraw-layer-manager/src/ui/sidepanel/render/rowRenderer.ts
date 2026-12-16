import type { LayerNode } from "../../../model/tree.js"
import type { LayerManagerUiActions } from "../../renderer.js"
import { localShortcut } from "../keyboard/featureRegistry.js"
import type { SidepanelFilterMatchKind, SidepanelRowVisualState } from "./rowModel.js"
import {
  buildSidepanelRowDescriptors,
  type SidepanelRowBadgeDescriptor,
  type SidepanelRowBadgeEmphasis,
} from "./rowPresentation.js"

export interface SidepanelInlineRenameRenderState {
  readonly nodeId: string
  readonly draft: string
  readonly shouldAutofocusInput: boolean
}

interface SidepanelRowStyleConfig {
  readonly indentStepPx: number
  readonly rowMinHeightPx: number
  readonly rowFontSizePx: number
  readonly iconButtonSizePx: number
  readonly iconSizePx: number
}

interface SidepanelRowActionIcon {
  readonly iconName: string
  readonly fallbackLabel: string
  readonly title?: string
}

export type SidepanelRowDropHintKind = "reorderBefore" | "reorderAfter" | "reparent"

interface SidepanelRowRenderInput {
  readonly ownerDocument: Document
  readonly rowDomId: string
  readonly node: LayerNode
  readonly depth: number
  readonly siblingIndex?: number
  readonly siblingCount?: number
  readonly selected: boolean
  readonly focused: boolean
  readonly coverSelected?: boolean
  readonly containsSelectionCount?: number
  readonly dropHintKind: SidepanelRowDropHintKind | null
  readonly dropHintLabel: string | null
  readonly actions: LayerManagerUiActions | undefined
  readonly styleConfig: SidepanelRowStyleConfig
  readonly nodeVisualState: SidepanelRowVisualState
  readonly filterMatchKind: SidepanelFilterMatchKind
  readonly inlineRenameState: SidepanelInlineRenameRenderState | null
  readonly onToggleExpanded: (nodeId: string) => void
  readonly onInlineRenameDraftChange: (nextDraft: string) => void
  readonly onInlineRenameCommit: (nodeId: string) => void
  readonly onInlineRenameCancel: () => void
  readonly isInlineRenameActiveForNode: (nodeId: string) => boolean
  readonly onRenameNodeFromAction: (nodeId: string, initialValue: string) => void
  readonly createIconActionButton: (
    ownerDocument: Document,
    icon: SidepanelRowActionIcon,
    action: () => Promise<unknown>,
  ) => HTMLButtonElement
}

interface SidepanelRowRenderResult {
  readonly row: HTMLDivElement
  readonly renameInputForAutofocus: HTMLInputElement | null
  readonly labelElement: HTMLSpanElement | null
  readonly metaHost: HTMLDivElement | null
  readonly firstActionButton: HTMLButtonElement | null
}

const createMetaBadge = (
  ownerDocument: Document,
  text: string,
  emphasis: SidepanelRowBadgeEmphasis = "default",
): HTMLSpanElement => {
  const badge = ownerDocument.createElement("span")
  badge.setAttribute?.("class", `lmx-badge lmx-badge--${emphasis}`)
  badge.textContent = text

  if (emphasis === "match") {
    badge.style.background = "var(--interactive-accent-hover, rgba(120,120,120,0.2))"
    badge.style.color = "var(--text-normal, inherit)"
    return badge
  }

  if (emphasis === "type") {
    badge.style.border = "1px solid var(--background-modifier-border, rgba(120,120,120,0.12))"
    badge.style.background = "transparent"
    badge.style.color = "var(--text-muted, inherit)"
    return badge
  }

  if (emphasis === "structure") {
    badge.style.border = "1px solid var(--background-modifier-border, rgba(120,120,120,0.12))"
    badge.style.background = "var(--background-secondary-alt, rgba(120,120,120,0.08))"
    badge.style.color = "var(--text-muted, inherit)"
    return badge
  }

  if (emphasis === "visibility") {
    badge.style.background = "var(--background-modifier-hover, rgba(120,120,120,0.12))"
    badge.style.color = "var(--text-muted, inherit)"
    return badge
  }

  if (emphasis === "lock") {
    badge.style.background = "var(--background-secondary-alt, rgba(120,120,120,0.12))"
    badge.style.color = "var(--text-muted, inherit)"
    return badge
  }

  badge.style.background = "var(--background-modifier-border, rgba(120,120,120,0.12))"
  badge.style.color = "var(--text-muted, inherit)"
  return badge
}

const resolveRowShellBoxShadow = (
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
  }

  if (dropHintKind === "reorderBefore") {
    shadows.push("inset 0 3px 0 0 var(--interactive-accent, rgba(120,120,120,0.92))")
  }

  if (dropHintKind === "reorderAfter") {
    shadows.push("inset 0 -3px 0 0 var(--interactive-accent, rgba(120,120,120,0.92))")
  }

  return shadows.join(", ")
}

const resolveVisibilityActionIcon = (state: SidepanelRowVisualState): SidepanelRowActionIcon => {
  if (state.visibility === "hidden") {
    return {
      iconName: "eye-off",
      fallbackLabel: "🙈",
      title: "Show all items",
    }
  }

  if (state.visibility === "mixed") {
    return {
      iconName: "eye",
      fallbackLabel: "◐",
      title: "Show hidden items",
    }
  }

  return {
    iconName: "eye",
    fallbackLabel: "👁",
    title: "Hide all items",
  }
}

const resolveLockActionIcon = (state: SidepanelRowVisualState): SidepanelRowActionIcon => {
  if (state.lock === "locked") {
    return {
      iconName: "lock",
      fallbackLabel: "🔒",
      title: "Unlock all items",
    }
  }

  if (state.lock === "mixed") {
    return {
      iconName: "lock",
      fallbackLabel: "◪",
      title: "Lock unlocked items",
    }
  }

  return {
    iconName: "unlock",
    fallbackLabel: "🔓",
    title: "Lock all items",
  }
}

const styleRowActionButton = (button: HTMLButtonElement, kind?: "delete"): void => {
  button.tabIndex = -1
  button.setAttribute?.(
    "class",
    kind === "delete" ? "lmx-row-action lmx-row-action--delete" : "lmx-row-action",
  )
  button.style.flexShrink = "0"
  button.style.border = "1px solid var(--background-modifier-border, rgba(120,120,120,0.16))"
  button.style.background = "var(--background-primary-alt, rgba(120,120,120,0.04))"
  button.style.opacity = "0.85"
}

export function paintRowSiblingPosition(
  row: HTMLElement,
  siblingIndex: number,
  siblingCount: number,
): void {
  if (siblingCount <= 0 || siblingIndex < 0) {
    row.removeAttribute?.("aria-posinset")
    row.removeAttribute?.("aria-setsize")
    return
  }
  const posInSet = `${siblingIndex + 1}`
  const setSize = `${siblingCount}`
  row.setAttribute?.("aria-posinset", posInSet)
  row.setAttribute?.("aria-setsize", setSize)
}

export function paintRowFocus(row: HTMLElement, focused: boolean): void {
  row.style.outline = focused ? "2px solid var(--text-normal, rgba(255,255,255,0.92))" : ""
  row.style.outlineOffset = focused ? "-2px" : ""
  if (focused) {
    row.setAttribute?.("data-lmx-focused", "true")
  } else {
    row.removeAttribute?.("data-lmx-focused")
  }
}

export function paintRowSelection(
  row: HTMLElement,
  selected: boolean,
  filterMatchKind: SidepanelFilterMatchKind,
): void {
  row.ariaSelected = selected ? "true" : "false"
  if (selected) {
    row.style.background = "var(--interactive-accent-hover, rgba(120,120,120,0.2))"
    row.style.borderColor = "var(--interactive-accent, rgba(120,120,120,0.32))"
    return
  }

  if (filterMatchKind === "self") {
    row.style.background = "var(--background-modifier-hover, rgba(120,120,120,0.12))"
    row.style.borderColor = "var(--background-modifier-border, rgba(120,120,120,0.16))"
    return
  }

  row.style.background = ""
  row.style.borderColor = "transparent"
}

export const getTreeActiveDescendant = (tree: HTMLElement): string => {
  return tree.getAttribute?.("aria-activedescendant") ?? ""
}

export const setTreeActiveDescendant = (tree: HTMLElement, rowDomId: string | null): void => {
  if (rowDomId) {
    tree.setAttribute?.("aria-activedescendant", rowDomId)
  } else {
    tree.removeAttribute?.("aria-activedescendant")
  }
}

export const renderSidepanelRow = (input: SidepanelRowRenderInput): SidepanelRowRenderResult => {
  const rowDescriptors = buildSidepanelRowDescriptors({
    node: input.node,
    nodeVisualState: input.nodeVisualState,
    filterMatchKind: input.filterMatchKind,
  })
  const row = input.ownerDocument.createElement("div")
  row.id = input.rowDomId
  row.role = "treeitem"
  row.setAttribute?.("class", "lmx-row")
  row.setAttribute?.("data-lmx-visibility", input.nodeVisualState.visibility)
  row.setAttribute?.("data-lmx-lock", input.nodeVisualState.lock)
  if (input.coverSelected) {
    row.setAttribute?.("data-lmx-cover-selected", "true")
  }
  if ((input.containsSelectionCount ?? 0) > 0) {
    row.setAttribute?.("data-lmx-contains-selection", "true")
  }
  row.style.display = "flex"
  row.style.position = "relative"
  row.style.gap = "3px"
  row.style.minHeight = `${input.styleConfig.rowMinHeightPx}px`
  row.style.paddingLeft = `${input.depth * input.styleConfig.indentStepPx}px`
  row.style.paddingRight = "2px"
  row.style.fontSize = `${input.styleConfig.rowFontSizePx}px`
  row.style.border = "1px solid transparent"
  row.ariaLabel = rowDescriptors.ariaLabel
  row.ariaSelected = input.selected ? "true" : "false"
  row.ariaLevel = `${input.depth + 1}`
  if (input.siblingIndex !== undefined && input.siblingCount !== undefined) {
    paintRowSiblingPosition(row, input.siblingIndex, input.siblingCount)
  }
  if (input.node.canExpand || input.node.children.length > 0) {
    // Filter projections may intentionally suppress expand/collapse controls while still
    // exposing a descendant subtree directly. Keep the tree hierarchy state truthful to the
    // rendered projection even when the current row is not interactively expandable.
    row.ariaExpanded = input.node.isExpanded ? "true" : "false"
  }
  row.tabIndex = -1

  const rowBoxShadow = resolveRowShellBoxShadow(input.nodeVisualState, input.dropHintKind)
  if (rowBoxShadow.length > 0) {
    row.style.boxShadow = rowBoxShadow
  }

  if (input.filterMatchKind === "self") {
    row.style.background = "var(--background-modifier-hover, rgba(120,120,120,0.12))"
    row.style.borderColor = "var(--background-modifier-border, rgba(120,120,120,0.16))"
  }

  if (input.selected) {
    row.style.background = "var(--interactive-accent-hover, rgba(120,120,120,0.2))"
    row.style.borderColor = "var(--interactive-accent, rgba(120,120,120,0.32))"
  }

  if (input.dropHintKind === "reparent" && !input.selected) {
    row.style.background = "var(--interactive-accent-hover, rgba(120,120,120,0.16))"
    row.style.borderColor = "var(--interactive-accent, rgba(120,120,120,0.68))"
  }

  if (input.focused) paintRowFocus(row, true)

  if (input.actions) {
    row.style.cursor = "pointer"
  }

  appendExpandControl(input, row, rowDescriptors.expandButtonLabel)

  const { renameInputForAutofocus, labelElement } = appendLabelOrRenameInput(
    input,
    row,
    rowDescriptors.typeBadge.text,
  )
  const metaHost = appendMetaBadges(input, row, rowDescriptors.metaBadges)
  const firstActionButton = appendRowActionButtons(input, row)
  appendDropHintAssistiveLabel(input, row)

  return {
    row,
    renameInputForAutofocus,
    labelElement,
    metaHost,
    firstActionButton,
  }
}

const appendExpandControl = (
  input: SidepanelRowRenderInput,
  row: HTMLDivElement,
  expandButtonLabel: string | null,
): void => {
  const { node, actions, ownerDocument } = input

  if (node.canExpand && actions) {
    const expandButton = ownerDocument.createElement("button")
    expandButton.type = "button"
    expandButton.tabIndex = -1
    expandButton.setAttribute?.("class", "lmx-row-expand")
    expandButton.textContent = node.isExpanded ? "▾" : "▸"
    expandButton.style.minWidth = `${input.styleConfig.iconButtonSizePx}px`
    expandButton.style.minHeight = `${input.styleConfig.iconButtonSizePx}px`
    expandButton.style.fontSize = `${input.styleConfig.iconSizePx}px`
    if (expandButtonLabel) {
      expandButton.ariaLabel = expandButtonLabel
    }
    expandButton.addEventListener("click", (event) => {
      event.stopPropagation()
      input.onToggleExpanded(node.id)
    })
    row.appendChild(expandButton)
    return
  }

  const spacer = ownerDocument.createElement("span")
  spacer.style.display = "inline-block"
  spacer.style.minWidth = `${input.styleConfig.iconButtonSizePx}px`
  row.appendChild(spacer)
}

const appendLabelOrRenameInput = (
  input: SidepanelRowRenderInput,
  row: HTMLDivElement,
  typeBadgeLabel: string,
): {
  readonly renameInputForAutofocus: HTMLInputElement | null
  readonly labelElement: HTMLSpanElement | null
} => {
  const inlineRenameState =
    input.inlineRenameState?.nodeId === input.node.id ? input.inlineRenameState : null

  row.appendChild(createMetaBadge(input.ownerDocument, typeBadgeLabel, "type"))

  if (inlineRenameState && input.actions) {
    const renameInput = input.ownerDocument.createElement("input")
    renameInput.type = "text"
    renameInput.value = inlineRenameState.draft
    renameInput.ariaLabel = `Rename ${input.node.label}`
    renameInput.setAttribute?.("class", "lmx-rename-input")
    renameInput.style.fontSize = `${input.styleConfig.rowFontSizePx}px`

    renameInput.addEventListener("click", (event) => {
      event.stopPropagation()
    })

    renameInput.addEventListener("input", () => {
      input.onInlineRenameDraftChange(renameInput.value)
    })

    renameInput.addEventListener("keydown", (event) => {
      if (event.isComposing || event.keyCode === 229) {
        event.stopPropagation()
        return
      }

      const shortcut = localShortcut("rename", event.key)
      if (shortcut === "rename.confirm") {
        event.preventDefault()
        event.stopPropagation()
        input.onInlineRenameCommit(input.node.id)
        return
      }

      if (shortcut === "rename.cancel") {
        event.preventDefault()
        event.stopPropagation()
        input.onInlineRenameCancel()
        return
      }

      event.stopPropagation()
    })

    renameInput.addEventListener("blur", () => {
      if (!input.isInlineRenameActiveForNode(input.node.id)) {
        return
      }

      input.onInlineRenameCommit(input.node.id)
    })

    row.appendChild(renameInput)

    // The renderer also needs the current input for focus/caret preservation
    // after the initial autofocus request has already been consumed.
    return {
      renameInputForAutofocus: renameInput,
      labelElement: null,
    }
  }

  const label = input.ownerDocument.createElement("span")
  label.setAttribute?.("class", "lmx-row-label")
  label.textContent = input.node.label
  label.style.fontSize = `${input.styleConfig.rowFontSizePx}px`
  label.style.fontWeight = input.filterMatchKind === "self" ? "600" : "500"
  label.style.opacity =
    input.nodeVisualState.visibility === "hidden"
      ? "0.6"
      : input.nodeVisualState.visibility === "mixed"
        ? "0.85"
        : "1"
  label.style.textDecoration =
    input.nodeVisualState.visibility === "hidden" ? "line-through" : "none"
  row.appendChild(label)

  return {
    renameInputForAutofocus: null,
    labelElement: label,
  }
}

const createMetaHost = (ownerDocument: Document): HTMLDivElement => {
  const metaHost = ownerDocument.createElement("div")
  metaHost.setAttribute?.("class", "lmx-meta-host")
  return metaHost
}

const appendMetaBadges = (
  input: SidepanelRowRenderInput,
  row: HTMLDivElement,
  metaBadges: readonly SidepanelRowBadgeDescriptor[],
): HTMLDivElement | null => {
  const containsCount = input.containsSelectionCount ?? 0
  if (metaBadges.length === 0 && containsCount <= 0) {
    return null
  }

  const metaHost = createMetaHost(input.ownerDocument)

  if (containsCount > 0) {
    const containsBadge = input.ownerDocument.createElement("span")
    containsBadge.setAttribute?.("class", "lmx-badge lmx-contains-badge")
    containsBadge.textContent = `${containsCount} inside`
    metaHost.appendChild(containsBadge)
  }

  for (const badge of metaBadges) {
    metaHost.appendChild(createMetaBadge(input.ownerDocument, badge.text, badge.emphasis))
  }

  row.appendChild(metaHost)
  return metaHost
}

export function patchRowFilterMatch(input: {
  readonly ownerDocument: Document
  readonly row: HTMLDivElement
  readonly node: LayerNode
  readonly nodeVisualState: SidepanelRowVisualState
  readonly selected: boolean
  readonly filterMatchKind: SidepanelFilterMatchKind
  readonly labelElement: HTMLSpanElement | null
  readonly metaHost: HTMLDivElement | null
  readonly firstActionButton: HTMLButtonElement | null
}): HTMLDivElement | null {
  const rowDescriptors = buildSidepanelRowDescriptors({
    node: input.node,
    nodeVisualState: input.nodeVisualState,
    filterMatchKind: input.filterMatchKind,
  })
  input.row.ariaLabel = rowDescriptors.ariaLabel
  paintRowSelection(input.row, input.selected, input.filterMatchKind)
  if (input.labelElement) {
    input.labelElement.style.fontWeight = input.filterMatchKind === "self" ? "600" : "500"
  }

  if (rowDescriptors.metaBadges.length === 0) {
    input.metaHost?.remove()
    return null
  }

  let nextMetaHost = input.metaHost
  if (nextMetaHost && nextMetaHost.parentElement === input.row) {
    for (let i = nextMetaHost.children.length - 1; i >= 0; i -= 1) {
      nextMetaHost.children[i]?.remove()
    }
  } else {
    nextMetaHost?.remove()
    nextMetaHost = createMetaHost(input.ownerDocument)
    const anchor =
      input.firstActionButton && input.firstActionButton.parentElement === input.row
        ? input.firstActionButton
        : null
    if (typeof input.row.insertBefore === "function") {
      input.row.insertBefore(nextMetaHost, anchor)
    } else {
      input.row.appendChild(nextMetaHost)
    }
  }

  for (const badge of rowDescriptors.metaBadges) {
    nextMetaHost.appendChild(createMetaBadge(input.ownerDocument, badge.text, badge.emphasis))
  }
  return nextMetaHost
}

const appendDropHintAssistiveLabel = (
  input: SidepanelRowRenderInput,
  row: HTMLDivElement,
): void => {
  if (!input.dropHintKind) {
    return
  }

  const assistiveLabel = input.ownerDocument.createElement("span")
  assistiveLabel.textContent = input.dropHintLabel ?? "drop target"
  assistiveLabel.style.position = "absolute"
  assistiveLabel.style.width = "1px"
  assistiveLabel.style.height = "1px"
  assistiveLabel.style.padding = "0"
  assistiveLabel.style.margin = "-1px"
  assistiveLabel.style.overflow = "hidden"
  assistiveLabel.style.clip = "rect(0 0 0 0)"
  assistiveLabel.style.clipPath = "inset(50%)"
  assistiveLabel.style.whiteSpace = "nowrap"
  assistiveLabel.style.border = "0"
  row.appendChild(assistiveLabel)
}

const appendRowActionButtons = (
  input: SidepanelRowRenderInput,
  row: HTMLDivElement,
): HTMLButtonElement | null => {
  const actions = input.actions
  if (!actions) {
    return null
  }

  const visibilityButton = input.createIconActionButton(
    input.ownerDocument,
    resolveVisibilityActionIcon(input.nodeVisualState),
    () => actions.toggleVisibilityNode(input.node.id),
  )
  styleRowActionButton(visibilityButton)
  row.appendChild(visibilityButton)

  const lockButton = input.createIconActionButton(
    input.ownerDocument,
    resolveLockActionIcon(input.nodeVisualState),
    () => actions.toggleLockNode(input.node.id),
  )
  styleRowActionButton(lockButton)
  row.appendChild(lockButton)

  const renameButton = input.createIconActionButton(
    input.ownerDocument,
    {
      iconName: "edit-3",
      fallbackLabel: "✎",
      title: "Rename layer",
    },
    async () => {
      input.onRenameNodeFromAction(input.node.id, input.node.label)
    },
  )
  styleRowActionButton(renameButton)
  row.appendChild(renameButton)

  const deleteButton = input.createIconActionButton(
    input.ownerDocument,
    {
      iconName: "trash-2",
      fallbackLabel: "🗑",
      title: "Delete layer",
    },
    () => actions.deleteNode(input.node.id),
  )
  styleRowActionButton(deleteButton, "delete")
  row.appendChild(deleteButton)

  return visibilityButton
}
