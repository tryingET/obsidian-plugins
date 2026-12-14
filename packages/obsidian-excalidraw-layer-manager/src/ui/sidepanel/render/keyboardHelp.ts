import {
  type FeatureCopy,
  type FeatureId,
  type KeyboardFeature,
  keyboardFeatures,
  localShortcut,
  type ShortcutBinding,
} from "../keyboard/featureRegistry.js"

export interface KeyboardHelpCopy {
  readonly title: string
  readonly feature: (feature: KeyboardFeature) => FeatureCopy
  readonly pairs?: Partial<Record<FeatureId, { next: FeatureId; help: string }>>
}

const english: KeyboardHelpCopy = {
  title: "Keyboard shortcuts",
  feature: (feature) => feature.english,
  pairs: {
    "focus.previous": { next: "focus.next", help: "focus rows" },
    "select.previous": { next: "select.next", help: "extend row selection" },
    "focus.pageUp": { next: "focus.pageDown", help: "page" },
    "select.pageUp": { next: "select.pageDown", help: "extend page" },
    "tree.collapseAll": { next: "tree.expandAll", help: "collapse/expand all" },
    "order.front": { next: "order.back", help: "front/back" },
  },
}

const arrows: Readonly<Record<string, string>> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
}

function keyLabel(key: string): string {
  return arrows[key] ?? (key.length === 1 ? key.toUpperCase() : key)
}

function bindingLabels({ key, modifier }: ShortcutBinding): string[] {
  const label = keyLabel(key)
  switch (modifier) {
    case "alt":
      return [`Alt+${label}`]
    case "shift":
      return [`Shift+${label}`]
    case "toggle":
      return [`Ctrl+${label}`, `Meta+${label}`]
    case "toggleShift":
      return [`Ctrl+Shift+${label}`, `Meta+Shift+${label}`]
    default:
      return [label]
  }
}

function shortcutLine(feature: KeyboardFeature, copy: FeatureCopy): string {
  const primary: string[] = []
  const aliases: string[] = []
  for (const binding of feature.bindings) {
    const labels = bindingLabels(binding)
    if (
      !primary.length ||
      (binding.modifier === "plain" && feature.bindings[0]?.modifier === "plain")
    ) {
      primary.push(...labels.slice(0, 1))
      aliases.push(...labels.slice(1))
    } else aliases.push(...labels)
  }
  const suffix = aliases.length ? ` (${aliases.join(" / ")})` : ""
  return `${primary.join(" / ")} ${copy.help}${suffix}`
}

function shortcutLines(copy: KeyboardHelpCopy): string[] {
  const lines: string[] = [copy.title]
  for (let index = 0; index < keyboardFeatures.length; index++) {
    const feature = keyboardFeatures[index]
    if (!feature) continue
    const pair = copy.pairs?.[feature.id]
    const next = keyboardFeatures[index + 1]
    const first = feature.bindings[0]
    const second = next?.bindings[0]
    // Compact only compatible neighbors; never hide a remapped key or an alias.
    if (
      pair &&
      next?.id === pair.next &&
      first &&
      second &&
      feature.bindings.length === 1 &&
      next.bindings.length === 1 &&
      first.modifier === second.modifier &&
      (first.modifier === "plain" || first.modifier === "shift")
    ) {
      lines.push(`${bindingLabels(first)[0]}/${keyLabel(second.key)} ${pair.help}`)
      index++
      continue
    }
    lines.push(shortcutLine(feature, copy.feature(feature)))
  }
  return lines
}

/** Owns transient help DOM; survives same-view refresh but never a mount/context reset. */
export class SidepanelKeyboardHelp {
  #elements: { button: HTMLButtonElement; panel: HTMLDivElement } | null = null
  #restoreTarget: HTMLElement | null = null
  #unbind: (() => void) | null = null

  constructor(
    private readonly id: string,
    private readonly copy: KeyboardHelpCopy = english,
  ) {}

  hasFocus(): boolean {
    return (
      this.#restoreTarget !== null ||
      this.ownsTarget(this.#elements?.button.ownerDocument.activeElement ?? null)
    )
  }

  ownsTarget(target: EventTarget | null): boolean {
    if (!target || !this.#elements) return false
    // Works across owner windows; don't use the ambient realm's instanceof Node.
    const { button, panel } = this.#elements
    return (
      button === target ||
      panel === target ||
      ("nodeType" in target && (button.contains(target as Node) || panel.contains(target as Node)))
    )
  }

  beforeRender(contentRoot: HTMLElement): boolean {
    const active = contentRoot.ownerDocument.activeElement
    this.#restoreTarget =
      active && this.ownsTarget(active) && contentRoot.contains(active)
        ? (active as HTMLElement)
        : null
    return this.#restoreTarget !== null
  }

  restoreFocus(): void {
    const target = this.#restoreTarget
    this.#restoreTarget = null
    if (target && this.ownsTarget(target)) target.focus({ preventScroll: true })
  }

  render(
    ownerDocument: Document,
    createIcon: () => Node,
  ): {
    button: HTMLButtonElement
    panel: HTMLDivElement
  } {
    if (this.#elements?.button.ownerDocument !== ownerDocument) this.reset()
    if (this.#elements) return this.#elements

    const button = ownerDocument.createElement("button")
    button.type = "button"
    button.id = `${this.id}-button`
    button.setAttribute?.("class", "lmx-help-btn")
    button.title = this.copy.title
    button.ariaLabel = this.copy.title
    button.ariaExpanded = "false"
    button.setAttribute("aria-controls", `${this.id}-panel`)
    Object.assign(button.style, {
      minWidth: "24px",
      minHeight: "24px",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      padding: "0",
      border: "none",
      borderRadius: "4px",
      background: "transparent",
      boxShadow: "none",
      color: "var(--text-muted, inherit)",
      cursor: "pointer",
    })
    const icon = ownerDocument.createElement("span")
    icon.ariaHidden = "true"
    icon.appendChild(createIcon())
    button.appendChild(icon)

    const panel = ownerDocument.createElement("div")
    panel.id = `${this.id}-panel`
    panel.role = "region"
    panel.ariaLabel = this.copy.title
    panel.tabIndex = 0
    panel.textContent = shortcutLines(this.copy).join("\n")
    Object.assign(panel.style, {
      display: "none",
      flexBasis: "100%",
      boxSizing: "border-box",
      width: "100%",
      maxHeight: "min(320px, 45vh)",
      overflowY: "auto",
      padding: "8px 10px",
      border: "1px solid var(--background-modifier-border, rgba(120,120,120,0.18))",
      borderRadius: "6px",
      background: "var(--background-primary, #fff)",
      color: "var(--text-normal, inherit)",
      fontSize: "11px",
      lineHeight: "1.45",
      whiteSpace: "pre-line",
    })
    const setExpanded = (expanded: boolean): void => {
      button.ariaExpanded = String(expanded)
      panel.style.display = expanded ? "block" : "none"
    }
    const click = (event: MouseEvent): void => {
      event.stopPropagation()
      setExpanded(button.ariaExpanded !== "true")
    }
    const keydown = (event: KeyboardEvent): void => {
      if (localShortcut("help", event.key) === "help.close" && button.ariaExpanded === "true") {
        event.preventDefault()
        setExpanded(false)
        button.focus({ preventScroll: true })
      }
      // Preserve native button activation, Tab traversal and panel scrolling defaults.
      event.stopPropagation()
    }
    const isolate = (event: Event): void => event.stopPropagation()
    button.addEventListener("click", click)
    const keyTargets: readonly HTMLElement[] = [button, panel]
    for (const element of keyTargets) {
      element.addEventListener("keydown", keydown)
      element.addEventListener("keypress", isolate)
      element.addEventListener("keyup", isolate)
    }
    this.#unbind = () => {
      button.removeEventListener("click", click)
      for (const element of keyTargets) {
        element.removeEventListener("keydown", keydown)
        element.removeEventListener("keypress", isolate)
        element.removeEventListener("keyup", isolate)
      }
    }
    this.#elements = { button, panel }
    return this.#elements
  }

  reset(): void {
    this.#unbind?.()
    this.#elements?.button.remove()
    this.#elements?.panel.remove()
    this.#elements = null
    this.#restoreTarget = null
    this.#unbind = null
  }
}
