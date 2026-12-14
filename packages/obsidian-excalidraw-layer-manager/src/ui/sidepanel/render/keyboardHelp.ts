import {
  type FeatureCopy,
  type KeyboardFeature,
  keyboardFeatures,
  localShortcut,
} from "../keyboard/featureRegistry.js"
import { type KeyboardPairs, keyboardCopy } from "../keyboard/keyboardCopy.js"
import {
  lookupShortcut,
  type ShortcutDiagnostic,
  type ShortcutQuery,
} from "../keyboard/keyboardDiagnostics.js"
import { bindingLabels, type KeyboardPlatform, keyLabel } from "../keyboard/keyboardLabels.js"
import type { LocalBindings } from "../keyboard/localBindings.js"
import type { DiscoveryPort } from "./shortcutHints.js"
import { renderShortcutStudio } from "./shortcutStudio.js"

export interface KeyboardHelpCopy {
  readonly diagnostic?: ReturnType<typeof keyboardCopy>["diagnostic"]
  readonly studio?: ReturnType<typeof keyboardCopy>["studio"]
  readonly searchTerms?: ReturnType<typeof keyboardCopy>["searchTerms"]
  readonly title: string
  readonly locale?: string
  readonly commandCount?: (count: number) => string
  readonly feature: (feature: KeyboardFeature) => FeatureCopy
  readonly pairs?: KeyboardPairs
}

function shortcutLine(
  feature: KeyboardFeature,
  copy: FeatureCopy,
  platform: KeyboardPlatform,
): string {
  const primary: string[] = []
  const aliases: string[] = []
  for (const binding of feature.bindings) {
    const labels = bindingLabels(binding, platform)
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

function shortcutLines(
  copy: KeyboardHelpCopy,
  platform: KeyboardPlatform,
  bindings?: LocalBindings,
): string[] {
  const features = keyboardFeatures.map(
    (feature) => bindings?.overrides.get(feature.id)?.feature ?? feature,
  )
  const count = copy.commandCount?.(keyboardFeatures.length)
  const lines = [count ? `${copy.title} (${count})` : copy.title]
  for (let index = 0; index < keyboardFeatures.length; index++) {
    const feature = features[index]
    if (!feature) continue
    const pair = copy.pairs?.[feature.id]
    const next = features[index + 1]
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
      lines.push(
        `${bindingLabels(first, platform)[0]}/${keyLabel(second.key, platform)} ${pair.help}`,
      )
      index++
      continue
    }
    lines.push(shortcutLine(feature, copy.feature(feature), platform))
  }
  return lines
}

/** Owns transient help DOM; survives same-view refresh but never a mount/context reset. */
export class SidepanelKeyboardHelp {
  #elements: { button: HTMLButtonElement; panel: HTMLDivElement } | null = null
  #restoreTarget: HTMLElement | null = null
  #unbind: (() => void) | null = null
  #studio: ReturnType<typeof renderShortcutStudio> | null = null

  constructor(
    private readonly id: string,
    private readonly copy: KeyboardHelpCopy = keyboardCopy("en"),
    private readonly platform: KeyboardPlatform = "generic",
    private readonly inspect: (query: ShortcutQuery) => ShortcutDiagnostic = (query) =>
      lookupShortcut(query, null),
    private readonly discovery?: DiscoveryPort,
    private readonly bindings?: LocalBindings,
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
    if (this.#elements?.button.ariaExpanded === "true") this.#studio?.refresh()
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
    if (this.copy.locale) button.setAttribute("lang", this.copy.locale)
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
    if (this.copy.locale) panel.setAttribute("lang", this.copy.locale)
    panel.role = "region"
    panel.ariaLabel = this.copy.title
    panel.tabIndex = 0
    const compact = () => shortcutLines(this.copy, this.platform, this.bindings).join("\n")
    panel.textContent = compact()
    // Studio moves this text node into a disclosure; never overwrite the live controls.
    const plainText = panel.firstChild
    const unsubscribe = this.bindings?.subscribe((changed) => {
      if (plainText) plainText.textContent = compact()
      this.#studio?.bindingsChanged(changed)
    })
    Object.assign(panel.style, {
      display: "none",
      flexBasis: "100%",
      boxSizing: "border-box",
      width: "100%",
      minWidth: "0",
      overflowWrap: "anywhere",
      maxHeight: "min(320px, 45vh)",
      overflowY: "auto",
      padding: "8px 10px",
      border: "1px solid var(--background-modifier-border, rgba(120,120,120,0.18))",
      borderRadius: "6px",
      background: "var(--background-primary, transparent)",
      color: "var(--text-normal, inherit)",
      fontSize: "var(--font-ui-small, 12px)",
      lineHeight: "1.45",
      whiteSpace: "pre-line",
    })
    const setExpanded = (expanded: boolean, trusted = false): void => {
      button.ariaExpanded = String(expanded)
      panel.style.display = expanded ? "block" : "none"
      if (expanded) {
        this.#studio ??= renderShortcutStudio(
          panel,
          this.platform,
          { ...keyboardCopy("en"), ...this.copy },
          this.inspect,
          this.discovery,
          this.bindings,
        )
        this.#studio.open(trusted)
        this.#studio.refresh()
      }
    }
    const click = (event: MouseEvent): void => {
      event.stopPropagation()
      setExpanded(button.ariaExpanded !== "true", event.isTrusted)
    }
    const keydown = (event: KeyboardEvent): void => {
      if (
        !event.isComposing &&
        event.keyCode !== 229 &&
        localShortcut("help", event.key) === "help.close" &&
        button.ariaExpanded === "true"
      ) {
        event.preventDefault()
        setExpanded(false)
        button.focus({ preventScroll: true })
      }
      // Holding Enter shouldn't generate repeated openings or spend hint slots.
      if (event.target === button && event.key === "Enter" && event.repeat) event.preventDefault()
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
      unsubscribe?.()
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
    this.#studio?.dispose()
    this.#studio = null
    this.#unbind?.()
    this.#elements?.button.remove()
    this.#elements?.panel.remove()
    this.#elements = null
    this.#restoreTarget = null
    this.#unbind = null
  }
}
