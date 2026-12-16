/**
 * ux.mastery.v1 | optional hints only. The caller supplies stable feature IDs,
 * opaque opening tokens and trusted attribution, never a self-reported actor.
 * Send an opportunity only for a displayable slot and success only for a
 * confirmed, intentional completion (not dispatch, repeat or simulation).
 */
export interface MasteryInput {
  readonly feature: string
  readonly session: string
  readonly now_day: number
  readonly actor?: string
  readonly event: "opportunity" | "success" | "failure"
  readonly off: boolean
  readonly muted: readonly string[]
}

export interface MasteryRecord {
  readonly state: "unseen" | "introduced" | "practiced" | "mastered" | "dormant"
  readonly introductions: number
  readonly practices: number
  readonly last_success_day: number | null
  readonly reminders: number
  readonly due_day: number | null
}

interface MasteryClock {
  // Replay ordering is shared across features, not a feature's inactivity timer.
  readonly lastDay: number | null
  readonly features: ReadonlyMap<
    string,
    { readonly record: MasteryRecord; readonly lastHintSession: string | null }
  >
}

interface MasteryStep {
  readonly clock: MasteryClock
  readonly hint: "none" | "introduce" | "remind"
}

const unseen: MasteryRecord = Object.freeze({
  state: "unseen",
  introductions: 0,
  practices: 0,
  last_success_day: null,
  reminders: 0,
  due_day: null,
})

/** Start a separate clock for each local user or independent replay. */
export const createMasteryClock = (): MasteryClock => ({ lastDay: null, features: new Map() })

/** Public progress excludes the private session token. */
export const masteryFor = (clock: MasteryClock, feature: string): MasteryRecord =>
  clock.features.get(feature)?.record ?? unseen

const isToken = (value: unknown): boolean => typeof value === "string" && value.trim().length > 0

const validMuted = (muted: readonly string[]): boolean => {
  if (!Array.isArray(muted)) return false
  // Array.every skips holes; missing IDs are malformed settings, not permission.
  for (const id of muted) if (!isToken(id)) return false
  return true
}

const validInput = (input: MasteryInput): boolean =>
  input != null &&
  isToken(input.feature) &&
  isToken(input.session) &&
  Number.isSafeInteger(input.now_day) &&
  input.now_day >= 0 &&
  // Leave room for the longest interval without losing integer precision.
  input.now_day <= Number.MAX_SAFE_INTEGER - 90 &&
  (input.event === "opportunity" || input.event === "success" || input.event === "failure") &&
  typeof input.off === "boolean" &&
  validMuted(input.muted)

export const stepMastery = (clock: MasteryClock, input: MasteryInput): MasteryStep => {
  if (!validInput(input) || (clock.lastDay !== null && input.now_day < clock.lastDay)) {
    return { clock, hint: "none" }
  }

  const { feature, session, now_day: day, actor, event, off, muted } = input
  // Even a silent step establishes the replay day, but never consumes a session.
  const silent: MasteryStep = {
    clock: clock.lastDay === day ? clock : { ...clock, lastDay: day },
    hint: "none",
  }
  if (off || muted.includes(feature) || actor !== "human" || event === "failure") return silent

  const lastHintSession = clock.features.get(feature)?.lastHintSession ?? null
  const record = masteryFor(clock, feature)
  const update = (next: MasteryRecord, hint: MasteryStep["hint"]): MasteryStep => {
    const features = new Map(clock.features)
    features.set(feature, {
      record: next,
      lastHintSession: hint === "none" ? lastHintSession : session,
    })
    return { clock: { lastDay: day, features }, hint }
  }

  if (event === "success") {
    const practices = Math.min(3, record.practices + 1)
    return update(
      {
        ...record,
        state: practices === 3 ? "mastered" : "practiced",
        practices,
        last_success_day: day,
        reminders: 0,
        due_day: practices === 3 ? day + 14 : null,
      },
      "none",
    )
  }

  if (lastHintSession === session) return silent
  if (record.practices === 0 && record.introductions < 3) {
    return update(
      { ...record, state: "introduced", introductions: record.introductions + 1 },
      "introduce",
    )
  }
  if (record.due_day !== null && day >= record.due_day) {
    const reminders = Math.min(2, record.reminders + 1)
    return update(
      { ...record, state: "dormant", reminders, due_day: day + (reminders === 1 ? 45 : 90) },
      "remind",
    )
  }
  return silent
}
