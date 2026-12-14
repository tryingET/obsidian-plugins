import { runInNewContext } from "node:vm"
import { build } from "esbuild"
import { describe, expect, it, vi } from "vitest"

import { type DiscoveryId, DiscoveryStore } from "../src/ui/sidepanel/keyboard/discoveryStore.js"
import {
  type DiscoveryHint,
  discoveryFor,
  ShortcutDiscovery,
} from "../src/ui/sidepanel/keyboard/shortcutDiscovery.js"

const preview = "preview.selection"
const follow = "canvas.follow"
const locator = "preview.locator"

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
