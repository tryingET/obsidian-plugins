import type { LayerNode } from "../../../model/tree.js"
import {
  isDestinationFrameCompatible,
  isPresetFrameCompatible,
  isRootFrameCompatible,
  projectQuickMoveDestination,
  projectQuickMoveDestinations,
  rankGroupReparentPresetsByCompatibility,
  rankQuickMoveDestinationsByCompatibility,
  type SidepanelQuickMoveDestinationProjection,
} from "../quickmove/destinationProjection.js"
import type { GroupReparentPreset, SharedFrameResolution } from "../quickmove/presetHelpers.js"
import type { LastQuickMoveDestination } from "../quickmove/quickMovePersistenceService.js"
import {
  resolveStructuralSelectionIssue,
  type StructuralMoveSelection,
} from "../selection/structuralMoveSelection.js"

interface SidepanelQuickMoveSelection {
  readonly elementIds: readonly string[]
  readonly nodes: readonly LayerNode[]
  readonly frameResolution: SharedFrameResolution
  readonly structuralMove?: StructuralMoveSelection | null
}

interface SidepanelQuickMoveReviewScope {
  readonly active: boolean
  readonly matchingRowCount: number
  readonly contextRowCount: number
}

export interface SidepanelMountedQuickMoveControls {
  readonly container: HTMLDivElement
  readonly hasActions: boolean
  readonly reviewScopeActive: boolean
  readonly destinationProjection: SidepanelQuickMoveDestinationProjection
  readonly lastQuickMoveDestination: LastQuickMoveDestination | null
  readonly recentQuickMoveDestinations: readonly LastQuickMoveDestination[]
  hasSelection: boolean
  frameOk: boolean
  frameId: string | null
  selectionIssue: string | null
  readonly rootButton: HTMLButtonElement | null
  readonly canPatchDisabledInPlace: boolean
  readonly presetSelect: HTMLSelectElement | null
  readonly presetSelectCompatibleCount: number
  readonly presetSelectDefaultValue: string
  readonly syncDropdownApplyState: ((nextSelectionIssue: string | null) => void) | null
}

interface SidepanelQuickMoveRenderInput {
  readonly container: HTMLElement
  readonly ownerDocument: Document
  readonly hasActions: boolean
  readonly selection: SidepanelQuickMoveSelection
  readonly reviewScope: SidepanelQuickMoveReviewScope
  readonly destinationProjection: SidepanelQuickMoveDestinationProjection
  readonly lastQuickMoveDestination: LastQuickMoveDestination | null
  readonly recentQuickMoveDestinations: readonly LastQuickMoveDestination[]
  readonly quickPresetInlineMax: number
  readonly lastMoveLabelMax: number
  readonly showShortcutHints?: boolean
  readonly existingRow?: HTMLDivElement | null
  readonly createToolbarButton: (
    ownerDocument: Document,
    label: string,
    action: () => Promise<unknown>,
  ) => HTMLButtonElement
  readonly onMoveSelectionToRoot: (targetFrameId: string | null) => Promise<void>
  readonly onApplyGroupPreset: (preset: GroupReparentPreset) => Promise<void>
  readonly onNotify: (message: string) => void
  readonly onMountedControls?: (controls: SidepanelMountedQuickMoveControls) => void
}

interface SidepanelQuickMoveRenderState {
  readonly hasSelection: boolean
  readonly frameResolution: SharedFrameResolution
  readonly selectionIssue: string | null
}

interface QuickMoveShortcutTarget {
  readonly digit: number
  readonly destination: LastQuickMoveDestination
}

interface QuickMoveShortcutResolutionInput {
  readonly frameResolution: SharedFrameResolution
  readonly topLevelPresets: readonly GroupReparentPreset[]
  readonly lastQuickMoveDestination: LastQuickMoveDestination | null
  readonly recentQuickMoveDestinations: readonly LastQuickMoveDestination[]
  readonly quickPresetInlineMax: number
}

const RECENT_TARGET_BUTTON_MAX = 2
const QUICK_MOVE_SHORTCUT_LIMIT = 10

const styleQuickMoveButton = (
  button: HTMLButtonElement,
  tone: "neutral" | "primary" = "neutral",
): void => {
  button.setAttribute?.("class", tone === "primary" ? "lmx-btn lmx-btn--primary" : "lmx-btn")
  button.style.position = "relative"
  button.style.fontSize = "11px"
  button.style.lineHeight = "1.2"
  button.style.minHeight = "20px"
  button.style.padding = "2px 7px"
  button.style.borderRadius = "5px"
  button.style.border = "1px solid var(--background-modifier-border, rgba(120,120,120,0.18))"
  button.style.boxShadow = "none"
  button.style.maxWidth = "100%"
  button.style.whiteSpace = "normal"
  button.style.overflowWrap = "anywhere"
  button.style.height = "auto"
  button.style.background =
    tone === "primary"
      ? "var(--background-secondary-alt, rgba(120,120,120,0.1))"
      : "var(--background-primary-alt, rgba(120,120,120,0.04))"
}

const styleQuickMoveSelect = (select: HTMLSelectElement, maxWidthPx: number): void => {
  select.setAttribute?.("class", "lmx-select")
  select.style.fontSize = "11px"
  select.style.minHeight = "20px"
  select.style.padding = "1px 4px"
  select.style.maxWidth = `${maxWidthPx}px`
  select.style.borderRadius = "5px"
  select.style.border = "1px solid var(--background-modifier-border, rgba(120,120,120,0.18))"
  select.style.boxShadow = "none"
  select.style.background = "var(--background-primary, transparent)"
}

const createQuickMoveButton = (
  input: SidepanelQuickMoveRenderInput,
  label: string,
  action: () => Promise<unknown>,
  tone: "neutral" | "primary" = "neutral",
): HTMLButtonElement => {
  const button = input.createToolbarButton(input.ownerDocument, label, action)
  styleQuickMoveButton(button, tone)
  return button
}

const toQuickMoveDestinationKey = (destination: LastQuickMoveDestination): string => {
  return destination.kind === "root"
    ? `root:${JSON.stringify(destination.targetFrameId)}`
    : `preset:${destination.preset.key}`
}

const appendUniqueQuickMoveDestination = (
  target: LastQuickMoveDestination[],
  seenKeys: Set<string>,
  destination: LastQuickMoveDestination,
): void => {
  const destinationKey = toQuickMoveDestinationKey(destination)
  if (seenKeys.has(destinationKey)) {
    return
  }

  seenKeys.add(destinationKey)
  target.push(destination)
}

export const resolveQuickMoveShortcutTargets = (
  input: QuickMoveShortcutResolutionInput,
): readonly QuickMoveShortcutTarget[] => {
  const rankedTopLevelPresets = rankGroupReparentPresetsByCompatibility(
    input.topLevelPresets,
    input.frameResolution,
  )
  const inlinePresets =
    rankedTopLevelPresets.length <= input.quickPresetInlineMax ? rankedTopLevelPresets : []
  const recentPresetDestinations = rankQuickMoveDestinationsByCompatibility(
    input.recentQuickMoveDestinations
      .filter(
        (destination): destination is Extract<LastQuickMoveDestination, { kind: "preset" }> => {
          return destination.kind === "preset"
        },
      )
      .filter((destination) => {
        const lastDestination = input.lastQuickMoveDestination
        if (!lastDestination || lastDestination.kind !== "preset") {
          return true
        }

        return !isSameDestination(destination, lastDestination)
      }),
    input.frameResolution,
  ).slice(0, RECENT_TARGET_BUTTON_MAX)

  const destinations: LastQuickMoveDestination[] = []
  const seenKeys = new Set<string>()

  appendUniqueQuickMoveDestination(destinations, seenKeys, {
    kind: "root",
    targetFrameId: input.frameResolution.frameId,
  })

  if (input.lastQuickMoveDestination?.kind === "preset") {
    appendUniqueQuickMoveDestination(destinations, seenKeys, input.lastQuickMoveDestination)
  }

  for (const destination of recentPresetDestinations) {
    appendUniqueQuickMoveDestination(destinations, seenKeys, destination)
  }

  for (const preset of inlinePresets) {
    appendUniqueQuickMoveDestination(destinations, seenKeys, {
      kind: "preset",
      preset,
    })
  }

  return destinations.slice(0, QUICK_MOVE_SHORTCUT_LIMIT).map((destination, index) => ({
    digit: index,
    destination,
  }))
}

const resolveQuickMoveShortcutDigit = (
  targets: readonly QuickMoveShortcutTarget[],
  destination: LastQuickMoveDestination,
): number | null => {
  return targets.find((target) => isSameDestination(target.destination, destination))?.digit ?? null
}

const appendShortcutBadge = (button: HTMLButtonElement, digit: number): void => {
  const badge = button.ownerDocument.createElement("span")
  badge.textContent = `${digit}`
  badge.ariaHidden = "true"
  badge.style.position = "absolute"
  badge.style.top = "-5px"
  badge.style.right = "-5px"
  badge.style.display = "inline-flex"
  badge.style.alignItems = "center"
  badge.style.justifyContent = "center"
  badge.style.minWidth = "12px"
  badge.style.height = "12px"
  badge.style.padding = "0 2px"
  badge.style.borderRadius = "999px"
  badge.style.border = "1px solid var(--background-modifier-border, rgba(120,120,120,0.28))"
  badge.style.background = "var(--background-primary, rgba(24,24,24,0.95))"
  badge.style.color = "var(--text-muted, inherit)"
  badge.style.fontSize = "8px"
  badge.style.fontWeight = "700"
  badge.style.lineHeight = "1"
  badge.style.pointerEvents = "none"
  button.appendChild(badge)
}

const decorateQuickMoveButtonWithShortcut = (
  input: SidepanelQuickMoveRenderInput,
  button: HTMLButtonElement,
  targets: readonly QuickMoveShortcutTarget[],
  destination: LastQuickMoveDestination,
): void => {
  const digit = resolveQuickMoveShortcutDigit(targets, destination)
  if (digit === null) {
    return
  }
  ;(
    button as HTMLButtonElement & { __lmxQuickMoveShortcutDigit?: number }
  ).__lmxQuickMoveShortcutDigit = digit

  if (!input.showShortcutHints) {
    return
  }

  appendShortcutBadge(button, digit)
}

const describeRootDestination = (
  destination: Extract<LastQuickMoveDestination, { readonly kind: "root" }>,
  frameLabelById: ReadonlyMap<string, string>,
): string => {
  if (!destination.targetFrameId) {
    return "Canvas root"
  }

  const frameLabel = frameLabelById.get(destination.targetFrameId) ?? destination.targetFrameId
  return `Frame root: ${frameLabel}`
}

const describeFrameSurface = (
  targetFrameId: string | null,
  frameLabelById: ReadonlyMap<string, string>,
): string => {
  if (!targetFrameId) {
    return "canvas"
  }

  return `frame ${frameLabelById.get(targetFrameId) ?? targetFrameId}`
}

const describePresetDestinationOptionLabel = (
  preset: GroupReparentPreset,
  frameLabelById: ReadonlyMap<string, string>,
): string => {
  const frame = describeFrameSurface(preset.targetFrameId, frameLabelById)
  // Duplicate names may already carry this frame, followed by a path or key.
  return preset.label.split(" — ").slice(1).includes(frame)
    ? preset.label
    : `${preset.label} · ${frame}`
}

const compactCaption = (label: string, limit: number): string => {
  const points = Array.from(label)
  if (points.length <= limit) return label
  // Spend the scarce space on the name, not on the recurring group prefix.
  const name = label.startsWith("Inside ") ? points.slice(7) : points
  if (name.length <= limit) return name.join("")
  const head = Math.floor((limit - 1) / 2)
  return `${name.slice(0, head).join("")}…${name.slice(head + 1 - limit).join("")}`
}

const buildButtonCaptions = (
  destinations: readonly LastQuickMoveDestination[],
  frameLabels: ReadonlyMap<string, string>,
  limit: number,
) => {
  const fullByKey = new Map<string, string>()
  const seenRootLabels = new Set<string>()
  const duplicateRootLabels = new Set<string>()
  for (const destination of destinations) {
    const key = toQuickMoveDestinationKey(destination)
    if (fullByKey.has(key)) continue
    if (destination.kind === "preset") {
      fullByKey.set(key, destination.preset.label)
    } else {
      const label = describeRootDestination(destination, frameLabels)
      if (seenRootLabels.has(label)) duplicateRootLabels.add(label)
      seenRootLabels.add(label)
      fullByKey.set(key, label)
    }
  }
  for (const destination of destinations) {
    if (destination.kind !== "root") continue
    const key = toQuickMoveDestinationKey(destination)
    const label = fullByKey.get(key)
    if (label && duplicateRootLabels.has(label))
      fullByKey.set(key, `${label} (${destination.targetFrameId})`)
  }

  const used = new Set<string>()
  const collisions = new Set<string>()
  for (const full of fullByKey.values()) {
    const short = compactCaption(full, limit)
    if (used.has(short)) collisions.add(short)
    used.add(short)
  }
  return (destination: LastQuickMoveDestination) => {
    const full = fullByKey.get(toQuickMoveDestinationKey(destination)) ?? ""
    const short = compactCaption(full, limit)
    return { full, visible: collisions.has(short) ? full : short }
  }
}

const isSameDestination = (
  left: LastQuickMoveDestination,
  right: LastQuickMoveDestination,
): boolean => {
  if (left.kind === "root" || right.kind === "root") {
    return (
      left.kind === "root" && right.kind === "root" && left.targetFrameId === right.targetFrameId
    )
  }

  return left.preset.key === right.preset.key
}

export const renderSidepanelQuickMove = (
  input: SidepanelQuickMoveRenderInput,
): HTMLDivElement | null => {
  if (!input.hasActions) {
    return null
  }

  const renderState: SidepanelQuickMoveRenderState = {
    hasSelection: input.selection.elementIds.length > 0,
    frameResolution: input.selection.frameResolution,
    selectionIssue: resolveStructuralSelectionIssue(input.selection),
  }
  const projectedInput: SidepanelQuickMoveRenderInput = {
    ...input,
    lastQuickMoveDestination: projectQuickMoveDestination(
      input.lastQuickMoveDestination,
      input.destinationProjection.destinationByKey,
      input.destinationProjection.liveFrameIds,
    ),
    recentQuickMoveDestinations: projectQuickMoveDestinations(
      input.recentQuickMoveDestinations,
      input.destinationProjection.destinationByKey,
      input.destinationProjection.liveFrameIds,
    ),
  }

  const presetRow = projectedInput.existingRow
    ? resetExistingControlRow(projectedInput.existingRow)
    : createControlRow(projectedInput)
  appendRowTitle(
    presetRow,
    projectedInput,
    projectedInput.reviewScope.active ? "Move selection from review scope:" : "Move selection:",
  )

  const rankedTopLevelPresets = rankGroupReparentPresetsByCompatibility(
    projectedInput.destinationProjection.topLevelPresets,
    renderState.frameResolution,
  )
  const shortcutTargets = resolveQuickMoveShortcutTargets({
    frameResolution: renderState.frameResolution,
    topLevelPresets: projectedInput.destinationProjection.topLevelPresets,
    lastQuickMoveDestination: projectedInput.lastQuickMoveDestination,
    recentQuickMoveDestinations: projectedInput.recentQuickMoveDestinations,
    quickPresetInlineMax: projectedInput.quickPresetInlineMax,
  })

  const last = projectedInput.lastQuickMoveDestination
  const recent = rankQuickMoveDestinationsByCompatibility(
    projectedInput.recentQuickMoveDestinations.filter(
      (destination) => !last || !isSameDestination(destination, last),
    ),
    renderState.frameResolution,
  ).slice(0, RECENT_TARGET_BUTTON_MAX)
  const root: LastQuickMoveDestination = {
    kind: "root",
    targetFrameId: renderState.frameResolution.frameId,
  }
  const inline = rankedTopLevelPresets.length <= projectedInput.quickPresetInlineMax
  const inlineDestinations = inline
    ? rankedTopLevelPresets.map((preset) => ({ kind: "preset" as const, preset }))
    : []
  const caption = buildButtonCaptions(
    [root, ...(last ? [last] : []), ...recent, ...inlineDestinations],
    input.destinationProjection.frameLabelById,
    input.lastMoveLabelMax,
  )

  let rootButton: HTMLButtonElement | null = null
  const addButton = (
    destination: LastQuickMoveDestination,
    role: "last" | "recent" | "root" | "inline",
  ): void => {
    const { visible, full } = caption(destination)
    const marked =
      role === "inline"
        ? !!last && isSameDestination(last, destination)
        : role === "root" &&
          renderState.hasSelection &&
          last?.kind === "root" &&
          isRootFrameCompatible(renderState.frameResolution, last)
    const label =
      role === "last"
        ? `↺ Last: ${visible}`
        : `${role === "root" ? "Root" : visible}${marked ? " ★" : ""}`
    const button = createQuickMoveButton(projectedInput, label, async () => {
      if (destination.kind === "root") await input.onMoveSelectionToRoot(destination.targetFrameId)
      else await input.onApplyGroupPreset(destination.preset)
    })
    button.ariaLabel = `${role === "last" ? "Repeat last move" : "Move selection"}: ${full}`
    button.disabled =
      !!renderState.selectionIssue ||
      !isDestinationFrameCompatible(renderState.frameResolution, destination)
    if (!button.disabled || role === "root" || role === "inline") {
      decorateQuickMoveButtonWithShortcut(projectedInput, button, shortcutTargets, destination)
    }
    if (role === "root") {
      rootButton = button
    }
    presetRow.appendChild(button)
  }
  if (last) addButton(last, "last")
  if (recent.length) {
    appendRowTitle(presetRow, projectedInput, "Recent:")
    for (const destination of recent) addButton(destination, "recent")
  }
  addButton(root, "root")
  let dropdownHandle: MountedPresetDropdownHandle | null = null
  if (inline) {
    for (const destination of inlineDestinations) addButton(destination, "inline")
  } else {
    dropdownHandle = appendPresetDropdown(
      projectedInput,
      presetRow,
      rankedTopLevelPresets,
      renderState,
    )
  }

  input.onMountedControls?.({
    container: presetRow,
    hasActions: true,
    reviewScopeActive: projectedInput.reviewScope.active,
    destinationProjection: input.destinationProjection,
    lastQuickMoveDestination: input.lastQuickMoveDestination,
    recentQuickMoveDestinations: input.recentQuickMoveDestinations,
    hasSelection: renderState.hasSelection,
    frameOk: renderState.frameResolution.ok,
    frameId: renderState.frameResolution.frameId,
    selectionIssue: renderState.selectionIssue,
    rootButton,
    canPatchDisabledInPlace:
      last === null &&
      recent.length === 0 &&
      inlineDestinations.length === 0 &&
      (!dropdownHandle || dropdownHandle.allPresetsFrameCompatible),
    presetSelect: dropdownHandle?.select ?? null,
    presetSelectCompatibleCount: dropdownHandle?.compatibleCount ?? 0,
    presetSelectDefaultValue: dropdownHandle?.defaultPresetKey ?? "",
    syncDropdownApplyState: dropdownHandle?.syncSelectionIssue ?? null,
  })

  return presetRow
}

const resetExistingControlRow = (row: HTMLDivElement): HTMLDivElement => {
  for (const child of Array.from(row.children)) {
    child.remove()
  }
  return row
}

const createControlRow = (input: SidepanelQuickMoveRenderInput): HTMLDivElement => {
  const row = input.ownerDocument.createElement("div")
  row.style.display = "flex"
  row.style.flexWrap = "wrap"
  row.style.alignItems = "center"
  row.style.gap = "4px"
  row.style.marginBottom = "6px"
  row.style.padding = "4px 6px"
  row.style.borderRadius = "6px"
  row.style.border = "1px solid var(--background-modifier-border, rgba(120,120,120,0.16))"
  row.style.background = "var(--background-primary-alt, rgba(120,120,120,0.04))"
  input.container.appendChild(row)
  return row
}

const appendRowTitle = (
  row: HTMLElement,
  input: SidepanelQuickMoveRenderInput,
  label: string,
): void => {
  const title = input.ownerDocument.createElement("span")
  title.textContent = label
  title.style.fontSize = "11px"
  title.style.fontWeight = "600"
  title.style.opacity = "0.75"
  title.style.paddingRight = "2px"

  row.appendChild(title)
}

interface MountedPresetDropdownHandle {
  readonly select: HTMLSelectElement
  readonly compatibleCount: number
  readonly allPresetsFrameCompatible: boolean
  readonly defaultPresetKey: string
  readonly syncSelectionIssue: (nextSelectionIssue: string | null) => void
}

const appendPresetDropdown = (
  input: SidepanelQuickMoveRenderInput,
  presetRow: HTMLElement,
  presets: readonly GroupReparentPreset[],
  renderState: SidepanelQuickMoveRenderState,
): MountedPresetDropdownHandle => {
  const presetByKey = new Map(presets.map((preset) => [preset.key, preset]))
  const lastPresetKey =
    input.lastQuickMoveDestination?.kind === "preset"
      ? input.lastQuickMoveDestination.preset.key
      : null

  const select = input.ownerDocument.createElement("select")
  styleQuickMoveSelect(select, 180)
  select.ariaLabel = "Choose move destination"

  const placeholder = input.ownerDocument.createElement("option")
  placeholder.value = ""
  placeholder.textContent = input.reviewScope.active
    ? `More review destinations (${presets.length})`
    : `More groups (${presets.length})`
  select.appendChild(placeholder)

  let compatibleCount = 0

  for (const preset of presets) {
    const option = input.ownerDocument.createElement("option")
    option.value = preset.key
    option.textContent =
      preset.key === lastPresetKey
        ? `${describePresetDestinationOptionLabel(preset, input.destinationProjection.frameLabelById)} ★`
        : describePresetDestinationOptionLabel(preset, input.destinationProjection.frameLabelById)
    const isFrameCompatible = isPresetFrameCompatible(renderState.frameResolution, preset)
    if (renderState.hasSelection && renderState.frameResolution.ok && !isFrameCompatible) {
      option.disabled = true
    }

    if (isFrameCompatible) {
      compatibleCount += 1
    }

    select.appendChild(option)
  }

  if (lastPresetKey && presetByKey.has(lastPresetKey)) {
    select.value = lastPresetKey
  }

  if (renderState.selectionIssue || compatibleCount === 0) {
    select.disabled = true
  }

  const applyButton = createQuickMoveButton(
    input,
    "Move",
    async () => {
      const selectedKey = select.value
      const preset = presetByKey.get(selectedKey)

      if (!preset) {
        input.onNotify("Choose a top-level group preset first.")
        return
      }

      await input.onApplyGroupPreset(preset)
    },
    "primary",
  )

  let currentSelectionIssue = renderState.selectionIssue

  const updateApplyState = (): void => {
    const selectedKey = select.value
    const preset = presetByKey.get(selectedKey)

    const canApply =
      !!preset &&
      !currentSelectionIssue &&
      isPresetFrameCompatible(renderState.frameResolution, preset)

    applyButton.disabled = !canApply

    applyButton.ariaLabel = preset
      ? `Move selection: ${describePresetDestinationOptionLabel(preset, input.destinationProjection.frameLabelById)}`
      : "Move selection to chosen group"
  }

  select.addEventListener("change", updateApplyState)
  updateApplyState()

  presetRow.appendChild(select)
  presetRow.appendChild(applyButton)

  return {
    select,
    compatibleCount,
    allPresetsFrameCompatible: compatibleCount === presets.length,
    defaultPresetKey: lastPresetKey && presetByKey.has(lastPresetKey) ? lastPresetKey : "",
    syncSelectionIssue: (nextSelectionIssue: string | null) => {
      currentSelectionIssue = nextSelectionIssue
      updateApplyState()
    },
  }
}
