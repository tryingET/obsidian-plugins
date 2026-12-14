import { describe, expect, it, vi } from "vitest"
import { keyboardFeatures } from "../src/ui/sidepanel/keyboard/featureRegistry.js"
import {
  lookupShortcut,
  type ShortcutQuery,
} from "../src/ui/sidepanel/keyboard/keyboardDiagnostics.js"
import {
  bindingLabels,
  keyboardPlatform,
  keyLabel,
} from "../src/ui/sidepanel/keyboard/keyboardLabels.js"

function chord(key: string, modifiers: Partial<ShortcutQuery> = {}): ShortcutQuery {
  return {
    key,
    code: "",
    shiftKey: false,
    altKey: false,
    metaKey: false,
    ctrlKey: false,
    ...modifiers,
  }
}

const matches = (query: ShortcutQuery, tree: Parameters<typeof lookupShortcut>[1] = {}) =>
  lookupShortcut(query, tree).local.map(({ feature, available }) => [
    feature.context,
    feature.id,
    available,
  ])

describe("read-only shortcut diagnostics", () => {
  it("round-trips every registered chord to its local owner without invoking any handler", () => {
    const handler = vi.fn()
    for (const { id, context, bindings, requires } of keyboardFeatures) {
      const hooks = requires ? { [requires]: handler } : {}
      for (const { key, modifier } of bindings) {
        const query = chord(key, {
          altKey: modifier === "alt",
          ctrlKey: modifier === "toggle" || modifier === "toggleShift",
          shiftKey: modifier === "shift" || modifier === "toggleShift",
        })
        expect(
          matches(query, { host: hooks, actions: hooks }),
          `${modifier}:${key}`,
        ).toContainEqual([context, id, true])
      }
    }
    expect(handler).not.toHaveBeenCalled()
  })

  it("keeps intentional overlaps separate by focus context, including modifier-insensitive inputs", () => {
    expect(matches(chord("Enter"))).toEqual([
      ["tree", "layer.rename", true],
      ["rename", "rename.confirm", true],
    ])
    expect(matches(chord("Enter", { ctrlKey: true }))).toEqual([["rename", "rename.confirm", true]])
    expect(matches(chord("Escape", { altKey: true }), null)).toEqual([
      ["rename", "rename.cancel", true],
      ["filter", "filter.clear", true],
      ["help", "help.close", true],
    ])
  })

  it("distinguishes no local match, missing tree context and unavailable host actions", () => {
    expect(lookupShortcut(chord("z", { ctrlKey: true }), {})).toEqual({
      local: [],
      external: "unknown",
    })
    expect(matches(chord("Delete"), null)).toEqual([["tree", "layer.delete", false]])
    expect(matches(chord("z"))).toEqual([["tree", "canvas.fit", false]])
    const focusSelectionInDrawing = vi.fn()
    const tree = { host: { focusSelectionInDrawing } }
    expect(matches(chord("Z", { code: "KeyY" }), tree)).toEqual([["tree", "canvas.fit", true]])
    expect(lookupShortcut(chord("z"), tree).external).toBe("unknown")
    expect(focusSelectionInDrawing).not.toHaveBeenCalled()
  })

  it("returns only the first eligible tree command without calling it", () => {
    const right = chord("ArrowRight", { shiftKey: true })
    const expandAll = vi.fn()
    expect(matches(right, { actions: { expandAll } })).toEqual([["tree", "tree.expandAll", true]])
    expect(matches(right)).toEqual([["tree", "tree.expand", true]])
    expect(expandAll).not.toHaveBeenCalled()
    const alt = chord("[", { altKey: true, code: "Digit4" })
    const host = { runNumberedQuickMoveDestination: vi.fn(), runAltStructuralMove: vi.fn() }
    expect(matches(alt, { host })).toEqual([["tree", "move.destination", true]])
    expect(matches(alt, { host: { runAltStructuralMove: host.runAltStructuralMove } })).toEqual([
      ["tree", "move.out", true],
    ])
    expect(host.runNumberedQuickMoveDestination).not.toHaveBeenCalled()
    expect(host.runAltStructuralMove).not.toHaveBeenCalled()
  })

  it("resolves physical, legacy and logical aliases but not unbound modifier combinations", () => {
    for (const modifiers of [
      { ctrlKey: true },
      { metaKey: true },
      { ctrlKey: true, metaKey: true },
    ]) {
      for (const key of ["Spacebar", " ", "n", "M"]) {
        expect(matches(chord(key, modifiers))).toEqual([["tree", "select.toggle", true]])
      }
    }
    expect(matches(chord("Unidentified", { code: "Space", shiftKey: true }))).toEqual([
      ["tree", "select.range", true],
    ])
    expect(
      matches(chord("ü", { code: "BracketLeft", altKey: true }), {
        host: { runAltStructuralMove: vi.fn() },
      }),
    ).toEqual([["tree", "move.out", true]])
    expect(matches(chord("m", { ctrlKey: true, altKey: true }))).toEqual([])
  })
})

describe("platform labels do not change bindings", () => {
  it.each([
    [{ isMacOS: true }, "Cmd+Shift+M", "Ctrl+Shift+M", "Option+1"],
    [{ isIosApp: true }, "Cmd+Shift+M", "Ctrl+Shift+M", "Option+1"],
    [{ isWin: true }, "Ctrl+Shift+M", "Win+Shift+M", "Alt+1"],
    [{ isLinux: true }, "Ctrl+Shift+M", "Super+Shift+M", "Alt+1"],
    [{}, "Ctrl+Shift+M", "Meta+Shift+M", "Alt+1"],
  ] as const)("keeps both toggle aliases for %j", (Platform, first, second, alt) => {
    const platform = keyboardPlatform({ Platform })
    expect(bindingLabels({ key: "m", modifier: "toggleShift" }, platform)).toEqual([first, second])
    expect(bindingLabels({ key: "1", modifier: "alt" }, platform)).toEqual([alt])
  })

  it("keeps both delete directions distinct and falls back without a platform API", () => {
    expect(keyLabel("Delete", "apple")).toBe("Forward Delete (⌦)")
    expect(keyLabel("Backspace", "apple")).toBe("Delete (⌫)")
    expect(keyboardPlatform()).toBe("generic")
    expect(
      keyboardPlatform({
        get Platform(): never {
          throw new Error("Unavailable")
        },
      }),
    ).toBe("generic")
  })
})
