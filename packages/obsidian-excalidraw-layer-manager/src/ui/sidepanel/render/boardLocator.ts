import type { RawExcalidrawElement } from "../../../adapter/excalidraw-types.js"
import {
  readSceneViewportRect,
  resolveElementsBounds,
  type SceneBounds,
  type SceneViewportRect,
  type ViewportScreenOffsets,
} from "./sceneViewportGeometry.js"

const SVG_NS = "http://www.w3.org/2000/svg"
const LOCATOR_VIEW_WIDTH = 120
const LOCATOR_VIEW_HEIGHT = 56
const LOCATOR_PAD_PX = 4
const MIN_ELEMENT_PX = 1.6
const MIN_VIEWPORT_PX = 5
const MIN_HIGHLIGHT_PX = 4

interface BoardLocatorProjection {
  readonly worldBounds: SceneBounds
  readonly scale: number
  readonly offsetX: number
  readonly offsetY: number
}

export interface BoardLocatorRenderSnapshot {
  readonly viewWidth: number
  readonly viewHeight: number
  readonly silhouettePath: string
  readonly framePath: string
  readonly viewportRect: {
    readonly x: number
    readonly y: number
    readonly w: number
    readonly h: number
  } | null
  readonly selectionRect: {
    readonly x: number
    readonly y: number
    readonly w: number
    readonly h: number
  } | null
  readonly cursorRect: {
    readonly x: number
    readonly y: number
    readonly w: number
    readonly h: number
  } | null
  readonly ariaLabel: string
}

const isFiniteNumber = (value: unknown): value is number => {
  return typeof value === "number" && Number.isFinite(value)
}

const round1 = (value: number): number => Math.round(value * 10) / 10

const unionBounds = (left: SceneBounds | null, right: SceneBounds | null): SceneBounds | null => {
  if (!left) return right
  if (!right) return left
  return {
    minX: Math.min(left.minX, right.minX),
    minY: Math.min(left.minY, right.minY),
    maxX: Math.max(left.maxX, right.maxX),
    maxY: Math.max(left.maxY, right.maxY),
  }
}

const computeLocatorProjection = (
  contentBounds: SceneBounds | null,
  viewport: SceneViewportRect | null,
): BoardLocatorProjection | null => {
  const viewportBounds: SceneBounds | null = viewport
    ? {
        minX: viewport.x,
        minY: viewport.y,
        maxX: viewport.x + viewport.width,
        maxY: viewport.y + viewport.height,
      }
    : null
  const combined = unionBounds(contentBounds, viewportBounds)
  if (!combined) {
    return null
  }
  const rawW = Math.max(20, combined.maxX - combined.minX)
  const rawH = Math.max(20, combined.maxY - combined.minY)
  const padX = rawW * 0.06
  const padY = rawH * 0.06
  const worldBounds: SceneBounds = {
    minX: combined.minX - padX,
    minY: combined.minY - padY,
    maxX: combined.maxX + padX,
    maxY: combined.maxY + padY,
  }
  const worldW = worldBounds.maxX - worldBounds.minX
  const worldH = worldBounds.maxY - worldBounds.minY
  const usableW = LOCATOR_VIEW_WIDTH - LOCATOR_PAD_PX * 2
  const usableH = LOCATOR_VIEW_HEIGHT - LOCATOR_PAD_PX * 2
  const scale = Math.min(usableW / worldW, usableH / worldH)
  const drawW = worldW * scale
  const drawH = worldH * scale
  const offsetX = LOCATOR_PAD_PX + (usableW - drawW) / 2
  const offsetY = LOCATOR_PAD_PX + (usableH - drawH) / 2
  return { worldBounds, scale, offsetX, offsetY }
}

const projectBoundsRect = (
  bounds: SceneBounds,
  projection: BoardLocatorProjection,
  minSize: number,
): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } => {
  const rawX = projection.offsetX + (bounds.minX - projection.worldBounds.minX) * projection.scale
  const rawY = projection.offsetY + (bounds.minY - projection.worldBounds.minY) * projection.scale
  const rawW = Math.max(0, (bounds.maxX - bounds.minX) * projection.scale)
  const rawH = Math.max(0, (bounds.maxY - bounds.minY) * projection.scale)
  const w = Math.max(minSize, rawW)
  const h = Math.max(minSize, rawH)
  const x = rawW < minSize ? rawX - (minSize - rawW) / 2 : rawX
  const y = rawH < minSize ? rawY - (minSize - rawH) / 2 : rawY
  return {
    x: round1(Math.max(0.5, Math.min(LOCATOR_VIEW_WIDTH - w - 0.5, x))),
    y: round1(Math.max(0.5, Math.min(LOCATOR_VIEW_HEIGHT - h - 0.5, y))),
    w: round1(Math.min(LOCATOR_VIEW_WIDTH - 1, w)),
    h: round1(Math.min(LOCATOR_VIEW_HEIGHT - 1, h)),
  }
}

/**
 * Pure computation of the 3-layer locator SVG geometry (single batched silhouette path +
 * frame path + viewport rect + selection fill + cursor ring).
 */
export const buildBoardLocatorSnapshot = (input: {
  readonly elements: readonly RawExcalidrawElement[]
  readonly appState: Record<string, unknown> | undefined
  readonly viewportOffsets?: ViewportScreenOffsets | null | undefined
  readonly selectedElementIds: readonly string[]
  readonly cursorElementIds: readonly string[]
}): BoardLocatorRenderSnapshot | null => {
  const nonDeleted = input.elements.filter((el) => !!el && !el.isDeleted)
  const contentBounds = resolveElementsBounds(nonDeleted)
  const viewport = readSceneViewportRect(input.appState, input.viewportOffsets)
  const projection = computeLocatorProjection(contentBounds, viewport)
  if (!projection) {
    return null
  }

  const silhouetteParts: string[] = []
  const frameParts: string[] = []
  const selectedIdSet = new Set(input.selectedElementIds)
  const cursorIdSet = new Set(input.cursorElementIds)
  const selectedElements: RawExcalidrawElement[] = []
  const cursorElements: RawExcalidrawElement[] = []

  // Cap raw silhouette segments at 1200 via stride sampling so 5,000-element scenes stay sub-ms.
  const stride = nonDeleted.length > 1200 ? Math.ceil(nonDeleted.length / 1200) : 1

  for (let index = 0; index < nonDeleted.length; index += 1) {
    const el = nonDeleted[index]
    if (!el) continue
    if (selectedIdSet.has(el.id)) selectedElements.push(el)
    if (cursorIdSet.has(el.id)) cursorElements.push(el)

    if (index % stride !== 0 && el.type !== "frame") {
      continue
    }
    if (!isFiniteNumber(el.x) || !isFiniteNumber(el.y)) {
      continue
    }
    const width = isFiniteNumber(el.width) ? el.width : 0
    const height = isFiniteNumber(el.height) ? el.height : 0
    const rect = projectBoundsRect(
      {
        minX: Math.min(el.x, el.x + width),
        minY: Math.min(el.y, el.y + height),
        maxX: Math.max(el.x, el.x + width),
        maxY: Math.max(el.y, el.y + height),
      },
      projection,
      MIN_ELEMENT_PX,
    )
    const cmd = `M${rect.x} ${rect.y}h${rect.w}v${rect.h}h${-rect.w}Z`
    if (el.type === "frame") {
      frameParts.push(cmd)
    } else {
      silhouetteParts.push(cmd)
    }
  }

  const viewportRect = viewport
    ? projectBoundsRect(
        {
          minX: viewport.x,
          minY: viewport.y,
          maxX: viewport.x + viewport.width,
          maxY: viewport.y + viewport.height,
        },
        projection,
        MIN_VIEWPORT_PX,
      )
    : null

  const selectionBounds = resolveElementsBounds(selectedElements)
  const selectionRect = selectionBounds
    ? projectBoundsRect(selectionBounds, projection, MIN_HIGHLIGHT_PX)
    : null

  const cursorBounds = resolveElementsBounds(cursorElements)
  const cursorRect = cursorBounds
    ? projectBoundsRect(cursorBounds, projection, MIN_HIGHLIGHT_PX)
    : null

  const ariaLabel =
    selectedElements.length > 0
      ? `Board locator: ${selectedElements.length} selected highlighted on ${nonDeleted.length}-element canvas`
      : cursorElements.length > 0
        ? `Board locator: focused layer highlighted on ${nonDeleted.length}-element canvas`
        : `Board locator: ${nonDeleted.length} elements on canvas`

  return {
    viewWidth: LOCATOR_VIEW_WIDTH,
    viewHeight: LOCATOR_VIEW_HEIGHT,
    silhouettePath: silhouetteParts.join(""),
    framePath: frameParts.join(""),
    viewportRect,
    selectionRect,
    cursorRect,
    ariaLabel,
  }
}

const createSvgNode = (ownerDocument: Document, tag: string): Element => {
  if (typeof ownerDocument.createElementNS === "function") {
    return ownerDocument.createElementNS(SVG_NS, tag)
  }
  return ownerDocument.createElement(tag)
}

const setRectAttributes = (
  rect: Element,
  box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number } | null,
): void => {
  if (!box) {
    rect.setAttribute?.("display", "none")
    return
  }
  rect.setAttribute?.("display", "inline")
  rect.setAttribute?.("x", String(box.x))
  rect.setAttribute?.("y", String(box.y))
  rect.setAttribute?.("width", String(box.w))
  rect.setAttribute?.("height", String(box.h))
}

export interface BoardLocatorUpdateInput {
  readonly ownerDocument: Document
  readonly elements: readonly RawExcalidrawElement[]
  readonly appState: Record<string, unknown> | undefined
  readonly viewportOffsets?: ViewportScreenOffsets | null | undefined
  readonly selectedElementIds: readonly string[]
  readonly cursorElementIds: readonly string[]
  readonly targetElementIdsForClick: readonly string[]
  readonly canClickToNavigate: boolean
  readonly clickLabel: string
  readonly onNavigateTarget: (elementIds: readonly string[]) => void
}

/**
 * Lightweight, 3-layer SVG Board Locator button with zero per-element DOM nodes.
 * Caches its SVG elements in place and updates only attributes on camera/cursor changes.
 */
export class SidepanelBoardLocator {
  #button: HTMLButtonElement | null = null
  #svg: Element | null = null
  #silhouetteEl: Element | null = null
  #framesEl: Element | null = null
  #selectionEl: Element | null = null
  #cursorEl: Element | null = null
  #viewportEl: Element | null = null
  #renderedTargetIds: readonly string[] = []
  #onNavigateTarget: ((elementIds: readonly string[]) => void) | null = null
  #canClick = false

  get element(): HTMLButtonElement | null {
    return this.#button
  }

  ensureButton(ownerDocument: Document): HTMLButtonElement {
    if (this.#button && this.#button.ownerDocument === ownerDocument) {
      return this.#button
    }
    this.reset()

    const button = ownerDocument.createElement("button")
    button.type = "button"
    button.setAttribute?.("class", "lmx-locator-btn")
    button.setAttribute?.("data-lmx-board-locator", "true")
    button.ariaLabel = "Board locator"

    const svg = createSvgNode(ownerDocument, "svg")
    svg.setAttribute?.("class", "lmx-locator-svg")
    svg.setAttribute?.("viewBox", `0 0 ${LOCATOR_VIEW_WIDTH} ${LOCATOR_VIEW_HEIGHT}`)
    svg.setAttribute?.("preserveAspectRatio", "xMidYMid meet")
    svg.setAttribute?.("role", "img")
    svg.setAttribute?.("aria-label", "Board locator")
    svg.setAttribute?.("focusable", "false")

    const framesEl = createSvgNode(ownerDocument, "path")
    framesEl.setAttribute?.("class", "lmx-locator-frames")
    const silhouetteEl = createSvgNode(ownerDocument, "path")
    silhouetteEl.setAttribute?.("class", "lmx-locator-silhouette")
    const selectionEl = createSvgNode(ownerDocument, "rect")
    selectionEl.setAttribute?.("class", "lmx-locator-selection")
    selectionEl.setAttribute?.("rx", "1.2")
    const cursorEl = createSvgNode(ownerDocument, "rect")
    cursorEl.setAttribute?.("class", "lmx-locator-cursor")
    cursorEl.setAttribute?.("rx", "1.5")
    const viewportEl = createSvgNode(ownerDocument, "rect")
    viewportEl.setAttribute?.("class", "lmx-locator-viewport")
    viewportEl.setAttribute?.("rx", "1")

    svg.appendChild(framesEl)
    svg.appendChild(silhouetteEl)
    svg.appendChild(selectionEl)
    svg.appendChild(cursorEl)
    svg.appendChild(viewportEl)
    button.appendChild(svg)

    button.addEventListener("click", (event) => {
      event.preventDefault()
      event.stopPropagation()
      if (!this.#canClick || this.#renderedTargetIds.length === 0) {
        return
      }
      // Bind click strictly to the IDs that produced the currently rendered highlight!
      this.#onNavigateTarget?.(this.#renderedTargetIds)
    })

    this.#button = button
    this.#svg = svg
    this.#framesEl = framesEl
    this.#silhouetteEl = silhouetteEl
    this.#selectionEl = selectionEl
    this.#cursorEl = cursorEl
    this.#viewportEl = viewportEl
    return button
  }

  update(input: BoardLocatorUpdateInput): boolean {
    const button = this.ensureButton(input.ownerDocument)
    const snapshot = buildBoardLocatorSnapshot({
      elements: input.elements,
      appState: input.appState,
      viewportOffsets: input.viewportOffsets,
      selectedElementIds: input.selectedElementIds,
      cursorElementIds: input.cursorElementIds,
    })

    this.#onNavigateTarget = input.onNavigateTarget
    this.#renderedTargetIds =
      input.targetElementIdsForClick.length > 0 ? [...input.targetElementIdsForClick] : []
    this.#canClick = input.canClickToNavigate && this.#renderedTargetIds.length > 0
    button.disabled = !this.#canClick

    if (!snapshot) {
      this.#silhouetteEl?.setAttribute?.("d", "")
      this.#framesEl?.setAttribute?.("d", "")
      if (this.#selectionEl) setRectAttributes(this.#selectionEl, null)
      if (this.#cursorEl) setRectAttributes(this.#cursorEl, null)
      if (this.#viewportEl) setRectAttributes(this.#viewportEl, null)
      button.ariaLabel = "Board locator unavailable"
      this.#svg?.setAttribute?.("aria-label", "Board locator unavailable")
      return false
    }

    this.#framesEl?.setAttribute?.("d", snapshot.framePath)
    this.#silhouetteEl?.setAttribute?.("d", snapshot.silhouettePath)
    if (this.#selectionEl) setRectAttributes(this.#selectionEl, snapshot.selectionRect)
    if (this.#cursorEl) setRectAttributes(this.#cursorEl, snapshot.cursorRect)
    if (this.#viewportEl) setRectAttributes(this.#viewportEl, snapshot.viewportRect)
    this.#svg?.setAttribute?.("aria-label", snapshot.ariaLabel)
    button.ariaLabel = this.#canClick ? input.clickLabel : snapshot.ariaLabel
    return true
  }

  reset(): void {
    this.#button?.remove()
    this.#button = null
    this.#svg = null
    this.#silhouetteEl = null
    this.#framesEl = null
    this.#selectionEl = null
    this.#cursorEl = null
    this.#viewportEl = null
    this.#renderedTargetIds = []
    this.#onNavigateTarget = null
    this.#canClick = false
  }
}
