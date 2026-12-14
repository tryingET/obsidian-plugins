import { describe, expect, it } from "vitest"
import { keyboardFeatures, treeShortcuts } from "../src/ui/sidepanel/keyboard/featureRegistry.js"
import { keyboardCopy, keyboardLocale } from "../src/ui/sidepanel/keyboard/keyboardCopy.js"

describe("Compass language at the Obsidian boundary", () => {
  it.each(["de", "de-AT", "DE-ch", " de_DE ", "de-Latn-DE"])(
    "uses German for the host language %s",
    (language) => {
      expect(keyboardLocale({ getLanguage: () => language })).toBe("de")
    },
  )

  it.each(["en-US", "hu-HU", "fr", "", "de-", "debug", "fr-DE"])(
    "falls back to English for %j rather than loading an unreviewed translation",
    (language) => {
      expect(keyboardLocale({ getLanguage: () => language })).toBe("en")
    },
  )

  it("works on hosts without the optional API", () => {
    expect(keyboardLocale()).toBe("en")
    expect(keyboardLocale({})).toBe("en")
  })
})

describe("Compass keyboard copy", () => {
  const en = keyboardCopy("en")
  const de = keyboardCopy("de")

  it("localizes every action and accessible name but retains English search terms", () => {
    for (const feature of keyboardFeatures) {
      const english = en.feature(feature)
      const german = de.feature(feature)
      expect(english).toEqual(feature.english)
      expect(german.help.trim(), feature.id).not.toBe("")
      expect(german.ariaLabel.trim(), feature.id).not.toBe("")
      expect(german.help, feature.id).not.toBe(english.help)
      expect(german.ariaLabel, feature.id).not.toBe(english.ariaLabel)
      const terms = de.searchTerms(feature)
      expect(terms).toEqual(
        expect.arrayContaining([english.help, english.ariaLabel, german.help, german.ariaLabel]),
      )
      expect(new Set(terms).size).toBe(terms.length)
    }
  })

  it("keeps compact labels searchable in both languages for both sides of each pair", () => {
    for (const feature of keyboardFeatures) {
      const pair = en.pairs[feature.id]
      if (!pair) continue
      const localized = de.pairs[feature.id]
      expect(localized?.next).toBe(pair.next)
      expect(localized?.help).not.toBe(pair.help)
      const next = keyboardFeatures.find(({ id }) => id === pair.next)
      if (!next) throw new Error(`Missing counterpart ${pair.next}`)
      for (const member of [feature, next]) {
        expect(de.searchTerms(member)).toEqual(expect.arrayContaining([pair.help, localized?.help]))
      }
    }
  })

  it("falls back field by field for partial copy, including blank labels and missing plurals", () => {
    const partial = keyboardCopy("de", {
      features: { "select.row": { help: "Zeile wählen", ariaLabel: "  " } },
      commands: { one: "Befehl" },
      diagnostics: { key: "Taste", none: "   " },
    })
    const row = keyboardFeatures.find(({ id }) => id === "select.row")
    const other = keyboardFeatures.find(({ id }) => id === "layer.delete")
    if (!row || !other) throw new Error("Expected selection and deletion actions")
    expect(partial.feature(row)).toEqual({ help: "Zeile wählen", ariaLabel: row.english.ariaLabel })
    expect(partial.feature(other)).toEqual(other.english)
    expect(partial.title).toBe("Keyboard shortcuts")
    expect(partial.pairs["focus.previous"]).toEqual({ next: "focus.next", help: "focus rows" })
    expect(partial.commandCount(1)).toBe("1 Befehl")
    expect(partial.commandCount(2)).toBe("2 commands")
    expect(partial.diagnostic("key")).toBe("Taste")
    expect(partial.diagnostic("none")).toBe(en.diagnostic("none"))
    expect(partial.diagnostic("external")).toContain("unknown")
  })

  it.each([
    [0, "0 commands", "0 Befehle"],
    [1, "1 command", "1 Befehl"],
    [2, "2 commands", "2 Befehle"],
    [1000, "1,000 commands", "1.000 Befehle"],
  ] as const)(
    "formats %i commands with locale-specific number and plural",
    (count, english, german) => {
      expect(en.commandCount(count)).toBe(english)
      expect(de.commandCount(count)).toBe(german)
    },
  )

  it("does not reinterpret logical letters or physical Alt moves on a German layout", () => {
    const key = { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false }
    const fit = treeShortcuts({ ...key, key: "z", code: "KeyY" })[0]
    const move = treeShortcuts({ ...key, altKey: true, key: "ü", code: "BracketLeft" })[0]
    if (!fit || !move) throw new Error("Expected both layout variants to resolve")
    expect(fit.feature.id).toBe("canvas.fit")
    expect(de.feature(fit.feature).help).toContain("Zoom")
    expect(move.feature.id).toBe("move.out")
    expect(de.feature(move.feature).help).toBe("Aus Gruppe verschieben")
  })
})
