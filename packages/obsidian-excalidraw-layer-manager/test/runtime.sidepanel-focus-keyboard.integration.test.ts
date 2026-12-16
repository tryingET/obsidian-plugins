import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { ScriptSettings } from "../src/adapter/excalidraw-types.js"
import type { LayerNode } from "../src/model/tree.js"
import type { ExecuteIntentOutcome } from "../src/runtime/intentExecution.js"
import { createExcalidrawSidepanelRenderer } from "../src/ui/excalidrawSidepanelRenderer.js"
import type { LayerManagerUiActions } from "../src/ui/renderer.js"
import type { DispatchKeydownOptions, SidepanelTabHarness } from "./sidepanelTestHarness.js"
import {
  dispatchClick,
  dispatchDocumentKeydown,
  dispatchDocumentKeyup,
  dispatchKeydown,
  FakeDocument,
  type FakeDomElement,
  FakeDomEvent,
  findButtonByExactText,
  findButtonByTitle,
  findFirstInput,
  findFocusedInteractiveRow,
  findInteractiveRowByLabel,
  findRowTreeRoot,
  flattenElements,
  flushAsync,
  getContentRoot,
  getSelectedRows,
  makeSidepanelTab,
} from "./sidepanelTestHarness.js"

const makeElementNode = (elementId: string, label = elementId): LayerNode => ({
  id: `el:${elementId}`,
  type: "element",
  elementIds: [elementId],
  primaryElementId: elementId,
  children: [],
  canExpand: false,
  isExpanded: true,
  groupId: null,
  frameId: null,
  label,
})

const makeGroupNode = (
  groupId: string,
  children: readonly LayerNode[],
  isExpanded = true,
): LayerNode => ({
  id: `group:${groupId}`,
  type: "group",
  elementIds: children.flatMap((child) => child.elementIds),
  primaryElementId: children[0]?.primaryElementId ?? `group-primary:${groupId}`,
  children,
  canExpand: true,
  isExpanded,
  groupId,
  frameId: null,
  label: groupId,
})

const makeAppliedOutcome = (): ExecuteIntentOutcome => ({
  status: "applied",
  attempts: 1,
})

const makeUiActions = (
  overrides: Partial<LayerManagerUiActions> = {},
): {
  readonly actions: LayerManagerUiActions
  readonly commandSpies: LayerManagerUiActions["commands"]
} => {
  const commandSpies = {
    toggleVisibility: vi.fn(async () => makeAppliedOutcome()),
    toggleLock: vi.fn(async () => makeAppliedOutcome()),
    renameNode: vi.fn(async () => makeAppliedOutcome()),
    deleteNode: vi.fn(async () => makeAppliedOutcome()),
    createGroup: vi.fn(async () => makeAppliedOutcome()),
    reorder: vi.fn(async () => makeAppliedOutcome()),
    reparent: vi.fn(async () => makeAppliedOutcome()),
  } satisfies LayerManagerUiActions["commands"]

  const actions: LayerManagerUiActions = {
    beginInteraction: vi.fn(),
    endInteraction: vi.fn(),
    toggleExpanded: vi.fn(),
    toggleVisibilityNode: vi.fn(async () => makeAppliedOutcome()),
    toggleLockNode: vi.fn(async () => makeAppliedOutcome()),
    renameNode: vi.fn(async () => makeAppliedOutcome()),
    deleteNode: vi.fn(async () => makeAppliedOutcome()),
    createGroupFromNodeIds: vi.fn(async () => makeAppliedOutcome()),
    reorderFromNodeIds: vi.fn(async () => makeAppliedOutcome()),
    reorderRelativeToNodeIds: vi.fn(async () => makeAppliedOutcome()),
    reparentFromNodeIds: vi.fn(async () => makeAppliedOutcome()),
    commands: commandSpies,
    ...overrides,
  }

  return {
    actions,
    commandSpies,
  }
}

describe("sidepanel focus + keyboard integration", () => {
  const globalRecord = globalThis as Record<string, unknown>

  let hadDocumentProperty = false
  let previousDocumentValue: unknown
  let fakeDocument: FakeDocument

  beforeEach(() => {
    hadDocumentProperty = Object.hasOwn(globalRecord, "document")
    previousDocumentValue = globalRecord["document"]

    fakeDocument = new FakeDocument()
    globalRecord["document"] = fakeDocument as unknown as Document
  })

  afterEach(() => {
    if (hadDocumentProperty) {
      globalRecord["document"] = previousDocumentValue
      return
    }

    Reflect.deleteProperty(globalRecord, "document")
  })

  it("uses focused-row keyboard fallback only after the tree selection model is empty", async () => {
    const sidepanelTab = makeSidepanelTab(fakeDocument, null)
    const { actions } = makeUiActions()

    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: sidepanelTab.tab,
      getScriptSettings: () => ({}),
    })

    if (!renderer) {
      throw new Error("Expected sidepanel renderer to be created in fake DOM test.")
    }

    renderer.render({
      tree: [makeElementNode("A"), makeElementNode("B")],
      selectedIds: new Set(),
      sceneVersion: 2,
      actions,
    })

    const contentRoot = getContentRoot(sidepanelTab.contentEl)

    dispatchKeydown(contentRoot, "ArrowDown")
    dispatchKeydown(contentRoot, "f")
    await flushAsync()

    dispatchKeydown(contentRoot, "b", { shiftKey: true })
    await flushAsync()

    expect(actions.reorderFromNodeIds).toHaveBeenNthCalledWith(1, ["el:B"], "forward")
    expect(actions.reorderFromNodeIds).toHaveBeenNthCalledWith(2, ["el:B"], "back")

    dispatchKeydown(contentRoot, "Enter")
    await flushAsync()

    const input = findFirstInput(contentRoot)
    if (!input) {
      throw new Error("Expected inline rename input for focused-row rename fallback.")
    }

    input.value = "Keyboard rename"
    input.dispatchEvent(new FakeDomEvent("input"))
    dispatchKeydown(input, "Enter")
    await flushAsync()

    expect(actions.renameNode).toHaveBeenCalledWith("el:B", "Keyboard rename")
    expect(actions.beginInteraction).not.toHaveBeenCalled()
    expect(actions.endInteraction).not.toHaveBeenCalled()
  })

  it("uses left/right focus semantics for expanded groups", async () => {
    const sidepanelTab = makeSidepanelTab(fakeDocument, null)
    const { actions } = makeUiActions()

    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: sidepanelTab.tab,
      getScriptSettings: () => ({}),
    })

    if (!renderer) {
      throw new Error("Expected sidepanel renderer to be created in fake DOM test.")
    }

    const childNode = makeElementNode("Child")
    const groupNode = makeGroupNode("Outer", [childNode], true)

    renderer.render({
      tree: [groupNode, makeElementNode("After")],
      selectedIds: new Set(),
      sceneVersion: 3,
      actions,
    })

    const contentRoot = getContentRoot(sidepanelTab.contentEl)

    dispatchKeydown(contentRoot, "ArrowRight")
    dispatchKeydown(contentRoot, "f")
    await flushAsync()

    dispatchKeydown(contentRoot, "ArrowLeft")
    dispatchKeydown(contentRoot, "f")
    await flushAsync()

    expect(actions.reorderFromNodeIds).toHaveBeenNthCalledWith(1, ["el:Child"], "forward")
    expect(actions.reorderFromNodeIds).toHaveBeenNthCalledWith(2, ["group:Outer"], "forward")
  })

  it("Given on-demand help When refreshed Then retains disclosure and owned focus without stealing outside focus", () => {
    const sidepanelTab = makeSidepanelTab(fakeDocument, null)
    const { actions } = makeUiActions()

    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: sidepanelTab.tab,
      getScriptSettings: () => ({}),
    })

    if (!renderer) {
      throw new Error("Expected sidepanel renderer to be created in fake DOM test.")
    }

    renderer.render({
      tree: [makeElementNode("A")],
      selectedIds: new Set(),
      sceneVersion: 29,
      actions,
    })

    const contentRoot = getContentRoot(sidepanelTab.contentEl)
    const help = findButtonByTitle(contentRoot, "Keyboard shortcuts")
    expect(help?.tagName).toBe("BUTTON")
    if (!help) throw Error("Expected accessible help button")
    const disclosure = help as FakeDomElement & { ariaExpanded: string }
    const panel = flattenElements(contentRoot).find(
      (element) => element.id === help.getAttribute("aria-controls"),
    )
    expect(panel?.style["display"]).toBe("none")
    expect(panel?.textContent).toContain("Alt+0 root")
    expect(panel?.textContent).toContain("Ctrl+Space toggle row")
    contentRoot.dispatchEvent(new FakeDomEvent("focusin"))
    for (const type of ["keydown", "keypress", "keyup"]) {
      const event = new FakeDomEvent(type, { key: " ", code: "Space" })
      event.target = help as unknown as EventTarget
      fakeDocument.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(false)
      expect(event.propagationStopped).toBe(false)
    }
    // Positive control: routing stayed active; the exemption wasn't an outside-focus reset.
    const rowSpace = new FakeDomEvent("keypress", { key: " ", code: "Space" })
    rowSpace.target = contentRoot as unknown as EventTarget
    fakeDocument.dispatchEvent(rowSpace)
    expect(rowSpace.defaultPrevented).toBe(true)
    expect(actions.renameNode).not.toHaveBeenCalled()
    expect(actions.deleteNode).not.toHaveBeenCalled()
    expect(actions.createGroupFromNodeIds).not.toHaveBeenCalled()
    help.focus()
    dispatchClick(help)
    expect(disclosure.ariaExpanded).toBe("true")
    const refresh = () =>
      renderer.render({
        tree: [makeElementNode("A")],
        selectedIds: new Set(),
        sceneVersion: 30,
        actions,
      })
    refresh()
    expect(findButtonByTitle(getContentRoot(sidepanelTab.contentEl), "Keyboard shortcuts")).toBe(
      help,
    )
    expect(disclosure.ariaExpanded).toBe("true")
    expect(fakeDocument.activeElement).toBe(help)
    if (!panel) throw Error("Expected help content")
    panel.scrollTop = 120
    panel.focus()
    refresh()
    expect(fakeDocument.activeElement).toBe(panel)
    expect(panel.scrollTop).toBe(120)
    const outside = fakeDocument.createElement("input")
    outside.focus()
    refresh()
    expect(fakeDocument.activeElement).toBe(outside)
    renderer.dispose?.()
    const staleEvent = new FakeDomEvent("keydown", { key: "Escape" })
    help.dispatchEvent(staleEvent)
    expect(staleEvent.propagationStopped).toBe(false)
  })

  it("routes edited letters only on tree keydown and keeps Escape and reset available", () => {
    const sidepanelTab = makeSidepanelTab(fakeDocument, null)
    const { actions } = makeUiActions()
    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: sidepanelTab.tab,
      getScriptSettings: () => ({}),
    })
    if (!renderer) throw Error("Missing renderer")
    renderer.render({
      tree: [makeElementNode("A")],
      selectedIds: new Set(),
      sceneVersion: 30,
      actions,
    })
    const root = getContentRoot(sidepanelTab.contentEl)
    const help = findButtonByTitle(root, "Keyboard shortcuts")
    const input = flattenElements(root).find((el) => el.placeholder === "Search layer rows")
    if (!help || !input) throw Error("Missing filter or help")
    const listeners = fakeDocument.getListenerCount("keydown")
    help.click()
    const panel = flattenElements(root).find((el) => el.id === help.getAttribute("aria-controls"))
    if (!panel) throw Error("Missing keyboard help")
    const edit = (id: string, key: string) => {
      const select = flattenElements(panel).find((el) => el.id === `${panel.id}-edit-${id}`)
      if (!select?.parentElement) throw Error(`Missing editor for ${id}`)
      select.value = key
      const apply = findButtonByExactText(select.parentElement, "Apply")
      if (!apply) throw Error("Missing apply button")
      apply.click()
      return select
    }
    const select = edit("filter.focus", "y")
    edit("tree.reveal", "q")
    expect(fakeDocument.getListenerCount("keydown")).toBe(listeners)
    const typing = new FakeDomEvent("keydown", { key: "y" })
    typing.target = select as unknown as EventTarget
    panel.dispatchEvent(typing)
    expect(typing.propagationStopped).toBe(true)
    expect(typing.defaultPrevented).toBe(false)
    dispatchKeydown(panel, "Escape", { eventTarget: select })
    expect(fakeDocument.activeElement).toBe(help)
    expect(panel.style["display"]).toBe("none")

    root.focus()
    root.dispatchEvent(new FakeDomEvent("focusin"))
    for (const key of ["q", "y"]) {
      const outside = new FakeDomEvent("keydown", { key })
      outside.target = root as unknown as EventTarget
      fakeDocument.dispatchEvent(outside)
      expect(outside.defaultPrevented).toBe(false)
      expect(outside.propagationStopped).toBe(false)
    }
    const tree = (
      key: string,
      init: ConstructorParameters<typeof FakeDomEvent>[1] = {},
      target = root,
    ) => {
      const event = new FakeDomEvent("keydown", { key, ...init })
      event.target = target as unknown as EventTarget
      root.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(tree("/")).toBe(false)
    expect(tree("s")).toBe(false)
    expect(tree("y", { isComposing: true })).toBe(false)
    expect(tree("y", { keyCode: 229 })).toBe(false)
    expect(tree("y", { ctrlKey: true })).toBe(false)
    expect(tree("y", { shiftKey: true })).toBe(false)
    expect(tree("q", {}, input)).toBe(false)
    expect(fakeDocument.activeElement).not.toBe(input)
    expect(tree("q")).toBe(true)
    expect(tree("y", { code: "KeyZ" })).toBe(true)
    expect(fakeDocument.activeElement).toBe(input)

    help.click()
    findButtonByExactText(panel, "Reset both tree shortcuts")?.click()
    help.click()
    root.focus()
    expect(tree("y")).toBe(false)
    expect(tree("q")).toBe(false)
    expect(tree("s")).toBe(true)
    expect(tree("/")).toBe(true)
    expect(fakeDocument.activeElement).toBe(input)
    renderer.dispose?.()
  })

  it("shows Alt-number group hints and runs the numbered destination without mouse input", async () => {
    const sidepanelTab = makeSidepanelTab(fakeDocument, null)
    const { actions, commandSpies } = makeUiActions()

    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: sidepanelTab.tab,
      getScriptSettings: () => ({}),
    })

    if (!renderer) {
      throw new Error("Expected sidepanel renderer to be created in fake DOM test.")
    }

    renderer.render({
      tree: [
        makeElementNode("A"),
        makeGroupNode("G1", [makeElementNode("B")]),
        makeGroupNode("G2", [makeElementNode("C")]),
      ],
      selectedIds: new Set(["A"]),
      sceneVersion: 29.25,
      actions,
    })

    let contentRoot = getContentRoot(sidepanelTab.contentEl)
    expect(flattenElements(contentRoot).some((element) => element.textContent === "0")).toBe(false)
    expect(flattenElements(contentRoot).some((element) => element.textContent === "1")).toBe(false)

    dispatchKeydown(contentRoot, "Alt", { altKey: true })
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    const rootButton = findButtonByExactText(contentRoot, "Root")
    const inlinePresetButton = findButtonByExactText(contentRoot, "Inside G1")
    const secondPresetButton = findButtonByExactText(contentRoot, "Inside G2")
    const textFragments = flattenElements(contentRoot)
      .map((element) => element.textContent ?? "")
      .filter((text) => text.length > 0)

    expect(rootButton).toBeDefined()
    expect(textFragments).toContain("0")
    expect(textFragments).toContain("1")
    expect(textFragments).toContain("2")

    dispatchKeydown(contentRoot, "0", { altKey: true, code: "Digit0" })
    await flushAsync()

    expect(commandSpies.reparent).toHaveBeenCalledWith({
      elementIds: ["A"],
      sourceGroupId: null,
      targetParentPath: [],
      targetFrameId: null,
    })

    dispatchDocumentKeyup(fakeDocument, "Alt")
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    expect(flattenElements(contentRoot).some((element) => element.textContent === "0")).toBe(false)
    expect(flattenElements(contentRoot).some((element) => element.textContent === "1")).toBe(false)
  })

  it("uses Alt+[ and Alt+] for out/in group movement", async () => {
    const sidepanelTab = makeSidepanelTab(fakeDocument, null)
    const { actions, commandSpies } = makeUiActions()

    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: sidepanelTab.tab,
      getScriptSettings: () => ({}),
    })

    if (!renderer) {
      throw new Error("Expected sidepanel renderer to be created in fake DOM test.")
    }

    renderer.render({
      tree: [
        makeGroupNode("Outer", [makeElementNode("A")]),
        makeGroupNode("Target", [makeElementNode("B")]),
      ],
      selectedIds: new Set(["A"]),
      sceneVersion: 29.4,
      actions,
    })

    let contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "Alt", { altKey: true })
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "[", { altKey: true, code: "BracketLeft" })
    await flushAsync()

    expect(commandSpies.reparent).toHaveBeenNthCalledWith(1, {
      elementIds: ["A"],
      sourceGroupId: null,
      targetParentPath: [],
      targetFrameId: null,
    })

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "ArrowDown")
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "ArrowDown")
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "]", { altKey: true, code: "BracketRight" })
    await flushAsync()

    expect(commandSpies.reparent).toHaveBeenNthCalledWith(2, {
      elementIds: ["A"],
      sourceGroupId: null,
      targetParentPath: ["Target"],
      targetFrameId: null,
    })
  })

  it("uses Alt+[ to move an explicitly selected group row one level out", async () => {
    const sidepanelTab = makeSidepanelTab(fakeDocument, null)
    const { actions } = makeUiActions()

    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: sidepanelTab.tab,
      getScriptSettings: () => ({}),
    })

    if (!renderer) {
      throw new Error("Expected sidepanel renderer to be created in fake DOM test.")
    }

    renderer.render({
      tree: [
        makeGroupNode("Outer", [makeGroupNode("Inner", [makeElementNode("A")])]),
        makeElementNode("B"),
      ],
      selectedIds: new Set(),
      sceneVersion: 29.41,
      actions,
    })

    let contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "ArrowRight")
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    const innerGroupRow = findInteractiveRowByLabel(contentRoot, "[group] Inner")
    if (!innerGroupRow) {
      throw new Error("Expected nested group row to exist before Alt+[ group test.")
    }

    innerGroupRow.click()
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "[", { altKey: true, code: "BracketLeft" })
    await flushAsync()

    expect(actions.reparentFromNodeIds).toHaveBeenCalledWith({
      nodeIds: ["group:Inner"],
      sourceGroupId: "Inner",
      targetParentPath: [],
      targetFrameId: null,
    })
  })

  it("restores normal arrow navigation after pressing and releasing Alt", async () => {
    const sidepanelTab = makeSidepanelTab(fakeDocument, null)
    const { actions } = makeUiActions()

    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: sidepanelTab.tab,
      getScriptSettings: () => ({}),
    })

    if (!renderer) {
      throw new Error("Expected sidepanel renderer to be created in fake DOM test.")
    }

    renderer.render({
      tree: [makeElementNode("A"), makeElementNode("B"), makeElementNode("C")],
      selectedIds: new Set(),
      sceneVersion: 29.45,
      actions,
    })

    let contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "Alt", { altKey: true })
    await flushAsync()
    dispatchDocumentKeyup(fakeDocument, "Alt")
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "ArrowDown")
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    const focusedRow = findFocusedInteractiveRow(contentRoot)
    const focusedLabel =
      (focusedRow as (FakeDomElement & { ariaLabel?: string }) | undefined)?.ariaLabel ?? ""
    expect(focusedLabel).toContain("B")
  })

  it("uses Alt+ArrowUp and Alt+ArrowDown as reorder aliases with selection precedence", async () => {
    const sidepanelTab = makeSidepanelTab(fakeDocument, null)
    const { actions } = makeUiActions()

    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: sidepanelTab.tab,
      getScriptSettings: () => ({}),
    })

    if (!renderer) {
      throw new Error("Expected sidepanel renderer to be created in fake DOM test.")
    }

    renderer.render({
      tree: [makeElementNode("A"), makeElementNode("B"), makeElementNode("C")],
      selectedIds: new Set(),
      sceneVersion: 29.5,
      actions,
    })

    let contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "ArrowDown")
    await flushAsync()

    dispatchKeydown(contentRoot, "ArrowUp", { altKey: true })
    await flushAsync()

    expect(actions.reorderFromNodeIds).toHaveBeenNthCalledWith(1, ["el:B"], "forward")

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "Space")
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "ArrowDown", { shiftKey: true })
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "ArrowDown", { altKey: true })
    await flushAsync()

    expect(actions.reorderFromNodeIds).toHaveBeenNthCalledWith(2, ["el:B", "el:C"], "backward")
  })

  it("interaction debug tags mouse and keyboard row-selection provenance while converging on the same rows", async () => {
    const debugFlagKey = "LMX_DEBUG_SIDEPANEL_INTERACTION"
    const hadDebugFlag = Object.hasOwn(globalRecord, debugFlagKey)
    const previousDebugFlag = globalRecord[debugFlagKey]
    globalRecord[debugFlagKey] = true

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {})
    const readGesturePayloads = (): Record<string, unknown>[] => {
      return logSpy.mock.calls
        .filter(([message]) => message === "[LMX:interaction] row selection gesture")
        .map(([, payload]) => (payload ?? {}) as Record<string, unknown>)
    }

    try {
      const { actions: mouseActions } = makeUiActions()
      const mouseSidepanelTab = makeSidepanelTab(fakeDocument, null)
      const mouseRenderer = createExcalidrawSidepanelRenderer({
        sidepanelTab: mouseSidepanelTab.tab,
        getScriptSettings: () => ({}),
      })

      if (!mouseRenderer) {
        throw new Error("Expected sidepanel renderer for mouse provenance test.")
      }

      mouseRenderer.render({
        tree: [makeElementNode("A"), makeElementNode("B"), makeElementNode("C")],
        selectedIds: new Set(),
        sceneVersion: 291,
        actions: mouseActions,
      })

      let mouseContentRoot = getContentRoot(mouseSidepanelTab.contentEl)
      const mouseAnchorRow = findInteractiveRowByLabel(mouseContentRoot, "[element] A")
      if (!mouseAnchorRow) {
        throw new Error("Expected mouse anchor row.")
      }

      dispatchClick(mouseAnchorRow)
      await flushAsync()

      mouseContentRoot = getContentRoot(mouseSidepanelTab.contentEl)
      const mouseTargetRow = findInteractiveRowByLabel(mouseContentRoot, "[element] C")
      if (!mouseTargetRow) {
        throw new Error("Expected mouse target row after initial click.")
      }

      dispatchClick(mouseTargetRow, { shiftKey: true })
      await flushAsync()

      expect(getSelectedRows(mouseContentRoot)).toHaveLength(3)

      const mouseGesturePayloads = readGesturePayloads()
      expect(mouseGesturePayloads).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            source: "mouseRange",
            selectionOrigin: "mouse",
            selectionSemantics: "range",
            selectedElementIds: ["A", "B", "C"],
            selectedNodeIds: ["el:A", "el:B", "el:C"],
          }),
        ]),
      )

      const { actions: keyboardActions } = makeUiActions()
      const keyboardSidepanelTab = makeSidepanelTab(fakeDocument, null)
      const keyboardRenderer = createExcalidrawSidepanelRenderer({
        sidepanelTab: keyboardSidepanelTab.tab,
        getScriptSettings: () => ({}),
      })

      if (!keyboardRenderer) {
        throw new Error("Expected sidepanel renderer for keyboard provenance test.")
      }

      keyboardRenderer.render({
        tree: [makeElementNode("A"), makeElementNode("B"), makeElementNode("C")],
        selectedIds: new Set(),
        sceneVersion: 292,
        actions: keyboardActions,
      })

      const keyboardContentRoot = getContentRoot(keyboardSidepanelTab.contentEl)
      dispatchKeydown(keyboardContentRoot, "Space")
      await flushAsync()
      dispatchKeydown(keyboardContentRoot, "ArrowDown", { shiftKey: true })
      await flushAsync()
      dispatchKeydown(keyboardContentRoot, "ArrowDown", { shiftKey: true })
      await flushAsync()

      expect(getSelectedRows(keyboardContentRoot)).toHaveLength(3)

      const finalGesturePayloads = readGesturePayloads()
      expect(finalGesturePayloads).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            source: "mouseRange",
            selectionOrigin: "mouse",
            selectionSemantics: "range",
            selectedElementIds: ["A", "B", "C"],
            selectedNodeIds: ["el:A", "el:B", "el:C"],
          }),
          expect.objectContaining({
            source: "keyboardToggle",
            selectionOrigin: "keyboard",
            selectionSemantics: "replace",
            selectedElementIds: ["A"],
            selectedNodeIds: ["el:A"],
          }),
          expect.objectContaining({
            source: "keyboardExtend",
            selectionOrigin: "keyboard",
            selectionSemantics: "extend",
            selectedElementIds: ["A", "B", "C"],
            selectedNodeIds: ["el:A", "el:B", "el:C"],
          }),
        ]),
      )
    } finally {
      if (hadDebugFlag) {
        globalRecord[debugFlagKey] = previousDebugFlag
      } else {
        Reflect.deleteProperty(globalRecord, debugFlagKey)
      }

      logSpy.mockRestore()
    }
  })

  it("ignores unsupported modified shortcuts and text-input event targets", async () => {
    const sidepanelTab = makeSidepanelTab(fakeDocument, null)
    const { actions, commandSpies } = makeUiActions()

    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: sidepanelTab.tab,
      getScriptSettings: () => ({}),
    })

    if (!renderer) {
      throw new Error("Expected sidepanel renderer to be created in fake DOM test.")
    }

    renderer.render({
      tree: [makeGroupNode("Outer", [makeElementNode("Child")], false), makeElementNode("A")],
      selectedIds: new Set(["A"]),
      sceneVersion: 30,
      actions,
    })

    const contentRoot = getContentRoot(sidepanelTab.contentEl)

    const modifiedShortcutEvents: ReadonlyArray<
      {
        readonly key: string
      } & DispatchKeydownOptions
    > = [
      { key: "ArrowDown", ctrlKey: true },
      { key: "ArrowUp", metaKey: true },
      { key: "ArrowLeft", ctrlKey: true },
      { key: "Home", metaKey: true },
      { key: "End", ctrlKey: true },
      { key: "PageDown", altKey: true },
      { key: "PageUp", ctrlKey: true },
      { key: "Enter", metaKey: true },
      { key: "Delete", altKey: true },
      { key: "t", ctrlKey: true },
      { key: "t", metaKey: true },
      { key: "f", ctrlKey: true },
      { key: "g", metaKey: true },
      { key: "u", altKey: true },
    ]

    for (const entry of modifiedShortcutEvents) {
      const options: DispatchKeydownOptions = {}

      if (entry.ctrlKey !== undefined) {
        options.ctrlKey = entry.ctrlKey
      }

      if (entry.metaKey !== undefined) {
        options.metaKey = entry.metaKey
      }

      if (entry.altKey !== undefined) {
        options.altKey = entry.altKey
      }

      dispatchKeydown(contentRoot, entry.key, options)
    }

    for (const tagName of ["input", "textarea", "select"] as const) {
      const textTarget = fakeDocument.createElement(tagName)
      dispatchKeydown(contentRoot, "f", { eventTarget: textTarget })
      dispatchKeydown(contentRoot, "Delete", { eventTarget: textTarget })
      dispatchKeydown(contentRoot, "ArrowRight", { eventTarget: textTarget })
      dispatchKeydown(contentRoot, "Home", { eventTarget: textTarget })
      dispatchKeydown(contentRoot, "PageDown", { eventTarget: textTarget })
      dispatchKeydown(contentRoot, "Enter", { eventTarget: textTarget })
    }

    await flushAsync()

    expect(actions.toggleExpanded).not.toHaveBeenCalled()
    expect(actions.reorderFromNodeIds).not.toHaveBeenCalled()
    expect(actions.createGroupFromNodeIds).not.toHaveBeenCalled()
    expect(actions.reparentFromNodeIds).not.toHaveBeenCalled()
    expect(actions.renameNode).not.toHaveBeenCalled()
    expect(actions.deleteNode).not.toHaveBeenCalled()
    expect(actions.beginInteraction).not.toHaveBeenCalled()
    expect(actions.endInteraction).not.toHaveBeenCalled()

    expect(commandSpies.reorder).not.toHaveBeenCalled()
    expect(commandSpies.createGroup).not.toHaveBeenCalled()
    expect(commandSpies.reparent).not.toHaveBeenCalled()
    expect(commandSpies.deleteNode).not.toHaveBeenCalled()
  })

  it("supports Home End and PageUp PageDown focus navigation", async () => {
    const sidepanelTab = makeSidepanelTab(fakeDocument, null)
    sidepanelTab.contentEl.clientHeight = 120
    const { actions } = makeUiActions()
    const reorderFromNodeIdsMock = actions.reorderFromNodeIds as unknown as ReturnType<typeof vi.fn>

    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: sidepanelTab.tab,
      getScriptSettings: () => ({}),
    })

    if (!renderer) {
      throw new Error("Expected sidepanel renderer to be created in fake DOM test.")
    }

    renderer.render({
      tree: Array.from({ length: 12 }, (_, index) =>
        makeElementNode(`${index + 1}`, `Row ${index + 1}`),
      ),
      selectedIds: new Set(),
      sceneVersion: 31,
      actions,
    })

    let contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "ArrowDown")
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "PageDown")
    await flushAsync()

    const scrollTopAfterPageDown = sidepanelTab.contentEl.scrollTop

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "f")
    await flushAsync()

    const pageDownTargetNodeIds = reorderFromNodeIdsMock.mock.calls[0]?.[0] as
      | readonly string[]
      | undefined

    expect(pageDownTargetNodeIds).toBeDefined()
    expect(pageDownTargetNodeIds?.[0]).not.toBe("el:1")
    expect(scrollTopAfterPageDown).toBeGreaterThan(0)

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "PageUp")
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "f")
    await flushAsync()

    const pageUpTargetNodeIds = reorderFromNodeIdsMock.mock.calls[1]?.[0] as
      | readonly string[]
      | undefined

    expect(pageUpTargetNodeIds).toBeDefined()
    expect(Number((pageUpTargetNodeIds?.[0] ?? "el:0").replace("el:", ""))).toBeLessThan(
      Number((pageDownTargetNodeIds?.[0] ?? "el:0").replace("el:", "")),
    )
    expect(sidepanelTab.contentEl.scrollTop).toBeLessThan(scrollTopAfterPageDown)

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "End")
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "f")
    await flushAsync()

    expect(reorderFromNodeIdsMock).toHaveBeenNthCalledWith(3, ["el:12"], "forward")

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "Home")
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "f")
    await flushAsync()

    expect(reorderFromNodeIdsMock).toHaveBeenNthCalledWith(4, ["el:1"], "forward")
  })

  it("does not add extra scroll when Space toggles the row focused via arrow-key navigation", async () => {
    fakeDocument.focusScrollDelta = 96

    const sidepanelTab = makeSidepanelTab(fakeDocument, null)
    sidepanelTab.contentEl.clientHeight = 120
    const { actions } = makeUiActions()

    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: sidepanelTab.tab,
      getScriptSettings: () => ({}),
    })

    if (!renderer) {
      throw new Error("Expected sidepanel renderer to be created in fake DOM test.")
    }

    renderer.render({
      tree: Array.from({ length: 12 }, (_, index) =>
        makeElementNode(`${index + 1}`, `Row ${index + 1}`),
      ),
      selectedIds: new Set(),
      sceneVersion: 30,
      actions,
    })

    let contentRoot = getContentRoot(sidepanelTab.contentEl)
    for (let step = 0; step < 6; step += 1) {
      dispatchKeydown(contentRoot, "ArrowDown")
      await flushAsync()
      contentRoot = getContentRoot(sidepanelTab.contentEl)
    }

    const focusedRowBeforeSpace = findFocusedInteractiveRow(contentRoot)
    if (!focusedRowBeforeSpace) {
      throw new Error("Expected a focused row before Space selection.")
    }

    const rowTreeRootBeforeSpace = findRowTreeRoot(contentRoot)
    expect(fakeDocument.activeElement).toBe(rowTreeRootBeforeSpace ?? null)

    const selectedRowLabelPrefix =
      (focusedRowBeforeSpace as FakeDomElement & { ariaLabel?: string }).ariaLabel ?? ""
    const scrollTopAfterArrowFocus = sidepanelTab.contentEl.scrollTop
    expect(scrollTopAfterArrowFocus).toBeGreaterThan(0)

    const followupKeypress = new FakeDomEvent("keypress", { key: " " })
    const followupKeyup = new FakeDomEvent("keyup", { key: " " })

    dispatchKeydown(contentRoot, "Space")
    fakeDocument.dispatchEvent(followupKeypress)
    fakeDocument.dispatchEvent(followupKeyup)
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    let selectedRow = findInteractiveRowByLabel(contentRoot, selectedRowLabelPrefix)
    expect(
      (selectedRow as (FakeDomElement & { ariaSelected?: string }) | undefined)?.ariaSelected,
    ).toBe("true")

    dispatchKeydown(contentRoot, "Space")
    fakeDocument.dispatchEvent(new FakeDomEvent("keypress", { key: " " }))
    fakeDocument.dispatchEvent(new FakeDomEvent("keyup", { key: " " }))
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    selectedRow = findInteractiveRowByLabel(contentRoot, selectedRowLabelPrefix)
    expect(
      (selectedRow as (FakeDomElement & { ariaSelected?: string }) | undefined)?.ariaSelected,
    ).toBe("false")
    expect(followupKeypress.defaultPrevented).toBe(true)
    expect(followupKeypress.propagationStopped).toBe(true)
    expect(followupKeyup.defaultPrevented).toBe(true)
    expect(followupKeyup.propagationStopped).toBe(true)
    expect(fakeDocument.activeElement).toBe(findRowTreeRoot(contentRoot) ?? null)
    expect(sidepanelTab.contentEl.scrollTop).toBe(scrollTopAfterArrowFocus)
  })

  it("keeps the review cursor stable when the host ignores preventScroll and applies focus scroll after rerender", async () => {
    fakeDocument.ignorePreventScrollOnFocus = true
    fakeDocument.focusScrollsAncestorToTop = true
    fakeDocument.deferFocusScrollToMicrotask = true

    const sidepanelTab = makeSidepanelTab(fakeDocument, null)
    sidepanelTab.contentEl.clientHeight = 120
    const { actions } = makeUiActions()

    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: sidepanelTab.tab,
      getScriptSettings: () => ({}),
    })

    if (!renderer) {
      throw new Error("Expected sidepanel renderer to be created in fake DOM test.")
    }

    renderer.render({
      tree: Array.from({ length: 12 }, (_, index) =>
        makeElementNode(`${index + 1}`, `Row ${index + 1}`),
      ),
      selectedIds: new Set(),
      sceneVersion: 30.5,
      actions,
    })

    let contentRoot = getContentRoot(sidepanelTab.contentEl)
    for (let step = 0; step < 7; step += 1) {
      dispatchKeydown(contentRoot, "ArrowDown")
      await flushAsync()
      contentRoot = getContentRoot(sidepanelTab.contentEl)
    }

    const scrollTopBeforeExtraArrow = sidepanelTab.contentEl.scrollTop
    expect(scrollTopBeforeExtraArrow).toBeGreaterThan(0)

    dispatchKeydown(contentRoot, "ArrowDown")
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    const focusedRow = findFocusedInteractiveRow(contentRoot)
    if (!focusedRow) {
      throw new Error("Expected focused row after deferred focus-scroll regression step.")
    }

    const focusedLabel = (focusedRow as FakeDomElement & { ariaLabel?: string }).ariaLabel ?? ""

    expect(sidepanelTab.contentEl.scrollTop).toBeGreaterThan(0)
    expect(sidepanelTab.contentEl.scrollTop).toBeGreaterThanOrEqual(scrollTopBeforeExtraArrow)
    expect(focusedLabel).toContain("Row 9")
  })

  it("extends row selection by page from the current anchor with Shift+PageDown", async () => {
    const sidepanelTab = makeSidepanelTab(fakeDocument, null)
    sidepanelTab.contentEl.clientHeight = 120
    const { actions } = makeUiActions()

    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: sidepanelTab.tab,
      getScriptSettings: () => ({}),
    })

    if (!renderer) {
      throw new Error("Expected sidepanel renderer to be created in fake DOM test.")
    }

    renderer.render({
      tree: Array.from({ length: 12 }, (_, index) =>
        makeElementNode(`${index + 1}`, `Row ${index + 1}`),
      ),
      selectedIds: new Set(),
      sceneVersion: 31,
      actions,
    })

    let contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "Space")
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "PageDown")
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "PageDown", { shiftKey: true })
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "f")
    await flushAsync()

    expect(actions.reorderFromNodeIds).toHaveBeenCalledWith(
      Array.from({ length: 11 }, (_, index) => `el:${index + 1}`),
      "forward",
    )
  })

  it("keeps document-level keyboard routing continuity after row-action rename blur transition", async () => {
    const sidepanelTab = makeSidepanelTab(fakeDocument, null)
    const { actions } = makeUiActions()

    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: sidepanelTab.tab,
      getScriptSettings: () => ({}),
    })

    if (!renderer) {
      throw new Error("Expected sidepanel renderer to be created in fake DOM test.")
    }

    renderer.render({
      tree: [makeElementNode("A", "Old name"), makeElementNode("B"), makeElementNode("C")],
      selectedIds: new Set(),
      sceneVersion: 31,
      actions,
    })

    let contentRoot = getContentRoot(sidepanelTab.contentEl)
    const renameButton = findButtonByTitle(contentRoot, "Rename layer")
    if (!renameButton) {
      throw new Error("Expected rename row action button to exist.")
    }

    renameButton.click()
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    const input = findFirstInput(contentRoot)
    if (!input) {
      throw new Error("Expected inline rename input to exist after clicking rename action.")
    }

    input.value = "Renamed from row action route"
    input.dispatchEvent(new FakeDomEvent("input"))
    dispatchKeydown(input, "Enter")

    const outsideTarget = fakeDocument.createElement("div")
    fakeDocument.activeElement = outsideTarget

    const focusOutEvent = new FakeDomEvent("focusout")
    ;(focusOutEvent as unknown as { relatedTarget?: EventTarget | null }).relatedTarget =
      outsideTarget as unknown as EventTarget

    contentRoot.dispatchEvent(focusOutEvent)
    await flushAsync()

    expect(actions.renameNode).toHaveBeenCalledWith("el:A", "Renamed from row action route")

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    const rowsBeforeArrow = flattenElements(contentRoot).filter(
      (element) => element.tagName === "DIV" && element.style["cursor"] === "pointer",
    )

    const focusedIndexBeforeArrow = rowsBeforeArrow.findIndex(
      (element) => (element.style["outline"]?.length ?? 0) > 0,
    )

    expect(focusedIndexBeforeArrow).toBeGreaterThanOrEqual(0)

    const moveKey = focusedIndexBeforeArrow >= rowsBeforeArrow.length - 1 ? "ArrowUp" : "ArrowDown"

    dispatchDocumentKeydown(fakeDocument, moveKey, { eventTarget: outsideTarget })
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    expect(fakeDocument.activeElement).toBe(findRowTreeRoot(contentRoot))

    const rowsAfterArrow = flattenElements(contentRoot).filter(
      (element) => element.tagName === "DIV" && element.style["cursor"] === "pointer",
    )

    const focusedIndexAfterArrow = rowsAfterArrow.findIndex(
      (element) => (element.style["outline"]?.length ?? 0) > 0,
    )

    expect(focusedIndexAfterArrow).toBeGreaterThanOrEqual(0)
    expect(focusedIndexAfterArrow).not.toBe(focusedIndexBeforeArrow)

    dispatchDocumentKeydown(fakeDocument, "Enter", { eventTarget: outsideTarget })
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    expect(findFirstInput(contentRoot)).toBeDefined()
  })

  it("Given a distant review cursor When help owns focus Then refresh and queued row reveals do not scroll help away", async () => {
    const sidepanelTab = makeSidepanelTab(fakeDocument, null)
    sidepanelTab.contentEl.clientHeight = 120
    const { actions } = makeUiActions()
    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: sidepanelTab.tab,
      getScriptSettings: () => ({}),
    })
    if (!renderer) throw Error("Expected renderer")
    const model = {
      tree: Array.from({ length: 40 }, (_, i) => makeElementNode(`${i}`, `Row ${i}`)),
      selectedIds: new Set<string>(),
      sceneVersion: 50,
      actions,
    }
    renderer.render(model)
    let root = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(root, "End")
    await flushAsync()
    root = getContentRoot(sidepanelTab.contentEl)
    expect(sidepanelTab.contentEl.scrollTop).toBeGreaterThan(0)
    const help = findButtonByTitle(root, "Keyboard shortcuts")
    if (!help) throw Error("Expected help")
    const panelId = help.getAttribute("aria-controls")
    const panel = flattenElements(root).find((element) => element.id === panelId)
    if (!panel) throw Error("Expected help panel")
    help.click()
    panel.focus()
    sidepanelTab.contentEl.scrollTop = 0
    renderer.render({ ...model, sceneVersion: 51 })
    await flushAsync()
    expect(fakeDocument.activeElement).toBe(panel)
    expect(sidepanelTab.contentEl.scrollTop).toBe(0)
    renderer.dispose?.()
  })

  it("keeps keyboard review cursor inside a comfort band while navigating long row lists", async () => {
    const sidepanelTab = makeSidepanelTab(fakeDocument, null)
    sidepanelTab.contentEl.clientHeight = 120
    const { actions } = makeUiActions()

    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: sidepanelTab.tab,
      getScriptSettings: () => ({}),
    })

    if (!renderer) {
      throw new Error("Expected sidepanel renderer to be created in fake DOM test.")
    }

    renderer.render({
      tree: Array.from({ length: 12 }, (_, index) =>
        makeElementNode(`${index + 1}`, `Row ${index + 1}`),
      ),
      selectedIds: new Set(),
      sceneVersion: 32,
      actions,
    })

    let contentRoot = getContentRoot(sidepanelTab.contentEl)
    for (let step = 0; step < 7; step += 1) {
      dispatchKeydown(contentRoot, "ArrowDown")
      await flushAsync()
      contentRoot = getContentRoot(sidepanelTab.contentEl)
    }

    const viewportRect = sidepanelTab.contentEl.getBoundingClientRect()
    const focusedRowAfterDown = findFocusedInteractiveRow(contentRoot)
    if (!focusedRowAfterDown) {
      throw new Error("Expected a focused row after downward keyboard navigation.")
    }

    const focusedDownRect = focusedRowAfterDown.getBoundingClientRect()
    const scrollTopAfterDown = sidepanelTab.contentEl.scrollTop

    expect(scrollTopAfterDown).toBeGreaterThan(0)
    expect(focusedDownRect.top).toBeGreaterThan(viewportRect.top + 20)
    expect(focusedDownRect.bottom).toBeLessThan(viewportRect.bottom - 20)

    for (let step = 0; step < 5; step += 1) {
      dispatchKeydown(contentRoot, "ArrowUp")
      await flushAsync()
      contentRoot = getContentRoot(sidepanelTab.contentEl)
    }

    const focusedRowAfterUp = findFocusedInteractiveRow(contentRoot)
    if (!focusedRowAfterUp) {
      throw new Error("Expected a focused row after upward keyboard navigation.")
    }

    const focusedUpRect = focusedRowAfterUp.getBoundingClientRect()

    expect(sidepanelTab.contentEl.scrollTop).toBeLessThan(scrollTopAfterDown)
    expect(focusedUpRect.top).toBeGreaterThan(viewportRect.top + 20)
    expect(focusedUpRect.bottom).toBeLessThan(viewportRect.bottom - 20)
  })

  it("does not double-handle a single bubbled ArrowDown after rerender replaces the focused row tree", async () => {
    const sidepanelTab = makeSidepanelTab(fakeDocument, null)
    const { actions } = makeUiActions()

    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: sidepanelTab.tab,
      getScriptSettings: () => ({}),
    })

    if (!renderer) {
      throw new Error("Expected sidepanel renderer to be created in fake DOM test.")
    }

    renderer.render({
      tree: [makeElementNode("A"), makeElementNode("B"), makeElementNode("C")],
      selectedIds: new Set(),
      sceneVersion: 32,
      actions,
    })

    const contentRoot = getContentRoot(sidepanelTab.contentEl)
    const rowTreeRoot = findRowTreeRoot(contentRoot)
    if (!rowTreeRoot) {
      throw new Error("Expected row-tree root for keyboard navigation.")
    }

    const bubbledArrowEvent = new FakeDomEvent("keydown", { key: "ArrowDown" })
    bubbledArrowEvent.target = rowTreeRoot as unknown as EventTarget

    contentRoot.dispatchEvent(bubbledArrowEvent)
    fakeDocument.dispatchEvent(bubbledArrowEvent)
    await flushAsync()

    const refreshedRoot = getContentRoot(sidepanelTab.contentEl)
    const focusedRow = findFocusedInteractiveRow(refreshedRoot)
    if (!focusedRow) {
      throw new Error("Expected a focused row after bubbled keyboard navigation.")
    }

    expect((focusedRow as FakeDomElement & { ariaLabel?: string }).ariaLabel).toContain("B")
    expect((focusedRow as FakeDomElement & { ariaLabel?: string }).ariaLabel).not.toContain("C")
  })

  it("keeps row focus marker when host emits immediate blur after keyboard arrow navigation", async () => {
    const sidepanelTab = makeSidepanelTab(fakeDocument, null)
    const { actions } = makeUiActions()

    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: sidepanelTab.tab,
      getScriptSettings: () => ({}),
    })

    if (!renderer) {
      throw new Error("Expected sidepanel renderer to be created in fake DOM test.")
    }

    renderer.render({
      tree: [makeElementNode("A"), makeElementNode("B"), makeElementNode("C")],
      selectedIds: new Set(),
      sceneVersion: 32,
      actions,
    })

    let contentRoot = getContentRoot(sidepanelTab.contentEl)
    const row = flattenElements(contentRoot).find(
      (element) => element.tagName === "DIV" && element.style["cursor"] === "pointer",
    )

    if (!row) {
      throw new Error("Expected a clickable row in sidepanel content.")
    }

    row.click()
    await flushAsync()

    contentRoot = getContentRoot(sidepanelTab.contentEl)
    dispatchKeydown(contentRoot, "ArrowDown")

    const outsideTarget = fakeDocument.createElement("div")
    fakeDocument.activeElement = outsideTarget

    const focusOutEvent = new FakeDomEvent("focusout")
    ;(focusOutEvent as unknown as { relatedTarget?: EventTarget | null }).relatedTarget =
      outsideTarget as unknown as EventTarget

    contentRoot.dispatchEvent(focusOutEvent)
    await flushAsync()

    const refreshedRoot = getContentRoot(sidepanelTab.contentEl)
    const hasFocusedRow = flattenElements(refreshedRoot).some((element) => {
      return (element.style["outline"]?.length ?? 0) > 0
    })

    expect(hasFocusedRow).toBe(true)
  })

  it("keeps focused-row highlight when sidepanel focus leaves the content root", async () => {
    const sidepanelTab = makeSidepanelTab(fakeDocument, null)
    const { actions } = makeUiActions()

    const renderer = createExcalidrawSidepanelRenderer({
      sidepanelTab: sidepanelTab.tab,
      getScriptSettings: () => ({}),
    })

    if (!renderer) {
      throw new Error("Expected sidepanel renderer to be created in fake DOM test.")
    }

    renderer.render({
      tree: [makeElementNode("A"), makeElementNode("B")],
      selectedIds: new Set(),
      sceneVersion: 33,
      actions,
    })

    const contentRoot = getContentRoot(sidepanelTab.contentEl)
    const row = flattenElements(contentRoot).find(
      (element) => element.tagName === "DIV" && element.style["cursor"] === "pointer",
    )

    if (!row) {
      throw new Error("Expected a clickable row in sidepanel content.")
    }

    row.click()
    await flushAsync()

    const hasFocusedBeforeBlur = flattenElements(contentRoot).some((element) => {
      return (element.style["outline"]?.length ?? 0) > 0
    })

    expect(hasFocusedBeforeBlur).toBe(true)

    await new Promise<void>((resolve) => {
      setTimeout(() => {
        resolve()
      }, 520)
    })

    const outsideTarget = fakeDocument.createElement("div")
    fakeDocument.activeElement = outsideTarget

    const focusOutEvent = new FakeDomEvent("focusout")
    ;(focusOutEvent as unknown as { relatedTarget?: EventTarget | null }).relatedTarget =
      outsideTarget as unknown as EventTarget

    contentRoot.dispatchEvent(focusOutEvent)
    await flushAsync()

    const refreshedRoot = getContentRoot(sidepanelTab.contentEl)
    const hasFocusedAfterBlur = flattenElements(refreshedRoot).some((element) => {
      return (element.style["outline"]?.length ?? 0) > 0
    })

    expect(hasFocusedAfterBlur).toBe(true)
  })
})
