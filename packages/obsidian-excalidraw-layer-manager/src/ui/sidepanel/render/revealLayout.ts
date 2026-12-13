interface ScrollContainerMetrics {
  readonly container: HTMLElement
  readonly viewportHeight: number
  readonly scrollHeight: number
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
