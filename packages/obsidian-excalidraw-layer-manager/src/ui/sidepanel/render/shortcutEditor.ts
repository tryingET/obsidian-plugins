import { type EditableId, editableFeatures } from "../keyboard/featureRegistry.js"
import type { keyboardCopy } from "../keyboard/keyboardCopy.js"
import { type KeyboardPlatform, keyLabel } from "../keyboard/keyboardLabels.js"
import type { LocalBindings } from "../keyboard/localBindings.js"

type EditorCopy = Pick<ReturnType<typeof keyboardCopy>, "studio" | "feature">

/** No keystroke capture. Selection is a draft until the user applies that row. */
export function renderShortcutEditor(
  panel: HTMLElement,
  header: HTMLElement,
  platform: KeyboardPlatform,
  copy: EditorCopy,
  bindings: LocalBindings,
) {
  const doc = panel.ownerDocument
  const text = copy.studio
  const jump = header.appendChild(doc.createElement("button"))
  jump.type = "button"
  jump.textContent = text("editKeys")
  const group = panel.appendChild(doc.createElement("details"))
  const summary = group.appendChild(doc.createElement("summary"))
  summary.textContent = text("editKeys")
  const open = () => {
    group.open = true
    summary.focus()
  }
  jump.addEventListener("click", open)
  for (const info of [text("editScope"), text("editReserved"), text("editHandoff")]) {
    group.appendChild(doc.createElement("p")).textContent = info
  }
  const storage = group.appendChild(doc.createElement("p"))
  const status = doc.createElement("div")
  status.setAttribute("role", "status")
  status.setAttribute("aria-atomic", "true")
  const rows = editableFeatures.map((feature) => {
    const name = copy.feature(feature).ariaLabel
    const original = feature.bindings[0]?.key
    if (!original) return null
    const display = (key: string) => (key === "/" ? `/ (${text("/")})` : keyLabel(key, platform))
    const line = group.appendChild(doc.createElement("div"))
    line.setAttribute("class", "lmx-studio-line")
    const label = line.appendChild(doc.createElement("label"))
    const select = line.appendChild(doc.createElement("select"))
    select.id = `${panel.id}-edit-${feature.id}`
    label.htmlFor = select.id
    for (const key of new Set([original, ..."abcdefghijklmnopqrstuvwxyz"])) {
      const option = select.appendChild(doc.createElement("option"))
      option.value = key
      const title = display(key)
      option.textContent = key === original ? `${title} (${text("defaultKey")})` : title
    }
    const apply = line.appendChild(doc.createElement("button"))
    apply.type = "button"
    apply.textContent = text("applyKey")
    apply.setAttribute("aria-label", `${text("applyKey")}: ${name}`)
    const save = () => {
      const result = bindings.set(feature.id, select.value)
      if (typeof result === "object") {
        status.textContent = `${text("conflictKey")}: ${copy.feature(result.conflict).ariaLabel}`
      } else if (result === "applied") {
        status.textContent = `${text("appliedKey")}: ${name} (${display(select.value)})`
      } else status.textContent = result === "invalid" ? text("invalidKey") : text("keysError")
    }
    apply.addEventListener("click", save)
    return {
      id: feature.id,
      refresh() {
        const key = bindings.overrides.get(feature.id)?.binding.key ?? original
        label.textContent = `${name} (${text("activeKey")}: ${display(key)})`
        select.value = key
        select.disabled = apply.disabled = bindings.status === "error"
      },
      dispose: () => apply.removeEventListener("click", save),
    }
  })
  const reset = group.appendChild(doc.createElement("button"))
  reset.type = "button"
  reset.textContent = text("resetKeys")
  const restore = () => {
    status.textContent = bindings.reset() === "applied" ? text("restoredKeys") : text("keysError")
  }
  reset.addEventListener("click", restore)
  group.appendChild(status)
  const refresh = (changed: EditableId | null) => {
    const messages = { local: "keysLocal", memory: "keysMemory", error: "keysError" } as const
    storage.textContent = text(messages[bindings.status])
    status.textContent = ""
    for (const row of rows) {
      if (row && (changed === null || changed === row.id)) row.refresh()
    }
  }
  refresh(null)
  return {
    refresh,
    dispose() {
      jump.removeEventListener("click", open)
      reset.removeEventListener("click", restore)
      for (const row of rows) row?.dispose()
    },
  }
}
