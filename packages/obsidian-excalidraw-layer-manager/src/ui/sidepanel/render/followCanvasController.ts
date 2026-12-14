const DEFAULT_FOLLOW_DEBOUNCE_MS = 140

export interface FollowCanvasTarget {
  readonly nodeId: string
  readonly elementIds: readonly string[]
  readonly sceneKey: string
}

export interface FollowCanvasControllerHost {
  readonly isAuthorizedForTarget: (target: FollowCanvasTarget) => boolean
  readonly prefersReducedMotion: () => boolean
  readonly panToElements: (
    elementIds: readonly string[],
    options: { readonly onlyIfOutsideViewport: boolean; readonly animate: boolean },
  ) => void
}

/**
 * Opt-in background canvas pan follower for deliberate keyboard/click tree navigation.
 * Session-only (default OFF), trailing-debounced, authority-checked on fire, and
 * cancellable on manual pan, explicit Z zoom, blur, drag/rename, or teardown.
 */
export class SidepanelFollowCanvasController {
  readonly #host: FollowCanvasControllerHost
  readonly #debounceMs: number
  #enabled = false
  #timer: ReturnType<typeof setTimeout> | null = null
  #pendingTarget: FollowCanvasTarget | null = null
  #generation = 0

  constructor(host: FollowCanvasControllerHost, debounceMs = DEFAULT_FOLLOW_DEBOUNCE_MS) {
    this.#host = host
    this.#debounceMs = debounceMs
  }

  get enabled(): boolean {
    return this.#enabled
  }

  setEnabled(next: boolean): boolean {
    if (this.#enabled === next) {
      return this.#enabled
    }
    this.#enabled = next
    if (!next) {
      this.cancel()
    }
    return this.#enabled
  }

  toggle(): boolean {
    return this.setEnabled(!this.#enabled)
  }

  schedule(target: FollowCanvasTarget): void {
    if (!this.#enabled || target.elementIds.length === 0) {
      return
    }
    this.cancel()
    const generation = ++this.#generation
    this.#pendingTarget = target
    this.#timer = setTimeout(() => {
      this.#timer = null
      const activeTarget = this.#pendingTarget
      this.#pendingTarget = null
      if (
        !this.#enabled ||
        generation !== this.#generation ||
        !activeTarget ||
        !this.#host.isAuthorizedForTarget(activeTarget)
      ) {
        return
      }
      this.#host.panToElements(activeTarget.elementIds, {
        onlyIfOutsideViewport: true,
        animate: !this.#host.prefersReducedMotion(),
      })
    }, this.#debounceMs)
  }

  cancel(): void {
    this.#generation += 1
    this.#pendingTarget = null
    if (this.#timer !== null) {
      clearTimeout(this.#timer)
      this.#timer = null
    }
  }

  resetForContextBoundary(): void {
    this.cancel()
  }

  dispose(): void {
    this.#enabled = false
    this.cancel()
  }
}
