import { describe, expect, it } from "vitest"
import {
  type FeatureId,
  isFeatureAvailable,
  keyboardFeatures,
  localShortcut,
  treeShortcuts,
} from "../src/ui/sidepanel/keyboard/featureRegistry.js"

// Deliberately independent of the registry builders. Inventory of handlers in caad019b,
// including tolerated Shift variants, Ctrl/Meta selection aliases and local input bindings.
const baseline = {
  "focus.previous": "ArrowUp",
  "focus.next": "ArrowDown",
  "select.previous": "shift:ArrowUp",
  "select.next": "shift:ArrowDown",
  "focus.first": "Home shift:Home",
  "focus.last": "End shift:End",
  "focus.pageUp": "PageUp",
  "focus.pageDown": "PageDown",
  "select.pageUp": "shift:PageUp",
  "select.pageDown": "shift:PageDown",
  "select.row": "Space n m",
  "select.toggle": "toggle:Space toggle:n toggle:m",
  "select.range": "shift:Space shift:n shift:m",
  "select.addRange": "toggleShift:Space toggleShift:n toggleShift:m",
  "tree.collapse": "ArrowLeft",
  "tree.expand": "ArrowRight",
  "tree.collapseAll": "shift:ArrowLeft",
  "tree.expandAll": "shift:ArrowRight",
  "layer.visibility": "v shift:v",
  "layer.lock": "l shift:l",
  "canvas.fit": "z",
  "canvas.follow": "shift:z",
  "tree.reveal": "s",
  "preview.selection": "p",
  "preview.locator": "shift:p",
  "filter.focus": "/",
  "filter.clear": "filter:Escape",
  "layer.rename": "Enter shift:Enter",
  "rename.confirm": "rename:Enter",
  "rename.cancel": "rename:Escape",
  "layer.delete": "Delete Backspace shift:Delete shift:Backspace",
  "order.forward": "f alt:ArrowUp",
  "order.backward": "b alt:ArrowDown",
  "order.front": "shift:f",
  "order.back": "shift:b",
  "move.out": "alt:[",
  "move.in": "alt:]",
  "move.root": "alt:0",
  "move.destination": "alt:1 alt:2 alt:3 alt:4 alt:5 alt:6 alt:7 alt:8 alt:9",
  "group.create": "g shift:g",
  "group.toRoot": "u shift:u",
  "help.close": "help:Escape",
} satisfies Record<FeatureId, string>

const event = (key: string, options: Partial<KeyboardEvent> = {}) => ({
  key,
  code: "",
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...options,
})

describe("Given the original sidepanel keyboard inventory", () => {
  it("When projected by stable ID Then there are no missing, duplicated or extra bindings", () => {
    const actual: Partial<Record<FeatureId, string>> = {}
    for (const feature of keyboardFeatures) {
      expect(actual[feature.id]).toBeUndefined()
      actual[feature.id] = feature.bindings
        .map(({ key, modifier }) => {
          if (feature.context !== "tree") {
            expect(modifier).toBe("any")
            expect(localShortcut(feature.context, key)).toBe(feature.id)
            return `${feature.context}:${key}`
          }
          return modifier === "plain" ? key : `${modifier}:${key}`
        })
        .join(" ")
    }
    expect(actual).toEqual(baseline)
  })

  it("When read as help Then all features have text, accessible names and resolvable links", () => {
    for (const feature of keyboardFeatures) {
      expect(feature.english.help.trim()).not.toBe("")
      expect(feature.english.ariaLabel.trim()).not.toBe("")
      expect(feature.related.length).toBeGreaterThan(0)
      for (const id of feature.related) {
        expect(id).not.toBe(feature.id)
        expect(baseline).toHaveProperty([id])
      }
    }
    expect(keyboardFeatures.find((f) => f.id === "preview.locator")?.demo).toBe("double-map")
  })

  it("When context or a handler is missing Then eligibility fails closed", () => {
    for (const feature of keyboardFeatures) {
      const context = feature.context
      const other = context === "tree" ? "filter" : "tree"
      expect(isFeatureAvailable(feature, { context: other })).toBe(false)
      expect(isFeatureAvailable(feature, { context })).toBe(!feature.requires)
      if (!feature.requires) continue
      const hook = { [feature.requires]: () => {} }
      const inActions = feature.id === "tree.expandAll" || feature.id === "tree.collapseAll"
      expect(isFeatureAvailable(feature, { context, host: hook })).toBe(!inActions)
      expect(isFeatureAvailable(feature, { context, actions: hook })).toBe(inActions)
    }
  })

  it("When resolving logical and physical aliases Then all reach the intended primary ID", () => {
    for (const { id, context, bindings } of keyboardFeatures) {
      if (context !== "tree") continue
      for (const { key, modifier, code } of bindings) {
        const toggle = modifier === "toggle" || modifier === "toggleShift"
        const shiftKey = modifier === "shift" || modifier === "toggleShift"
        const keys =
          key === "Space"
            ? [" ", "Spacebar", "Space"]
            : key.length === 1
              ? [key, key.toUpperCase()]
              : [key]
        for (const ctrlKey of toggle ? [true, false] : [false]) {
          const modifiers = {
            ctrlKey,
            metaKey: toggle && !ctrlKey,
            shiftKey,
            altKey: modifier === "alt",
          }
          const aliases = keys.map((k) => event(k, modifiers))
          if (code) aliases.push(event("Unidentified", { ...modifiers, code }))
          for (const alias of aliases) {
            expect(treeShortcuts(alias)[0]?.feature.id, JSON.stringify(alias)).toBe(id)
          }
        }
      }
    }
  })

  it("When the layout obscures the key Then keep the original physical aliases and move arguments", () => {
    for (const key of "0123456789[]") {
      const code = key === "[" ? "BracketLeft" : key === "]" ? "BracketRight" : `Digit${key}`
      const [move] = treeShortcuts(event("Unidentified", { code, altKey: true }))
      expect(move?.binding.key, code).toBe(key)
      expect(treeShortcuts(event("Unidentified", { code }))).toEqual([])
    }
    const [range] = treeShortcuts(
      event("Unidentified", { code: "Space", ctrlKey: true, metaKey: true, shiftKey: true }),
    )
    expect(range?.feature.id).toBe("select.addRange")
  })

  it("When modifiers or contexts do not match Then no extra tree or input bindings appear", () => {
    for (const key of ["Escape", "?", "Tab", "F1"]) expect(treeShortcuts(event(key))).toEqual([])
    for (const key of ["p", "g", "ArrowDown", "Delete", "Enter", "s"]) {
      expect(treeShortcuts(event(key, { ctrlKey: true }))).toEqual([])
    }
    expect(treeShortcuts(event("S", { shiftKey: true }))).toEqual([])
    expect(treeShortcuts(event("/", { shiftKey: true }))).toEqual([])
    expect(treeShortcuts(event("1", { altKey: true, shiftKey: true }))).toEqual([])
    expect(treeShortcuts(event("n", { altKey: true, ctrlKey: true }))).toEqual([])
    expect(localShortcut("filter", "Enter")).toBeUndefined()
    expect(localShortcut("help", "Delete")).toBeUndefined()
  })
})
