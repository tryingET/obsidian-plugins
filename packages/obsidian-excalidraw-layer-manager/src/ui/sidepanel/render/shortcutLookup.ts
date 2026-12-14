import { keyboardFeatures } from "../keyboard/featureRegistry.js"
import type { keyboardCopy } from "../keyboard/keyboardCopy.js"
import type { ShortcutDiagnostic, ShortcutQuery } from "../keyboard/keyboardDiagnostics.js"
import { type KeyboardPlatform, keyLabel, modifierLabels } from "../keyboard/keyboardLabels.js"

type LookupCopy = Pick<ReturnType<typeof keyboardCopy>, "diagnostic" | "feature">

/** A hypothetical chord, never a recorder. Native controls keep their own keyboard defaults. */
export function renderShortcutLookup(
  panel: HTMLElement,
  platform: KeyboardPlatform,
  copy: LookupCopy,
  inspect: (query: ShortcutQuery) => ShortcutDiagnostic,
) {
  const doc = panel.ownerDocument
  const text = copy.diagnostic
  const group = doc.createElement("fieldset")
  Object.assign(group.style, { minWidth: "0", margin: "0 0 8px", padding: "4px 0", border: "none" })
  group.appendChild(doc.createElement("legend")).textContent = text("title")
  const controls = group.appendChild(doc.createElement("div"))
  Object.assign(controls.style, {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "6px",
  })
  const key = controls.appendChild(doc.createElement("select"))
  key.setAttribute("aria-label", text("key"))
  key.style.maxWidth = "100%"

  // A logical key need not be on the US physical key. Offer code aliases separately.
  const keys = new Set<string>()
  const codes = new Set<string>()
  for (const { bindings } of keyboardFeatures) {
    for (const binding of bindings) {
      keys.add(binding.key)
      if (binding.code && binding.code !== binding.key) codes.add(binding.code)
    }
  }
  for (const letter of "abcdefghijklmnopqrstuvwxyz") keys.add(letter)
  for (const name of [...keys].sort().concat([...codes])) {
    const option = key.appendChild(doc.createElement("option"))
    option.value = name
    option.textContent = codes.has(name) ? `${text("physical")}: ${name}` : keyLabel(name, platform)
  }
  key.value = "Enter"

  function checkbox(name: string) {
    const label = controls.appendChild(doc.createElement("label"))
    const input = label.appendChild(doc.createElement("input"))
    input.type = "checkbox"
    label.appendChild(doc.createElement("kbd")).textContent = name
    return input
  }
  const labels = modifierLabels(platform)
  const ctrl = checkbox(labels.ctrlKey)
  const meta = checkbox(labels.metaKey)
  const alt = checkbox(labels.altKey)
  const shift = checkbox(labels.shiftKey)
  const result = group.appendChild(doc.createElement("div"))
  result.setAttribute("aria-live", "polite")
  result.setAttribute("aria-atomic", "true")
  const external = group.appendChild(doc.createElement("div"))
  external.textContent = text("external")
  external.style.color = "var(--text-muted, inherit)"
  panel.appendChild(group)

  const refresh = () => {
    const physical = codes.has(key.value)
    const { local } = inspect({
      key: physical ? "Unidentified" : key.value,
      code: physical ? key.value : "",
      ctrlKey: ctrl.checked,
      metaKey: meta.checked,
      altKey: alt.checked,
      shiftKey: shift.checked,
    })
    const lines = local.map(({ feature, available }) => {
      const suffix = available ? "" : ` (${text("unavailable")})`
      return `${text(feature.context)}: ${copy.feature(feature).help}${suffix}`
    })
    const next = lines.join("\n") || text("none")
    if (result.textContent !== next) result.textContent = next
  }
  const inputs = [key, ctrl, meta, alt, shift]
  for (const input of inputs) input.addEventListener("change", refresh)
  return {
    refresh,
    focus: () => key.focus(),
    dispose() {
      for (const input of inputs) input.removeEventListener("change", refresh)
      group.remove()
    },
  }
}
