import type { ObsidianLike } from "../../../adapter/excalidraw-types.js"
import type { ShortcutBinding } from "./featureRegistry.js"

export type KeyboardPlatform = "apple" | "windows" | "linux" | "generic"

/** Presentation only. Never infer the layout or change accepted keys from a platform flag. */
export function keyboardPlatform(obsidian?: Pick<ObsidianLike, "Platform">): KeyboardPlatform {
  try {
    const platform = obsidian?.Platform
    if (platform?.isMacOS || platform?.isIosApp) return "apple"
    if (platform?.isWin) return "windows"
    if (platform?.isLinux) return "linux"
  } catch {
    // Older or restricted hosts may not expose platform information.
  }
  return "generic"
}

const arrows: Readonly<Record<string, string>> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
}

export function keyLabel(key: string, platform: KeyboardPlatform): string {
  if (platform === "apple") {
    if (key === "Backspace") return "Delete (⌫)"
    if (key === "Delete") return "Forward Delete (⌦)"
  }
  return arrows[key] ?? (key.length === 1 ? key.toUpperCase() : key)
}

const metaLabels = { apple: "Cmd", windows: "Win", linux: "Super", generic: "Meta" }

export function modifierLabels(platform: KeyboardPlatform) {
  return {
    ctrlKey: "Ctrl",
    metaKey: metaLabels[platform],
    altKey: platform === "apple" ? "Option" : "Alt",
    shiftKey: "Shift",
  }
}

export function bindingLabels(
  { key, modifier }: ShortcutBinding,
  platform: KeyboardPlatform,
): string[] {
  const label = keyLabel(key, platform)
  const { altKey, shiftKey, ctrlKey, metaKey } = modifierLabels(platform)
  switch (modifier) {
    case "alt":
      return [`${altKey}+${label}`]
    case "shift":
      return [`${shiftKey}+${label}`]
    case "toggle":
    case "toggleShift": {
      const primary = platform === "apple" ? [metaKey, ctrlKey] : [ctrlKey, metaKey]
      const suffix = modifier === "toggleShift" ? `${shiftKey}+${label}` : label
      return primary.map((prefix) => `${prefix}+${suffix}`)
    }
    default:
      return [label]
  }
}
