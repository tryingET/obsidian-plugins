import { beforeEach, describe, expect, it, vi } from "vitest"
import type { RawExcalidrawElement } from "../src/adapter/excalidraw-types.js"
import { createLayerManagerRuntime } from "../src/main.js"
import {
  dispatchClick,
  FakeDocument,
  findRowTreeRoot,
  flushAsync,
  getContentRoot,
  getInteractiveRows,
  getSelectedRows,
  makeSidepanelTab,
} from "./sidepanelTestHarness.js"

describe("Runtime onChange semantic fast path", () => {
  let doc: FakeDocument

  beforeEach(() => {
    doc = new FakeDocument()
    vi.stubGlobal("document", doc)
  })

  function mountHost(initialElements: RawExcalidrawElement[]) {
    const elements: RawExcalidrawElement[] = initialElements.map((el) => structuredClone(el))
    let selectedIds: string[] = []
    let settings: Record<string, { value: unknown }> = {}
    let onChangeCallback:
      | ((els: readonly RawExcalidrawElement[], appState: unknown, files: unknown) => void)
      | null = null
    const panel = makeSidepanelTab(doc, null)
    const api = {
      onChange: (
        cb: (els: readonly RawExcalidrawElement[], appState: unknown, files: unknown) => void,
      ) => {
        onChangeCallback = cb
        return () => {
          onChangeCallback = null
        }
      },
      getSceneElements: () => elements,
      updateScene: (scene: {
        elements?: RawExcalidrawElement[]
        appState?: { selectedElementIds?: Record<string, boolean> }
      }) => {
        if (scene.elements) {
          elements.splice(0, elements.length, ...scene.elements)
        }
        if (scene.appState?.selectedElementIds) {
          selectedIds = Object.keys(scene.appState.selectedElementIds).filter(
            (id) => scene.appState?.selectedElementIds?.[id],
          )
        }
      },
    }
    const targetView = {
      getViewType: () => "excalidraw",
      excalidrawAPI: api,
      file: { path: "scene.excalidraw.md" },
    }
    const ea = {
      targetView,
      getExcalidrawAPI: () => api,
      getViewElements: () => elements,
      getViewSelectedElements: () => elements.filter((el) => selectedIds.includes(el.id)),
      selectElementsInView: (ids: string[]) => {
        selectedIds = [...ids]
      },
      getScriptSettings: () => settings,
      setScriptSettings: async () => {},
      sidepanelTab: panel.tab,
    }
    const runtime = createLayerManagerRuntime(ea)
    const root = () => getContentRoot(panel.contentEl)
    const treeRoot = () => {
      const found = findRowTreeRoot(root())
      if (!found) throw new Error("Expected row tree root.")
      return found
    }
    const emitOnChange = async (appState?: Record<string, unknown>) => {
      const selectedMap: Record<string, boolean> = {}
      for (const id of selectedIds) selectedMap[id] = true
      onChangeCallback?.(elements, { selectedElementIds: selectedMap, ...appState }, {})
      await flushAsync()
    }
    return {
      runtime,
      elements,
      panel,
      root,
      treeRoot,
      setSelected: (ids: string[]) => {
        selectedIds = [...ids]
      },
      setSettings: (next: Record<string, { value: unknown }>) => {
        settings = next
      },
      emitOnChange,
    }
  }

  it("skips full DOM rebuild on unchanged onChange (pan/zoom/geometry move) and patches selection-only onChange without stealing canvas focus", async () => {
    const h = mountHost([
      { id: "a", type: "rectangle", groupIds: [], opacity: 100, locked: false, isDeleted: false },
      { id: "b", type: "rectangle", groupIds: [], opacity: 100, locked: false, isDeleted: false },
      { id: "c", type: "rectangle", groupIds: [], opacity: 100, locked: false, isDeleted: false },
    ])
    const mountedTree = h.treeRoot()
    const versionAfterOpen = h.runtime.getSnapshot().version

    // 1. Pan / zoom / geometry-only move -> zero rebuild, zero version bump.
    await h.emitOnChange({ scrollX: 120, scrollY: 80 })
    await h.emitOnChange({ zoom: { value: 1.5 } })
    expect(h.treeRoot()).toBe(mountedTree)
    expect(h.runtime.getSnapshot().version).toBe(versionAfterOpen)

    // 2. Canvas selection change while canvas holds focus -> patches in place, keeps canvas focus.
    const canvasEl = doc.createElement("canvas")
    doc.activeElement = canvasEl
    h.setSelected(["b"])
    await h.emitOnChange()
    expect(h.treeRoot()).toBe(mountedTree)
    expect(doc.activeElement).toBe(canvasEl)
    expect([...h.runtime.getSnapshot().selectedIds]).toEqual(["b"])
    expect(getSelectedRows(h.root())).toHaveLength(1)

    // 3. Panel click + subsequent host selection echo -> zero DOM rebuild.
    h.treeRoot().focus()
    const rows = getInteractiveRows(h.root())
    const targetRow = rows[0]
    if (!targetRow) throw new Error("Expected first row.")
    dispatchClick(targetRow)
    await flushAsync()
    await h.emitOnChange()
    expect(h.treeRoot()).toBe(mountedTree)
    expect([...h.runtime.getSnapshot().selectedIds]).toEqual(["c"])

    // 4. Real element mutation (label rename / opacity / lock) reconciles only the mutated row in place.
    const rowsBeforeRename = getInteractiveRows(h.root())
    const rowABefore = rowsBeforeRename[2]
    const rowBBefore = rowsBeforeRename[1]
    const firstEl = h.elements[0]
    if (!firstEl || !rowABefore || !rowBBefore) throw new Error("Expected elements and rows.")
    firstEl.customData = { lmx: { label: "Renamed A" } }
    await h.emitOnChange()
    expect(h.treeRoot()).toBe(mountedTree)
    const rowsAfterRename = getInteractiveRows(h.root())
    expect(rowsAfterRename[2]).not.toBe(rowABefore)
    expect((rowsAfterRename[2] as unknown as { ariaLabel?: string }).ariaLabel).toContain(
      "Renamed A",
    )
    expect(rowsAfterRename[1]).toBe(rowBBefore)

    // 5. Explicit runtime.refresh() ALWAYS bypasses the onChange no-op skip and advances snapshot version.
    const versionBeforeExplicit = h.runtime.getSnapshot().version
    h.runtime.refresh()
    expect(h.runtime.getSnapshot().version).toBeGreaterThan(versionBeforeExplicit)

    // 6. Settings change is never skipped by the unchanged-scene fast path.
    const versionBeforeSettings = h.runtime.getSnapshot().version
    h.setSettings({ group_freedraw: { value: false } })
    await h.emitOnChange()
    expect(h.runtime.getSnapshot().version).toBeGreaterThan(versionBeforeSettings)

    h.runtime.dispose()
  })
})
