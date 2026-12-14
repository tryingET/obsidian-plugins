import type { LayerNode } from "../../../model/tree.js"

const MAX_AUTO_PREVIEW_ELEMENTS = 120
const PREVIEW_DEBOUNCE_MS = 60

export interface SelectionPreviewUpdateInput {
  readonly container: HTMLElement
  readonly insertBeforeNode: HTMLElement | null
  readonly ownerDocument: Document
  readonly selectedElementIds: readonly string[]
  readonly selectedNodes: readonly LayerNode[]
  readonly sceneVersion: number
  readonly sceneKey: string
  readonly canFocusInDrawing: boolean
  readonly exportSvg: ((elementIds: readonly string[]) => Promise<SVGElement | null>) | null
  readonly onFocusInDrawing: () => void
}

const buildSelectionSummary = (
  selectedNodes: readonly LayerNode[],
  selectedElementCount: number,
): { readonly title: string; readonly detail: string } => {
  if (selectedNodes.length === 1) {
    const only = selectedNodes[0]
    if (only) {
      const kind = only.type === "group" ? "Group" : only.type === "frame" ? "Frame" : "Layer"
      const countLabel = selectedElementCount === 1 ? "1 item" : `${selectedElementCount} items`
      return {
        title: `${kind} · ${only.label}`,
        detail: countLabel,
      }
    }
  }

  return {
    title: "Selection preview",
    detail: selectedElementCount === 1 ? "1 element" : `${selectedElementCount} elements`,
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
 * Ephemeral, on-demand selection/group thumbnail preview card.
 * Never persists thumbnails into drawing JSON or customData; cancels stale async exports.
 */
export class SidepanelSelectionPreview {
  #enabled = true
  #card: HTMLDivElement | null = null
  #titleEl: HTMLSpanElement | null = null
  #detailEl: HTMLSpanElement | null = null
  #stageEl: HTMLDivElement | null = null
  #generation = 0
  #debounceTimer: ReturnType<typeof setTimeout> | null = null
  #lastRenderedKey: string | null = null
  #latestFocusCallback: (() => void) | null = null
  #latestCanFocus = false

  get enabled(): boolean {
    return this.#enabled
  }

  get element(): HTMLDivElement | null {
    return this.#card
  }

  toggle(): boolean {
    this.#enabled = !this.#enabled
    if (!this.#enabled) {
      this.cancelPending()
      this.#lastRenderedKey = null
      if (this.#card) {
        this.#card.style.display = "none"
      }
    }
    return this.#enabled
  }

  sync(input: SelectionPreviewUpdateInput): void {
    this.#latestFocusCallback = input.onFocusInDrawing
    this.#latestCanFocus = input.canFocusInDrawing

    const selectedCount = input.selectedElementIds.length
    if (!this.#enabled || selectedCount === 0 || !input.exportSvg) {
      this.cancelPending()
      this.#lastRenderedKey = null
      if (this.#card) {
        this.#card.style.display = "none"
      }
      return
    }

    const card = this.ensureCard(input.container, input.insertBeforeNode, input.ownerDocument)
    card.style.display = "flex"

    const { title, detail } = buildSelectionSummary(input.selectedNodes, selectedCount)
    if (this.#titleEl) {
      this.#titleEl.textContent = title
    }
    if (this.#detailEl) {
      this.#detailEl.textContent = input.canFocusInDrawing ? `${detail} · click to focus` : detail
    }

    const selectionKey = `${input.sceneKey}|v${input.sceneVersion}|${input.selectedElementIds.join(",")}`
    if (this.#lastRenderedKey === selectionKey) {
      return
    }
    this.#lastRenderedKey = selectionKey
    this.cancelPending()

    const exportSvg = input.exportSvg
    if (selectedCount > MAX_AUTO_PREVIEW_ELEMENTS) {
      this.renderLargeSelectionPrompt(input.ownerDocument, selectedCount, () => {
        this.triggerExport(input.ownerDocument, input.selectedElementIds, exportSvg, selectionKey)
      })
      return
    }

    const generation = ++this.#generation
    this.#debounceTimer = setTimeout(() => {
      this.#debounceTimer = null
      if (generation !== this.#generation) {
        return
      }
      this.triggerExport(input.ownerDocument, input.selectedElementIds, exportSvg, selectionKey)
    }, PREVIEW_DEBOUNCE_MS)
  }

  reset(): void {
    this.cancelPending()
    this.#lastRenderedKey = null
    this.#latestFocusCallback = null
    this.#card?.remove()
    this.#card = null
    this.#titleEl = null
    this.#detailEl = null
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

    const titleEl = ownerDocument.createElement("span")
    titleEl.setAttribute?.("class", "lmx-preview-title")
    header.appendChild(titleEl)

    const detailEl = ownerDocument.createElement("span")
    header.appendChild(detailEl)
    card.appendChild(header)

    const stage = ownerDocument.createElement("div")
    stage.setAttribute?.("class", "lmx-preview-stage")
    stage.addEventListener("click", (event) => {
      event.stopPropagation()
      if (this.#latestCanFocus) {
        this.#latestFocusCallback?.()
      }
    })
    card.appendChild(stage)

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
    this.#titleEl = titleEl
    this.#detailEl = detailEl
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
        if (!svg) {
          this.renderEmptyMessage(ownerDocument, "Preview unavailable for this selection.")
          return
        }
        clearChildren(this.#stageEl)
        this.#stageEl.appendChild(sanitizePreviewSvg(svg, ownerDocument))
      })
      .catch(() => {
        if (generation !== this.#generation || !this.#stageEl) {
          return
        }
        this.renderEmptyMessage(ownerDocument, "Preview unavailable.")
      })
  }
}
