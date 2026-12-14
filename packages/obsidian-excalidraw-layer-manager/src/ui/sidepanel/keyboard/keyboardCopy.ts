import type { ObsidianLike } from "../../../adapter/excalidraw-types.js"
import type { FeatureCopy, FeatureId, KeyboardFeature } from "./featureRegistry.js"

type KeyboardLocale = "en" | "de"

/** Only ship reviewed languages. Neither keyboard layout nor browser locale is the host language. */
export function keyboardLocale(obsidian?: Pick<ObsidianLike, "getLanguage">): KeyboardLocale {
  try {
    const tag = obsidian?.getLanguage?.()
    if (
      typeof tag === "string" &&
      new Intl.Locale(tag.trim().replaceAll("_", "-")).language === "de"
    ) {
      return "de"
    }
  } catch {
    // The host API may throw, and Intl.Locale rejects malformed language tags.
  }
  return "en"
}

// Compaction is presentation only. Translators supply wording, not IDs, keys or pair membership.
const compact = [
  ["focus.previous", "focus.next", "focus rows"],
  ["select.previous", "select.next", "extend row selection"],
  ["focus.pageUp", "focus.pageDown", "page"],
  ["select.pageUp", "select.pageDown", "extend page"],
  ["tree.collapseAll", "tree.expandAll", "collapse/expand all"],
  ["order.front", "order.back", "front/back"],
] as const satisfies readonly (readonly [FeatureId, FeatureId, string])[]

type PairId = (typeof compact)[number][0]
export type KeyboardPairs = Partial<Record<FeatureId, { next: FeatureId; help: string }>>

type DiagnosticKey =
  | KeyboardFeature["context"]
  | "title"
  | "key"
  | "physical"
  | "unavailable"
  | "none"
  | "external"

const english = {
  diagnostics: {
    title: "Look up a shortcut by focus (read-only)",
    key: "Key",
    physical: "Physical key",
    tree: "Layer tree",
    rename: "Rename field",
    filter: "Search field",
    help: "Help panel (open)",
    unavailable: "unavailable here",
    none: "No matching Layer Manager command.",
    external:
      "Obsidian, Excalidraw, other plugins and the OS: unknown. Check Obsidian → Settings → Hotkeys.",
  } satisfies Record<DiagnosticKey, string>,

  title: "Keyboard shortcuts",
  commands: { one: "command", other: "commands" },
  // English action text lives on the registry entries, not in a second inventory.
}

function phrase(help: string, ariaLabel = help): FeatureCopy {
  return { help, ariaLabel }
}

const german = {
  diagnostics: {
    title: "Kürzel je nach Fokus nachschlagen (nur lesen)",
    key: "Taste",
    physical: "Physische Taste",
    tree: "Ebenenbaum",
    rename: "Namensfeld",
    filter: "Suchfeld",
    help: "Geöffnete Hilfe",
    unavailable: "hier nicht verfügbar",
    none: "Kein passender Befehl im Layer Manager.",
    external:
      "Belegung in Obsidian, Excalidraw, anderen Plugins und im Betriebssystem unbekannt. Siehe Obsidian → Einstellungen → Tastenkürzel.",
  } satisfies Record<DiagnosticKey, string>,

  title: "Tastenkürzel",
  commands: { one: "Befehl", other: "Befehle" },
  pairs: {
    "focus.previous": "Fokus zeilenweise verschieben",
    "select.previous": "Auswahl zeilenweise erweitern",
    "focus.pageUp": "Seitenweise blättern",
    "select.pageUp": "Auswahl seitenweise erweitern",
    "tree.collapseAll": "Alle ein-/ausklappen",
    "order.front": "Ganz nach vorne oder hinten",
  } satisfies Record<PairId, string>,
  features: {
    "focus.previous": phrase("Vorherige Zeile fokussieren"),
    "focus.next": phrase("Nächste Zeile fokussieren"),
    "select.previous": phrase("Auswahl nach oben erweitern"),
    "select.next": phrase("Auswahl nach unten erweitern"),
    "focus.first": phrase("Erste Zeile fokussieren"),
    "focus.last": phrase("Letzte Zeile fokussieren"),
    "focus.pageUp": phrase("Fokus eine Seite nach oben verschieben"),
    "focus.pageDown": phrase("Fokus eine Seite nach unten verschieben"),
    "select.pageUp": phrase("Auswahl eine Seite nach oben erweitern"),
    "select.pageDown": phrase("Auswahl eine Seite nach unten erweitern"),
    "select.row": phrase(
      "Zeile auswählen oder abwählen",
      "Fokussierte Zeile auswählen oder abwählen",
    ),
    "select.toggle": phrase(
      "Zeilenauswahl umschalten",
      "Fokussierte Zeile zur Auswahl hinzufügen oder daraus entfernen",
    ),
    "select.range": phrase("Bereich auswählen"),
    "select.addRange": phrase("Bereich zur Auswahl hinzufügen"),
    "tree.collapse": phrase("Einklappen oder übergeordnete Zeile fokussieren"),
    "tree.expand": phrase("Ausklappen oder erste untergeordnete Zeile fokussieren"),
    "tree.collapseAll": phrase("Alle einklappen"),
    "tree.expandAll": phrase("Alle ausklappen"),
    "layer.visibility": phrase("Ein-/ausblenden", "Ebenen ein- oder ausblenden"),
    "layer.lock": phrase("Sperren/entsperren", "Ebenen sperren oder entsperren"),
    "canvas.fit": phrase("Auswahl in der Zeichnung anzeigen (Zoom anpassen)"),
    "canvas.follow": phrase("Ansicht folgt dem Fokus (ein/aus, Zoom bleibt gleich)"),
    "tree.reveal": phrase("Auswahl im Ebenenbaum anzeigen"),
    "preview.selection": phrase("Vorschau ein-/ausblenden"),
    "preview.locator": phrase("Übersichtskarte ein-/ausblenden"),
    "filter.focus": phrase("Zeilen durchsuchen"),
    "filter.clear": phrase("Suche leeren und zu den Zeilen zurückkehren"),
    "layer.rename": phrase("Umbenennen"),
    "rename.confirm": phrase("Umbenennen bestätigen"),
    "rename.cancel": phrase("Umbenennen abbrechen"),
    "layer.delete": phrase("Löschen"),
    "order.forward": phrase("Eine Ebene nach vorne"),
    "order.backward": phrase("Eine Ebene nach hinten"),
    "order.front": phrase("Ganz nach vorne"),
    "order.back": phrase("Ganz nach hinten"),
    "move.out": phrase("Aus Gruppe verschieben"),
    "move.in": phrase("In Gruppe verschieben"),
    "move.root": phrase("Auf oberste Ebene verschieben"),
    "move.destination": phrase("Gruppe als Ziel wählen"),
    "group.create": phrase("Gruppieren"),
    "group.toRoot": phrase("Auswahl auf oberste Ebene verschieben"),
    "help.close": phrase("Tastaturhilfe schließen"),
  } satisfies Record<FeatureId, FeatureCopy>,
}

interface Translation {
  readonly diagnostics?: Partial<Record<DiagnosticKey, string>>
  readonly title?: string
  readonly commands?: Partial<typeof english.commands>
  readonly pairs?: Partial<Record<PairId, string>>
  readonly features?: Partial<Record<FeatureId, Partial<FeatureCopy>>>
}

export function keyboardCopy(
  locale: KeyboardLocale,
  translation: Translation = locale === "de" ? german : {},
) {
  const pairs: KeyboardPairs = {}
  for (const [id, next, help] of compact) {
    pairs[id] = { next, help: translation.pairs?.[id]?.trim() || help }
  }

  function feature({ id, english }: KeyboardFeature): FeatureCopy {
    const local = translation.features?.[id]
    return {
      help: local?.help?.trim() || english.help,
      ariaLabel: local?.ariaLabel?.trim() || english.ariaLabel,
    }
  }

  return {
    locale,
    title: translation.title?.trim() || english.title,
    pairs,
    feature,
    diagnostic(key: DiagnosticKey): string {
      return translation.diagnostics?.[key]?.trim() || english.diagnostics[key]
    },
    commandCount(count: number): string {
      const form = new Intl.PluralRules(locale).select(count) === "one" ? "one" : "other"
      const noun = translation.commands?.[form]?.trim() || english.commands[form]
      return `${count.toLocaleString(locale)} ${noun}`
    },
    // Reference search can match the English documentation even in a translated panel.
    searchTerms(action: KeyboardFeature): string[] {
      const local = feature(action)
      const terms = new Set([
        local.help,
        local.ariaLabel,
        action.english.help,
        action.english.ariaLabel,
      ])
      for (const [id, next, help] of compact) {
        if (action.id === id || action.id === next) {
          terms.add(pairs[id]?.help ?? help)
          terms.add(help)
        }
      }
      return [...terms]
    },
  }
}
