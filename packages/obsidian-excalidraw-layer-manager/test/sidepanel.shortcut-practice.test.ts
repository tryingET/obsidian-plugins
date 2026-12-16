import { runInNewContext } from "node:vm"
import { build } from "esbuild"
import { describe, expect, it } from "vitest"
import { keyboardFeatures } from "../src/ui/sidepanel/keyboard/featureRegistry.js"
import { keyboardCopy } from "../src/ui/sidepanel/keyboard/keyboardCopy.js"
import {
  initialPractice,
  layers,
  type PracticeState,
  practice,
  practiceActions,
  practiceCue,
  practiceViews,
} from "../src/ui/sidepanel/keyboard/shortcutPractice.js"
import { SidepanelKeyboardHelp } from "../src/ui/sidepanel/render/keyboardHelp.js"
import {
  FakeDocument,
  type FakeDomElement,
  FakeDomEvent,
  flattenElements,
} from "./sidepanelTestHarness.js"

describe("Sample board | one scene and one camera", () => {
  it("covers the registry lessons plus the selection needed to fit", () => {
    const lessons = keyboardFeatures.filter((feature) => feature.demo).map((feature) => feature.id)
    expect(new Set(practiceActions)).toEqual(new Set([...lessons, "select.row"]))
  })

  it("keeps a close-up of selection (otherwise focus) independent of the full-board locator", () => {
    const board = practiceViews(initialPractice).canvas
    expect(board).toEqual({ left: 0, top: 0, width: 100, height: 50 })
    const preview = practice(initialPractice, "preview.selection")
    const a = practiceViews(preview).preview
    expect(a?.width).toBeLessThan(board.width)
    expect(practiceViews(preview).locator).toBeNull()
    const both = practice(practice(preview, "focus.next"), "preview.locator")
    const b = practiceViews(both).preview
    expect(b?.left).toBeGreaterThan(a?.left ?? 0)
    const moved = practice(practice(both, "select.row"), "focus.next")
    expect(moved).toMatchObject({ focus: layers[2], selection: layers[1] })
    expect(practiceViews(moved)).toEqual({
      canvas: board,
      preview: b,
      locator: { board, viewport: board },
    })
    const replaced = practice(moved, "select.row")
    expect(practiceViews(replaced).preview?.left).toBeGreaterThan(b?.left ?? 0)
    const cleared = practice(replaced, "select.row")
    expect(cleared.selection).toBeNull()
    expect(practiceViews(practice(cleared, "focus.previous")).preview).toEqual(b)
    expect(practiceViews(practice(moved, "preview.selection"))).toEqual({
      canvas: board,
      preview: null,
      locator: { board, viewport: board },
    })
    expect(practiceViews(practice(moved, "preview.locator"))).toEqual({
      canvas: board,
      preview: b,
      locator: null,
    })
  })

  it("does not fit without selection or pan an already visible target; follows offscreen focus without zooming", () => {
    expect(practice(initialPractice, "canvas.fit")).toBe(initialPractice)
    expect(practice(initialPractice, "focus.previous")).toBe(initialPractice)
    const follow = practice(initialPractice, "canvas.follow")
    expect(follow.camera).toEqual(initialPractice.camera)
    const selected = practice(practice(follow, "focus.next"), "select.row")
    const c = practice(selected, "focus.next")
    expect(practice(c, "focus.next")).toBe(c)
    expect(c.camera).toEqual(initialPractice.camera)
    const fit = practice(c, "canvas.fit")
    expect(fit).toMatchObject({ follow: true, camera: { center: layers[1], zoom: 3 } })
    const b = practice(fit, "focus.previous")
    const a = practice(b, "focus.previous")
    expect(a.camera).toEqual({ center: layers[0], zoom: fit.camera.zoom })
    const stopped = practice(a, "canvas.follow")
    expect(practice(stopped, "focus.next").camera).toEqual(a.camera)
  })

  it("can finish after any detour and only announces a final pan when the camera actually moves", () => {
    // Explore the finite state graph, including toggling follow before fitting.
    const pending = [initialPractice]
    const seen = new Set<string>()
    for (const start of pending) {
      const key = JSON.stringify(start)
      if (seen.has(key) || start.finished) continue
      seen.add(key)
      for (const action of practiceActions) pending.push(practice(start, action))
      let state: PracticeState = start
      for (let step = 0; step < 10 && !state.finished; step++) {
        const cue = practiceCue(state)
        if (!cue) throw new Error("Unfinished lesson without a cue")
        const next = practice(state, cue.action)
        const view = practiceViews(next)
        if (view.locator) expect(view.locator.viewport).toBe(view.canvas)
        if (cue.message === "panStep") {
          expect(next.camera.center).not.toBe(state.camera.center)
          expect(next.camera.zoom).toBe(state.camera.zoom)
          expect(next.finished).toBe(true)
        }
        state = next
      }
      expect(state.finished, key).toBe(true)
      expect(practiceCue(state)).toBeNull()
    }
  })
})

function find(root: FakeDomElement, predicate: (element: FakeDomElement) => boolean) {
  const match = flattenElements(root).find(predicate)
  if (!match) throw new Error("Missing sample control")
  return match
}

function sample(panel: FakeDomElement) {
  const pad = Object.assign(
    find(panel, (el) => el.getAttribute("class") === "lmx-sample"),
    { nodeType: 1 },
  )
  const details = pad.parentElement
  if (!details) throw new Error("Missing practice disclosure")
  const hint = find(pad, (el) => el.tagName === "STRONG")
  const output = hint.parentElement?.children[1]
  const button = (label: string) =>
    find(details, (el) => el.tagName === "BUTTON" && el.textContent === label)
  const press = (key: string, init: ConstructorParameters<typeof FakeDomEvent>[1] = {}) => {
    const event = new FakeDomEvent("keydown", { key, ...init })
    pad.dispatchEvent(event)
    return event
  }
  return { pad, details, hint, output, button, press }
}

describe("Shortcut Studio | local practice", () => {
  it("runs the lesson without host globals, runtime imports, storage, mastery or a canvas engine", async () => {
    const base = "src/ui/sidepanel/"
    const entry = `${base}render/shortcutPractice.ts`
    const bundle = await build({
      entryPoints: [entry],
      platform: "neutral",
      target: "es2022",
      format: "iife",
      globalName: "sample",
      bundle: true,
      metafile: true,
      write: false,
    })
    expect(Object.keys(bundle.metafile.inputs).sort()).toEqual([
      `${base}keyboard/featureRegistry.ts`,
      `${base}keyboard/keyboardLabels.ts`,
      `${base}keyboard/shortcutPractice.ts`,
      `${base}keyboard/shortcutReference.ts`,
      entry,
    ])
    expect(Object.values(bundle.metafile.outputs).flatMap((output) => output.imports)).toEqual([])
    const isolated = runInNewContext(
      `${bundle.outputFiles[0]?.text}\nsample`,
      {},
    ) as typeof import("../src/ui/sidepanel/render/shortcutPractice.js")
    const panel = new FakeDocument().createElement("section")
    const dispose = isolated.renderShortcutPractice(
      panel as unknown as HTMLElement,
      "generic",
      keyboardCopy("en"),
    )
    const { pad, details, button, hint, output, press } = sample(panel)
    expect(new Set(flattenElements(details).map((el) => el.tagName))).toEqual(
      new Set(["DETAILS", "SUMMARY", "P", "DIV", "STRONG", "SPAN", "OUTPUT", "BUTTON"]),
    )
    expect(pad.tabIndex).toBe(0)
    expect(pad.getAttribute("aria-describedby")).toBe(hint.parentElement?.id)
    expect(hint.parentElement?.tagName).toBe("OUTPUT")
    pad.focus()
    const [canvas, preview, locator] = flattenElements(pad).filter(
      (el) => el.getAttribute("class") === "lmx-sample-map",
    )
    if (!canvas || !preview || !locator) throw new Error("Missing sample views")
    const frame = find(locator, (el) => el.tagName === "DIV" && el !== locator)
    const step = (cap: string, key: string, shiftKey = false) => {
      expect(button(cap).getAttribute("data-next")).toBe("true")
      expect(press(key, { shiftKey }).defaultPrevented).toBe(true)
    }
    expect(preview.parentElement).toMatchObject({ hidden: true })
    expect(locator.parentElement).toMatchObject({ hidden: true })
    expect(output?.textContent).toContain("Canvas: all rows ×1")
    step("↓", "ArrowDown")
    step("Space", " ")
    step("P", "p")
    expect(preview.parentElement).toMatchObject({ hidden: false })
    expect(locator.parentElement).toMatchObject({ hidden: true })
    step("Shift+P", "P", true)
    expect(locator.parentElement).toMatchObject({ hidden: false })
    expect(frame.style["width"]).toBe("100%")
    step("↓", "ArrowDown")
    for (const view of [canvas, preview, locator]) {
      expect(find(view, (el) => el.getAttribute("data-selected") === "true").textContent).toBe("B")
      expect(find(view, (el) => el.getAttribute("data-focus") === "true").textContent).toBe("C")
    }
    const coordinates = (map: FakeDomElement) =>
      map.children.filter((el) => el.tagName === "SPAN").map((el) => ({ ...el.style }))
    const closeUp = coordinates(preview)
    const board = coordinates(locator)
    expect(coordinates(canvas)).toEqual(board)
    step("Z", "z")
    expect(coordinates(canvas)).toEqual(closeUp)
    const width = frame.style["width"]
    expect(Number.parseFloat(width ?? "")).toBeCloseTo(100 / 3)
    const fitted = frame.style["left"]
    step("Shift+Z", "Z", true)
    expect(frame.style["left"]).not.toBe(fitted)
    expect(frame.style["width"]).toBe(width)
    expect(coordinates(canvas)).not.toEqual(closeUp)
    expect(coordinates(preview)).toEqual(closeUp)
    expect(coordinates(locator)).toEqual(board)
    expect(output?.textContent).toContain("Canvas: C ×3 | Preview: B | Locator: on")
    step("↑", "ArrowUp")
    expect(frame.style["left"]).toBe(fitted)
    expect(frame.style["width"]).toBe(width)
    expect(hint.textContent).toContain("Practice complete")
    button("P").click()
    expect(preview.parentElement).toMatchObject({ hidden: true })
    expect(locator.parentElement).toMatchObject({ hidden: false })
    dispose()
  })

  it("accepts aliases and native buttons, not unowned or composing keys, unrelated commands or repeated toggles", () => {
    const doc = new FakeDocument()
    const help = new SidepanelKeyboardHelp("sample", keyboardCopy("de"), "apple")
    const render = (owner = doc) =>
      help.render(
        owner as unknown as Document,
        () => owner.createElement("span") as unknown as HTMLElement,
      )
    const { panel, button: trigger } = render()
    trigger.click()
    const { pad, press, button, hint, output } = sample(panel as unknown as FakeDomElement)
    expect(pad.getAttribute("aria-label")).toBe("Auf einer Beispielzeichnung üben")
    expect(button("↓").getAttribute("aria-label")).toContain("Pfeil nach unten")
    const initial = output?.textContent
    expect(press("p").defaultPrevented).toBe(false)
    pad.focus()
    for (const init of [
      { isComposing: true },
      { keyCode: 229 },
      { ctrlKey: true },
      { metaKey: true },
      { altKey: true },
    ]) {
      expect(press("p", init).defaultPrevented).toBe(false)
    }
    for (const key of ["Delete", "Enter", "Tab", "Escape", "g"])
      expect(press(key).defaultPrevented).toBe(false)
    const claimed = new FakeDomEvent("keydown", { key: "p" })
    claimed.preventDefault()
    pad.dispatchEvent(claimed)
    expect(press("p", { repeat: true }).defaultPrevented).toBe(true)
    expect(output?.textContent).toBe(initial)
    button("Z").click()
    expect(hint.textContent).toContain("Zum Einpassen brauchst du eine Auswahl.")
    press("ArrowDown", { repeat: true })
    press("n")
    expect(output?.textContent).toContain("Fokus: B | Auswahl: B")
    press("m")
    expect(output?.textContent).toContain("Auswahl: keine")
    for (const label of ["Space", "P", "Shift+P", "↓", "Z", "Shift+Z", "↑"]) button(label).click()
    expect(hint.textContent).toContain("Übung abgeschlossen")
    for (const label of ["P", "Shift+P", "Shift+Z"])
      expect(button(label).getAttribute("aria-pressed")).toBe("true")
    button("Neu starten").click()
    expect(output?.textContent).toBe(initial)
    for (const label of ["P", "Shift+P", "Shift+Z"])
      expect(button(label).getAttribute("aria-pressed")).toBe("false")
    press("ArrowDown")
    const current = output?.textContent
    expect(current).not.toBe(initial)
    const next = render(new FakeDocument())
    press("ArrowDown")
    button("P").click()
    button("Neu starten").click()
    expect(output?.textContent).toBe(current)
    next.button.click()
    expect(sample(next.panel as unknown as FakeDomElement).output?.textContent).toBe(initial)
    help.reset()
  })
})
