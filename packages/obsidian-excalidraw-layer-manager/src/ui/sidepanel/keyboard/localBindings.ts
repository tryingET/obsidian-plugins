import type { ObsidianAppLike } from "../../../adapter/excalidraw-types.js"
import {
  type EditableId,
  editableFeatures,
  type FeatureId,
  type KeyboardFeature,
  keyboardFeatures,
  type TreeOverrides,
  type TreeShortcut,
} from "./featureRegistry.js"

const storageKey = "layer-manager:tree-bindings:v1"
type Overrides = Map<FeatureId, TreeShortcut>
// A reset or storage error (null) invalidates all drafts, an apply affects only one.
type Listener = (changed: EditableId | null) => void
type Result = "applied" | "invalid" | "error" | { readonly conflict: KeyboardFeature }

/** Validate both saved data and UI choices. Reserve defaults (including aliases) even if
 * unavailable or remapped, so restoring one action can never displace another. */
function assign(next: Overrides, id: string, key: unknown): Result {
  const feature = editableFeatures.find((entry) => entry.id === id)
  if (!feature || typeof key !== "string") return "invalid"
  if (key === feature.bindings[0]?.key) {
    next.delete(feature.id)
    return "applied"
  }
  if (!/^[a-z]$/.test(key)) return "invalid"
  const reserved = keyboardFeatures.find((entry) =>
    entry.bindings.some(
      (binding) =>
        (binding.modifier === "plain" || binding.modifier === "any") && binding.key === key,
    ),
  )
  if (reserved) return { conflict: reserved }
  for (const other of next.values()) {
    if (other.feature.id !== id && other.binding.key === key) return { conflict: other.feature }
  }
  const binding = { key, modifier: "plain" } as const
  next.set(feature.id, { feature: { ...feature, bindings: [binding] }, binding })
  return "applied"
}

function decode(raw: unknown): Overrides | null {
  const next: Overrides = new Map()
  if (raw == null) return next
  if (typeof raw !== "object" || Array.isArray(raw)) return null
  const ids = Object.keys(raw)
  if (ids.length > editableFeatures.length) return null
  for (const id of ids) {
    if (assign(next, id, (raw as Record<string, unknown>)[id]) !== "applied") return null
  }
  return next
}

/** One validated snapshot for dispatch, diagnostics and the reference. No storage I/O
 * on keydown. Errors always leave the defaults usable and only explicit reset retries. */
export class LocalBindings {
  #overrides: Overrides = new Map()
  #status: "local" | "memory" | "error" = "memory"
  readonly #listeners = new Set<Listener>()

  constructor(private readonly app?: ObsidianAppLike) {
    try {
      if (typeof app?.loadLocalStorage !== "function" || typeof app.saveLocalStorage !== "function")
        return
      const next = decode(app.loadLocalStorage(storageKey))
      this.#status = next ? "local" : "error"
      if (next) this.#overrides = next
    } catch {
      this.#status = "error"
    }
  }

  get status() {
    return this.#status
  }

  get overrides(): TreeOverrides {
    return this.#overrides
  }

  subscribe(refresh: Listener) {
    this.#listeners.add(refresh)
    return () => this.#listeners.delete(refresh)
  }

  set(id: EditableId, key: string): Result {
    if (this.#status === "error") return "error"
    const next = new Map(this.#overrides)
    const result = assign(next, id, key)
    return result === "applied" ? this.commit(next, id) : result
  }

  reset() {
    return this.commit(new Map(), null)
  }

  private commit(next: Overrides, changed: EditableId | null): Result {
    if (this.#status !== "memory") {
      try {
        const data = next.size
          ? Object.fromEntries([...next].map(([id, { binding }]) => [id, binding.key]))
          : null
        if (!this.app?.saveLocalStorage) throw new Error("Local storage unavailable")
        this.app.saveLocalStorage(storageKey, data)
        this.#status = "local"
      } catch {
        this.#status = "error"
        next.clear()
        changed = null
      }
    }
    this.#overrides = next
    for (const refresh of this.#listeners) refresh(changed)
    return this.#status === "error" ? "error" : "applied"
  }
}

const instances = new WeakMap<ObsidianAppLike, LocalBindings>()
export function bindingsFor(app: ObsidianAppLike | undefined) {
  const existing = app && instances.get(app)
  if (existing) return existing
  const bindings = new LocalBindings(app)
  if (app) instances.set(app, bindings)
  return bindings
}
