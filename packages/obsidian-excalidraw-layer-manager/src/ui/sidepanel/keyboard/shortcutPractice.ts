import type { FeatureId } from "./featureRegistry.js"

// A closed set of operations on a fixed sample, not a second command dispatcher.
export const practiceActions = [
  "focus.previous",
  "focus.next",
  "select.row",
  "preview.selection",
  "preview.locator",
  "canvas.fit",
  "canvas.follow",
] as const satisfies readonly FeatureId[]
export type PracticeAction = (typeof practiceActions)[number]

export const layers = [
  { name: "A", x: 20, y: 16 },
  { name: "B", x: 50, y: 25 },
  { name: "C", x: 80, y: 34 },
] as const
type Layer = (typeof layers)[number]
type Camera = { readonly center: Layer; readonly zoom: 1 | 3 }
const board: Camera = { center: layers[1], zoom: 1 }

export interface PracticeState {
  readonly focus: Layer
  readonly selection: Layer | null
  readonly camera: Camera
  readonly follow: boolean
  readonly preview: boolean
  readonly locator: boolean
  readonly finished: boolean
}

export const initialPractice: PracticeState = {
  focus: layers[0],
  selection: null,
  camera: board,
  follow: false,
  preview: false,
  locator: false,
  finished: false,
}

// All three targets are visible at 1×; only the centered target fits at 3×.
// Like the real follower, do not move for a target already in the viewport.
function followFocus(camera: Camera, focus: Layer): Camera {
  return camera.zoom === 1 || camera.center === focus ? camera : { ...camera, center: focus }
}

export function practice(state: PracticeState, action: PracticeAction): PracticeState {
  const { focus, selection, camera, follow } = state
  switch (action) {
    case "focus.previous":
    case "focus.next": {
      const next = layers[layers.indexOf(focus) + (action === "focus.next" ? 1 : -1)]
      if (!next) return state
      return {
        ...state,
        focus: next,
        camera: follow ? followFocus(camera, next) : camera,
        finished: state.finished || practiceCue(state)?.message === "panStep",
      }
    }
    case "select.row":
      return { ...state, selection: selection === focus ? null : focus }
    case "preview.selection":
      return { ...state, preview: !state.preview }
    case "preview.locator":
      return { ...state, locator: !state.locator }
    case "canvas.fit":
      return selection ? { ...state, camera: { center: selection, zoom: 3 } } : state
    case "canvas.follow":
      return { ...state, follow: !follow, camera: follow ? camera : followFocus(camera, focus) }
  }
}

// Derive the next exercise from the result, not a required key sequence. A detour
// (including turning a map off again) should always leave a reachable next step.
export function practiceCue(state: PracticeState) {
  if (state.finished) return null
  const towardB = state.focus === layers[2] ? "focus.previous" : "focus.next"
  if (state.selection !== layers[1]) {
    return state.focus === layers[1]
      ? ({ action: "select.row", message: "selectStep" } as const)
      : ({ action: towardB, message: "focusStep" } as const)
  }
  if (!state.preview) return { action: "preview.selection", message: "previewStep" } as const
  if (!state.locator) return { action: "preview.locator", message: "locatorStep" } as const
  if (state.camera.zoom === 1) {
    if (state.focus === layers[1]) return { action: "focus.next", message: "moveStep" } as const
    return { action: "canvas.fit", message: "fitStep" } as const
  }
  if (!state.follow) return { action: "canvas.follow", message: "followStep" } as const
  if (state.camera.center !== state.focus)
    return { action: towardB, message: "resumeStep" } as const
  return { action: towardB, message: "panStep" } as const
}

// Sample coordinates are 100 × 50. Only the canvas has a movable viewport;
// the locator always fits the board, the preview always frames its subject.
function bounds({ center, zoom }: Camera) {
  const width = 100 / zoom
  const height = 50 / zoom
  return { left: center.x - width / 2, top: center.y - height / 2, width, height }
}

export function practiceViews(state: PracticeState) {
  const viewport = bounds(state.camera)
  return {
    canvas: viewport,
    preview: state.preview ? bounds({ center: state.selection ?? state.focus, zoom: 3 }) : null,
    locator: state.locator ? { board: bounds(board), viewport } : null,
  }
}
