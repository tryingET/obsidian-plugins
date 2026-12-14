import type { ObsidianAppLike } from "../../../adapter/excalidraw-types.js"
import type { MasteryRecord } from "../../../domain/mastery.js"
import type { FeatureId } from "./featureRegistry.js"

export const discoveryIds = [
  "preview.selection",
  "preview.locator",
  "canvas.follow",
] as const satisfies readonly FeatureId[]
export type DiscoveryId = (typeof discoveryIds)[number]
export const dailyLimit = 2
const key = "layer-manager:shortcut-discovery:v1"

/** Complete allowlist. No event, session, user, drawing, query, binding or free text. */
export interface DiscoveryData {
  readonly off: boolean
  readonly releaseIntroductions: boolean
  readonly muted: readonly DiscoveryId[]
  readonly lastDay: number | null
  readonly shownToday: number
  readonly features: Readonly<Partial<Record<DiscoveryId, MasteryRecord>>>
}

const empty = (): DiscoveryData => ({
  off: false,
  releaseIntroductions: true,
  muted: [],
  lastDay: null,
  shownToday: 0,
  features: {},
})

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

function integer(value: unknown, max: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= max
}

function readProgress(value: unknown, day: number): MasteryRecord | null {
  if (!object(value)) return null
  const { state, introductions, practices, last_success_day, reminders, due_day } = value
  if (!integer(introductions, 3) || !integer(practices, 3) || !integer(reminders, 2)) return null
  if (
    state === "introduced" &&
    introductions > 0 &&
    practices === 0 &&
    last_success_day === null &&
    reminders === 0 &&
    due_day === null
  ) {
    return { state, introductions, practices, last_success_day, reminders, due_day }
  }
  if (!integer(last_success_day, day)) return null
  if (
    state === "practiced" &&
    practices > 0 &&
    practices < 3 &&
    reminders === 0 &&
    due_day === null
  ) {
    return { state, introductions, practices, last_success_day, reminders, due_day }
  }
  if (practices !== 3 || !integer(due_day, day + 90)) return null
  if (
    (state === "mastered" && reminders === 0 && due_day === last_success_day + 14) ||
    (state === "dormant" && reminders > 0 && due_day > last_success_day)
  ) {
    return { state, introductions, practices, last_success_day, reminders, due_day }
  }
  return null
}

// Rebuild, never re-save an object supplied by storage, even if its known fields validate.
function decode(value: unknown): DiscoveryData | null {
  if (value == null) return empty()
  if (!object(value)) return null
  const { off, releaseIntroductions, muted, lastDay, shownToday } = value
  const records = value["features"]
  if (
    typeof off !== "boolean" ||
    typeof releaseIntroductions !== "boolean" ||
    !Array.isArray(muted) ||
    muted.length > discoveryIds.length ||
    !integer(shownToday, dailyLimit) ||
    !object(records) ||
    (lastDay !== null && !integer(lastDay, Number.MAX_SAFE_INTEGER - 90)) ||
    (lastDay === null && shownToday !== 0)
  )
    return null
  const ids = discoveryIds.filter((id) => muted.includes(id))
  if (ids.length !== muted.length) return null
  const features: Partial<Record<DiscoveryId, MasteryRecord>> = {}
  for (const id of discoveryIds) {
    if (!Object.hasOwn(records, id)) continue
    if (lastDay === null) return null
    const record = readProgress(records[id], lastDay)
    if (!record) return null
    features[id] = record
  }
  return { off, releaseIntroductions, muted: ids, lastDay, shownToday, features }
}

/** Sync Obsidian App API only. Re-read before changes so popouts share caps and preferences. */
export class DiscoveryStore {
  #data = empty()
  #status: "local" | "memory" | "error" = "memory"

  constructor(private readonly app?: ObsidianAppLike) {
    if (typeof app?.loadLocalStorage === "function" && typeof app.saveLocalStorage === "function") {
      this.#status = "local"
    }
  }

  read() {
    if (this.#status === "local") {
      try {
        const data = decode(this.app?.loadLocalStorage?.(key))
        if (data) this.#data = data
        else this.failClosed()
      } catch {
        this.failClosed()
      }
    }
    return { status: this.#status, data: this.#data }
  }

  private failClosed() {
    // Never silently undo an unreadable opt-out. Only explicit reset may replace bad data.
    this.#status = "error"
    this.#data = { ...this.#data, off: true }
  }

  write(next: DiscoveryData | null) {
    this.#data = next ?? empty()
    if (this.#status === "memory" || (this.#status === "error" && next !== null)) return
    try {
      this.app?.saveLocalStorage?.(key, next)
      this.#status = "local"
    } catch {
      // Continue with the in-memory settings and surface that disk data may remain.
      this.#status = "error"
    }
  }
}
