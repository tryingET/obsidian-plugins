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
const firstReminderDelay = 14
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

interface DisplayWindow {
  earliest: number
  latest: number
}

// Only these v1 lessons spend slots. A missing lesson has never displayed a hint.
function possibleOtherCharges(record: MasteryRecord, lastDay: number): number {
  // Introductions stop at the first success. They could all precede success on this day.
  if (record.last_success_day !== null && record.last_success_day !== lastDay) return 0
  // Mastery on this day may instead have erased one reminder (earliest mastery: day 0).
  // A lesson cannot both introduce and remind on the same day.
  const erased = record.state === "mastered" && lastDay >= firstReminderDelay
  return Math.max(record.introductions, erased ? 1 : 0)
}

function displaysFit(displays: DisplayWindow[], lastDay: number, shownToday: number): boolean {
  const used = new Map([[lastDay, dailyLimit - shownToday]])
  // Earliest deadline first. Taking the first free slot is safe: a later-deadline
  // display using that slot could swap into any later slot we could have used.
  displays.sort((a, b) => a.latest - b.latest)
  for (const { earliest, latest } of displays) {
    let day = earliest
    // Skip only full days, bounded by the number of displays, not the delay.
    while (used.get(day) === dailyLimit) {
      if (day === latest) return false
      day++
    }
    used.set(day, (used.get(day) ?? 0) + 1)
  }
  return true
}

function readProgress(
  value: unknown,
  day: number,
  displays: DisplayWindow[],
): MasteryRecord | null {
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
  const firstDue = last_success_day + firstReminderDelay
  if (state === "mastered" && reminders === 0 && due_day === firstDue) {
    return { state, introductions, practices, last_success_day, reminders, due_day }
  }
  if (state !== "dormant" || reminders === 0) return null
  const lastDisplay = due_day - (reminders === 1 ? 45 : 90)
  const earliestDisplay = reminders === 1 ? firstDue : firstDue + 45
  if (lastDisplay < earliestDisplay || lastDisplay > day) return null
  displays.push({ earliest: lastDisplay, latest: lastDisplay })
  // Saturation proves one earlier display, not its exact date or any further repeats.
  if (reminders === 2) {
    displays.push({ earliest: firstDue, latest: lastDisplay - 45 })
  }
  return { state, introductions, practices, last_success_day, reminders, due_day }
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
  const displays: DisplayWindow[] = []
  let otherCharges = 0
  for (const id of discoveryIds) {
    if (!Object.hasOwn(records, id)) continue
    if (lastDay === null) return null
    const progress = readProgress(records[id], lastDay, displays)
    if (!progress) return null
    features[id] = progress
    otherCharges += possibleOtherCharges(progress, lastDay)
  }
  if (lastDay !== null) {
    // Only the latest reminder can reach lastDay; earlier windows end at least 45 days before it.
    const remindersToday = displays.filter(({ latest }) => latest === lastDay).length
    if (shownToday > remindersToday + otherCharges) return null
    if (!displaysFit(displays, lastDay, shownToday)) return null
  }
  return { off, releaseIntroductions, muted: ids, lastDay, shownToday, features }
}

// Resolve both capabilities together for each operation. Accessors can throw or change;
// call exactly the methods we checked, with their original App receiver.
function storageFor(app?: ObsidianAppLike) {
  if (!app) return null
  const { loadLocalStorage, saveLocalStorage } = app
  if (typeof loadLocalStorage !== "function" || typeof saveLocalStorage !== "function") return null
  return {
    load: () => loadLocalStorage.call(app, key),
    save: (value: DiscoveryData | null) => saveLocalStorage.call(app, key, value),
  }
}

/** Sync Obsidian App API only. Re-read before changes so popouts share caps and preferences. */
export class DiscoveryStore {
  #data = empty()
  #status: "local" | "memory" | "error" = "memory"

  constructor(private readonly app?: ObsidianAppLike) {
    try {
      // Only absence at initialization is memory-only. Never downgrade a local store.
      if (storageFor(app)) this.#status = "local"
    } catch {
      this.failClosed()
    }
  }

  private storage() {
    const storage = storageFor(this.app)
    if (!storage) throw new Error("App storage is no longer available")
    return storage
  }

  read() {
    if (this.#status === "local") {
      try {
        const data = decode(this.storage().load())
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
    if (this.#status === "memory") {
      this.#data = next ?? empty()
      return
    }
    if (this.#status === "error" && next !== null) return
    try {
      // Reset may erase malformed data, but not through a broken reader. Verify deletion
      // before discarding the last good counters or turning hints back on.
      if (next === null) this.storage().load()
      this.storage().save(next)
      if (next === null && this.storage().load() != null) return this.failClosed()
      this.#data = next ?? empty()
      this.#status = "local"
    } catch {
      this.failClosed()
    }
  }
}
