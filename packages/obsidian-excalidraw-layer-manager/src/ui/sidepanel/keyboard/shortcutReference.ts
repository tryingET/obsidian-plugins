import type { KeyboardFeature, ShortcutBinding } from "./featureRegistry.js"
import type { keyboardCopy } from "./keyboardCopy.js"
import type { ShortcutDiagnostic, ShortcutQuery } from "./keyboardDiagnostics.js"
import { bindingLabels, type KeyboardPlatform, keyLabel } from "./keyboardLabels.js"

export function searchTokens(value: string): string[] {
  return value
    .trim()
    .toLowerCase()
    .replaceAll(/\s*\+\s*/g, "+")
    .split(/\s+/)
    .filter(Boolean)
}

/** Each cap accepts its platform spelling, generic notation, logical key and physical aliases. */
export function referenceCaps(
  binding: ShortcutBinding,
  platform: KeyboardPlatform,
  text: ReturnType<typeof keyboardCopy>["studio"],
) {
  const symbols = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "[", "]", "/"] as const
  const symbol = symbols.find((name) => name === binding.key)
  const spokenKey = symbol ? text(symbol) : keyLabel(binding.key, platform)

  const generic = bindingLabels(binding, "generic")
  if (platform === "apple" && generic.length === 2) generic.reverse()
  return bindingLabels(binding, platform).map((label, index) => {
    const names = [label, generic[index] ?? label]
    const aliases = [binding.key, spokenKey]
    if (binding.code) aliases.push(binding.code)
    if (binding.key === "Space") aliases.push("Spacebar")
    const chords = names
      .flatMap((name) => {
        const prefix = name.slice(0, name.lastIndexOf("+") + 1)
        return [name, ...aliases.map((alias) => prefix + alias)]
      })
      .map((name) => name.toLowerCase())
    const parts = chords.flatMap((name) => name.split("+"))
    return {
      label,
      spoken: [...label.split("+").slice(0, -1), spokenKey].join(" + "),
      matches(token: string): boolean {
        // A single letter is a key, not a substring of every command containing it.
        if (token.includes("+")) return chords.includes(token)
        return parts.some((part) => (token.length === 1 ? part === token : part.includes(token)))
      },
    }
  })
}

/** The registry gates handlers by feature, not by alias. Ask diagnostics for the primary
 * chord, checking identity too: Shift+Right can fall back to expanding just one row. */
export function hasLocalHandler(
  feature: KeyboardFeature,
  inspect: (query: ShortcutQuery) => ShortcutDiagnostic,
): boolean {
  const primary = feature.bindings[0]
  if (!primary) return false
  const { modifier, key, code } = primary
  const result = inspect({
    key,
    code: code ?? "",
    altKey: modifier === "alt",
    ctrlKey: modifier === "toggle" || modifier === "toggleShift",
    metaKey: false,
    shiftKey: modifier === "shift" || modifier === "toggleShift",
  })
  return result.local.some((match) => match.feature.id === feature.id && match.available)
}
