import { describe, expect, it } from "vitest"

import { buildLayerTree } from "../src/domain/treeBuilder.js"
import { buildSceneIndexes } from "../src/model/indexes.js"
import { makeElement, makeSnapshot } from "./testFixtures.js"

const buildTree = (elements: ReturnType<typeof makeElement>[]) => {
  const snapshot = makeSnapshot(elements)
  return buildLayerTree(
    {
      elements: snapshot.elements,
      expandedNodeIds: new Set<string>(),
      groupFreedraw: false,
    },
    buildSceneIndexes(snapshot),
  )
}

describe("tree builder naming contract", () => {
  it("uses native frame name ahead of a legacy LMX frame label", () => {
    const tree = buildTree([
      makeElement({
        id: "F",
        type: "frame",
        name: "Native frame",
        customData: {
          lmx: {
            label: "Legacy LMX frame",
          },
        },
      }),
    ])

    expect(tree).toHaveLength(1)
    expect(tree[0]?.type).toBe("frame")
    expect(tree[0]?.label).toBe("Native frame")
  })

  it("keeps a legacy LMX frame label as fallback when native name is absent", () => {
    const tree = buildTree([
      makeElement({
        id: "F",
        type: "frame",
        customData: {
          lmx: {
            label: "Legacy frame",
          },
        },
      }),
    ])

    expect(tree[0]?.label).toBe("Legacy frame")
  })
})

describe("bound text membership", () => {
  const bound = (id: string, text: string, zIndex: number, containerId = "c") =>
    makeElement({ id, type: "text", text, zIndex, containerId })

  it.each([0, 1, 2, 3, 1024])("preserves encounter order with %i distinct entries", (size) => {
    const entries = Array.from({ length: size }, (_, i) => bound(`t${i}`, `Line\n${i}`, size - i))
    const [node] = buildTree([makeElement({ id: "c" }), ...entries])
    expect(node?.elementIds).toEqual(["c", ...entries.map((entry) => entry.id)])
    expect(node?.label).toBe(size ? "Line 0" : "rectangle")
    if (!size) expect(node).not.toHaveProperty("searchText")
    else expect(node?.searchText).toBe(entries.map((_, i) => `Line ${i}`).join(" "))
  })

  it("keeps text even when the sole bound ID equals the container ID", () => {
    const [node] = buildTree([bound("c", "Alias", 0), makeElement({ id: "c", zIndex: 1 })])
    expect(node?.elementIds).toEqual(["c"])
    expect(node?.searchText).toBe("Alias")
  })

  it("deduplicates child IDs independently of fragments and keeps frame aliases out of the closure", () => {
    const [frame] = buildTree([
      makeElement({ id: "f", type: "frame", name: "Board" }),
      makeElement({ id: "c", frameId: "f" }),
      bound("direct", "Alias", 7, "f"),
      bound("a", " ", 6),
      bound("b", "Alpha\nBeta", 5),
      bound("a", "Gamma", 4),
      bound("d", " ALPHA beta ", 3),
      bound("e", "gAmMa", 2),
      bound("b", "Delta", 1),
    ])
    expect(frame?.searchText).toBe("Board Alias")
    expect(frame?.elementIds).toEqual(["f", "c", "a", "b", "d", "e"])
    expect(frame?.children[0]).toMatchObject({
      label: "Alpha Beta",
      searchText: "Alpha Beta Gamma Delta",
      elementIds: ["c", "a", "b", "d", "e"],
    })
  })

  it("ignores late aliases of metadata, name and early fragments but not new text on a repeated ID", () => {
    const entries = Array.from({ length: 128 }, (_, i) => bound(`t${i}`, `Line ${i}`, i))
    const [node] = buildTree([
      makeElement({ id: "c", name: "Name", customData: { lmx: { label: "Label" } } }),
      ...entries,
      bound("c", " LABEL ", -1),
      bound("x", "NAME", -2),
      bound("t0", "line\n0", -3),
      bound("x", "Last", -4),
    ])
    expect(node?.label).toBe("Label")
    expect(node?.elementIds).toEqual(["c", ...entries.map((e) => e.id), "x"])
    expect(node?.searchText).toBe(
      ["Label", "Name", ...entries.map((e) => e.text), "Last"].join(" "),
    )
  })
})
