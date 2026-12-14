import { describe, expect, it, vi } from "vitest"
import {
  editableFeatures,
  keyboardFeatures,
  treeShortcuts,
} from "../src/ui/sidepanel/keyboard/featureRegistry.js"
import {
  lookupShortcut,
  type ShortcutQuery,
} from "../src/ui/sidepanel/keyboard/keyboardDiagnostics.js"
import { bindingsFor, LocalBindings } from "../src/ui/sidepanel/keyboard/localBindings.js"

const storageKey = "layer-manager:tree-bindings:v1"
function storage(initial?: unknown) {
  let data = initial
  return {
    loadLocalStorage: vi.fn(() => data),
    saveLocalStorage: vi.fn((_key: string, value: unknown) => {
      data = value
    }),
  }
}

const chord = (key: string, options: Partial<ShortcutQuery> = {}): ShortcutQuery => ({
  key,
  code: "",
  altKey: false,
  ctrlKey: false,
  shiftKey: false,
  metaKey: false,
  ...options,
})

describe("optional local tree bindings", () => {
  it("reserves all defaults and aliases even when unavailable or moved; duplicates never steal", () => {
    expect(editableFeatures.map((feature) => feature.id).sort()).toEqual([
      "filter.focus",
      "tree.reveal",
    ])
    const app = storage()
    const bindings = bindingsFor(app)
    expect(bindings.set("tree.reveal", "r")).toBe("applied")
    for (const owner of keyboardFeatures) {
      for (const { key, modifier } of owner.bindings) {
        if (modifier !== "plain" || !/^[a-z]$/.test(key)) continue
        expect(bindings.set("filter.focus", key)).toEqual({ conflict: owner })
      }
    }
    expect(bindings.set("filter.focus", "r")).toMatchObject({ conflict: { id: "tree.reveal" } })
    for (const key of ["Ctrl+F", "?", "ArrowDown", "Delete", "Enter", "Escape", "ß", " ", ""]) {
      expect(bindings.set("filter.focus", key)).toBe("invalid")
    }
    expect(app.saveLocalStorage).toHaveBeenCalledExactlyOnceWith(storageKey, { "tree.reveal": "r" })
    expect(bindings.overrides.size).toBe(1)
  })

  it("uses logical letters only, suppresses the replaced key, preserves physical aliases and reports the active binding", () => {
    const bindings = new LocalBindings()
    expect(bindings.status).toBe("memory")
    bindings.set("filter.focus", "y")
    const inspect = (event: ShortcutQuery) => lookupShortcut(event, {}, bindings.overrides)
    const result = inspect(chord("Y", { code: "KeyZ" }))
    expect(result.external).toBe("unknown")
    expect(result.local).toMatchObject([
      {
        available: false,
        feature: { id: "filter.focus", bindings: [{ key: "y", modifier: "plain" }] },
      },
    ])
    for (const event of [
      chord("/"),
      chord("Dead", { code: "KeyY" }),
      chord("Unidentified", { code: "KeyY" }),
      chord("y", { altKey: true }),
      chord("y", { ctrlKey: true }),
      chord("y", { shiftKey: true }),
      chord("y", { metaKey: true }),
      chord("y", { getModifierState: (name) => name === "AltGraph" }),
    ])
      expect(inspect(event).local).toEqual([])
    expect(inspect(chord("z", { code: "KeyY" })).local[0]?.feature.id).toBe("canvas.fit")
    expect(inspect(chord("y", { code: "Space" })).local[0]?.feature.id).toBe("select.row")
    for (const key of ["y", "/"]) {
      const moves = treeShortcuts(chord(key, { altKey: true, code: "Digit4" }), bindings.overrides)
      expect(moves.map(({ feature }) => feature.id)).toEqual(["move.destination"])
    }
    bindings.set("filter.focus", "k")
    expect(inspect(chord("K")).local).toEqual([])
    bindings.reset()
    expect(inspect(chord("/")).local[0]?.feature.id).toBe("filter.focus")
    expect(inspect(chord("k")).local).toEqual([])
  })

  it("shares only within one App, persists only deltas, reloads and restores independently or together", () => {
    const app = storage()
    const bindings = bindingsFor(app)
    const changed = vi.fn()
    const off = bindings.subscribe(changed)
    bindings.set("tree.reveal", "a")
    bindings.set("filter.focus", "q")
    expect(bindingsFor(app)).toBe(bindings)
    expect(bindingsFor(storage()).overrides.size).toBe(0)
    expect(app.loadLocalStorage).toHaveBeenCalledExactlyOnceWith(storageKey)
    expect(app.saveLocalStorage).toHaveBeenLastCalledWith(storageKey, {
      "tree.reveal": "a",
      "filter.focus": "q",
    })
    const reloaded = new LocalBindings(app)
    expect(reloaded.overrides).toEqual(bindings.overrides)
    off()
    bindings.set("filter.focus", "/")
    expect(app.saveLocalStorage).toHaveBeenLastCalledWith(storageKey, { "tree.reveal": "a" })
    bindings.reset()
    expect(app.saveLocalStorage).toHaveBeenLastCalledWith(storageKey, null)
    expect(changed).toHaveBeenCalledTimes(2)
    expect(new LocalBindings(app).overrides.size).toBe(0)
  })

  it("rejects malformed, unsupported and conflicting records atomically until explicit reset", () => {
    for (const value of [
      false,
      "a",
      [],
      { "layer.delete": "a" },
      { "filter.focus": 1 },
      { "filter.focus": "y", "tree.reveal": "y" },
      { "tree.reveal": "m" },
      { "filter.focus": "Ctrl+Z" },
      { "filter.focus": "a", unrelated: "q" },
      JSON.parse('{"__proto__":"q"}'),
    ]) {
      const app = storage(value)
      const bindings = new LocalBindings(app)
      expect(bindings.status).toBe("error")
      expect(bindings.overrides.size).toBe(0)
      expect(bindings.set("filter.focus", "x")).toBe("error")
      expect(app.saveLocalStorage).not.toHaveBeenCalled()
      expect(bindings.reset()).toBe("applied")
      expect(app.saveLocalStorage).toHaveBeenCalledExactlyOnceWith(storageKey, null)
      expect(bindings.status).toBe("local")
    }
  })

  it("does not report a successful reset if the host loses its write API", () => {
    const app = storage({ "tree.reveal": "q" })
    const bindings = new LocalBindings(app)
    Reflect.deleteProperty(app, "saveLocalStorage")
    expect(bindings.reset()).toBe("error")
    expect(bindings.status).toBe("error")
    expect(bindings.overrides.size).toBe(0)
  })

  it("survives read/write and reset failures with usable defaults and an honest error", () => {
    const app = storage({ "tree.reveal": "q" })
    const fail = (): never => {
      throw new Error("denied")
    }
    app.loadLocalStorage.mockImplementationOnce(fail)
    expect(new LocalBindings(app).status).toBe("error")
    const bindings = new LocalBindings(app)
    app.saveLocalStorage.mockImplementationOnce(fail).mockImplementationOnce(fail)
    expect(bindings.set("filter.focus", "x")).toBe("error")
    expect(bindings.status).toBe("error")
    expect(bindings.overrides.size).toBe(0)
    expect(bindings.reset()).toBe("error")
    expect(bindings.reset()).toBe("applied")
    expect(new LocalBindings(app).overrides.size).toBe(0)
  })
})
