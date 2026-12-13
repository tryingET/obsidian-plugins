import type { ElementDTO } from "../model/entities.js"
import type { LayerManagerSettings } from "../model/settings.js"

const MAX_CUSTOM_DATA_DEPTH = 8

const isPlainRecord = (value: unknown): value is Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false
  }
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

const areCustomDataValuesEqual = (left: unknown, right: unknown, depth: number): boolean => {
  if (Object.is(left, right)) {
    return true
  }
  if (depth >= MAX_CUSTOM_DATA_DEPTH) {
    return false
  }
  if (!left || !right || typeof left !== "object" || typeof right !== "object") {
    return false
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
      return false
    }
    for (let i = 0; i < left.length; i += 1) {
      if (!areCustomDataValuesEqual(left[i], right[i], depth + 1)) {
        return false
      }
    }
    return true
  }
  if (!isPlainRecord(left) || !isPlainRecord(right)) {
    return false
  }
  const leftKeys = Object.keys(left)
  const rightKeys = Object.keys(right)
  if (leftKeys.length !== rightKeys.length) {
    return false
  }
  for (const key of leftKeys) {
    if (!Object.hasOwn(right, key)) {
      return false
    }
    if (!areCustomDataValuesEqual(left[key], right[key], depth + 1)) {
      return false
    }
  }
  return true
}

const areStringArraysEqual = (left: readonly string[], right: readonly string[]): boolean => {
  if (left === right) {
    return true
  }
  if (left.length !== right.length) {
    return false
  }
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) {
      return false
    }
  }
  return true
}

export const areNormalizedElementsEqual = (
  previous: readonly ElementDTO[],
  next: readonly ElementDTO[],
): boolean => {
  if (previous === next) {
    return true
  }
  if (previous.length !== next.length) {
    return false
  }
  for (let i = 0; i < previous.length; i += 1) {
    const a = previous[i]
    const b = next[i]
    if (!a || !b) {
      return false
    }
    if (
      a.id !== b.id ||
      a.type !== b.type ||
      a.zIndex !== b.zIndex ||
      a.frameId !== b.frameId ||
      a.containerId !== b.containerId ||
      a.opacity !== b.opacity ||
      a.locked !== b.locked ||
      a.isDeleted !== b.isDeleted ||
      a.name !== b.name ||
      a.text !== b.text ||
      !areStringArraysEqual(a.groupIds, b.groupIds) ||
      !areCustomDataValuesEqual(a.customData, b.customData, 0)
    ) {
      return false
    }
  }
  return true
}

export const areLayerManagerSettingsEqual = (
  previous: LayerManagerSettings,
  next: LayerManagerSettings,
): boolean => {
  return previous.groupFreedraw === next.groupFreedraw && previous.debug === next.debug
}

export const areStringSetsEqual = (
  previous: ReadonlySet<string>,
  next: ReadonlySet<string>,
): boolean => {
  if (previous === next) {
    return true
  }
  if (previous.size !== next.size) {
    return false
  }
  for (const id of previous) {
    if (!next.has(id)) {
      return false
    }
  }
  return true
}
