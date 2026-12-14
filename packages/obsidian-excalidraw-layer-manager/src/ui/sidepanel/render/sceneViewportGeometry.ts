import type { RawExcalidrawElement } from "../../../adapter/excalidraw-types.js"

export interface SceneBounds {
  readonly minX: number
  readonly minY: number
  readonly maxX: number
  readonly maxY: number
}

export interface SceneViewportRect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly zoom: number
}

export interface ViewportScreenOffsets {
  readonly top?: number
  readonly bottom?: number
  readonly left?: number
  readonly right?: number
}

const isFiniteNumber = (value: unknown): value is number => {
  return typeof value === "number" && Number.isFinite(value)
}

const readZoomValue = (zoom: unknown): number | null => {
  if (isFiniteNumber(zoom) && zoom > 0) {
    return zoom
  }
  if (zoom && typeof zoom === "object") {
    const value = (zoom as { readonly value?: unknown }).value
    if (isFiniteNumber(value) && value > 0) {
      return value
    }
  }
  return null
}

/**
 * Computes the visible Excalidraw viewport rectangle in scene coordinates:
 * sceneX = -scrollX, sceneY = -scrollY, sceneWidth = width / zoom, sceneHeight = height / zoom.
 */
export const readSceneViewportRect = (
  appState: Record<string, unknown> | undefined,
  offsets?: ViewportScreenOffsets | null,
): SceneViewportRect | null => {
  if (!appState) {
    return null
  }
  const scrollX = appState["scrollX"]
  const scrollY = appState["scrollY"]
  const width = appState["width"]
  const height = appState["height"]
  const zoom = readZoomValue(appState["zoom"])
  if (
    !isFiniteNumber(scrollX) ||
    !isFiniteNumber(scrollY) ||
    !isFiniteNumber(width) ||
    !isFiniteNumber(height) ||
    width <= 0 ||
    height <= 0 ||
    zoom === null
  ) {
    return null
  }

  let x = -scrollX
  let y = -scrollY
  let sceneWidth = width / zoom
  let sceneHeight = height / zoom

  if (offsets) {
    const left = isFiniteNumber(offsets.left) && offsets.left > 0 ? offsets.left / zoom : 0
    const right = isFiniteNumber(offsets.right) && offsets.right > 0 ? offsets.right / zoom : 0
    const top = isFiniteNumber(offsets.top) && offsets.top > 0 ? offsets.top / zoom : 0
    const bottom = isFiniteNumber(offsets.bottom) && offsets.bottom > 0 ? offsets.bottom / zoom : 0
    const insetWidth = sceneWidth - left - right
    const insetHeight = sceneHeight - top - bottom
    if (insetWidth > 8 / zoom && insetHeight > 8 / zoom) {
      x += left
      y += top
      sceneWidth = insetWidth
      sceneHeight = insetHeight
    }
  }

  return {
    x,
    y,
    width: sceneWidth,
    height: sceneHeight,
    zoom,
  }
}

const resolveHostCommonBounds = ():
  | ((elements: readonly RawExcalidrawElement[]) => readonly [number, number, number, number])
  | null => {
  const direct = (
    globalThis as {
      readonly ExcalidrawLib?: {
        readonly getCommonBounds?: (
          elements: readonly RawExcalidrawElement[],
        ) => readonly [number, number, number, number]
      }
    }
  ).ExcalidrawLib?.getCommonBounds
  if (typeof direct === "function") {
    return direct
  }
  const winFn = (
    globalThis as {
      readonly window?: {
        readonly ExcalidrawLib?: {
          readonly getCommonBounds?: (
            elements: readonly RawExcalidrawElement[],
          ) => readonly [number, number, number, number]
        }
      }
    }
  ).window?.ExcalidrawLib?.getCommonBounds
  return typeof winFn === "function" ? winFn : null
}

export const resolveElementsBounds = (
  elements: readonly RawExcalidrawElement[],
): SceneBounds | null => {
  if (elements.length === 0) {
    return null
  }

  const nonDeleted = elements.filter((el) => !!el && !el.isDeleted)
  if (nonDeleted.length === 0) {
    return null
  }

  const hostCommonBounds = resolveHostCommonBounds()
  if (hostCommonBounds) {
    try {
      const tuple = hostCommonBounds(nonDeleted)
      if (
        Array.isArray(tuple) &&
        tuple.length >= 4 &&
        isFiniteNumber(tuple[0]) &&
        isFiniteNumber(tuple[1]) &&
        isFiniteNumber(tuple[2]) &&
        isFiniteNumber(tuple[3])
      ) {
        return {
          minX: Math.min(tuple[0], tuple[2]),
          minY: Math.min(tuple[1], tuple[3]),
          maxX: Math.max(tuple[0], tuple[2]),
          maxY: Math.max(tuple[1], tuple[3]),
        }
      }
    } catch {
      // Fall back to direct x/y/width/height bounding scan.
    }
  }

  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY

  for (const el of nonDeleted) {
    if (!isFiniteNumber(el.x) || !isFiniteNumber(el.y)) {
      continue
    }
    const width = isFiniteNumber(el.width) ? el.width : 0
    const height = isFiniteNumber(el.height) ? el.height : 0
    const x1 = Math.min(el.x, el.x + width)
    const x2 = Math.max(el.x, el.x + width)
    const y1 = Math.min(el.y, el.y + height)
    const y2 = Math.max(el.y, el.y + height)
    if (x1 < minX) minX = x1
    if (y1 < minY) minY = y1
    if (x2 > maxX) maxX = x2
    if (y2 > maxY) maxY = y2
  }

  if (
    !Number.isFinite(minX) ||
    !Number.isFinite(minY) ||
    !Number.isFinite(maxX) ||
    !Number.isFinite(maxY)
  ) {
    return null
  }

  return { minX, minY, maxX, maxY }
}

/**
 * Returns true if the target bounds are already comfortably visible inside the viewport
 * (or, for oversized targets wider/taller than the viewport, overlap at least 35% of the viewport).
 */
export const isBoundsComfortablyVisible = (
  target: SceneBounds,
  viewport: SceneViewportRect,
): boolean => {
  const vpMinX = viewport.x
  const vpMinY = viewport.y
  const vpMaxX = viewport.x + viewport.width
  const vpMaxY = viewport.y + viewport.height
  const targetWidth = Math.max(0, target.maxX - target.minX)
  const targetHeight = Math.max(0, target.maxY - target.minY)

  const fitsWidth = targetWidth <= viewport.width * 0.85
  const fitsHeight = targetHeight <= viewport.height * 0.85

  if (fitsWidth && fitsHeight) {
    const padX = Math.min(viewport.width * 0.08, Math.max(0, (viewport.width - targetWidth) * 0.4))
    const padY = Math.min(
      viewport.height * 0.08,
      Math.max(0, (viewport.height - targetHeight) * 0.4),
    )
    return (
      target.minX >= vpMinX + padX &&
      target.maxX <= vpMaxX - padX &&
      target.minY >= vpMinY + padY &&
      target.maxY <= vpMaxY - padY
    )
  }

  const overlapX = Math.max(0, Math.min(target.maxX, vpMaxX) - Math.max(target.minX, vpMinX))
  const overlapY = Math.max(0, Math.min(target.maxY, vpMaxY) - Math.max(target.minY, vpMinY))
  const viewportArea = viewport.width * viewport.height
  if (viewportArea <= 0) {
    return false
  }
  return (overlapX * overlapY) / viewportArea >= 0.35
}
