import { keyboardFeatures, treeShortcuts } from "../keyboard/featureRegistry.js"
import type { keyboardCopy } from "../keyboard/keyboardCopy.js"
import type { KeyboardPlatform } from "../keyboard/keyboardLabels.js"
import {
  initialPractice,
  layers,
  type PracticeAction,
  type PracticeState,
  practice,
  practiceActions,
  practiceCue,
  practiceViews,
} from "../keyboard/shortcutPractice.js"
import { referenceCaps } from "../keyboard/shortcutReference.js"

type Rect = ReturnType<typeof practiceViews>["canvas"]

function place(element: HTMLElement, rect: Rect, view: Rect) {
  Object.assign(element.style, {
    left: `${((rect.left - view.left) / view.width) * 100}%`,
    top: `${((rect.top - view.top) / view.height) * 100}%`,
    width: `${(rect.width / view.width) * 100}%`,
    height: `${(rect.height / view.height) * 100}%`,
  })
}

function projection(parent: HTMLElement, label: string) {
  const doc = parent.ownerDocument
  const group = parent.appendChild(doc.createElement("div"))
  const caption = group.appendChild(doc.createElement("div"))
  const box = group.appendChild(doc.createElement("div"))
  box.setAttribute("class", "lmx-sample-map")
  const shapes = layers.map((layer) => {
    const shape = box.appendChild(doc.createElement("span"))
    shape.textContent = layer.name
    return { shape, layer }
  })
  const frame = box.appendChild(doc.createElement("div"))
  return (state: PracticeState, view: Rect | null, target = "", viewport?: Rect) => {
    group.hidden = !view
    if (!view) return
    caption.textContent = `${label} ${target}`
    for (const { shape, layer } of shapes) {
      place(shape, { left: layer.x - 8, top: layer.y - 5, width: 16, height: 10 }, view)
      shape.setAttribute("data-focus", String(layer === state.focus))
      shape.setAttribute("data-selected", String(layer === state.selection))
    }
    frame.hidden = !viewport
    if (viewport) place(frame, viewport, view)
  }
}

/** No host, inspector, storage or live scene. Only the focused sample handles shortcuts. */
export function renderShortcutPractice(
  panel: HTMLElement,
  platform: KeyboardPlatform,
  copy: Pick<ReturnType<typeof keyboardCopy>, "studio" | "feature">,
) {
  const doc = panel.ownerDocument
  const text = copy.studio
  const details = panel.appendChild(doc.createElement("details"))
  details.appendChild(doc.createElement("summary")).textContent = text("practice")
  const instructions = details.appendChild(doc.createElement("p"))
  instructions.textContent = `${text("instructions")} ${text("legend")}`
  const pad = details.appendChild(doc.createElement("div"))
  pad.tabIndex = 0
  pad.setAttribute("class", "lmx-sample")
  pad.setAttribute("role", "group")
  pad.setAttribute("aria-label", text("practice"))
  // Native output is a polite status region for the result of each exercise.
  const status = pad.appendChild(doc.createElement("output"))
  status.id = `${panel.id}-practice`
  status.setAttribute("aria-atomic", "true")
  pad.setAttribute("aria-describedby", status.id)
  const hint = status.appendChild(doc.createElement("strong"))
  const readout = status.appendChild(doc.createElement("span"))
  readout.style.display = "block"
  const maps = pad.appendChild(doc.createElement("div"))
  maps.setAttribute("class", "lmx-sample-maps")
  maps.setAttribute("aria-hidden", "true")
  const canvas = projection(maps, text("canvasName"))
  const preview = projection(maps, text("previewName"))
  const locator = projection(maps, text("locatorName"))

  let state = initialPractice
  const controls = details.appendChild(doc.createElement("div"))
  controls.setAttribute("class", "lmx-studio-line")
  const buttons = practiceActions.map((action) => {
    const feature = keyboardFeatures.find((item) => item.id === action)
    const binding = feature?.bindings[0]
    const cap = binding && referenceCaps(binding, platform, text)[0]
    if (!feature || !cap) throw new Error(`Missing practice shortcut: ${action}`)
    const button = controls.appendChild(doc.createElement("button"))
    button.type = "button"
    button.textContent = cap.label
    button.title = copy.feature(feature).ariaLabel
    button.setAttribute("aria-label", `${cap.spoken}: ${button.title}`)
    const click = () => update(action)
    button.addEventListener("click", click)
    return { action, button, cap, click }
  })
  const reset = controls.appendChild(doc.createElement("button"))
  reset.type = "button"
  reset.textContent = text("restart")

  function update(action?: PracticeAction) {
    state = action ? practice(state, action) : initialPractice
    const views = practiceViews(state)
    const subject = (state.selection ?? state.focus).name
    const center = state.camera.zoom === 1 ? text("wholeBoard") : state.camera.center.name
    const camera = `${center} ×${state.camera.zoom}`
    canvas(state, views.canvas, camera)
    preview(state, views.preview, subject)
    locator(state, views.locator?.board ?? null, "", views.locator?.viewport)

    const cue = practiceCue(state)
    const next = buttons.find(({ action }) => action === cue?.action)
    const prompt = cue ? `${next?.cap.spoken}: ${text(cue.message)}` : text("finished")
    hint.textContent =
      action === "canvas.fit" && !state.selection ? `${text("needsSelection")} ${prompt}` : prompt
    readout.textContent = [
      `${text("focusName")}: ${state.focus.name}`,
      `${text("selectionName")}: ${state.selection?.name ?? text("empty")}`,
      `${text("followName")}: ${text(state.follow ? "on" : "off")}`,
      `${text("canvasName")}: ${camera}`,
      `${text("previewName")}: ${state.preview ? subject : text("off")}`,
      `${text("locatorName")}: ${text(state.locator ? "on" : "off")}`,
    ].join(" | ")
    for (const { button, action: id } of buttons) {
      button.setAttribute("data-next", String(id === cue?.action))
      if (id === "preview.selection") button.setAttribute("aria-pressed", String(state.preview))
      if (id === "preview.locator") button.setAttribute("aria-pressed", String(state.locator))
      if (id === "canvas.follow") button.setAttribute("aria-pressed", String(state.follow))
    }
  }

  const keydown = (event: KeyboardEvent) => {
    // Window migration can adopt this pad without recreating its listener.
    if (
      pad.ownerDocument.activeElement !== pad ||
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229
    )
      return
    const id = treeShortcuts(event)[0]?.feature.id
    const action = practiceActions.find((item) => item === id)
    if (!action) return
    event.preventDefault()
    if (!event.repeat || action === "focus.previous" || action === "focus.next") update(action)
  }
  const restart = () => update()
  reset.addEventListener("click", restart)
  pad.addEventListener("keydown", keydown)
  update()
  return () => {
    for (const { button, click } of buttons) button.removeEventListener("click", click)
    reset.removeEventListener("click", restart)
    pad.removeEventListener("keydown", keydown)
  }
}
