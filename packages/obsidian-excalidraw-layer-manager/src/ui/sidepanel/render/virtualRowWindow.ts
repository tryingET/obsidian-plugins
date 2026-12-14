import { resolveElementScrollTop } from "./revealLayout.js"

export const VIRTUALIZATION_ROW_THRESHOLD = 200
export const DEFAULT_VIRTUAL_ROW_PITCH_PX = 24
export const VIRTUAL_ROW_OVERSCAN = 18

export interface VirtualScrollViewport {
  readonly container: HTMLElement
  readonly viewportHeight: number
  readonly scrollTop: number
}

export interface VirtualRowWindow {
  readonly active: boolean
  readonly startIndex: number
  readonly endIndex: number
  readonly topSpacerPx: number
  readonly bottomSpacerPx: number
}

const readFinitePositive = (value: unknown): number => {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0
}

const isScrollableOverflowValue = (value: string | undefined): boolean => {
  return value === "auto" || value === "scroll" || value === "overlay"
}

/**
 * Resolves the scroll viewport enclosing the sidepanel rows, including on cold mount
 * before rows expand scrollHeight past clientHeight.
 */
export const resolveVirtualScrollViewport = (
  anchor: HTMLElement | null,
): VirtualScrollViewport | null => {
  if (!anchor) {
    return null
  }

  const getComputedStyle = anchor.ownerDocument?.defaultView?.getComputedStyle
  let fallbackWithClientHeight: VirtualScrollViewport | null = null
  let current: HTMLElement | null = anchor

  while (current) {
    const clientHeight = readFinitePositive(
      (current as unknown as { readonly clientHeight?: unknown }).clientHeight,
    )
    const scrollHeight = readFinitePositive(
      (current as unknown as { readonly scrollHeight?: unknown }).scrollHeight,
    )
    const scrollTop = resolveElementScrollTop(current)

    if (clientHeight > 0) {
      if (typeof getComputedStyle === "function") {
        let overflowY: string | undefined
        try {
          overflowY = getComputedStyle(current)?.overflowY
        } catch {
          overflowY = undefined
        }
        if (isScrollableOverflowValue(overflowY) || scrollHeight > clientHeight + 1) {
          return {
            container: current,
            viewportHeight: clientHeight,
            scrollTop,
          }
        }
      } else {
        if (scrollHeight > clientHeight + 1) {
          return {
            container: current,
            viewportHeight: clientHeight,
            scrollTop,
          }
        }
        if (!fallbackWithClientHeight) {
          fallbackWithClientHeight = {
            container: current,
            viewportHeight: clientHeight,
            scrollTop,
          }
        }
      }
    }

    current = current.parentElement
  }

  return fallbackWithClientHeight
}

export const computeVirtualRowWindow = (input: {
  readonly totalRows: number
  readonly scrollTop: number
  readonly viewportHeight: number
  readonly treeOffsetTop: number
  readonly rowPitchPx: number
  readonly overscan?: number
}): VirtualRowWindow => {
  const { totalRows, scrollTop, viewportHeight, treeOffsetTop, rowPitchPx } = input
  if (
    totalRows < VIRTUALIZATION_ROW_THRESHOLD ||
    !Number.isFinite(viewportHeight) ||
    viewportHeight <= 0 ||
    !Number.isFinite(rowPitchPx) ||
    rowPitchPx <= 0
  ) {
    return {
      active: false,
      startIndex: 0,
      endIndex: totalRows,
      topSpacerPx: 0,
      bottomSpacerPx: 0,
    }
  }

  const overscan = input.overscan ?? VIRTUAL_ROW_OVERSCAN
  const relativeScrollTop = Math.max(0, scrollTop - Math.max(0, treeOffsetTop))
  const visibleStart = Math.floor(relativeScrollTop / rowPitchPx)
  const visibleCount = Math.max(1, Math.ceil(viewportHeight / rowPitchPx))
  const startIndex = Math.max(0, Math.min(totalRows, visibleStart - overscan))
  const endIndex = Math.max(startIndex, Math.min(totalRows, visibleStart + visibleCount + overscan))

  return {
    active: true,
    startIndex,
    endIndex,
    topSpacerPx: Math.round(startIndex * rowPitchPx),
    bottomSpacerPx: Math.round(Math.max(0, totalRows - endIndex) * rowPitchPx),
  }
}

export const computeVirtualScrollTopForIndex = (input: {
  readonly totalRows: number
  readonly targetIndex: number
  readonly currentScrollTop: number
  readonly viewportHeight: number
  readonly treeOffsetTop: number
  readonly rowPitchPx: number
  readonly comfortInsetPx: number
  readonly topInsetPx?: number
  readonly bottomInsetPx?: number
}): number | null => {
  const {
    totalRows,
    targetIndex,
    currentScrollTop,
    viewportHeight,
    treeOffsetTop,
    rowPitchPx,
    comfortInsetPx,
  } = input
  if (
    totalRows <= 0 ||
    targetIndex < 0 ||
    targetIndex >= totalRows ||
    viewportHeight <= 0 ||
    rowPitchPx <= 0
  ) {
    return null
  }

  const effectiveTopInset = Math.max(0, input.topInsetPx ?? comfortInsetPx)
  const effectiveBottomInset = Math.max(0, input.bottomInsetPx ?? comfortInsetPx)
  const rowTop = Math.max(0, treeOffsetTop) + targetIndex * rowPitchPx
  const rowBottom = rowTop + rowPitchPx
  const viewportTop = currentScrollTop + effectiveTopInset
  const viewportBottom =
    currentScrollTop +
    Math.max(effectiveTopInset + rowPitchPx, viewportHeight - effectiveBottomInset)

  let nextScrollTop = currentScrollTop
  if (rowTop < viewportTop) {
    nextScrollTop = rowTop - effectiveTopInset
  } else if (rowBottom > viewportBottom) {
    nextScrollTop = rowBottom - (viewportHeight - effectiveBottomInset)
  } else {
    return null
  }

  const totalContentHeight = Math.max(0, treeOffsetTop) + totalRows * rowPitchPx
  const maxScrollTop = Math.max(0, totalContentHeight - viewportHeight)
  const clamped = Math.max(0, Math.min(maxScrollTop, Math.round(nextScrollTop)))
  return Math.abs(clamped - currentScrollTop) >= 1 ? clamped : null
}
