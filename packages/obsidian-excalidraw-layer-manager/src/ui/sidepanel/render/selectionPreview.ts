import type { RawExcalidrawElement } from "../../../adapter/excalidraw-types.js"
import type { LayerNode } from "../../../model/tree.js"
import { SidepanelBoardLocator } from "./boardLocator.js"
import type { ViewportScreenOffsets } from "./sceneViewportGeometry.js"

const MAX_AUTO_PREVIEW_ELEMENTS = 120
const PREVIEW_DEBOUNCE_MS = 60
const CURSOR_PREVIEW_DEBOUNCE_MS = 140

export interface SelectionPreviewUpdateInput {
  readonly container: HTMLElement
  readonly insertBeforeNode: HTMLElement | null
  readonly ownerDocument: Document
  readonly selectedElementIds: readonly string[]
  readonly selectedNodes: readonly LayerNode[]
  readonly cursorNode?: LayerNode | null
  readonly breadcrumb?: { readonly shortText: string; readonly fullText: string } | null
  readonly sceneVersion: number
  readonly sceneKey: string
  readonly canFocusInDrawing: boolean
  readonly followActive?: boolean
  readonly filterHiddenNotice?: string | null
  readonly onClearFilter?: () => void
  readonly onRevealInTree?: () => void
  readonly boardElements?: readonly RawExcalidrawElement[] | null
  readonly boardAppState?: Record<string, unknown> | undefined
  readonly boardViewportOffsets?: ViewportScreenOffsets | null | undefined
  readonly exportSvg: ((elementIds: readonly string[]) => Promise<SVGElement | null>) | null
  readonly onFocusInDrawing: (elementIds?: readonly string[]) => void
}

const buildSelectionSummary = (
  selectedNodes: readonly LayerNode[],
  selectedElementCount: number,
  cursorNode: LayerNode | null,
  breadcrumb: { readonly shortText: string; readonly fullText: string } | null,
): {
  readonly mode: "selection" | "cursor" | "idle"
  readonly badgeText: string
  readonly title: string
  readonly fullTitle: string
  readonly detail: string
} => {
  if (selectedElementCount > 0) {
    const badgeText = selectedElementCount === 1 ? "Selected" : `Selected ${selectedElementCount}`
    if (breadcrumb) {
      return {
        mode: "selection",
        badgeText,
        title: breadcrumb.shortText,
        fullTitle: breadcrumb.fullText,
        detail: selectedElementCount === 1 ? "1 item" : `${selectedElementCount} items`,
      }
    }
    if (selectedNodes.length === 1 && selectedNodes[0]) {
      const only = selectedNodes[0]
      const kind = only.type === "group" ? "Group" : only.type === "frame" ? "Frame" : "Layer"
      const title = `${kind} · ${only.label}`
      return {
        mode: "selection",
        badgeText,
        title,
        fullTitle: title,
        detail: selectedElementCount === 1 ? "1 item" : `${selectedElementCount} items`,
      }
    }
    return {
      mode: "selection",
      badgeText,
      title: "Selection preview",
      fullTitle: "Selection preview",
      detail: selectedElementCount === 1 ? "1 element" : `${selectedElementCount} elements`,
    }
  }

  if (cursorNode && cursorNode.elementIds.length > 0) {
    const title = breadcrumb?.shortText ?? cursorNode.label
    return {
      mode: "cursor",
      badgeText: "Cursor",
      title,
      fullTitle: breadcrumb?.fullText ?? cursorNode.label,
      detail:
        cursorNode.elementIds.length === 1 ? "1 item" : `${cursorNode.elementIds.length} items`,
    }
  }

  return {
    mode: "idle",
    badgeText: "Map",
    title: "Canvas overview",
    fullTitle: "Canvas overview",
    detail: "",
  }
}

const sanitizePreviewSvg = (svg: SVGElement, ownerDocument: Document): SVGElement => {
  const adopt = (
    ownerDocument as Document & { readonly importNode?: (node: Node, deep: boolean) => Node }
  ).importNode
  const ownedSvg =
    svg.ownerDocument && svg.ownerDocument !== ownerDocument && typeof adopt === "function"
      ? (adopt.call(ownerDocument, svg, true) as SVGElement)
      : typeof svg.cloneNode === "function"
        ? (svg.cloneNode(true) as SVGElement)
        : svg

  if (typeof ownedSvg.querySelectorAll === "function") {
    for (const script of Array.from(ownedSvg.querySelectorAll("script"))) {
      script.remove()
    }
  }
  ownedSvg.setAttribute?.("aria-hidden", "true")
  ownedSvg.setAttribute?.("focusable", "false")
  return ownedSvg
}

const clearChildren = (element: HTMLElement): void => {
  if (typeof element.replaceChildren === "function") {
    element.replaceChildren()
    return
  }
  for (const child of Array.from(element.children)) {
    child.remove()
  }
}

/**
 * Pinned orientation strip: ephemeral SVG thumbnail preview + clickable breadcrumb +
 * lightweight 3-layer SVG Board Locator.
 * - Never persists thumbnails or writes customData.
 * - Immediately clears/disables stale preview clicks on target changes.
 */
export class SidepanelSelectionPreview {
  #enabled = true
  #locatorEnabled = true
  #card: HTMLDivElement | null = null
  #badgeEl: HTMLSpanElement | null = null
  #titleBtn: HTMLButtonElement | null = null
  #followChipEl: HTMLSpanElement | null = null
  #detailEl: HTMLSpanElement | null = null
  #noticeEl: HTMLDivElement | null = null
  #gridEl: HTMLDivElement | null = null
  #stageEl: HTMLDivElement | null = null
  readonly #locator = new SidepanelBoardLocator()
  #generation = 0
  #debounceTimer: ReturnType<typeof setTimeout> | null = null
  #lastRenderedKey: string | null = null
  #renderedElementIds: readonly string[] = []
  #exportPending = false
  #latestFocusCallback: ((elementIds?: readonly string[]) => void) | null = null
  #latestRevealCallback: (() => void) | null = null
  #latestCanFocus = false

  get enabled(): boolean {
    return this.#enabled
  }

  get locatorVisible(): boolean {
    return (
      !!this.#card &&
      this.#card.style.display !== "none" &&
      !!this.#locator.element &&
      this.#locator.element.style.display !== "none"
    )
  }

  get locatorEnabled(): boolean {
    return this.#locatorEnabled
  }

  get element(): HTMLDivElement | null {
    return this.#card
  }

  getStickyHeightPx(): number {
    if (!this.#card || this.#card.style.display === "none") {
      return 0
    }
    const rect = this.#card.getBoundingClientRect?.()
    if (rect && Number.isFinite(rect.height) && rect.height > 0) {
      return rect.height + 6
    }
    return 0
  }

  toggle(): boolean {
    this.#enabled = !this.#enabled
    if (!this.#enabled) {
      this.cancelPending()
      this.#lastRenderedKey = null
      this.#renderedElementIds = []
      this.#exportPending = false
      if (this.#stageEl) {
        clearChildren(this.#stageEl)
        this.#stageEl.style.display = "none"
      }
      this.updateVisibilityAfterToggle()
    }
    return this.#enabled
  }

  toggleLocator(): boolean {
    this.#locatorEnabled = !this.#locatorEnabled
    if (!this.#locatorEnabled) {
      const locatorEl = this.#locator.element
      if (locatorEl) {
        locatorEl.style.display = "none"
      }
      this.updateVisibilityAfterToggle()
    }
    return this.#locatorEnabled
  }

  private updateVisibilityAfterToggle(): void {
    if (!this.#card) return
    const stageVisible = this.#enabled && this.#stageEl?.style.display !== "none"
    const locatorVisible =
      this.#locatorEnabled &&
      !!this.#locator.element &&
      this.#locator.element.style.display !== "none"
    if (!stageVisible && !locatorVisible) {
      this.#card.style.display = "none"
    } else if (this.#gridEl) {
      this.#gridEl.setAttribute?.(
        "data-lmx-single-tile",
        stageVisible && locatorVisible ? "false" : "true",
      )
    }
  }

  /** Fast camera-only update for the Board Locator without touching the SVG thumbnail export. */
  updateLocatorOnly(input: {
    readonly ownerDocument: Document
    readonly elements: readonly RawExcalidrawElement[]
    readonly appState: Record<string, unknown> | undefined
    readonly viewportOffsets?: ViewportScreenOffsets | null | undefined
    readonly selectedElementIds: readonly string[]
    readonly cursorElementIds: readonly string[]
    readonly canFocusInDrawing: boolean
    readonly onFocusInDrawing: (elementIds?: readonly string[]) => void
  }): void {
    if (!this.#locatorEnabled || !this.#card || this.#card.style.display === "none") {
      return
    }
    const targetIds =
      input.selectedElementIds.length > 0 ? input.selectedElementIds : input.cursorElementIds
    this.#locator.update({
      ownerDocument: input.ownerDocument,
      elements: input.elements,
      appState: input.appState,
      viewportOffsets: input.viewportOffsets,
      selectedElementIds: input.selectedElementIds,
      cursorElementIds: input.cursorElementIds,
      targetElementIdsForClick: targetIds,
      canClickToNavigate: input.canFocusInDrawing,
      clickLabel: "Focus highlighted layer on canvas",
      onNavigateTarget: (ids) => {
        input.onFocusInDrawing(ids)
      },
    })
  }

  sync(input: SelectionPreviewUpdateInput): void {
    this.#latestFocusCallback = input.onFocusInDrawing
    this.#latestRevealCallback = input.onRevealInTree ?? null
    this.#latestCanFocus = input.canFocusInDrawing

    const selectedCount = input.selectedElementIds.length
    const cursorNode = input.cursorNode ?? null
    const cursorElementIds = cursorNode?.elementIds ?? []
    const targetElementIds = selectedCount > 0 ? input.selectedElementIds : cursorElementIds
    const hasBoardGeometry =
      Array.isArray(input.boardElements) &&
      input.boardElements.some(
        (el) => !!el && !el.isDeleted && typeof el.x === "number" && typeof el.y === "number",
      )

    const wantThumbnail = this.#enabled && !!input.exportSvg && targetElementIds.length > 0
    const wantLocator = this.#locatorEnabled && hasBoardGeometry
    const wantNotice = Boolean(input.filterHiddenNotice)

    if (!wantThumbnail && !wantLocator && !wantNotice) {
      this.cancelPending()
      this.#lastRenderedKey = null
      this.#renderedElementIds = []
      this.#exportPending = false
      if (this.#card) {
        this.#card.style.display = "none"
      }
      return
    }

    const card = this.ensureCard(input.container, input.insertBeforeNode, input.ownerDocument)
    card.style.display = "flex"

    const summary = buildSelectionSummary(
      input.selectedNodes,
      selectedCount,
      cursorNode,
      input.breadcrumb ?? null,
    )
    if (this.#badgeEl) {
      this.#badgeEl.textContent = summary.badgeText
      this.#badgeEl.setAttribute?.(
        "class",
        summary.mode === "selection"
          ? "lmx-preview-badge"
          : "lmx-preview-badge lmx-preview-badge--cursor",
      )
    }
    if (this.#titleBtn) {
      this.#titleBtn.textContent = summary.title
      this.#titleBtn.title = summary.fullTitle
      this.#titleBtn.disabled = !input.onRevealInTree
      this.#titleBtn.ariaLabel = input.onRevealInTree
        ? `Reveal ${summary.fullTitle} in layer tree`
        : summary.fullTitle
    }
    if (this.#followChipEl) {
      this.#followChipEl.style.display = input.followActive ? "inline-flex" : "none"
    }
    if (this.#detailEl) {
      this.#detailEl.textContent =
        summary.detail && input.canFocusInDrawing && wantThumbnail
          ? `${summary.detail} · click to focus`
          : summary.detail
    }

    this.syncFilterHiddenNotice(
      input.ownerDocument,
      input.filterHiddenNotice ?? null,
      input.onClearFilter,
    )

    // Sync Board Locator tile (lazy-mount only when enabled and geometry exists)
    if (wantLocator && input.boardElements) {
      const locatorEl = this.#locator.ensureButton(input.ownerDocument)
      if (this.#gridEl && locatorEl.parentElement !== this.#gridEl) {
        this.#gridEl.appendChild(locatorEl)
      }
      locatorEl.style.display = "flex"
      this.#locator.update({
        ownerDocument: input.ownerDocument,
        elements: input.boardElements,
        appState: input.boardAppState,
        viewportOffsets: input.boardViewportOffsets,
        selectedElementIds: input.selectedElementIds,
        cursorElementIds,
        targetElementIdsForClick: targetElementIds,
        canClickToNavigate: input.canFocusInDrawing,
        clickLabel:
          selectedCount > 0
            ? `Focus ${summary.fullTitle} in drawing`
            : `Focus cursor ${summary.fullTitle} in drawing`,
        onNavigateTarget: (ids) => {
          this.#latestFocusCallback?.(ids)
        },
      })
    } else if (this.#locator.element) {
      this.#locator.element.style.display = "none"
    }

    // Sync Thumbnail stage tile
    if (!wantThumbnail || !input.exportSvg) {
      this.cancelPending()
      this.#lastRenderedKey = null
      this.#renderedElementIds = []
      this.#exportPending = false
      if (this.#stageEl) {
        clearChildren(this.#stageEl)
        this.#stageEl.style.display = "none"
      }
      if (this.#gridEl) {
        this.#gridEl.setAttribute?.("data-lmx-single-tile", "true")
      }
      return
    }

    if (this.#stageEl) {
      this.#stageEl.style.display = "flex"
    }
    if (this.#gridEl) {
      this.#gridEl.setAttribute?.("data-lmx-single-tile", wantLocator ? "false" : "true")
    }

    const selectionKey = `${input.sceneKey}|v${input.sceneVersion}|${summary.mode}|${targetElementIds.join(",")}`
    if (this.#lastRenderedKey === selectionKey) {
      return
    }
    // Immediately invalidate stale rendered IDs and clear old SVG/prompt BEFORE debounce!
    this.#lastRenderedKey = selectionKey
    this.#renderedElementIds = []
    this.#exportPending = true
    this.cancelPending()
    if (this.#stageEl) {
      clearChildren(this.#stageEl)
      this.#stageEl.setAttribute?.("data-lmx-preview-pending", "true")
    }

    const exportSvg = input.exportSvg
    const targetIdsCopy = [...targetElementIds]

    if (targetIdsCopy.length > MAX_AUTO_PREVIEW_ELEMENTS) {
      this.#exportPending = false
      this.#stageEl?.setAttribute?.("data-lmx-preview-pending", "false")
      this.renderLargeSelectionPrompt(input.ownerDocument, targetIdsCopy.length, () => {
        if (this.#lastRenderedKey !== selectionKey) {
          return
        }
        this.#exportPending = true
        this.#stageEl?.setAttribute?.("data-lmx-preview-pending", "true")
        this.triggerExport(input.ownerDocument, targetIdsCopy, exportSvg, selectionKey)
      })
      return
    }

    const generation = ++this.#generation
    const delayMs = summary.mode === "cursor" ? CURSOR_PREVIEW_DEBOUNCE_MS : PREVIEW_DEBOUNCE_MS
    this.#debounceTimer = setTimeout(() => {
      this.#debounceTimer = null
      if (generation !== this.#generation) {
        return
      }
      this.triggerExport(input.ownerDocument, targetIdsCopy, exportSvg, selectionKey)
    }, delayMs)
  }

  reset(): void {
    this.cancelPending()
    this.#lastRenderedKey = null
    this.#renderedElementIds = []
    this.#exportPending = false
    this.#latestFocusCallback = null
    this.#latestRevealCallback = null
    this.#locator.reset()
    this.#card?.remove()
    this.#card = null
    this.#badgeEl = null
    this.#titleBtn = null
    this.#followChipEl = null
    this.#detailEl = null
    this.#noticeEl = null
    this.#gridEl = null
    this.#stageEl = null
  }

  dispose(): void {
    this.reset()
  }

  private cancelPending(): void {
    this.#generation += 1
    if (this.#debounceTimer !== null) {
      clearTimeout(this.#debounceTimer)
      this.#debounceTimer = null
    }
  }

  private syncFilterHiddenNotice(
    ownerDocument: Document,
    message: string | null,
    onClearFilter?: () => void,
  ): void {
    if (!this.#noticeEl) return
    if (!message) {
      this.#noticeEl.style.display = "none"
      clearChildren(this.#noticeEl)
      return
    }
    this.#noticeEl.style.display = "flex"
    clearChildren(this.#noticeEl)
    const label = ownerDocument.createElement("span")
    label.textContent = message
    this.#noticeEl.appendChild(label)
    if (onClearFilter) {
      const clearBtn = ownerDocument.createElement("button")
      clearBtn.type = "button"
      clearBtn.setAttribute?.("class", "lmx-btn")
      clearBtn.textContent = "Clear filter"
      clearBtn.addEventListener("click", (event) => {
        event.preventDefault()
        event.stopPropagation()
        onClearFilter()
      })
      this.#noticeEl.appendChild(clearBtn)
    }
  }

  private ensureCard(
    container: HTMLElement,
    insertBeforeNode: HTMLElement | null,
    ownerDocument: Document,
  ): HTMLDivElement {
    if (this.#card && this.#card.ownerDocument !== ownerDocument) {
      this.reset()
    }
    if (this.#card) {
      if (this.#card.parentElement !== container) {
        if (
          insertBeforeNode &&
          insertBeforeNode.parentElement === container &&
          typeof container.insertBefore === "function"
        ) {
          container.insertBefore(this.#card, insertBeforeNode)
        } else {
          container.appendChild(this.#card)
        }
      }
      return this.#card
    }

    const card = ownerDocument.createElement("div")
    card.setAttribute?.("class", "lmx-preview-card")
    card.setAttribute?.("data-lmx-selection-preview", "true")
    card.role = "region"
    card.ariaLabel = "Selection preview"

    const header = ownerDocument.createElement("div")
    header.setAttribute?.("class", "lmx-preview-header")

    const headerLeft = ownerDocument.createElement("div")
    headerLeft.setAttribute?.("class", "lmx-preview-header-left")

    const badgeEl = ownerDocument.createElement("span")
    badgeEl.setAttribute?.("class", "lmx-preview-badge")
    headerLeft.appendChild(badgeEl)

    const titleBtn = ownerDocument.createElement("button")
    titleBtn.type = "button"
    titleBtn.setAttribute?.("class", "lmx-preview-title")
    titleBtn.addEventListener("click", (event) => {
      event.preventDefault()
      event.stopPropagation()
      this.#latestRevealCallback?.()
    })
    headerLeft.appendChild(titleBtn)

    const followChipEl = ownerDocument.createElement("span")
    followChipEl.setAttribute?.("class", "lmx-preview-follow-chip")
    followChipEl.textContent = "Follow"
    followChipEl.style.display = "none"
    headerLeft.appendChild(followChipEl)

    header.appendChild(headerLeft)

    const detailEl = ownerDocument.createElement("span")
    detailEl.setAttribute?.("class", "lmx-preview-detail")
    header.appendChild(detailEl)
    card.appendChild(header)

    const noticeEl = ownerDocument.createElement("div")
    noticeEl.setAttribute?.("class", "lmx-preview-notice")
    noticeEl.style.display = "none"
    card.appendChild(noticeEl)

    const gridEl = ownerDocument.createElement("div")
    gridEl.setAttribute?.("class", "lmx-preview-grid")

    const stage = ownerDocument.createElement("div")
    stage.setAttribute?.("class", "lmx-preview-stage")
    stage.addEventListener("click", (event) => {
      event.stopPropagation()
      // Never fire on a pending/stale preview; always pass exact rendered element IDs.
      if (this.#latestCanFocus && !this.#exportPending && this.#renderedElementIds.length > 0) {
        this.#latestFocusCallback?.(this.#renderedElementIds)
      }
    })
    gridEl.appendChild(stage)
    card.appendChild(gridEl)

    if (
      insertBeforeNode &&
      insertBeforeNode.parentElement === container &&
      typeof container.insertBefore === "function"
    ) {
      container.insertBefore(card, insertBeforeNode)
    } else {
      container.appendChild(card)
    }

    this.#card = card
    this.#badgeEl = badgeEl
    this.#titleBtn = titleBtn
    this.#followChipEl = followChipEl
    this.#detailEl = detailEl
    this.#noticeEl = noticeEl
    this.#gridEl = gridEl
    this.#stageEl = stage
    return card
  }

  private renderEmptyMessage(ownerDocument: Document, message: string): void {
    const stage = this.#stageEl
    if (!stage) return
    clearChildren(stage)
    const msg = ownerDocument.createElement("span")
    msg.setAttribute?.("class", "lmx-preview-empty")
    msg.textContent = message
    stage.appendChild(msg)
  }

  private renderLargeSelectionPrompt(
    ownerDocument: Document,
    count: number,
    onRender: () => void,
  ): void {
    const stage = this.#stageEl
    if (!stage) return
    clearChildren(stage)
    const button = ownerDocument.createElement("button")
    button.type = "button"
    button.setAttribute?.("class", "lmx-btn")
    button.setAttribute?.("data-lmx-preview-render-btn", "true")
    button.textContent = `Render preview (${count} elements)`
    button.addEventListener("click", (event) => {
      event.preventDefault()
      event.stopPropagation()
      onRender()
    })
    stage.appendChild(button)
  }

  private triggerExport(
    ownerDocument: Document,
    elementIds: readonly string[],
    exportSvg: (ids: readonly string[]) => Promise<SVGElement | null>,
    expectedKey: string,
  ): void {
    const generation = ++this.#generation
    void exportSvg(elementIds)
      .then((svg) => {
        if (
          generation !== this.#generation ||
          !this.#enabled ||
          !this.#stageEl ||
          this.#lastRenderedKey !== expectedKey
        ) {
          return
        }
        this.#exportPending = false
        this.#stageEl.setAttribute?.("data-lmx-preview-pending", "false")
        if (!svg) {
          this.#renderedElementIds = []
          this.renderEmptyMessage(ownerDocument, "Preview unavailable for this selection.")
          return
        }
        clearChildren(this.#stageEl)
        this.#stageEl.appendChild(sanitizePreviewSvg(svg, ownerDocument))
        this.#renderedElementIds = [...elementIds]
      })
      .catch(() => {
        if (generation !== this.#generation || !this.#stageEl) {
          return
        }
        this.#exportPending = false
        this.#renderedElementIds = []
        this.#stageEl.setAttribute?.("data-lmx-preview-pending", "false")
        this.renderEmptyMessage(ownerDocument, "Preview unavailable.")
      })
  }
}
