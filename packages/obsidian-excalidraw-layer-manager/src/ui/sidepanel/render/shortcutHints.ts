import { type DiscoveryData, type DiscoveryId, discoveryIds } from "../keyboard/discoveryStore.js"
import { keyboardFeatures } from "../keyboard/featureRegistry.js"
import type { keyboardCopy } from "../keyboard/keyboardCopy.js"
import { bindingLabels, type KeyboardPlatform } from "../keyboard/keyboardLabels.js"
import type { DiscoveryHint, ShortcutDiscovery } from "../keyboard/shortcutDiscovery.js"

export interface DiscoveryPort {
  readonly policy: ShortcutDiscovery
  readonly available: (id: DiscoveryId) => boolean
}

// Keep the entire inline note in Studio and in both viewports. Client rects
// are layout-relative; zoom or a soft keyboard can shift the visible area.
function fits(rect: DOMRect, panel: DOMRect, view: Window): boolean {
  const viewport = view.visualViewport
  return (
    !!viewport &&
    rect.left >= Math.max(panel.left, 0, viewport.offsetLeft) &&
    rect.top >= Math.max(panel.top, 0, viewport.offsetTop) &&
    rect.right <= Math.min(panel.right, view.innerWidth, viewport.offsetLeft + viewport.width) &&
    rect.bottom <= Math.min(panel.bottom, view.innerHeight, viewport.offsetTop + viewport.height)
  )
}

// A plain-text note must itself win the hit tests. Probe just inside the
// outside edges for partial clips, and inside each line for covered text.
function exposed(
  root: Document | ShadowRoot,
  slot: HTMLElement,
  rect: DOMRect,
  region: "slot" | "line",
): boolean {
  const { left, top, width, height } = rect
  if (!(width > 0 && height > 0)) return false
  // Stay inside exclusive right/bottom edges by one Chromium layout unit,
  // not a whole CSS pixel (a fractional clip would then pass).
  const inset = 1 / 64
  const dx = region === "slot" ? Math.min(inset, width / 4) : width / 8
  const dy = region === "slot" ? Math.min(inset, height / 4) : height / 4
  for (const x of [left + dx, left + width / 2, rect.right - dx]) {
    for (const y of [top + dy, top + height / 2, rect.bottom - dy]) {
      if (root.elementFromPoint(x, y) !== slot) return false
    }
  }
  return true
}

// Evidence at the trusted opening, not proof of paint or attention. Don't
// scroll, wait, or charge on refresh. The host can adopt Studio into a new window.
function visible(slot: HTMLElement, panel: HTMLElement): boolean {
  try {
    const doc = slot.ownerDocument
    const view = doc.defaultView
    if (
      !view ||
      doc.hidden !== false ||
      !slot.isConnected ||
      !panel.contains(slot) ||
      !slot.checkVisibility({
        checkOpacity: true,
        checkVisibilityCSS: true,
        contentVisibilityAuto: true,
      })
    )
      return false
    const rect = slot.getBoundingClientRect()
    if (!fits(rect, panel.getBoundingClientRect(), view)) return false
    const root = slot.getRootNode() as Document | ShadowRoot
    if (!exposed(root, slot, rect, "slot")) return false
    const range = doc.createRange()
    range.selectNodeContents(slot)
    const fragments = range.getClientRects()
    return (
      fragments.length > 0 &&
      Array.from(fragments).every(
        (line) => fits(line, rect, view) && exposed(root, slot, line, "line"),
      )
    )
  } catch {
    // Missing or throwing browser probes: prefer a repeat to losing a reminder.
    return false
  }
}

export function renderShortcutHints(
  panel: HTMLElement,
  platform: KeyboardPlatform,
  copy: Pick<ReturnType<typeof keyboardCopy>, "studio" | "feature">,
  { policy, available }: DiscoveryPort,
) {
  const doc = panel.ownerDocument
  const slot = panel.appendChild(doc.createElement("p"))
  slot.setAttribute("role", "note")
  slot.hidden = true
  const settings = panel.appendChild(doc.createElement("details"))
  settings.appendChild(doc.createElement("summary")).textContent = copy.studio("hints")
  settings.appendChild(doc.createElement("p")).textContent = copy.studio("privacy")
  const storage = settings.appendChild(doc.createElement("p"))
  const cleanups: (() => void)[] = []
  const sync: ((data: DiscoveryData, disabled: boolean) => void)[] = []
  let current: DiscoveryHint | null = null

  function clear() {
    current = null
    slot.hidden = true
    slot.textContent = ""
  }
  function onClick(control: HTMLElement, apply: () => void) {
    const click = (event: MouseEvent) => {
      // A synthetic click may itself generate a trusted change event. Gate the click instead.
      if (!event.isTrusted) {
        event.preventDefault()
        return
      }
      clear()
      apply()
    }
    control.addEventListener("click", click)
    cleanups.push(() => control.removeEventListener("click", click))
  }
  function preference(
    label: string,
    checked: (data: DiscoveryData) => boolean,
    apply: (next: boolean) => void,
  ) {
    const line = settings.appendChild(doc.createElement("label"))
    line.setAttribute("class", "lmx-studio-line")
    const control = line.appendChild(doc.createElement("input"))
    control.type = "checkbox"
    line.appendChild(doc.createElement("span")).textContent = label
    sync.push((data, disabled) => {
      control.checked = checked(data)
      control.disabled = disabled
    })
    onClick(control, () => apply(control.checked))
  }
  preference(
    copy.studio("pause"),
    (data) => data.off,
    (off) => policy.configure({ off }),
  )
  preference(
    copy.studio("releases"),
    (data) => data.releaseIntroductions,
    (releaseIntroductions) => policy.configure({ releaseIntroductions }),
  )
  for (const id of discoveryIds) {
    const feature = keyboardFeatures.find((item) => item.id === id)
    if (!feature) continue
    preference(
      `${copy.studio("mute")}: ${copy.feature(feature).ariaLabel}`,
      (data) => data.muted.includes(id),
      (muted) => policy.mute(id, muted),
    )
  }
  const inspect = settings.appendChild(doc.createElement("details"))
  inspect.appendChild(doc.createElement("summary")).textContent = copy.studio("inspect")
  const dataView = inspect.appendChild(doc.createElement("pre"))
  dataView.style.whiteSpace = "pre-wrap"
  dataView.style.overflowWrap = "anywhere"
  const reset = inspect.appendChild(doc.createElement("button"))
  reset.type = "button"
  reset.textContent = copy.studio("reset")
  const resetStatus = inspect.appendChild(doc.createElement("div"))
  let resetRequested = false
  onClick(reset, () => {
    resetRequested = true
    policy.reset()
  })

  function refresh() {
    const { data, status } = policy.inspect()
    for (const update of sync) update(data, status === "error")
    if (status !== "error") resetRequested = false
    if (storage.textContent !== copy.studio(status)) {
      const live = status === "error" ? "polite" : "off"
      storage.setAttribute("aria-live", live)
      resetStatus.setAttribute("aria-live", live)
      storage.textContent = copy.studio(status)
    }
    const message = resetRequested ? copy.studio("resetFailed") : ""
    if (resetStatus.textContent !== message) resetStatus.textContent = message

    const json = JSON.stringify(data, null, 2)
    if (dataView.textContent !== json) dataView.textContent = json
    if (!current) return
    const id = current.feature.id
    const progress = data.features[id]
    if (
      data.off ||
      data.muted.includes(id) ||
      !available(id) ||
      !progress ||
      (current.kind === "introduce" &&
        (progress.practices > 0 || (current.feature.introducedIn && !data.releaseIntroductions))) ||
      (current.kind === "remind" && progress.state !== "dormant")
    )
      clear()
  }
  cleanups.push(policy.subscribe(refresh))

  function present(hint: DiscoveryHint) {
    const binding = hint.feature.bindings[0]
    if (!binding) return false
    const build = hint.release ? `${copy.studio("release")} ${hint.release}. ` : ""
    slot.textContent = `${build}${copy.studio(hint.kind)}: ${bindingLabels(binding, platform)[0]} — ${copy.feature(hint.feature).help}`
    slot.hidden = false
    if (!visible(slot, panel)) {
      clear()
      return false
    }
    current = hint
    return true
  }
  return {
    open(trusted: boolean) {
      clear()
      if (trusted) policy.open(available, present)
    },
    refresh,
    dispose() {
      for (const cleanup of cleanups) cleanup()
    },
  }
}
