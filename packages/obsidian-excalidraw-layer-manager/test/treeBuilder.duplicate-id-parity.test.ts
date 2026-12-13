import { expect, it } from "vitest"

import { buildLayerTree } from "../src/domain/treeBuilder.js"
import type { ElementDTO } from "../src/model/entities.js"
import { buildSceneIndexes } from "../src/model/indexes.js"
import { makeElement, makeSnapshot } from "./testFixtures.js"

const tree = (elements: ElementDTO[], indexed = elements) =>
  buildLayerTree(
    { elements, groupFreedraw: true, expandedNodeIds: new Set(["el:x", "group:G", "frame:F"]) },
    buildSceneIndexes(makeSnapshot(indexed)),
  )

const x = (zIndex: number, name: string, groupIds: string[] = []) =>
  makeElement({ id: "x", zIndex, name, groupIds })

// Full trees recorded from main at 9e08a00f, not from the optimized builder.
it("ungrouped duplicate selects the higher z occurrence, not the last indexed value", () => {
  expect(tree([x(1, "front"), x(0, "back")])).toMatchSnapshot()
})

it("equal map size from different inputs is not a uniqueness proof", () => {
  const repeated = x(0, "same reference")
  expect(tree([repeated, repeated], [repeated, makeElement({ id: "other" })])).toMatchSnapshot()
})

it("group children use last position by ID and stable order among repeated IDs", () => {
  const a = x(4, "front", ["G"])
  const b = x(0, "back", ["G"])
  const middle = makeElement({ id: "m", zIndex: 2, groupIds: ["G"] })
  expect(tree([a, middle, b])).toMatchSnapshot()
})

it("ungrouped occurrence uses the ID's last outer group, even across groups", () => {
  expect(
    tree([x(2, "loose"), x(1, "second group", ["G"]), x(0, "first group", ["H"])]),
  ).toMatchSnapshot()
})

it("freedraw collects adjacent duplicates before marking the bucket's IDs processed", () => {
  const stroke = (zIndex: number) => makeElement({ id: "x", type: "freedraw", zIndex })
  expect(
    tree([stroke(0), makeElement({ id: "separator", zIndex: 1 }), stroke(2), stroke(3)]),
  ).toMatchSnapshot()
})

it("selects the later duplicate at equal z even when the source needs sorting", () => {
  const behind = makeElement({ id: "y", zIndex: 0 })
  const elements = [x(2, "first"), behind, x(2, "second")]
  expect(tree(elements)).toMatchObject([
    { primaryElementId: "x", label: "second" },
    { primaryElementId: "y" },
  ])
})

it("uses the frontmost duplicate frame and places its group exactly once", () => {
  const frame = (zIndex: number, name: string) =>
    makeElement({ type: "frame", id: "F", zIndex, name })
  const child = makeElement({ id: "x", zIndex: 2, frameId: "F", groupIds: ["G"] })
  expect(tree([frame(1, "front"), child, frame(0, "back")])).toMatchObject([
    {
      id: "frame:F",
      label: "front",
      elementIds: ["F", "x"],
      children: [{ id: "group:G", children: [{ primaryElementId: "x" }] }],
    },
  ])
})
