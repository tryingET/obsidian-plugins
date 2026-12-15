import { type DiscoveryData, type DiscoveryId, discoveryIds } from "../keyboard/discoveryStore.js"
import { keyboardFeatures } from "../keyboard/featureRegistry.js"
import type { keyboardCopy } from "../keyboard/keyboardCopy.js"
import { bindingLabels, type KeyboardPlatform } from "../keyboard/keyboardLabels.js"
import type { DiscoveryHint, ShortcutDiscovery } from "../keyboard/shortcutDiscovery.js"

export interface DiscoveryPort {
  readonly policy: ShortcutDiscovery
  readonly available: (id: DiscoveryId) => boolean
}

// A scrolled, hidden or clipped slot isn't an opportunity. Never scroll it into view.
function visible(slot: HTMLElement, panel: HTMLElement): boolean {
  const doc = panel.ownerDocument
  if (
    doc.hidden ||
    slot.isConnected === false ||
    slot.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) === false
  )
    return false
  const rect = slot.getBoundingClientRect()
  if (!(rect.width > 0 && rect.height > 0)) return false

  // Client rects are layout-relative. A keyboard or zoom can shrink or shift the visible area.
  const view = doc.defaultView
  const viewport = view?.visualViewport
  const box = panel.getBoundingClientRect()
  let left = Math.max(box.left, 0, viewport?.offsetLeft ?? 0)
  let top = Math.max(box.top, 0, viewport?.offsetTop ?? 0)
  let right = Math.min(box.right, view?.innerWidth ?? box.right)
  let bottom = Math.min(box.bottom, view?.innerHeight ?? box.bottom)
  if (viewport) {
    right = Math.min(right, viewport.offsetLeft + viewport.width)
    bottom = Math.min(bottom, viewport.offsetTop + viewport.height)
  }

  // checkVisibility doesn't test overflow. Intersect only clipped axes, excluding borders and scrollbars.
  for (let node: HTMLElement | null = panel; node; node = node.parentElement) {
    const style = view?.getComputedStyle?.(node)
    if (!style) continue
    // content-visibility:auto implies paint containment even when contain computes to none.
    const paint =
      style.contentVisibility === "auto" || /\b(paint|strict|content)\b/.test(style.contain)
    const clipX = paint || (style.overflowX && style.overflowX !== "visible")
    const clipY = paint || (style.overflowY && style.overflowY !== "visible")
    if (!clipX && !clipY) continue
    // Rects include ancestor scaling; client and offset metrics do not. Map the
    // padding box into the measured border box, capping integer rounding there.
    const bounds = node === panel ? box : node.getBoundingClientRect()
    if (clipX) {
      const scale = node.offsetWidth ? bounds.width / node.offsetWidth : 1
      const x = bounds.left + (node.clientLeft ?? 0) * scale
      left = Math.max(left, x)
      right = Math.min(right, bounds.right, x + node.clientWidth * scale)
    }
    if (clipY) {
      const scale = node.offsetHeight ? bounds.height / node.offsetHeight : 1
      const y = bounds.top + (node.clientTop ?? 0) * scale
      top = Math.max(top, y)
      bottom = Math.min(bottom, bounds.bottom, y + node.clientHeight * scale)
    }
  }
  return rect.left >= left && rect.top >= top && rect.right <= right && rect.bottom <= bottom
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
