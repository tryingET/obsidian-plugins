import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { RawExcalidrawElement } from "../src/adapter/excalidraw-types.js"
import type { LayerNode } from "../src/model/tree.js"
import {
  buildBoardLocatorSnapshot,
  SidepanelBoardLocator,
} from "../src/ui/sidepanel/render/boardLocator.js"
import { SidepanelFollowCanvasController } from "../src/ui/sidepanel/render/followCanvasController.js"
import {
  isBoundsComfortablyVisible,
  readSceneViewportRect,
  resolveElementsBounds,
} from "../src/ui/sidepanel/render/sceneViewportGeometry.js"
import { SidepanelSelectionPreview } from "../src/ui/sidepanel/render/selectionPreview.js"
import {
  buildStructuralTreeIndex,
  computeSelectionCoverAndContainment,
  formatNodeBreadcrumb,
  planCanvasSelectionReveal,
} from "../src/ui/sidepanel/selection/canvasSelectionReveal.js"
import { FakeDocument, type FakeDomElement, flushAsync } from "./sidepanelTestHarness.js"

const findElements = (
  root: FakeDomElement,
  predicate: (el: FakeDomElement) => boolean,
): FakeDomElement[] => {
  const out: FakeDomElement[] = []
  const visit = (node: FakeDomElement): void => {
    if (predicate(node)) out.push(node)
    for (const child of node.children) visit(child)
  }
  visit(root)
  return out
}

const makeElNode = (id: string, label = `El ${id}`): LayerNode => ({
  id: `el:${id}`,
  type: "element",
  label,
  primaryElementId: id,
  elementIds: [id],
  canExpand: false,
  isExpanded: false,
  children: [],
  groupId: null,
  frameId: null,
})

const makeGroupNode = (
  id: string,
  label: string,
  children: readonly LayerNode[],
  isExpanded = false,
  nodeId = `group:${id}`,
): LayerNode => {
  const elementIds = children.flatMap((child) => child.elementIds)
  return {
    id: nodeId,
    type: "group",
    label,
    primaryElementId: elementIds[0] ?? id,
    elementIds,
    canExpand: children.length > 0,
    isExpanded,
    children,
    groupId: id,
    frameId: null,
  }
}

const makeFrameNode = (
  id: string,
  label: string,
  children: readonly LayerNode[],
  isExpanded = false,
): LayerNode => {
  const elementIds = [id, ...children.flatMap((child) => child.elementIds)]
  return {
    id: `frame:${id}`,
    type: "frame",
    label,
    primaryElementId: id,
    elementIds,
    canExpand: children.length > 0,
    isExpanded,
    children,
    groupId: null,
    frameId: id,
  }
}

const makeFakeSvg = (doc: FakeDocument, text: string): FakeDomElement => {
  const svg = doc.createElement("svg")
  svg.textContent = text
  ;(svg as FakeDomElement & { cloneNode?: (deep?: boolean) => FakeDomElement }).cloneNode = () =>
    makeFakeSvg(doc, text)
  return svg
}

describe("sceneViewportGeometry", () => {
  const originalExcalidrawLib = (globalThis as { ExcalidrawLib?: unknown }).ExcalidrawLib

  afterEach(() => {
    ;(globalThis as { ExcalidrawLib?: unknown }).ExcalidrawLib = originalExcalidrawLib
  })

  it("computes scene-space viewport rect with zoom and screen offsets", () => {
    const vp = readSceneViewportRect(
      {
        scrollX: -200,
        scrollY: -100,
        width: 1000,
        height: 600,
        zoom: { value: 2 },
      },
      { left: 40, right: 200, top: 20, bottom: 20 },
    )
    expect(vp).toEqual({
      x: 220, // -(-200) + 40/2
      y: 110, // -(-100) + 20/2
      width: 380, // (1000 - 240)/2
      height: 280, // (600 - 40)/2
      zoom: 2,
    })

    expect(readSceneViewportRect({ scrollX: 0, scrollY: 0, width: 0, height: 600, zoom: 1 })).toBe(
      null,
    )
  })

  it("resolves element bounds with negative dimensions and prefers ExcalidrawLib.getCommonBounds", () => {
    ;(globalThis as { ExcalidrawLib?: unknown }).ExcalidrawLib = undefined
    const elements: RawExcalidrawElement[] = [
      { id: "a", type: "rectangle", x: 100, y: 50, width: -40, height: 20 },
      { id: "b", type: "rectangle", x: 200, y: 120, width: 50, height: -30 },
      {
        id: "deleted",
        type: "rectangle",
        x: -9999,
        y: -9999,
        width: 10,
        height: 10,
        isDeleted: true,
      },
    ]
    expect(resolveElementsBounds(elements)).toEqual({
      minX: 60,
      minY: 50,
      maxX: 250,
      maxY: 120,
    })

    const getCommonBounds = vi.fn(() => [10, 20, 310, 220] as const)
    ;(globalThis as { ExcalidrawLib?: unknown }).ExcalidrawLib = { getCommonBounds }
    expect(resolveElementsBounds(elements)).toEqual({
      minX: 10,
      minY: 20,
      maxX: 310,
      maxY: 220,
    })
    expect(getCommonBounds).toHaveBeenCalledTimes(1)
  })

  it("checks comfortable visibility and oversized >=35% overlap hysteresis", () => {
    const viewport = { x: 0, y: 0, width: 1000, height: 600, zoom: 1 }
    // Comfortably inside inner margin
    expect(
      isBoundsComfortablyVisible({ minX: 200, minY: 150, maxX: 400, maxY: 300 }, viewport),
    ).toBe(true)
    // Completely off-screen
    expect(
      isBoundsComfortablyVisible({ minX: 1500, minY: 100, maxX: 1700, maxY: 200 }, viewport),
    ).toBe(false)
    // Barely clipped at edge (outside inner comfort padding)
    expect(isBoundsComfortablyVisible({ minX: 5, minY: 200, maxX: 120, maxY: 300 }, viewport)).toBe(
      false,
    )
    // Oversized frame covering 50% of viewport -> comfortably visible (no thrash)
    expect(isBoundsComfortablyVisible({ minX: 0, minY: 0, maxX: 1200, maxY: 320 }, viewport)).toBe(
      true,
    )
    // Oversized frame covering only 10% of viewport -> needs pan
    expect(
      isBoundsComfortablyVisible({ minX: 900, minY: 0, maxX: 2000, maxY: 800 }, viewport),
    ).toBe(false)
  })
})

describe("canvasSelectionReveal (Cover Rule, Containment, Guardrails, Breadcrumb)", () => {
  it("applies the Cover Rule for whole collapsed groups and drills in only when editingGroupId matches", () => {
    const e1 = makeElNode("e1", "Card Title")
    const e2 = makeElNode("e2", "Card Body")
    const group = makeGroupNode("g1", "Card Group", [e1, e2], false)
    const frame = makeFrameNode("f1", "Board Frame", [group], true)
    const tree = [frame]
    const index = buildStructuralTreeIndex(tree)
    const visibleIds = new Set([frame.id, group.id])

    // Selecting all elements of collapsed group g1 -> covered, ZERO expansions!
    const coverWhole = computeSelectionCoverAndContainment({
      tree,
      selectedElementIds: ["e1", "e2"],
      editingGroupId: null,
    })
    expect(coverWhole.coveredCollapsedNodeIds.has(group.id)).toBe(true)
    expect(coverWhole.containsSelectionCountByNodeId.size).toBe(0)

    const planWhole = planCanvasSelectionReveal({
      tree,
      structuralIndex: index,
      visibleNodeIds: visibleIds,
      selectedElementIds: ["e1", "e2"],
      editingGroupId: null,
      filterActive: false,
    })
    expect(planWhole).toEqual({
      kind: "reveal",
      targetNodeId: group.id,
      ancestorIdsToExpand: [],
    })

    // Drilling into group g1 (editingGroupId = "g1") -> expands group and targets inner element!
    const coverDrill = computeSelectionCoverAndContainment({
      tree,
      selectedElementIds: ["e1", "e2"],
      editingGroupId: "g1",
    })
    expect(coverDrill.coveredCollapsedNodeIds.size).toBe(0)
    expect(coverDrill.containsSelectionCountByNodeId.get(group.id)).toBe(2)

    const planDrill = planCanvasSelectionReveal({
      tree,
      structuralIndex: index,
      visibleNodeIds: visibleIds,
      selectedElementIds: ["e1", "e2"],
      editingGroupId: "g1",
      filterActive: false,
    })
    expect(planDrill).toEqual({
      kind: "reveal",
      targetNodeId: e1.id,
      ancestorIdsToExpand: [group.id],
    })
  })

  it("computes strict-subset containment count and batch-expands nested collapsed ancestors", () => {
    const leaf = makeElNode("e1", "Deep Leaf")
    const sib = makeElNode("e2", "Sibling")
    const inner = makeGroupNode("gInner", "Inner", [leaf, sib], false)
    const outer = makeGroupNode("gOuter", "Outer", [inner], false)
    const frame = makeFrameNode("f1", "Frame A", [outer], false)
    const tree = [frame]
    const index = buildStructuralTreeIndex(tree)
    const visibleIds = new Set([frame.id])

    const cover = computeSelectionCoverAndContainment({
      tree,
      selectedElementIds: ["e1"],
      editingGroupId: null,
    })
    expect(cover.coveredCollapsedNodeIds.size).toBe(0)
    expect(cover.containsSelectionCountByNodeId.get(frame.id)).toBe(1)

    const plan = planCanvasSelectionReveal({
      tree,
      structuralIndex: index,
      visibleNodeIds: visibleIds,
      selectedElementIds: ["e1"],
      editingGroupId: null,
      filterActive: false,
    })
    expect(plan).toEqual({
      kind: "reveal",
      targetNodeId: leaf.id,
      ancestorIdsToExpand: [frame.id, outer.id, inner.id],
    })

    expect(formatNodeBreadcrumb(leaf.id, index)).toEqual({
      shortText: "Frame A › … › Deep Leaf",
      fullText: "Frame A › Outer › Inner › Deep Leaf",
    })
  })

  it("blocks expanding huge freedraw buckets and preserves active filter when target is filtered out", () => {
    const strokes = Array.from({ length: 24 }, (_, i) => makeElNode(`s${i}`, `Stroke ${i}`))
    const freedraw = makeGroupNode("fd1", "Freehand", strokes, false, "freedraw:fd1")
    const tree = [freedraw]
    const index = buildStructuralTreeIndex(tree)

    const guarded = planCanvasSelectionReveal({
      tree,
      structuralIndex: index,
      visibleNodeIds: new Set([freedraw.id]),
      selectedElementIds: ["s3"],
      editingGroupId: null,
      filterActive: false,
    })
    expect(guarded).toEqual({
      kind: "guardrailBlocked",
      fallbackNodeId: freedraw.id,
      selectedCount: 1,
      hiddenCount: 1,
    })

    const hiddenByFilter = planCanvasSelectionReveal({
      tree,
      structuralIndex: index,
      visibleNodeIds: new Set(),
      selectedElementIds: ["s3"],
      editingGroupId: null,
      filterActive: true,
    })
    expect(hiddenByFilter).toEqual({
      kind: "hiddenByFilter",
      selectedCount: 1,
    })
  })
})

describe("SidepanelBoardLocator", () => {
  it("renders a single batched silhouette path, stride-samples large scenes, and binds click strictly to rendered IDs", () => {
    const doc = new FakeDocument()
    const elements: RawExcalidrawElement[] = [
      { id: "f1", type: "frame", x: 0, y: 0, width: 400, height: 300 },
      ...Array.from({ length: 2400 }, (_, i) => ({
        id: `el-${i}`,
        type: "rectangle",
        x: (i % 60) * 20,
        y: Math.floor(i / 60) * 20,
        width: 12,
        height: 10,
      })),
    ]
    const snap = buildBoardLocatorSnapshot({
      elements,
      appState: { scrollX: -100, scrollY: -50, width: 500, height: 300, zoom: { value: 1 } },
      selectedElementIds: ["el-500"],
      cursorElementIds: ["el-10"],
    })
    expect(snap).not.toBeNull()
    expect(snap?.framePath.startsWith("M")).toBe(true)
    // Stride sampling keeps silhouette path segments capped around <= 1200
    const segmentCount = (snap?.silhouettePath.match(/M/g) ?? []).length
    expect(segmentCount).toBeGreaterThan(0)
    expect(segmentCount).toBeLessThanOrEqual(1205)
    expect(snap?.viewportRect).not.toBeNull()
    expect(snap?.selectionRect).not.toBeNull()
    expect(snap?.cursorRect).not.toBeNull()

    const onNavigateTarget = vi.fn()
    const locator = new SidepanelBoardLocator()
    locator.update({
      ownerDocument: doc as unknown as Document,
      elements,
      appState: { scrollX: -100, scrollY: -50, width: 500, height: 300, zoom: { value: 1 } },
      selectedElementIds: ["el-500"],
      cursorElementIds: ["el-10"],
      targetElementIdsForClick: ["el-500"],
      canClickToNavigate: true,
      clickLabel: "Focus el-500",
      onNavigateTarget,
    })

    const btn = locator.element as unknown as FakeDomElement
    expect(btn).not.toBeNull()
    // Exactly 2 <path> and 3 <rect> elements inside SVG (never N rects per element!)
    expect(findElements(btn, (el) => el.tagName === "PATH")).toHaveLength(2)
    expect(findElements(btn, (el) => el.tagName === "RECT")).toHaveLength(3)

    btn.click()
    expect(onNavigateTarget).toHaveBeenCalledTimes(1)
    expect(onNavigateTarget).toHaveBeenCalledWith(["el-500"])
  })
})

describe("SidepanelFollowCanvasController", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("defaults OFF, trailing-debounces to latest target, checks authority on fire, and cancels cleanly", () => {
    let authorized = true
    const panToElements = vi.fn()
    const ctrl = new SidepanelFollowCanvasController({
      isAuthorizedForTarget: () => authorized,
      prefersReducedMotion: () => false,
      panToElements,
    })

    expect(ctrl.enabled).toBe(false)
    ctrl.schedule({ nodeId: "el:1", elementIds: ["1"], sceneKey: "s1" })
    vi.advanceTimersByTime(300)
    expect(panToElements).not.toHaveBeenCalled()

    expect(ctrl.toggle()).toBe(true)
    ctrl.schedule({ nodeId: "el:1", elementIds: ["1"], sceneKey: "s1" })
    vi.advanceTimersByTime(80)
    ctrl.schedule({ nodeId: "el:2", elementIds: ["2"], sceneKey: "s1" })
    vi.advanceTimersByTime(145)
    expect(panToElements).toHaveBeenCalledTimes(1)
    expect(panToElements).toHaveBeenLastCalledWith(["2"], {
      onlyIfOutsideViewport: true,
      animate: true,
    })

    // Authority lost before debounce expires -> skipped
    ctrl.schedule({ nodeId: "el:3", elementIds: ["3"], sceneKey: "s1" })
    authorized = false
    vi.advanceTimersByTime(150)
    expect(panToElements).toHaveBeenCalledTimes(1)

    // Cancel before fire -> skipped
    authorized = true
    ctrl.schedule({ nodeId: "el:4", elementIds: ["4"], sceneKey: "s1" })
    ctrl.cancel()
    vi.advanceTimersByTime(200)
    expect(panToElements).toHaveBeenCalledTimes(1)
    ctrl.dispose()
    expect(ctrl.enabled).toBe(false)
  })
})

describe("SidepanelSelectionPreview stale-click safety & cursor fallback", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("immediately invalidates stale preview clicks when selection changes before export resolves", async () => {
    const doc = new FakeDocument()
    const container = doc.createElement("div")
    const tree = doc.createElement("div")
    container.appendChild(tree)

    const resolvers: { second: ((svg: SVGElement | null) => void) | null } = { second: null }
    const exportSvg = vi
      .fn<(ids: readonly string[]) => Promise<SVGElement | null>>()
      .mockResolvedValueOnce(makeFakeSvg(doc, "svg-e1") as unknown as SVGElement)
      .mockImplementationOnce(
        () =>
          new Promise<SVGElement | null>((resolve) => {
            resolvers.second = resolve
          }),
      )
    const onFocusInDrawing = vi.fn()
    const preview = new SidepanelSelectionPreview()

    preview.sync({
      container: container as unknown as HTMLElement,
      insertBeforeNode: tree as unknown as HTMLElement,
      ownerDocument: doc as unknown as Document,
      selectedElementIds: ["e1"],
      selectedNodes: [makeElNode("e1", "First")],
      sceneVersion: 1,
      sceneKey: "s1",
      canFocusInDrawing: true,
      exportSvg,
      onFocusInDrawing,
    })
    vi.advanceTimersByTime(65)
    await flushAsync()

    const stage = findElements(
      preview.element as unknown as FakeDomElement,
      (el) => el.getAttribute("class") === "lmx-preview-stage",
    )[0]
    expect(stage?.children.length).toBe(1)

    // Switch to e2 — old SVG must clear immediately and clicks during pending window MUST NOT fire!
    preview.sync({
      container: container as unknown as HTMLElement,
      insertBeforeNode: tree as unknown as HTMLElement,
      ownerDocument: doc as unknown as Document,
      selectedElementIds: ["e2"],
      selectedNodes: [makeElNode("e2", "Second")],
      sceneVersion: 1,
      sceneKey: "s1",
      canFocusInDrawing: true,
      exportSvg,
      onFocusInDrawing,
    })
    expect(stage?.children.length).toBe(0)
    stage?.click()
    expect(onFocusInDrawing).not.toHaveBeenCalled()

    vi.advanceTimersByTime(65)
    stage?.click()
    expect(onFocusInDrawing).not.toHaveBeenCalled()

    // Once e2 export resolves, click fires strictly with ["e2"]!
    resolvers.second?.(makeFakeSvg(doc, "svg-e2") as unknown as SVGElement)
    await flushAsync()
    stage?.click()
    expect(onFocusInDrawing).toHaveBeenCalledTimes(1)
    expect(onFocusInDrawing).toHaveBeenCalledWith(["e2"])
  })

  it("falls back to Cursor preview at 140ms debounce when selection is empty", async () => {
    const doc = new FakeDocument()
    const container = doc.createElement("div")
    const tree = doc.createElement("div")
    container.appendChild(tree)

    const exportSvg = vi.fn(async () => makeFakeSvg(doc, "cursor-svg") as unknown as SVGElement)
    const preview = new SidepanelSelectionPreview()

    preview.sync({
      container: container as unknown as HTMLElement,
      insertBeforeNode: tree as unknown as HTMLElement,
      ownerDocument: doc as unknown as Document,
      selectedElementIds: [],
      selectedNodes: [],
      cursorNode: makeElNode("c1", "Focused Card"),
      sceneVersion: 1,
      sceneKey: "s1",
      canFocusInDrawing: true,
      exportSvg,
      onFocusInDrawing: () => {},
    })

    // Still waiting at 80ms (cursor debounce is 140ms)
    vi.advanceTimersByTime(80)
    expect(exportSvg).not.toHaveBeenCalled()

    vi.advanceTimersByTime(70)
    await flushAsync()
    expect(exportSvg).toHaveBeenCalledTimes(1)
    expect(exportSvg).toHaveBeenCalledWith(["c1"])
    const badge = findElements(
      preview.element as unknown as FakeDomElement,
      (el) => el.getAttribute("class")?.includes("lmx-preview-badge") ?? false,
    )[0]
    expect(badge?.textContent).toBe("Cursor")
  })
})
