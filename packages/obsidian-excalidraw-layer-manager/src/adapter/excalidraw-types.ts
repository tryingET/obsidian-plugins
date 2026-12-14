export interface RawExcalidrawElement {
  id: string
  type?: string
  groupIds?: string[]
  frameId?: string | null
  containerId?: string | null
  x?: number
  y?: number
  width?: number
  height?: number
  angle?: number
  version?: number
  versionNonce?: number
  opacity?: number
  locked?: boolean
  isDeleted?: boolean
  customData?: Record<string, unknown>
  name?: string
  text?: string
}

export interface ExcalidrawApiLike {
  updateScene?: (scene: { elements: RawExcalidrawElement[] }) => void
  getAppState?: () => Record<string, unknown> | undefined
  getFiles?: () => Record<string, unknown> | undefined
  getViewportOffsets?: () =>
    | {
        readonly top?: number
        readonly bottom?: number
        readonly left?: number
        readonly right?: number
      }
    | undefined
  zoomToFit?: (
    elements?: readonly RawExcalidrawElement[],
    maxZoom?: number,
    margin?: number,
  ) => void
  setViewport?: (
    opts: {
      readonly target?: RawExcalidrawElement | readonly RawExcalidrawElement[]
      readonly fit?: "contain" | "scale-down" | "none"
      readonly offsets?: { readonly ui?: boolean } | Record<string, number>
      readonly animation?: boolean | { readonly duration?: number }
    } | null,
  ) => void
  scrollToContent?: (
    target?: RawExcalidrawElement | readonly RawExcalidrawElement[],
    opts?: { fitToContent?: boolean; fitToViewport?: boolean; animate?: boolean },
  ) => void
  onScrollChange?: (
    callback: (scrollX: number, scrollY: number, zoom: unknown) => void,
  ) => (() => void) | undefined
  onChange?: (
    callback: (
      elements: readonly RawExcalidrawElement[],
      appState: unknown,
      files: unknown,
    ) => void,
  ) => (() => void) | undefined
}

export interface ScriptSettingsEntry {
  value: unknown
  description?: string
}

export type ScriptSettings = Record<string, ScriptSettingsEntry>

export interface ExcalidrawSidepanelTabLike {
  contentEl?: HTMLElement
  setContent?: (content: HTMLElement | string) => void
  setTitle?: (title: string) => void
  setDisabled?: (disabled: boolean) => void
  open?: (reveal?: boolean) => void
  close?: () => void
  getHostEA?: () => unknown
  onOpen?: (() => Promise<void> | void) | undefined
  onFocus?: ((view: unknown | null) => void) | undefined
  onClose?: (() => void) | undefined
  onExcalidrawViewClosed?: (() => void) | undefined
  onWindowMigrated?: ((win: Window) => void) | undefined
}

export interface SidepanelLeafLike {
  detach?: () => void
}

export interface FileCacheLike {
  frontmatter?: Record<string, unknown>
}

export interface MetadataCacheLike {
  getFileCache?: (file: unknown) => FileCacheLike | null | undefined
}

export interface WorkspaceLike {
  on?: (eventName: string, callback: (...args: unknown[]) => unknown) => unknown
  offref?: (ref: unknown) => void
  getActiveFile?: () => unknown | null
}

export interface ObsidianAppLike {
  loadLocalStorage?: (key: string) => unknown
  saveLocalStorage?: (key: string, value: unknown) => void
  metadataCache?: MetadataCacheLike
  workspace?: WorkspaceLike
}

export interface ObsidianLike {
  getLanguage?: () => string
  Platform?: {
    readonly isMacOS?: boolean
    readonly isIosApp?: boolean
    readonly isWin?: boolean
    readonly isLinux?: boolean
  }
  Notice?: new (message: string, timeout?: number) => unknown
  getIcon?: (iconName: string) => HTMLElement | null
  app?: ObsidianAppLike
}

export interface EaLike {
  elementsDict?: Record<string, RawExcalidrawElement>
  imagesDict?: Record<string, unknown>
  app?: ObsidianAppLike
  getViewElements?: () => RawExcalidrawElement[]
  getViewSelectedElements?: () => RawExcalidrawElement[]
  setView?: (view?: unknown, reveal?: boolean) => unknown
  targetView?: unknown | null
  getExcalidrawAPI?: () => ExcalidrawApiLike | undefined
  getScriptSettings?: () => ScriptSettings
  setScriptSettings?: (settings: ScriptSettings) => Promise<void> | void

  copyViewElementsToEAforEditing?: (
    elements?: readonly RawExcalidrawElement[],
    copyImages?: boolean,
  ) => void
  getElement?: (id: string) => RawExcalidrawElement | undefined
  addElementsToView?: (replaceAll: boolean, save: boolean) => Promise<void> | void
  selectElementsInView?: (ids: string[]) => void
  viewZoomToElements?: (
    selectElements: boolean,
    elements: RawExcalidrawElement[],
    margin?: number,
  ) => void
  createSVG?: (
    templatePath?: string,
    embedFont?: boolean,
    exportSettings?: Record<string, unknown>,
    loader?: unknown,
    theme?: string,
    padding?: number,
  ) => Promise<SVGElement | null>

  sidepanelTab?: ExcalidrawSidepanelTabLike | null
  createSidepanelTab?: (
    title: string,
    persist?: boolean,
    reveal?: boolean,
  ) => ExcalidrawSidepanelTabLike | Promise<ExcalidrawSidepanelTabLike | null> | undefined
  closeSidepanelTab?: () => void
  getSidepanelLeaf?: () => SidepanelLeafLike | null
  persistSidepanelTab?: () => ExcalidrawSidepanelTabLike | null
  checkForActiveSidepanelTabForScript?: (scriptName?: string) => ExcalidrawSidepanelTabLike | null
  activeScript?: string
  obsidian?: ObsidianLike
}
