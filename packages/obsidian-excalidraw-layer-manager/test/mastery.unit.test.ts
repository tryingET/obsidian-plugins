import { describe, expect, it } from "vitest"
import {
  createMasteryClock,
  type MasteryInput,
  masteryFor,
  stepMastery,
} from "../src/domain/mastery.js"

const feature = "focus.next"
const opportunity: MasteryInput = {
  feature,
  actor: "human",
  session: "opening",
  event: "opportunity",
  now_day: 0,
  off: false,
  muted: [],
}
const success = { ...opportunity, event: "success" } as const

const master = (clock = createMasteryClock()) => {
  for (let use = 0; use < 3; use++) clock = stepMastery(clock, success).clock
  return clock
}

describe("ux.mastery.v1 | input boundaries", () => {
  it("rejects malformed events without advancing even the replay day", () => {
    const clock = createMasteryClock()
    for (const patch of [
      { feature: "  " },
      { session: "" },
      { session: 1 },
      { event: "attempt" },
      { now_day: -1 },
      { now_day: 1.5 },
      { now_day: Number.NaN },
      { now_day: Number.MAX_SAFE_INTEGER },
      { now_day: "3" },
      { off: 0 },
      { muted: null },
      { muted: ["focus.previous", ""] },
      { muted: Array(1) },
    ]) {
      const malformed = { ...opportunity, now_day: 1, ...patch } as MasteryInput
      const result = stepMastery(clock, malformed)
      expect(result.hint).toBe("none")
      expect(result.clock).toBe(clock)
    }
  })

  it("rejects a backwards step even across features and after a silent event", () => {
    const clock = stepMastery(createMasteryClock(), {
      ...opportunity,
      now_day: 9,
      feature: "focus.previous",
      off: true,
    }).clock
    expect(stepMastery(clock, { ...opportunity, now_day: 8 })).toEqual({ clock, hint: "none" })
    expect(stepMastery(clock, { ...success, now_day: 8 }).clock).toBe(clock)
    expect(stepMastery(clock, { ...opportunity, now_day: 9 }).hint).toBe("introduce")
  })

  it("does not spend an overdue reminder or learn from suppressed events", () => {
    let clock = master()
    const before = masteryFor(clock, feature)
    const due = { ...opportunity, session: "later", now_day: 30 }
    const { actor: _actor, ...unattributed } = due
    for (const input of [
      unattributed,
      { ...due, actor: "simulation" },
      { ...due, actor: "pipe" },
      { ...due, off: true },
      { ...due, muted: [feature] },
    ]) {
      for (const event of ["opportunity", "success"] as const) {
        const result = stepMastery(clock, { ...input, event })
        expect(result.hint).toBe("none")
        clock = result.clock
        expect(masteryFor(clock, feature)).toEqual(before)
      }
    }
    const failure = stepMastery(clock, { ...due, event: "failure" })
    expect(failure.hint).toBe("none")
    expect(masteryFor(failure.clock, feature)).toEqual(before)
    const shown = stepMastery(failure.clock, due)
    expect(shown.hint).toBe("remind")
    expect(masteryFor(shown.clock, feature).due_day).toBe(75)
  })
})

describe("ux.mastery.v1 | hint ownership", () => {
  it("preserves deduplication through practice and overdue days in a single opening", () => {
    const introduced = stepMastery(createMasteryClock(), opportunity).clock
    const mastered = master(introduced)
    const due = stepMastery(mastered, { ...opportunity, now_day: 14 })
    expect(due.hint).toBe("none")
    expect(masteryFor(due.clock, feature)).toMatchObject({ state: "mastered", due_day: 14 })

    const later = { ...opportunity, session: "later" }
    const shown = stepMastery(due.clock, { ...later, now_day: 15 })
    expect(shown.hint).toBe("remind")
    const duplicate = stepMastery(shown.clock, { ...later, now_day: 90 })
    expect(duplicate.hint).toBe("none")
    expect(masteryFor(duplicate.clock, feature)).toMatchObject({ reminders: 1, due_day: 60 })
    const next = stepMastery(duplicate.clock, { ...opportunity, session: "next", now_day: 90 })
    expect(next.hint).toBe("remind")
    expect(masteryFor(next.clock, feature).due_day).toBe(180)
  })

  it("isolates users, features and earlier snapshots without retaining interaction data", () => {
    const initial = createMasteryClock()
    const input = { ...opportunity, label: "private label", query: "private query" }
    const first = stepMastery(initial, input).clock
    const other = stepMastery(first, { ...opportunity, feature: "focus.previous" })
    expect(other.hint).toBe("introduce")
    expect(stepMastery(other.clock, opportunity).hint).toBe("none")
    expect(stepMastery(createMasteryClock(), opportunity).hint).toBe("introduce")
    expect(masteryFor(initial, feature).state).toBe("unseen")
    expect(masteryFor(first, "focus.previous").state).toBe("unseen")
    expect(first.features.size).toBe(1)
    expect(first.features.get(feature)).toStrictEqual({
      lastHintSession: opportunity.session,
      record: {
        state: "introduced",
        introductions: 1,
        practices: 0,
        last_success_day: null,
        reminders: 0,
        due_day: null,
      },
    })
  })
})
