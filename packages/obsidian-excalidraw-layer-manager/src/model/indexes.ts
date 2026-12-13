import type { ElementDTO } from "./entities.js"
import type { SceneSnapshot } from "./snapshot.js"

export interface SceneIndexes {
  readonly byId: ReadonlyMap<string, ElementDTO>
  readonly boundTextByContainer: ReadonlyMap<string, readonly ElementDTO[]>
  readonly elementsByFrameId: ReadonlyMap<string | null, readonly ElementDTO[]>
  readonly elementsByGroupId: ReadonlyMap<string, readonly ElementDTO[]>
}

const pushMapArray = <K, V>(map: Map<K, V[]>, key: K, value: V): void => {
  const current = map.get(key)
  if (current) {
    current.push(value)
    return
  }
  map.set(key, [value])
}

const isBoundText = (element: ElementDTO): boolean => {
  return element.type === "text" && typeof element.containerId === "string"
}

export const buildSceneIndexes = (snapshot: SceneSnapshot): SceneIndexes => {
  const byId = new Map<string, ElementDTO>()
  const boundTextByContainer = new Map<string, ElementDTO[]>()
  const elementsByFrameId = new Map<string | null, ElementDTO[]>()
  const elementsByGroupId = new Map<string, ElementDTO[]>()

  const els = snapshot.elements
  let lastFrameKey: string | null | undefined = undefined
  let lastFrameArr: ElementDTO[] | undefined
  for (let i = 0; i < els.length; i += 1) {
    const element = els[i] as ElementDTO
    byId.set(element.id, element)

    if (element.containerId && isBoundText(element)) {
      pushMapArray(boundTextByContainer, element.containerId, element)
    }

    const fk = element.frameId
    if (lastFrameArr !== undefined && fk === lastFrameKey) {
      lastFrameArr.push(element)
    } else {
      let arr = elementsByFrameId.get(fk)
      if (arr === undefined) {
        arr = [element]
        elementsByFrameId.set(fk, arr)
      } else arr.push(element)
      lastFrameKey = fk
      lastFrameArr = arr
    }

    const gids = element.groupIds
    for (let j = 0; j < gids.length; j += 1) {
      pushMapArray(elementsByGroupId, gids[j] as string, element)
    }
  }

  return {
    byId,
    boundTextByContainer,
    elementsByFrameId,
    elementsByGroupId,
  }
}
