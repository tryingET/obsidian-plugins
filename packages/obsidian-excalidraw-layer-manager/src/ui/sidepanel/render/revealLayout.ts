export interface RowGeometryStamp {
  readonly childCount: number
  readonly height: string
  readonly minHeight: string
  readonly maxHeight: string
  readonly display: string
  readonly padding: string
  readonly marginTop: string
  readonly marginBottom: string
}

interface AncestorGeometryGuard {
  readonly element: HTMLElement
  readonly parent: HTMLElement | null
  readonly clientHeight: number
  readonly clientWidth: number
  readonly scrollTop: number
  readonly childCount: number
  readonly height: string
  readonly minHeight: string
  readonly maxHeight: string
  readonly padding: string
  readonly marginTop: string
  readonly marginBottom: string
  readonly gap: string
  readonly display: string
  readonly overflow: string
  readonly overflowY: string
  readonly border: string
  readonly borderTop: string
  readonly borderBottom: string
  readonly boxSizing: string
}

interface RowContentBounds {
  readonly top: number
  readonly bottom: number
}

interface ScrollContainerMetrics {
  readonly container: HTMLElement
  readonly viewportHeight: number
  readonly scrollHeight: number
}

export interface StableRevealLayoutSnapshot {
  readonly rowTreeRoot: HTMLElement
  readonly contentRoot: HTMLElement
  readonly helpExpanded: boolean
  readonly ancestors: readonly AncestorGeometryGuard[]
  readonly scrollContainer: HTMLElement | null
  readonly viewportHeight: number
  readonly scrollHeight: number
  containerHeight: number | null
  focusTargetViewportHeight: number | null
  readonly rowBoundsByNodeId: Map<string, RowContentBounds>
}

const readNumericDimension = (value: unknown): number => {
  return typeof value === "number" && Number.isFinite(value) ? value : 0
}

export const resolveElementViewportHeight = (element: HTMLElement): number => {
  const clientHeight = readNumericDimension(
    (element as unknown as { readonly clientHeight?: unknown }).clientHeight,
  )
  if (clientHeight > 0) {
    return clientHeight
  }

  const rect = element.getBoundingClientRect?.()
  return rect && Number.isFinite(rect.height) ? rect.height : 0
}

const resolveElementScrollHeight = (element: HTMLElement): number => {
  const scrollHeight = readNumericDimension(
    (element as unknown as { readonly scrollHeight?: unknown }).scrollHeight,
  )
  if (scrollHeight > 0) {
    return scrollHeight
  }

  return resolveElementViewportHeight(element)
}

export const resolveElementScrollTop = (element: HTMLElement): number => {
  return readNumericDimension((element as unknown as { readonly scrollTop?: unknown }).scrollTop)
}

export const resolveScrollContainerWithMetrics = (
  start: HTMLElement,
): ScrollContainerMetrics | null => {
  let current: HTMLElement | null = start

  while (current) {
    const viewportHeight = resolveElementViewportHeight(current)
    const scrollHeight = resolveElementScrollHeight(current)
    if (viewportHeight > 0 && scrollHeight > viewportHeight + 1) {
      return {
        container: current,
        viewportHeight,
        scrollHeight,
      }
    }

    current = current.parentElement
  }

  return null
}

const readStyleProp = (style: CSSStyleDeclaration | undefined, prop: string): string => {
  if (!style) return ""
  const value = (style as unknown as Record<string, unknown>)[prop]
  return typeof value === "string" ? value : ""
}

export const captureRowGeometryStamp = (row: HTMLElement): RowGeometryStamp => {
  const rowStyle = row.style
  return {
    childCount: row.children.length,
    height: readStyleProp(rowStyle, "height"),
    minHeight: readStyleProp(rowStyle, "minHeight"),
    maxHeight: readStyleProp(rowStyle, "maxHeight"),
    display: readStyleProp(rowStyle, "display"),
    padding: readStyleProp(rowStyle, "padding"),
    marginTop: readStyleProp(rowStyle, "marginTop"),
    marginBottom: readStyleProp(rowStyle, "marginBottom"),
  }
}

export const matchesRowGeometryStamp = (row: HTMLElement, stamp: RowGeometryStamp): boolean => {
  const rowStyle = row.style
  return (
    row.children.length === stamp.childCount &&
    readStyleProp(rowStyle, "height") === stamp.height &&
    readStyleProp(rowStyle, "minHeight") === stamp.minHeight &&
    readStyleProp(rowStyle, "maxHeight") === stamp.maxHeight &&
    readStyleProp(rowStyle, "display") === stamp.display &&
    readStyleProp(rowStyle, "padding") === stamp.padding &&
    readStyleProp(rowStyle, "marginTop") === stamp.marginTop &&
    readStyleProp(rowStyle, "marginBottom") === stamp.marginBottom
  )
}

const captureAncestorGuards = (start: HTMLElement): readonly AncestorGeometryGuard[] => {
  const guards: AncestorGeometryGuard[] = []
  let current: HTMLElement | null = start

  while (current) {
    const elStyle = current.style
    guards.push({
      element: current,
      parent: current.parentElement,
      clientHeight: readNumericDimension(
        (current as unknown as { readonly clientHeight?: unknown }).clientHeight,
      ),
      clientWidth: readNumericDimension(
        (current as unknown as { readonly clientWidth?: unknown }).clientWidth,
      ),
      scrollTop: resolveElementScrollTop(current),
      childCount: current.children.length,
      height: readStyleProp(elStyle, "height"),
      minHeight: readStyleProp(elStyle, "minHeight"),
      maxHeight: readStyleProp(elStyle, "maxHeight"),
      padding: readStyleProp(elStyle, "padding"),
      marginTop: readStyleProp(elStyle, "marginTop"),
      marginBottom: readStyleProp(elStyle, "marginBottom"),
      gap: readStyleProp(elStyle, "gap"),
      display: readStyleProp(elStyle, "display"),
      overflow: readStyleProp(elStyle, "overflow"),
      overflowY: readStyleProp(elStyle, "overflowY"),
      border: readStyleProp(elStyle, "border"),
      borderTop: readStyleProp(elStyle, "borderTop"),
      borderBottom: readStyleProp(elStyle, "borderBottom"),
      boxSizing: readStyleProp(elStyle, "boxSizing"),
    })
    current = current.parentElement
  }

  return guards
}

// Guarded per-render geometry cache. Cleared on every full render, view reset, resize,
// help toggle, quick-move badge toggle, or dispose. Assumes renderer-owned DOM and no
// external CSS/animation reflow that leaves inline geometry and client dimensions unchanged.
export const createStableRevealLayoutSnapshot = (input: {
  readonly rowTreeRoot: HTMLElement
  readonly contentRoot: HTMLElement
  readonly helpExpanded: boolean
  readonly metrics: ScrollContainerMetrics | null
}): StableRevealLayoutSnapshot => {
  return {
    rowTreeRoot: input.rowTreeRoot,
    contentRoot: input.contentRoot,
    helpExpanded: input.helpExpanded,
    ancestors: captureAncestorGuards(input.rowTreeRoot),
    scrollContainer: input.metrics?.container ?? null,
    viewportHeight: input.metrics?.viewportHeight ?? 0,
    scrollHeight: input.metrics?.scrollHeight ?? 0,
    containerHeight: null,
    focusTargetViewportHeight: null,
    rowBoundsByNodeId: new Map(),
  }
}

export const isStableRevealLayoutValid = (
  snapshot: StableRevealLayoutSnapshot | null,
  rowTreeRoot: HTMLElement | null,
  contentRoot: HTMLElement | null,
  helpExpanded: boolean,
): snapshot is StableRevealLayoutSnapshot => {
  if (
    !snapshot ||
    !rowTreeRoot ||
    !contentRoot ||
    snapshot.rowTreeRoot !== rowTreeRoot ||
    snapshot.contentRoot !== contentRoot ||
    snapshot.helpExpanded !== helpExpanded
  ) {
    return false
  }

  for (const guard of snapshot.ancestors) {
    const el = guard.element
    const elStyle = el.style
    if (
      el.parentElement !== guard.parent ||
      readNumericDimension((el as unknown as { readonly clientHeight?: unknown }).clientHeight) !==
        guard.clientHeight ||
      readNumericDimension((el as unknown as { readonly clientWidth?: unknown }).clientWidth) !==
        guard.clientWidth ||
      el.children.length !== guard.childCount ||
      (el !== snapshot.scrollContainer && resolveElementScrollTop(el) !== guard.scrollTop) ||
      readStyleProp(elStyle, "height") !== guard.height ||
      readStyleProp(elStyle, "minHeight") !== guard.minHeight ||
      readStyleProp(elStyle, "maxHeight") !== guard.maxHeight ||
      readStyleProp(elStyle, "padding") !== guard.padding ||
      readStyleProp(elStyle, "marginTop") !== guard.marginTop ||
      readStyleProp(elStyle, "marginBottom") !== guard.marginBottom ||
      readStyleProp(elStyle, "gap") !== guard.gap ||
      readStyleProp(elStyle, "display") !== guard.display ||
      readStyleProp(elStyle, "overflow") !== guard.overflow ||
      readStyleProp(elStyle, "overflowY") !== guard.overflowY ||
      readStyleProp(elStyle, "border") !== guard.border ||
      readStyleProp(elStyle, "borderTop") !== guard.borderTop ||
      readStyleProp(elStyle, "borderBottom") !== guard.borderBottom ||
      readStyleProp(elStyle, "boxSizing") !== guard.boxSizing
    ) {
      return false
    }
  }

  return true
}

export const resolveStableRowBounds = (
  snapshot: StableRevealLayoutSnapshot,
  nodeId: string,
  rowElement: HTMLElement,
  currentScrollTop: number,
): { readonly bounds: RowContentBounds; readonly containerHeight: number } | null => {
  const existing = snapshot.rowBoundsByNodeId.get(nodeId)
  if (existing && snapshot.containerHeight !== null) {
    return {
      bounds: existing,
      containerHeight: snapshot.containerHeight,
    }
  }

  const scrollContainer = snapshot.scrollContainer
  if (!scrollContainer) {
    return null
  }

  const rowRect = rowElement.getBoundingClientRect?.()
  const containerRect = scrollContainer.getBoundingClientRect?.()
  if (!rowRect || !containerRect) {
    return null
  }

  const containerHeight = containerRect.bottom - containerRect.top
  const bounds: RowContentBounds = {
    top: rowRect.top - containerRect.top + currentScrollTop,
    bottom: rowRect.bottom - containerRect.top + currentScrollTop,
  }

  snapshot.containerHeight = containerHeight
  snapshot.rowBoundsByNodeId.set(nodeId, bounds)
  return {
    bounds,
    containerHeight,
  }
}
