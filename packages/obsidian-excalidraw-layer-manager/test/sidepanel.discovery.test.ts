import { runInNewContext } from "node:vm"
import { build } from "esbuild"
import { describe, expect, it, vi } from "vitest"

import { type DiscoveryId, DiscoveryStore } from "../src/ui/sidepanel/keyboard/discoveryStore.js"
import {
  type DiscoveryHint,
  discoveryFor,
  ShortcutDiscovery,
} from "../src/ui/sidepanel/keyboard/shortcutDiscovery.js"
import clock from "./fixtures/mastery-clock.json"

const preview = "preview.selection"
const follow = "canvas.follow"
const locator = "preview.locator"

function dormant(reminders: number, due_day: number, last_success_day = 10) {
  return { state: "dormant", introductions: 0, practices: 3, last_success_day, reminders, due_day }
}

function fixture(initial: unknown = null) {
  let saved = initial
  let now = 10
  const app = {
    loadLocalStorage: vi.fn(() => structuredClone(saved)),
    saveLocalStorage: vi.fn((_key: string, value: unknown) => {
      saved = structuredClone(value)
    }),
    setScriptSettings: vi.fn(),
  }
  const reload = () => new ShortcutDiscovery(new DiscoveryStore(app), () => now)
  const policy = reload()
  const present = vi.fn((_hint: DiscoveryHint) => true)
  const open = (...ids: DiscoveryId[]) =>
    policy.open((id) => !ids.length || ids.includes(id), present)
  const day = (next: number) => {
    now = next
  }
  return { app, policy, reload, open, present, day, saved: () => saved }
}

function expectLocatorOnDueOnly(seed: object, early: number, due: number) {
  const valid = fixture(seed)
  valid.day(early)
  for (let i = 0; i < 3; i++) valid.open()
  expect(valid.policy.inspect()).toStrictEqual({ status: "local", data: seed })
  expect(valid.present).not.toHaveBeenCalled()
  expect(valid.app.saveLocalStorage).not.toHaveBeenCalled()
  valid.day(due)
  for (let i = 0; i < 3; i++) valid.open()
  expect(valid.present.mock.calls.map(([hint]) => hint.feature.id)).toEqual([locator])
  expect(valid.app.saveLocalStorage).toHaveBeenCalledOnce()
  expect(valid.reload().inspect()).toMatchObject({
    status: "local",
    data: { lastDay: due, shownToday: 1, features: { [locator]: dormant(2, due + 90) } },
  })
}

function expectPausedUntilReset(corrupt: object, probeDay: number) {
  for (const input of [corrupt, { ...corrupt, off: true, muted: [] }]) {
    const { day, policy, app, open, present, saved } = fixture(input)
    day(probeDay)
    for (let i = 0; i < 3; i++) open()
    policy.confirmed(locator)
    policy.configure({ off: false, releaseIntroductions: false })
    policy.mute(follow, false)
    expect(policy.inspect()).toMatchObject({ status: "error", data: { off: true } })
    expect(present).not.toHaveBeenCalled()
    expect(app.saveLocalStorage).not.toHaveBeenCalled()
    expect(saved()).toStrictEqual(input)
    policy.reset()
    expect(app.saveLocalStorage).toHaveBeenCalledExactlyOnceWith(
      "layer-manager:shortcut-discovery:v1",
      null,
    )
    expect(saved()).toBeNull()
    expect(policy.inspect()).toMatchObject({ status: "local", data: { off: false } })
  }
}

describe("private shortcut discovery", () => {
  it("needs no host imports, network, sync or storage outside the single vault-local key", async () => {
    const base = "src/ui/sidepanel/keyboard/"
    const entry = `${base}shortcutDiscovery.ts`
    const bundle = await build({
      entryPoints: [entry],
      platform: "neutral",
      target: "es2022",
      format: "iife",
      globalName: "discovery",
      bundle: true,
      metafile: true,
      write: false,
    })
    expect(Object.keys(bundle.metafile.inputs).sort()).toEqual([
      "src/domain/mastery.ts",
      `${base}discoveryStore.ts`,
      `${base}featureRegistry.ts`,
      entry,
    ])
    expect(Object.values(bundle.metafile.outputs).flatMap((output) => output.imports)).toEqual([])
    const forbidden = vi.fn(() => {
      throw new Error("Unexpected external access")
    })
    const isolated = runInNewContext(`${bundle.outputFiles[0]?.text}\ndiscovery`, {
      fetch: forbidden,
      WebSocket: forbidden,
      XMLHttpRequest: forbidden,
      navigator: { sendBeacon: forbidden },
    }) as typeof import("../src/ui/sidepanel/keyboard/shortcutDiscovery.js")
    const { app, saved, present } = fixture()
    const reads = new Set<PropertyKey>()
    const policy = isolated.discoveryFor(
      new Proxy(app, {
        get(target, key) {
          reads.add(key)
          return Reflect.get(target, key)
        },
      }),
    )
    policy.open(() => true, present)
    expect(present).toHaveBeenCalledOnce()
    for (let i = 0; i < 100; i++) policy.confirmed(preview)
    expect(saved()).toMatchObject({ features: { [preview]: { practices: 3 } } })
    policy.mute(locator, true)
    policy.configure({ off: true })
    policy.reset()
    expect(saved()).toBeNull()
    expect(reads).toEqual(new Set(["loadLocalStorage", "saveLocalStorage"]))
    const calls = [...app.loadLocalStorage.mock.calls, ...app.saveLocalStorage.mock.calls]
    expect(new Set(calls.map((args) => args.at(0)))).toEqual(
      new Set(["layer-manager:shortcut-discovery:v1"]),
    )
    expect(forbidden).not.toHaveBeenCalled()
  })

  it("spends only on display, at most once per opening and twice per UTC day across instances", () => {
    const { policy, reload, open, present, day, app, saved } = fixture()
    policy.open(() => false, present)
    policy.open(
      () => true,
      () => false,
    )
    expect(saved()).toBeNull()
    open()
    expect(present).toHaveBeenCalledTimes(1)
    reload().open(() => true, present)
    open()
    expect(present).toHaveBeenCalledTimes(2)
    expect(new Set(present.mock.calls.map(([hint]) => hint.feature.id)).size).toBe(2)
    expect(policy.inspect().data.shownToday).toBe(2)
    day(11)
    open()
    expect(new Set(present.mock.calls.map(([hint]) => hint.feature.id)).size).toBe(3)
    expect(app.saveLocalStorage).toHaveBeenCalledTimes(3)
    for (const invalid of [10, 10.1, Number.NaN, Number.POSITIVE_INFINITY]) {
      day(invalid)
      open()
      policy.confirmed(preview)
    }
    expect(app.saveLocalStorage).toHaveBeenCalledTimes(3)
    expect(present).toHaveBeenCalledTimes(3)
  })

  it("gates build introductions and never adds a fourth introduction or reopens the budget", () => {
    const { policy, open, present, day } = fixture()
    policy.configure({ releaseIntroductions: false })
    open(follow, locator)
    expect(present).not.toHaveBeenCalled()
    open(preview)
    expect(present.mock.calls[0]?.[0]).toMatchObject({
      release: undefined,
      feature: { id: preview },
    })
    policy.configure({ releaseIntroductions: true })
    open(follow)
    day(11)
    open(follow)
    open(follow)
    day(12)
    open(follow)
    policy.configure({ releaseIntroductions: false })
    policy.configure({ releaseIntroductions: true })
    open(follow)
    expect(present.mock.calls.map(([hint]) => hint.release)).toEqual([
      undefined,
      "72634953",
      undefined,
      undefined,
    ])
    expect(policy.inspect().data.features[follow]).toMatchObject({ introductions: 3, practices: 0 })
  })

  it("freezes opted-out records and muted features; success is silent, distinct and independent", () => {
    const { policy, app, present, open, day, reload } = fixture()
    policy.confirmed(preview)
    policy.mute(follow, true)
    open(preview, follow)
    policy.confirmed(follow)
    expect(present).not.toHaveBeenCalled()
    expect(policy.inspect().data.features[follow]).toBeUndefined()
    open(locator)
    policy.configure({ off: true })
    const before = policy.inspect().data
    app.saveLocalStorage.mockClear()
    day(50)
    reload().confirmed(preview)
    open(locator)
    expect(policy.inspect().data).toEqual(before)
    expect(app.saveLocalStorage).not.toHaveBeenCalled()
    policy.configure({ off: false })
    policy.mute(follow, false)
    policy.confirmed(preview)
    policy.confirmed(preview)
    expect(present).toHaveBeenCalledTimes(1)
    expect(policy.inspect().data.features[preview]).toMatchObject({
      state: "mastered",
      practices: 3,
      due_day: 64,
    })
    open(follow)
    expect(present).toHaveBeenCalledTimes(2)
  })

  it("postpones due reminders behind the global cap, not behind introductions; no catch-up", () => {
    const { policy, present, day, open } = fixture()
    for (let n = 0; n < 3; n++) policy.confirmed(follow)
    day(23)
    open(follow)
    expect(present).not.toHaveBeenCalled()
    day(24)
    open(preview)
    open(locator)
    open()
    expect(policy.inspect().data.features[follow]?.due_day).toBe(24)
    day(30)
    policy.configure({ releaseIntroductions: false })
    open()
    expect(present.mock.calls[2]?.[0]).toMatchObject({
      feature: { id: follow },
      kind: "remind",
      release: undefined,
    })
    expect(policy.inspect().data.features[follow]?.due_day).toBe(75)
    day(180)
    open(follow)
    open(follow)
    expect(present).toHaveBeenCalledTimes(4)
    expect(policy.inspect().data.features[follow]?.due_day).toBe(270)
    policy.confirmed(follow)
    expect(policy.inspect().data.features[follow]?.due_day).toBe(194)
  })

  it.each([
    { reminders: 1, due_day: 11, lastDay: 10 }, // M9 F5
    { reminders: 1, due_day: 68, lastDay: 24 }, // display before day 24
    { reminders: 1, due_day: 70, lastDay: 24 }, // display after lastDay
    { reminders: 2, due_day: 158, lastDay: 69 }, // display before day 69
    { reminders: 2, due_day: 160, lastDay: 69 }, // display after lastDay
    // F5b: a future opportunity must not repair a display missing from shownToday.
    { reminders: 1, due_day: 69, lastDay: 24 },
    { reminders: 2, due_day: 159, lastDay: 69 },
    { reminders: 2, due_day: 249, lastDay: 159 },
  ])(
    "preserves corrupt storage without hinting: $reminders shown, due $due_day, last day $lastDay",
    ({ reminders, due_day, lastDay }) => {
      const corrupt = {
        off: false,
        releaseIntroductions: true,
        muted: [],
        lastDay,
        shownToday: 0,
        features: { [follow]: dormant(reminders, due_day) },
      }
      const { policy, app, open, present, day, saved } = fixture(corrupt)
      day(due_day)
      open(follow)
      expect(saved()).toStrictEqual(corrupt)
      expect(present).not.toHaveBeenCalled()
      policy.confirmed(follow)
      policy.mute(locator, true)
      policy.configure({ off: false })
      expect(policy.inspect()).toMatchObject({ status: "error", data: { off: true } })
      expect(app.saveLocalStorage).not.toHaveBeenCalled()
    },
  )

  it("counts both reminders on the stored day, even when reloading the next day", () => {
    const { policy, day, open } = fixture()
    for (let i = 0; i < 3; i++) {
      policy.confirmed(follow)
      policy.confirmed(preview)
    }
    day(24)
    open(follow)
    day(69)
    open(follow)
    open(preview) // Delayed first reminder coincides with Follow's second.
    const valid = policy.inspect().data
    expect(valid).toMatchObject({
      lastDay: 69,
      shownToday: 2,
      features: { [follow]: { due_day: 159 }, [preview]: { due_day: 114 } },
    })
    // Success clears one reminder's history, not its charge.
    policy.confirmed(follow)
    expect(policy.inspect()).toMatchObject({
      status: "local",
      data: { shownToday: 2, features: { [follow]: { state: "mastered", reminders: 0 } } },
    })

    const full = fixture(valid)
    full.day(69)
    full.open()
    expect(full.present).not.toHaveBeenCalled()
    full.day(70)
    expect(full.reload().inspect()).toStrictEqual({ status: "local", data: valid })
    full.open()
    expect(full.saved()).toMatchObject({ lastDay: 70, shownToday: 1 })

    const missingOne = { ...valid, shownToday: 1 }
    // Even the maximum counter cannot cover three reminders. Muting does not refund one.
    const three = {
      ...valid,
      muted: [locator],
      features: { ...valid.features, [locator]: valid.features[preview] },
    }
    for (const [corrupt, today] of [
      [missingOne, 69],
      [missingOne, 70],
      [three, 70],
    ] as const) {
      const undercount = fixture(corrupt)
      undercount.day(today)
      undercount.open()
      undercount.policy.confirmed(follow)
      undercount.policy.configure({ off: false })
      expect(undercount.policy.inspect()).toMatchObject({ status: "error", data: { off: true } })
      expect(undercount.present).not.toHaveBeenCalled()
      expect(undercount.app.saveLocalStorage).not.toHaveBeenCalled()
      expect(undercount.saved()).toStrictEqual(corrupt)
    }
  })

  it("allows a later success at zero displays unless the due date proves a display that day", () => {
    const { policy, day, open, reload } = fixture()
    for (let i = 0; i < 3; i++) policy.confirmed(follow)
    day(24)
    open(follow)
    day(25)
    policy.confirmed(preview)
    const valid = reload().inspect().data
    expect(valid).toMatchObject({
      lastDay: 25,
      shownToday: 0,
      features: { [follow]: { due_day: 69 }, [preview]: { last_success_day: 25 } },
    })
    const corrupt = {
      ...valid,
      features: { ...valid.features, [follow]: { ...valid.features[follow], due_day: 70 } },
    }
    const changed = fixture(corrupt)
    changed.day(25)
    changed.open()
    expect(changed.policy.inspect()).toMatchObject({ status: "error", data: { off: true } })
    expect(changed.present).not.toHaveBeenCalled()
    expect(changed.app.saveLocalStorage).not.toHaveBeenCalled()
    expect(changed.saved()).toStrictEqual(corrupt)
  })

  it.each([
    { lastDay: 25, pair: dormant(1, 69), target: dormant(1, 70), badDue: 69, probeDay: 69 },
    { lastDay: 70, pair: dormant(2, 159), target: dormant(2, 160), badDue: 159, probeDay: 159 },
    { lastDay: 160, pair: dormant(2, 249), target: dormant(2, 250), badDue: 249, probeDay: 249 },
    // Mixed stages: the pair last displayed on 69, so both *first* displays were on 24.
    { lastDay: 69, pair: dormant(2, 159), target: dormant(1, 75), badDue: 69, probeDay: 70 },
  ])(
    "rejects a third earlier display without overwriting the day-$lastDay snapshot",
    ({ lastDay, pair, target, badDue, probeDay }) => {
      const mixed = pair.reminders !== target.reminders
      const seed = {
        off: false,
        releaseIntroductions: true,
        muted: mixed ? [] : [preview, follow],
        lastDay,
        shownToday: mixed ? 2 : 1,
        features: { [preview]: pair, [locator]: target, [follow]: pair },
      }
      expectLocatorOnDueOnly(seed, probeDay, target.due_day)

      const corrupt = {
        ...seed,
        features: { ...seed.features, [locator]: { ...target, due_day: badDue } },
      }
      expectPausedUntilReset(corrupt, probeDay)
    },
  )

  it.each([1, 2])("accepts the earned day-25 count %i but rejects the surplus", (count) => {
    const source = fixture()
    for (let i = 0; i < 3; i++) {
      for (const id of [follow, locator, preview] as const) source.policy.confirmed(id)
    }
    source.day(24)
    source.open(follow)
    if (count === 1) {
      source.policy.mute(preview, true)
      source.reload().open(() => true, source.present) // Locator a day earlier.
      source.policy.mute(preview, false)
    }
    source.day(25)
    for (let i = 0; i < 3; i++) source.open()
    source.policy.mute(preview, true)
    source.policy.mute(follow, true)
    const due = count === 1 ? 69 : 70
    const seed = {
      off: false,
      releaseIntroductions: true,
      muted: [preview, follow],
      lastDay: 25,
      shownToday: count,
      features: { [preview]: dormant(1, 70), [locator]: dormant(1, due), [follow]: dormant(1, 69) },
    }
    expect(source.saved()).toStrictEqual(seed)
    expectLocatorOnDueOnly(seed, due - 1, due)

    // Both one-field edits yield H7's same impossible split: only Preview spent on day 25.
    const surplus =
      count === 1
        ? { ...seed, shownToday: 2 }
        : { ...seed, features: { ...seed.features, [locator]: dormant(1, 69) } }
    expectPausedUntilReset(surplus, 69)
  })

  it("allows two introductions before same-day mastery but not after an earlier success", () => {
    const { policy, open, day, reload } = fixture()
    day(25)
    open(preview)
    open(preview)
    for (let i = 0; i < 3; i++) policy.confirmed(preview)
    expect(reload().inspect()).toMatchObject({
      status: "local",
      data: { shownToday: 2, features: { [preview]: { state: "mastered", introductions: 2 } } },
    })
    day(26)
    policy.confirmed(locator)
    const next = reload().inspect().data
    expect(next.shownToday).toBe(0)
    expect(fixture({ ...next, shownToday: 1 }).policy.inspect().status).toBe("error")
  })

  it("can only erase a reminder from day 14 onwards, even with no introductions", () => {
    const { policy, day, reload, open } = fixture()
    day(0)
    for (let i = 0; i < 3; i++) policy.confirmed(follow)
    day(14)
    open(follow)
    policy.confirmed(follow)
    const valid = reload().inspect().data
    expect(valid).toMatchObject({ shownToday: 1, features: { [follow]: { due_day: 28 } } })
    const earlier = { ...valid.features[follow], last_success_day: 13, due_day: 27 }
    const corrupt = { ...valid, lastDay: 13, features: { [follow]: earlier } }
    expect(fixture(corrupt).policy.inspect().status).toBe("error")
  })

  it("can erase one reminder per lesson, not both a reminder and an introduction", () => {
    const { policy, open, day, reload } = fixture()
    open(follow)
    for (let i = 0; i < 3; i++) {
      policy.confirmed(follow)
      policy.confirmed(preview)
    }
    day(24)
    open(follow)
    policy.confirmed(follow)
    const one = reload().inspect().data
    expect(one).toMatchObject({ shownToday: 1, features: { [follow]: { introductions: 1 } } })
    expect(fixture({ ...one, shownToday: 2 }).policy.inspect().status).toBe("error")
    open(preview)
    policy.confirmed(preview)
    expect(reload().inspect()).toMatchObject({
      status: "local",
      data: {
        shownToday: 2,
        features: { [follow]: { reminders: 0 }, [preview]: { reminders: 0 } },
      },
    })
  })

  it("can split earlier displays across days 24 and 25 without refunding the day-70 cap", () => {
    const seed = {
      off: false,
      releaseIntroductions: true,
      muted: [],
      lastDay: 70,
      shownToday: 2,
      features: {
        [preview]: dormant(2, 160),
        [locator]: dormant(1, 69),
        [follow]: dormant(2, 160),
      },
    }
    const { policy, day, open, present, app, reload } = fixture(seed)
    day(70)
    for (let i = 0; i < 3; i++) open()
    expect(policy.inspect()).toStrictEqual({ status: "local", data: seed })
    expect(present).not.toHaveBeenCalled()
    expect(app.saveLocalStorage).not.toHaveBeenCalled()
    day(71)
    open()
    expect(present).toHaveBeenCalledOnce()
    expect(reload().inspect()).toMatchObject({
      status: "local",
      data: { shownToday: 1, features: { [locator]: { due_day: 161 } } },
    })
  })

  it("allows an arbitrarily delayed earlier reminder even when its first eligible day is full", () => {
    const seed = {
      off: true,
      releaseIntroductions: false,
      muted: [preview, follow],
      lastDay: Number.MAX_SAFE_INTEGER - 90,
      shownToday: 1,
      features: {
        [preview]: dormant(1, 69),
        [locator]: dormant(2, Number.MAX_SAFE_INTEGER),
        [follow]: dormant(1, 69),
      },
    }
    const { policy, day, open, present, app } = fixture(seed)
    day(seed.lastDay)
    open()
    policy.confirmed(locator)
    expect(policy.inspect()).toStrictEqual({ status: "local", data: seed })
    expect(present).not.toHaveBeenCalled()
    expect(app.saveLocalStorage).not.toHaveBeenCalled()
  })

  it.each([0, 1, 2])(
    "matches exhaustive small display histories at shownToday=%i",
    (shownToday) => {
      // All possible actual displays for these records, independently of the decoder.
      const choices = [
        { record: dormant(1, 69), paths: [[24]] },
        { record: dormant(1, 70), paths: [[25]] },
        { record: dormant(1, 114), paths: [[69]] },
        { record: dormant(1, 115), paths: [[70]] },
        { record: dormant(2, 159), paths: [[24, 69]] },
        {
          record: dormant(2, 160),
          paths: [
            [24, 70],
            [25, 70],
          ],
        },
        { record: dormant(2, 160, 11), paths: [[25, 70]] },
      ]
      // Every lesson is dormant, so none can hide a day-70 charge.
      const fits = (days: number[]) =>
        days.filter((day) => day === 70).length === shownToday &&
        days.every((d) => days.filter((day) => day === d).length <= 2)
      for (const a of choices) {
        for (const b of choices) {
          for (const c of choices) {
            const possible = a.paths.some((x) =>
              b.paths.some((y) => c.paths.some((z) => fits([...x, ...y, ...z]))),
            )
            const seed = {
              off: false,
              releaseIntroductions: true,
              muted: [follow],
              lastDay: 70,
              shownToday,
              features: { [preview]: a.record, [locator]: b.record, [follow]: c.record },
            }
            const store = new DiscoveryStore({
              loadLocalStorage: () => seed,
              saveLocalStorage: vi.fn(),
            })
            expect(store.read().status, JSON.stringify(seed)).toBe(possible ? "local" : "error")
          }
        }
      }
    },
  )

  it("pauses all lessons on a corrupt reread without replacing the last good counters", () => {
    const { policy, app, open, present, day, saved } = fixture()
    open(preview)
    for (let i = 0; i < 3; i++) policy.confirmed(follow)
    const before = policy.inspect().data
    app.saveLocalStorage.mockClear()
    present.mockClear()
    app.loadLocalStorage.mockReturnValueOnce({
      ...before,
      features: {
        ...before.features,
        [follow]: { ...before.features[follow], state: "dormant", reminders: 1, due_day: 11 },
      },
    })
    day(11)
    open(locator)
    // Even if the next read would succeed, normal actions must not resume discovery.
    policy.confirmed(preview)
    open(follow)
    expect(policy.inspect()).toStrictEqual({ status: "error", data: { ...before, off: true } })
    expect(present).not.toHaveBeenCalled()
    expect(app.saveLocalStorage).not.toHaveBeenCalled()
    expect(saved()).toStrictEqual(before)
  })

  it("accepts every scheduled ux.mastery.v1 snapshot unchanged without writing", () => {
    const counts = { mastered: 0, dormant: 0 }
    for (const { name, steps } of clock.cases) {
      let lastReminderDay: number | null = null
      for (const [index, step] of steps.entries()) {
        const { hint, ...record } = step.expect
        if (record.state !== "mastered" && record.state !== "dormant") continue
        const lastDay = step.input.now_day
        if (hint === "remind") lastReminderDay = lastDay
        // The reference feature is history.inspect; use an allowlisted local ID instead.
        const data = {
          off: false,
          releaseIntroductions: true,
          muted: [],
          lastDay,
          shownToday: Number(lastDay === lastReminderDay),
          features: { [follow]: record },
        }
        const { app, policy } = fixture(data)
        expect(policy.inspect(), `${name}, step ${index + 1}`).toStrictEqual({
          status: "local",
          data,
        })
        expect(app.saveLocalStorage).not.toHaveBeenCalled()
        counts[record.state]++
      }
    }
    expect(counts).toEqual({ mastered: 11, dormant: 11 })
  })

  it("round-trips the earliest reminders and a delayed repeat after the counter saturates", () => {
    const { policy, reload, day, open, present } = fixture()
    for (let n = 0; n < 3; n++) policy.confirmed(follow)
    for (const [display, reminders, due_day] of [
      [24, 1, 69],
      [69, 2, 159],
      [159, 2, 249],
      [300, 2, 390],
    ] as const) {
      day(display)
      // An unrelated success can move lastDay past the previous display, even past due.
      policy.confirmed(preview)
      open(follow)
      expect(reload().inspect()).toMatchObject({
        status: "local",
        data: {
          lastDay: display,
          shownToday: 1,
          features: { [follow]: { state: "dormant", last_success_day: 10, reminders, due_day } },
        },
      })
    }
    expect(present.mock.calls.map(([hint]) => hint.kind)).toEqual([
      "remind",
      "remind",
      "remind",
      "remind",
    ])
  })

  it("round-trips just the allowlist and erases with null, never script settings or session history", () => {
    const { policy, saved, reload, app, open } = fixture()
    open(preview)
    policy.confirmed(preview)
    policy.mute(locator, true)
    const expected = {
      off: false,
      releaseIntroductions: true,
      muted: [locator],
      lastDay: 10,
      shownToday: 1,
      features: {
        [preview]: {
          state: "practiced",
          introductions: 1,
          practices: 1,
          last_success_day: 10,
          reminders: 0,
          due_day: null,
        },
      },
    }
    expect(saved()).toStrictEqual(expected)
    expect(reload().inspect()).toEqual({ status: "local", data: expected })
    const dirty = fixture({
      ...expected,
      query: "private",
      features: {
        untrusted: "secret",
        [preview]: { ...expected.features[preview], title: "private" },
      },
    })
    dirty.policy.mute(locator, true)
    expect(dirty.saved()).toStrictEqual(expected)
    policy.reset()
    expect(app.saveLocalStorage).toHaveBeenLastCalledWith(
      "layer-manager:shortcut-discovery:v1",
      null,
    )
    expect(app.setScriptSettings).not.toHaveBeenCalled()
    expect(reload().inspect().data).toMatchObject({
      off: false,
      muted: [],
      lastDay: null,
      features: {},
    })
  })

  it("accepts an empty result from a real reader, not just null", () => {
    const { app, open, saved } = fixture()
    app.loadLocalStorage.mockReturnValueOnce(undefined)
    open()
    expect(saved()).toMatchObject({ off: false, shownToday: 1 })
  })

  describe.each(["loadLocalStorage", "saveLocalStorage"] as const)("%s", (method) => {
    function denied(): never {
      throw new Error("storage unavailable")
    }

    it("uses memory for initial absence but fails closed on a throwing getter", () => {
      const { app, reload, saved } = fixture()
      const original = app[method]
      Reflect.deleteProperty(app, method)
      const memory = reload()
      memory.confirmed(preview)
      expect(memory.inspect()).toMatchObject({
        status: "memory",
        data: { off: false, features: { [preview]: { practices: 1 } } },
      })
      Object.defineProperty(app, method, { configurable: true, get: denied })
      const blocked = reload()
      blocked.reset()
      expect(blocked.inspect()).toMatchObject({ status: "error", data: { off: true } })
      Object.defineProperty(app, method, { value: original })
      blocked.configure({ off: false })
      expect(blocked.inspect()).toMatchObject({ status: "error", data: { off: true } })
      expect(app.loadLocalStorage).not.toHaveBeenCalled()
      expect(app.saveLocalStorage).not.toHaveBeenCalled()
      expect(saved()).toBeNull()
      blocked.reset()
      expect(blocked.inspect()).toMatchObject({ status: "local", data: { off: false } })
    })

    it.each(["missing", "throwing getter"])(
      "freezes the last snapshot on loss (%s) until explicit reset",
      (loss) => {
        const { app, policy, open, present, saved } = fixture()
        open()
        policy.confirmed(preview)
        policy.mute(locator, true)
        policy.configure({ off: true, releaseIntroductions: false })
        const before = structuredClone(saved())
        const original = app[method]
        app.saveLocalStorage.mockClear()
        if (loss === "missing") Reflect.deleteProperty(app, method)
        else Object.defineProperty(app, method, { configurable: true, get: denied })
        expect(policy.inspect()).toStrictEqual({ status: "error", data: before })
        policy.reset()
        expect(policy.inspect()).toStrictEqual({ status: "error", data: before })
        Object.defineProperty(app, method, { value: original })
        app.loadLocalStorage.mockClear()
        policy.configure({ off: false })
        policy.mute(locator, false)
        policy.confirmed(preview)
        open()
        expect(policy.inspect()).toStrictEqual({ status: "error", data: before })
        expect(present).toHaveBeenCalledOnce()
        expect(app.loadLocalStorage).not.toHaveBeenCalled()
        expect(app.saveLocalStorage).not.toHaveBeenCalled()
        expect(saved()).toStrictEqual(before)
        policy.reset()
        expect(app.saveLocalStorage).toHaveBeenCalledExactlyOnceWith(
          "layer-manager:shortcut-discovery:v1",
          null,
        )
        expect(saved()).toBeNull()
        expect(policy.inspect()).toMatchObject({
          status: "local",
          data: { off: false, shownToday: 0 },
        })
      },
    )

    it("checks again at commit if a capability disappears after the read", () => {
      const { app, policy, saved } = fixture()
      policy.confirmed(preview)
      const before = policy.inspect().data
      policy.open(
        () => true,
        () => {
          Reflect.deleteProperty(app, method)
          return true
        },
      )
      expect(saved()).toStrictEqual(before)
      expect(policy.inspect()).toStrictEqual({ status: "error", data: { ...before, off: true } })
    })

    it("does not clear progress when the method throws during reset", () => {
      const { app, policy, open, saved } = fixture()
      open()
      const before = policy.inspect().data
      app[method].mockImplementationOnce(denied)
      policy.reset()
      expect(saved()).toStrictEqual(before)
      expect(policy.inspect()).toStrictEqual({ status: "error", data: { ...before, off: true } })
    })
  })

  it("does not erase through a stale writer when reset loses access during its preflight", () => {
    const { app, policy, open, saved } = fixture()
    open()
    policy.configure({ off: true })
    const before = policy.inspect().data
    const save = app.saveLocalStorage.mockClear()
    app.loadLocalStorage.mockImplementationOnce(() => {
      Reflect.deleteProperty(app, "saveLocalStorage")
      return before
    })
    policy.reset()
    expect(save).not.toHaveBeenCalled()
    expect(saved()).toStrictEqual(before)
    expect(policy.inspect()).toStrictEqual({ status: "error", data: before })
  })

  it("stays paused if the reader disappears before the reset can be verified", () => {
    const { app, policy, open, saved } = fixture()
    open()
    const before = policy.inspect().data
    const load = app.loadLocalStorage
    const save = app.saveLocalStorage.getMockImplementation()
    app.saveLocalStorage.mockImplementationOnce((key, value) => {
      save?.(key, value)
      Reflect.deleteProperty(app, "loadLocalStorage")
    })
    policy.reset()
    expect(saved()).toBeNull()
    app.loadLocalStorage = load
    expect(policy.inspect()).toStrictEqual({ status: "error", data: { ...before, off: true } })
    policy.reset()
    expect(policy.inspect()).toMatchObject({ status: "local", data: { off: false, shownToday: 0 } })
  })

  it("keeps the previous counters paused after a failed write or an ignored deletion", () => {
    const { app, policy, open, saved } = fixture()
    open()
    const before = policy.inspect().data
    app.saveLocalStorage.mockImplementationOnce(() => {
      throw new Error("full")
    })
    policy.confirmed(preview)
    const paused = { status: "error", data: { ...before, off: true } }
    expect(policy.inspect()).toStrictEqual(paused)
    app.saveLocalStorage.mockImplementationOnce(() => {})
    policy.reset()
    expect(policy.inspect()).toStrictEqual(paused)
    expect(saved()).toStrictEqual(before)
    policy.reset()
    expect(saved()).toBeNull()
    expect(policy.inspect().status).toBe("local")
  })

  it("fails closed on unreadable opt-outs, exposes failed writes and shares fallback in memory", () => {
    const { policy, open, app, present } = fixture({ off: "not a boolean" })
    open()
    policy.confirmed(preview)
    expect(present).not.toHaveBeenCalled()
    expect(policy.inspect()).toMatchObject({ status: "error", data: { off: true } })
    expect(app.saveLocalStorage).not.toHaveBeenCalled()
    policy.reset()
    expect(policy.inspect().status).toBe("local")
    app.saveLocalStorage.mockImplementation(() => {
      throw new Error("denied")
    })
    policy.configure({ off: true })
    open()
    expect(present).not.toHaveBeenCalled()
    expect(policy.inspect()).toMatchObject({ status: "error", data: { off: true } })
    policy.reset()
    expect(policy.inspect().status).toBe("error")
    const failed = fixture()
    failed.app.loadLocalStorage.mockImplementation(() => {
      throw new Error("blocked")
    })
    failed.open()
    expect(failed.present).not.toHaveBeenCalled()
    const olderApp = { loadLocalStorage: vi.fn() }
    discoveryFor(olderApp).confirmed(preview)
    discoveryFor(olderApp).confirmed(preview)
    expect(discoveryFor(olderApp).inspect()).toMatchObject({
      status: "memory",
      data: { features: { [preview]: { practices: 2 } } },
    })
    expect(olderApp.loadLocalStorage).not.toHaveBeenCalled()
  })
})
