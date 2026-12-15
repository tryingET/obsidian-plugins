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
  studio: {
    title: "Shortcut Studio",
    or: "or",
    ArrowUp: "Up arrow",
    ArrowDown: "Down arrow",
    ArrowLeft: "Left arrow",
    ArrowRight: "Right arrow",
    "[": "Left bracket",
    "]": "Right bracket",
    "/": "Slash",

    search: "Find a command or key",
    clear: "Clear search",
    check: "Check a shortcut",
    compact: "All shortcuts as plain text",
    editKeys: "Edit tree shortcuts",
    editScope:
      "Only these two actions can be changed, and only in the layer tree. Choose a letter (A–Z) without modifiers. The letter follows your keyboard layout, not the physical key. If / needs Shift, choose a letter instead.",
    editReserved:
      "Default keys stay reserved. To restore one action, choose its default and apply.",
    editHandoff:
      "Only local conflicts are checked. To change Obsidian commands, go to Obsidian → Settings → Hotkeys.",
    defaultKey: "default",
    activeKey: "Active",
    applyKey: "Apply",
    conflictKey: "Not changed. Key reserved for",
    invalidKey: "Unsupported key. No changes made.",
    appliedKey: "Applied",
    resetKeys: "Reset both tree shortcuts",
    restoredKeys: "Tree shortcuts restored to defaults.",
    keysLocal: "Saved locally for this vault on this device.",
    keysMemory: "Temporary only. Changes won’t be saved.",
    keysError:
      "Could not read or save shortcuts. Defaults are active now. Reset both to clear saved changes; otherwise old settings may return on reload.",
    maps: "Two maps, one canvas",
    overview:
      "In the layer tree, switch either map on or off independently. Both show the same drawing.",
    preview:
      "Selection preview: a close-up of the selection, or the focused layer if nothing is selected. Requires preview support.",
    locator:
      "Board locator: see the whole drawing, with the selection, focus and current viewport marked when available.",
    fit: "Fit changes the zoom to show the selection.",
    follow: "Follow pans with the focused row without changing the zoom.",

    hints: "Shortcut hints and privacy",
    introduce: "Try in the layer tree",
    remind: "Reminder for the layer tree",
    release: "Added in build",
    pause: "Turn hints and learning off",
    releases: "Introduce newly added shortcuts",
    mute: "Mute",
    inspect: "Inspect local data",
    reset: "Erase progress and restore defaults (hints on)",
    privacy:
      "At most one hint per opening and two per UTC day. Only preferences, counts and UTC days for these shortcuts. No history, network or sync. Turning hints off pauses learning too.",
    local: "Stored locally for this vault on this device. Not encrypted or separated by account.",
    memory: "Memory only. Preferences and progress may disappear when you close Layer Manager.",
    error:
      "Local storage failed. Hints and learning are paused. The data shown may differ from storage. Only a reset will retry.",
    resetFailed: "Reset not confirmed. Old data may remain. Try again when storage is available.",

    practice: "Practice on a sample board",
    instructions:
      "Your drawing stays unchanged. Tab to or click the sample to use shortcuts, or tap the buttons. Rows: A, B, C.",
    canvasName: "Canvas",
    wholeBoard: "all rows",
    previewName: "Preview",
    locatorName: "Locator",
    legend: "Outline: focus. Shaded: selection. Dashed frame: canvas viewport.",
    focusName: "Focus",
    selectionName: "Selection",
    empty: "none",
    followName: "Follow",
    on: "on",
    off: "off",
    restart: "Restart",
    needsSelection: "Fit needs a selection.",
    focusStep: "Move focus to row B.",
    selectStep: "Select B.",
    previewStep: "Open a close-up of B.",
    locatorStep: "Show the whole board alongside the preview.",
    moveStep: "Move focus. The preview stays on B.",
    fitStep: "Fit the canvas to B. Watch the dashed frame shrink.",
    followStep: "Turn on follow. It pans only if the focused layer is out of view.",
    resumeStep: "Move focus to resume following after fit.",
    panStep: "Move focus again. Watch the frame pan at the same zoom.",
    finished: "Practice complete. Keep exploring or restart.",
  },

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
  studio: {
    title: "Kürzelstudio",
    or: "oder",
    ArrowUp: "Pfeil nach oben",
    ArrowDown: "Pfeil nach unten",
    ArrowLeft: "Pfeil nach links",
    ArrowRight: "Pfeil nach rechts",
    "[": "Eckige Klammer auf",
    "]": "Eckige Klammer zu",
    "/": "Schrägstrich",

    search: "Befehl oder Taste suchen",
    clear: "Suche löschen",
    check: "Kürzel prüfen",
    compact: "Alle Tastenkürzel als Text",
    editKeys: "Baumkürzel ändern",
    editScope:
      "Nur diese beiden Befehle lassen sich ändern. Die Kürzel gelten nur im Ebenenbaum. Wähle einen Buchstaben (A–Z) ohne Zusatztaste. Es zählt der Buchstabe deines Tastaturlayouts, nicht die Position der Taste. Brauchst du für / die Umschalttaste, wähle stattdessen einen Buchstaben.",
    editReserved:
      "Standardtasten bleiben reserviert. Für einen einzelnen Befehl wähle die Standardtaste und bestätige mit Übernehmen.",
    editHandoff:
      "Hier werden nur lokale Konflikte geprüft. Kürzel für Obsidian-Befehle änderst du unter Obsidian → Einstellungen → Tastenkürzel.",
    defaultKey: "Standard",
    activeKey: "Aktiv",
    applyKey: "Übernehmen",
    conflictKey: "Nicht geändert. Taste reserviert für",
    invalidKey: "Taste nicht unterstützt. Nichts geändert.",
    appliedKey: "Übernommen",
    resetKeys: "Beide Baumkürzel zurücksetzen",
    restoredKeys: "Beide Baumkürzel sind wieder auf Standard gesetzt.",
    keysLocal: "Lokal für diesen Vault auf diesem Gerät gespeichert.",
    keysMemory: "Nur vorübergehend. Änderungen werden nicht gespeichert.",
    keysError:
      "Kürzel konnten nicht gelesen oder gespeichert werden. Die Standardtasten sind jetzt aktiv. Setze beide Kürzel zurück, sonst können alte Einstellungen beim Neuladen wieder erscheinen.",
    maps: "Zwei Karten, eine Zeichnung",
    overview:
      "Im Ebenenbaum kannst du beide Karten unabhängig voneinander ein- und ausblenden. Sie zeigen dieselbe Zeichnung.",
    preview:
      "Die Vorschau zeigt die Auswahl im Detail, ohne Auswahl die fokussierte Ebene. Dafür muss die Vorschau unterstützt werden.",
    locator:
      "Die Übersichtskarte zeigt die ganze Zeichnung. Sie markiert Auswahl, Fokus und den sichtbaren Ausschnitt, soweit bekannt.",
    fit: "Der Zoom wird an die Auswahl angepasst.",
    follow: "Die Ansicht folgt der fokussierten Zeile, der Zoom bleibt gleich.",

    hints: "Kürzelhinweise und Datenschutz",
    introduce: "Im Ebenenbaum ausprobieren",
    remind: "Erinnerung für den Ebenenbaum",
    release: "Neu seit Build",
    pause: "Hinweise und Lernen ausschalten",
    releases: "Neue Tastenkürzel vorstellen",
    mute: "Stummschalten",
    inspect: "Lokale Daten ansehen",
    reset: "Fortschritt löschen und zurücksetzen (Hinweise an)",
    privacy:
      "Höchstens ein Hinweis pro Öffnen und zwei pro UTC-Tag. Nur Einstellungen, Zähler und UTC-Tage für diese Kürzel. Kein Verlauf, kein Netzwerk, keine Synchronisierung. Ohne Hinweise pausiert auch das Lernen.",
    local: "Lokal für diesen Vault auf diesem Gerät. Nicht verschlüsselt oder nach Konto getrennt.",
    memory:
      "Nur im Arbeitsspeicher. Einstellungen und Fortschritt können beim Schließen des Layer Managers verloren gehen.",
    error:
      "Lokaler Speicherfehler. Hinweise und Lernen pausieren. Die Anzeige kann von den gespeicherten Daten abweichen. Nur beim Zurücksetzen wird es erneut versucht.",
    resetFailed:
      "Zurücksetzen nicht bestätigt. Alte Daten können erhalten bleiben. Versuche es erneut, sobald der Speicher verfügbar ist.",

    practice: "Auf einer Beispielzeichnung üben",
    instructions:
      "Deine Zeichnung bleibt unverändert. Wähle das Übungsfeld per Tab oder Klick für Tastenkürzel oder tippe auf die Tasten. Zeilen: A, B, C.",
    canvasName: "Ansicht",
    wholeBoard: "alle Zeilen",
    previewName: "Vorschau",
    locatorName: "Übersicht",
    legend: "Umrandet: Fokus. Gefüllt: Auswahl. Gestrichelter Rahmen: sichtbarer Ausschnitt.",
    focusName: "Fokus",
    selectionName: "Auswahl",
    empty: "keine",
    followName: "Folgen",
    on: "an",
    off: "aus",
    restart: "Neu starten",
    needsSelection: "Zum Einpassen brauchst du eine Auswahl.",
    focusStep: "Verschiebe den Fokus auf Zeile B.",
    selectStep: "Wähle B aus.",
    previewStep: "Zeige B in der Vorschau.",
    locatorStep: "Blende neben der Vorschau die ganze Zeichnung ein.",
    moveStep: "Verschiebe den Fokus. Die Vorschau zeigt weiterhin B.",
    fitStep: "Passe den Zoom an B an. Der gestrichelte Rahmen wird kleiner.",
    followStep:
      "Schalte das Folgen ein. Die Ansicht bewegt sich nur, wenn die fokussierte Ebene außerhalb liegt.",
    resumeStep: "Verschiebe den Fokus, damit die Ansicht nach dem Einpassen wieder folgt.",
    panStep: "Verschiebe den Fokus erneut. Der Rahmen wandert mit, der Zoom bleibt gleich.",
    finished: "Übung abgeschlossen. Probiere weiter oder starte neu.",
  } satisfies typeof english.studio,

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
  readonly studio?: Partial<typeof english.studio>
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
    studio(key: keyof typeof english.studio): string {
      return translation.studio?.[key]?.trim() || english.studio[key]
    },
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
