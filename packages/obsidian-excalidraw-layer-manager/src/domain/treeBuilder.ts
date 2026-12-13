import type { ElementDTO } from "../model/entities.js"
import type { SceneIndexes } from "../model/indexes.js"
import { readLmxElementLabel, readLmxGroupLabel } from "../model/lmxMetadata.js"
import {
  type LayerNode,
  resolveRepresentativeElementId,
  type TreeBuildContext,
} from "../model/tree.js"

const makeNodeId = (prefix: string, id: string): string => `${prefix}:${id}`

const normalizeSearchSourceText = (value: string): string => {
  return value.replaceAll("\n", " ").trim()
}

const normalizeLabelText = (value: string, maxLength = 24): string => {
  const normalized = normalizeSearchSourceText(value)
  if (normalized.length <= maxLength) {
    return normalized
  }

  return `${normalized.slice(0, maxLength)}…`
}

const normalizeExplicitLabel = (value: string | undefined): string | null => {
  if (typeof value !== "string") {
    return null
  }

  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

const collectBoundTextContainerSearchFragments = (
  element: ElementDTO,
  indexes: SceneIndexes,
): readonly string[] => {
  if (element.type === "text") {
    return []
  }

  const fragments: string[] = []
  const boundTextEntries = indexes.boundTextByContainer.get(element.id) ?? []

  for (const entry of boundTextEntries) {
    if (entry.type !== "text" || !entry.text) {
      continue
    }

    const fragment = normalizeSearchSourceText(entry.text)
    if (fragment.length > 0) {
      fragments.push(fragment)
    }
  }

  return fragments
}

const getBoundTextContainerLabel = (element: ElementDTO, indexes: SceneIndexes): string | null => {
  const [firstFragment] = collectBoundTextContainerSearchFragments(element, indexes)
  return firstFragment ? normalizeLabelText(firstFragment) : null
}

const joinUniqueSearchFragments = (
  fragments: readonly (string | null | undefined)[],
): string | undefined => {
  const normalizedFragments: string[] = []
  const seen = new Set<string>()

  for (const fragment of fragments) {
    if (typeof fragment !== "string") {
      continue
    }

    const normalized = normalizeSearchSourceText(fragment)
    if (normalized.length === 0) {
      continue
    }

    const fingerprint = normalized.toLowerCase()
    if (seen.has(fingerprint)) {
      continue
    }

    seen.add(fingerprint)
    normalizedFragments.push(normalized)
  }

  return normalizedFragments.length > 0 ? normalizedFragments.join(" ") : undefined
}

const getElementSearchText = (element: ElementDTO, indexes: SceneIndexes): string | undefined => {
  return joinUniqueSearchFragments([
    readLmxElementLabel(element.customData),
    normalizeExplicitLabel(element.name),
    ...collectBoundTextContainerSearchFragments(element, indexes),
    element.type === "text" ? element.text : undefined,
  ])
}

const getElementLabel = (element: ElementDTO, indexes: SceneIndexes): string => {
  const metadataLabel = readLmxElementLabel(element.customData)
  const explicitName = normalizeExplicitLabel(element.name)

  if (element.type === "frame") {
    if (explicitName) {
      return explicitName
    }
    if (metadataLabel) {
      return metadataLabel
    }
  } else {
    if (metadataLabel) {
      return metadataLabel
    }
    if (explicitName) {
      return explicitName
    }
  }

  const boundTextLabel = getBoundTextContainerLabel(element, indexes)
  if (boundTextLabel) {
    return boundTextLabel
  }

  if (element.type === "text" && element.text) {
    return normalizeLabelText(element.text)
  }

  return element.type
}

const isBoundTextWithExistingContainer = (element: ElementDTO, indexes: SceneIndexes): boolean => {
  return element.type === "text" && !!element.containerId && indexes.byId.has(element.containerId)
}

const getPathInsideOuter = (element: ElementDTO, outerGroupId: string): readonly string[] => {
  const index = element.groupIds.lastIndexOf(outerGroupId)
  if (index <= 0) {
    return []
  }

  return [...element.groupIds.slice(0, index)].reverse()
}

const appendUniqueElementIds = (
  target: string[],
  seen: Set<string>,
  values: readonly string[],
): void => {
  for (const value of values) {
    if (seen.has(value)) {
      continue
    }
    seen.add(value)
    target.push(value)
  }
}

const collectElementIds = (
  elementId: string,
  extras: readonly ElementDTO[] | undefined,
): string[] => {
  if (!extras?.length) return [elementId]
  if (extras.length === 1) {
    const id = (extras[0] as ElementDTO).id
    return id === elementId ? [elementId] : [elementId, id]
  }

  // Preserve encounter order. Repeated IDs may still supply new search fragments.
  const ids = new Set([elementId])
  for (const entry of extras) ids.add(entry.id)
  return [...ids]
}

const makeElementNode = (
  element: ElementDTO,
  indexes: SceneIndexes,
  expandedNodeIds: ReadonlySet<string>,
): LayerNode => {
  const extras = indexes.boundTextByContainer.get(element.id)
  const elementId = element.id
  const elementIds = collectElementIds(elementId, extras)

  const isText = element.type === "text"
  const metadataLabel = readLmxElementLabel(element.customData)
  const explicitName = normalizeExplicitLabel(element.name)
  let firstBound: string | null = null
  let text = ""
  let fp0: string | null = null
  let otherFingerprints: Set<string> | null = null
  const addOne = (fragment: string | null | undefined): void => {
    if (typeof fragment !== "string") return
    const normalized = normalizeSearchSourceText(fragment)
    if (normalized.length === 0) return
    const fp = normalized.toLowerCase()
    if (fp0 === null) {
      fp0 = fp
      text = normalized
      return
    }
    if (fp0 === fp) return
    otherFingerprints ??= new Set<string>()
    if (otherFingerprints.has(fp)) return
    otherFingerprints.add(fp)
    text = text + " " + normalized
  }
  if (metadataLabel !== null && metadataLabel !== undefined) addOne(metadataLabel)
  if (explicitName !== null) addOne(explicitName)
  if (!isText && extras !== undefined) {
    for (let i = 0; i < extras.length; i += 1) {
      const entry = extras[i] as ElementDTO
      if (entry.type !== "text" || !entry.text) continue
      const fragment = normalizeSearchSourceText(entry.text)
      if (fragment.length > 0) {
        if (firstBound === null) firstBound = fragment
        addOne(fragment)
      }
    }
  }
  if (isText) addOne(element.text)
  const searchText = fp0 !== null ? text : undefined

  let label: string
  if (metadataLabel) label = metadataLabel
  else if (explicitName) label = explicitName
  else if (firstBound) label = normalizeLabelText(firstBound)
  else if (isText && element.text) label = normalizeLabelText(element.text)
  else label = element.type

  const nodeId = "el:" + elementId
  const node: { -readonly [K in keyof LayerNode]: LayerNode[K] } = {
    id: nodeId,
    type: "element",
    elementIds,
    primaryElementId: elementId,
    children: [],
    canExpand: false,
    isExpanded: expandedNodeIds.has(nodeId),
    groupId: null,
    frameId: element.frameId,
    label,
  }
  if (searchText) node.searchText = searchText
  return node
}

const isUngroupedFreedraw = (element: ElementDTO): boolean => {
  return element.type === "freedraw" && element.groupIds.length === 0
}

const makeFreedrawBucketNode = (elements: readonly ElementDTO[]): LayerNode => {
  const elementIds = elements.map((element) => element.id)
  const primaryElementId = elements[0]?.id ?? "freedraw"
  const frameId = elements[0]?.frameId ?? null
  const stableBucketKey = [...elementIds].sort().join("|")
  const bucketId = makeNodeId("freedraw", stableBucketKey)

  return {
    id: bucketId,
    type: "freedrawBucket",
    elementIds,
    primaryElementId,
    children: [],
    canExpand: false,
    isExpanded: false,
    groupId: null,
    frameId,
    label: `freedraw (${elementIds.length})`,
  }
}

interface MutableGroupNode {
  readonly kind: "mutableGroup"
  readonly id: string
  readonly groupId: string
  readonly frameId: string | null
  readonly label: string
  readonly isExpanded: boolean
  readonly children: GroupChildNode[]
}

type GroupChildNode = MutableGroupNode | LayerNode

interface MutableGroupNodeInput {
  readonly id: string
  readonly groupId: string
  readonly frameId: string | null
  readonly expandedNodeIds: ReadonlySet<string>
}

const createMutableGroupNode = (input: MutableGroupNodeInput): MutableGroupNode => ({
  kind: "mutableGroup",
  id: input.id,
  groupId: input.groupId,
  frameId: input.frameId,
  label: input.groupId,
  isExpanded: input.expandedNodeIds.has(input.id),
  children: [],
})

const isMutableGroupNode = (node: GroupChildNode): node is MutableGroupNode => {
  return "kind" in node && node.kind === "mutableGroup"
}

const readGroupLabelFromMembers = (
  groupId: string,
  primaryElementId: string,
  elementIds: readonly string[],
  indexes: SceneIndexes,
): string | null => {
  const candidateIds = [primaryElementId, ...elementIds.filter((id) => id !== primaryElementId)]

  for (const elementId of candidateIds) {
    const candidate = indexes.byId.get(elementId)
    if (!candidate) {
      continue
    }

    const metadataLabel = readLmxGroupLabel(candidate.customData, groupId)
    if (metadataLabel) {
      return metadataLabel
    }
  }

  return null
}

const resolveGroupLabel = (
  defaultLabel: string,
  groupId: string,
  primaryElementId: string,
  elementIds: readonly string[],
  indexes: SceneIndexes,
): string => {
  const metadataLabel = readGroupLabelFromMembers(groupId, primaryElementId, elementIds, indexes)
  if (metadataLabel) {
    return metadataLabel
  }

  const representative = indexes.byId.get(primaryElementId)
  const fallbackName = normalizeExplicitLabel(representative?.name)
  if (fallbackName) {
    return fallbackName
  }

  return defaultLabel
}

const finalizeMutableGroupNode = (node: MutableGroupNode, indexes: SceneIndexes): LayerNode => {
  const finalizedChildren: LayerNode[] = []
  const elementIds: string[] = []
  const seenElementIds = new Set<string>()
  let primaryElementId = node.groupId

  for (const child of node.children) {
    const finalized = isMutableGroupNode(child) ? finalizeMutableGroupNode(child, indexes) : child
    finalizedChildren.push(finalized)

    if (primaryElementId === node.groupId) {
      primaryElementId = finalized.primaryElementId
    }

    appendUniqueElementIds(elementIds, seenElementIds, finalized.elementIds)
  }

  return {
    id: node.id,
    type: "group",
    elementIds,
    primaryElementId,
    children: finalizedChildren,
    canExpand: finalizedChildren.length > 0,
    isExpanded: node.isExpanded,
    groupId: node.groupId,
    frameId: node.frameId,
    label: resolveGroupLabel(node.label, node.groupId, primaryElementId, elementIds, indexes),
  }
}

const getContainerFrameId = (members: readonly ElementDTO[]): string | null => {
  let frameId: string | null | undefined

  for (const member of members) {
    if (frameId === undefined) {
      frameId = member.frameId
      continue
    }

    if (frameId !== member.frameId) {
      return null
    }
  }

  return frameId ?? null
}

const buildMaxGroupNode = (
  outerGroupId: string,
  members: readonly ElementDTO[],
  context: TreeBuildContext,
  indexes: SceneIndexes,
  lastPositionById: ReadonlyMap<string, number> | undefined,
): LayerNode | null => {
  const containerFrameId = getContainerFrameId(members)
  const rootId = makeNodeId("group", outerGroupId)
  const root = createMutableGroupNode({
    id: rootId,
    groupId: outerGroupId,
    frameId: containerFrameId,
    expandedNodeIds: context.expandedNodeIds,
  })

  const groupsById = new Map<string, MutableGroupNode>()
  groupsById.set(rootId, root)

  // With repeated IDs, main ranks by the last occurrence and keeps ties stable.
  const ranked =
    lastPositionById &&
    [...members].sort(
      (left, right) =>
        (lastPositionById.get(right.id) ?? right.zIndex) -
        (lastPositionById.get(left.id) ?? left.zIndex),
    )
  for (let i = 0; i < members.length; i += 1) {
    const member = (ranked ? ranked[i] : members[members.length - 1 - i]) as ElementDTO
    if (isBoundTextWithExistingContainer(member, indexes)) {
      continue
    }

    const pathInsideOuter = getPathInsideOuter(member, outerGroupId)
    let parent = root
    let pathPrefix = outerGroupId

    for (const groupId of pathInsideOuter) {
      pathPrefix = `${pathPrefix}/${groupId}`
      const childId = makeNodeId("group", pathPrefix)
      let child = groupsById.get(childId)

      if (!child) {
        child = createMutableGroupNode({
          id: childId,
          groupId,
          frameId: containerFrameId,
          expandedNodeIds: context.expandedNodeIds,
        })
        groupsById.set(childId, child)
        parent.children.push(child)
      }

      parent = child
    }

    parent.children.push(makeElementNode(member, indexes, context.expandedNodeIds))
  }

  const finalized = finalizeMutableGroupNode(root, indexes)
  if (finalized.elementIds.length === 0) {
    return null
  }

  return finalized
}

interface FrameBucket {
  readonly frame: ElementDTO
  readonly children: LayerNode[]
}

type TopLevelEntry =
  | {
      readonly kind: "frame"
      readonly frameId: string
    }
  | {
      readonly kind: "node"
      readonly node: LayerNode
    }

const makeFrameNode = (
  frame: ElementDTO,
  childNodes: readonly LayerNode[],
  expandedNodeIds: ReadonlySet<string>,
  indexes: SceneIndexes,
): LayerNode => {
  const nodeId = makeNodeId("frame", frame.id)
  const isExpanded = expandedNodeIds.has(nodeId)

  const elementIds = [frame.id]
  const seenElementIds = new Set<string>(elementIds)
  for (const child of childNodes) {
    appendUniqueElementIds(elementIds, seenElementIds, child.elementIds)
  }

  const searchText = getElementSearchText(frame, indexes)

  return {
    id: nodeId,
    type: "frame",
    elementIds,
    primaryElementId: frame.id,
    children: [...childNodes],
    canExpand: childNodes.length > 0,
    isExpanded,
    groupId: null,
    frameId: null,
    label: getElementLabel(frame, indexes),
    ...(searchText ? { searchText } : {}),
  }
}

// Size alone is insufficient: callers supply elements and indexes separately.
// Matching every input ID to the map's distinct keys proves positional tracking safe.
const hasIndexedUniqueIds = (source: readonly ElementDTO[], indexes: SceneIndexes): boolean => {
  if (indexes.byId.size !== source.length) return false
  let i = 0
  for (const id of indexes.byId.keys()) {
    if (source[i++]?.id !== id) return false
  }
  return true
}

const orderByZ = (source: readonly ElementDTO[]): ElementDTO[] => {
  const count = source.length
  const zs = new Float64Array(count)
  let sortedAlready = true
  for (let i = 0; i < count; i += 1) {
    const z = (source[i] as ElementDTO).zIndex
    zs[i] = z
    if (i > 0 && !((zs[i - 1] as number) <= z)) sortedAlready = false
  }
  const ordered: ElementDTO[] = new Array<ElementDTO>(count)
  if (sortedAlready) {
    for (let i = 0; i < count; i += 1) ordered[i] = source[i] as ElementDTO
  } else {
    const idx = new Int32Array(count)
    for (let i = 0; i < count; i += 1) idx[i] = i
    idx.sort((a, b) => {
      const za = zs[a] as number
      const zb = zs[b] as number
      if (za === zb) return a - b
      return za - zb
    })
    for (let i = 0; i < count; i += 1) ordered[i] = source[idx[i] as number] as ElementDTO
  }
  return ordered
}

interface OuterGroup {
  readonly id: string
  readonly members: ElementDTO[]
  readonly positions: number[]
}

const indexTreeStructure = (ordered: readonly ElementDTO[], unique: boolean) => {
  const frameBuckets = new Map<string, FrameBucket>()
  const groups = new Map<string, OuterGroup>()
  const groupAt = new Array<OuterGroup | undefined>(ordered.length)
  const lastGroupById = unique ? undefined : new Map<string, OuterGroup>()
  const lastPositionById = unique ? undefined : new Map<string, number>()

  for (let index = 0; index < ordered.length; index += 1) {
    const element = ordered[index] as ElementDTO
    lastPositionById?.set(element.id, index)
    if (element.type === "frame") {
      frameBuckets.set(element.id, { frame: element, children: [] })
      continue
    }

    if (element.groupIds.length === 0) continue
    const id = element.groupIds[element.groupIds.length - 1]
    if (!id) continue
    let group = groups.get(id)
    if (!group) {
      group = { id, members: [], positions: [] }
      groups.set(id, group)
    }
    group.members.push(element)
    group.positions.push(index)
    // Repeated IDs use the last grouped occurrence, even if a later one is loose.
    if (lastGroupById) lastGroupById.set(element.id, group)
    else groupAt[index] = group
  }
  return { frameBuckets, groupAt, lastGroupById, lastPositionById }
}

/**
 * Derives the authoritative full structural tree from scene truth.
 * Visibility/filtering must be projected from this result rather than redefining ownership.
 */
export const buildLayerTree = (
  context: TreeBuildContext,
  indexes: SceneIndexes,
): readonly LayerNode[] => {
  const source = context.elements
  const count = source.length
  const ordered = orderByZ(source)
  const unique = hasIndexedUniqueIds(source, indexes)
  const { frameBuckets, groupAt, lastGroupById, lastPositionById } = indexTreeStructure(
    ordered,
    unique,
  )

  const processed = unique ? new Uint8Array(count) : new Set<string>()
  const wasProcessed = (index: number, element: ElementDTO): boolean =>
    processed instanceof Set ? processed.has(element.id) : processed[index] === 1
  const mark = (index: number, element: ElementDTO): void => {
    if (processed instanceof Set) processed.add(element.id)
    else processed[index] = 1
  }
  const topLevelEntries: TopLevelEntry[] = []

  const placeNode = (node: LayerNode): void => {
    if (node.type === "group") {
      if (node.frameId && frameBuckets.has(node.frameId)) {
        frameBuckets.get(node.frameId)?.children.push(node)
        return
      }

      topLevelEntries.push({ kind: "node", node })
      return
    }

    const representative = indexes.byId.get(resolveRepresentativeElementId(node))
    const representativeFrameId = representative?.frameId ?? node.frameId

    if (representativeFrameId && frameBuckets.has(representativeFrameId)) {
      frameBuckets.get(representativeFrameId)?.children.push(node)
      return
    }

    topLevelEntries.push({ kind: "node", node })
  }

  for (let index = ordered.length - 1; index >= 0; index -= 1) {
    const element = ordered[index]
    if (!element || wasProcessed(index, element)) {
      continue
    }

    if (isBoundTextWithExistingContainer(element, indexes)) {
      mark(index, element)
      continue
    }

    if (element.type === "frame") {
      mark(index, element)
      if (frameBuckets.has(element.id)) {
        topLevelEntries.push({
          kind: "frame",
          frameId: element.id,
        })
      }
      continue
    }

    const group = lastGroupById ? lastGroupById.get(element.id) : groupAt[index]
    if (group) {
      const { id, members, positions } = group
      for (let i = 0; i < positions.length; i += 1) {
        mark(positions[i] as number, members[i] as ElementDTO)
      }

      const groupNode = buildMaxGroupNode(id, members, context, indexes, lastPositionById)
      if (groupNode) {
        placeNode(groupNode)
      }
      continue
    }

    if (context.groupFreedraw && isUngroupedFreedraw(element)) {
      const bucketMembers: ElementDTO[] = []

      for (let cursor = index; cursor >= 0; cursor -= 1) {
        const candidate = ordered[cursor]
        if (!candidate || wasProcessed(cursor, candidate)) {
          break
        }

        if (!isUngroupedFreedraw(candidate)) {
          break
        }

        if (candidate.frameId !== element.frameId) {
          break
        }

        bucketMembers.push(candidate)
      }

      // Collect before marking: repeated IDs in the same bucket are retained.
      for (let i = 0; i < bucketMembers.length; i += 1) {
        mark(index - i, bucketMembers[i] as ElementDTO)
      }
      if (bucketMembers.length > 0) {
        placeNode(makeFreedrawBucketNode(bucketMembers))
      }
      continue
    }

    mark(index, element)
    placeNode(makeElementNode(element, indexes, context.expandedNodeIds))
  }

  const topLevelNodes: LayerNode[] = []
  for (const entry of topLevelEntries) {
    if (entry.kind === "frame") {
      const bucket = frameBuckets.get(entry.frameId)
      if (!bucket) {
        continue
      }

      topLevelNodes.push(
        makeFrameNode(bucket.frame, bucket.children, context.expandedNodeIds, indexes),
      )
      continue
    }

    topLevelNodes.push(entry.node)
  }

  return topLevelNodes
}
