import type { ObsidianAppLike } from "../../../adapter/excalidraw-types.js"
import { stepMastery } from "../../../domain/mastery.js"
import {
  type DiscoveryData,
  type DiscoveryId,
  DiscoveryStore,
  dailyLimit,
  discoveryIds,
} from "./discoveryStore.js"
import { type KeyboardFeature, keyboardFeatures } from "./featureRegistry.js"

const lessons = keyboardFeatures.filter(
  (feature): feature is KeyboardFeature & { id: DiscoveryId } =>
    discoveryIds.some((id) => feature.id === id),
)
export interface DiscoveryHint {
  readonly feature: (typeof lessons)[number]
  readonly kind: "introduce" | "remind"
  readonly release: string | undefined
}

// Only the winning clock is committed. A new help opening never resumes a stored session.
function transition(
  data: DiscoveryData,
  id: DiscoveryId,
  event: "opportunity" | "success",
  day: number,
  session: string,
) {
  const record = data.features[id]
  const result = stepMastery(
    {
      lastDay: data.lastDay,
      features: new Map(record ? [[id, { record, lastHintSession: null }]] : []),
    },
    { feature: id, event, now_day: day, session, actor: "human", off: data.off, muted: data.muted },
  )
  const next = result.clock.features.get(id)?.record
  if (!next || record === next) return null
  return {
    hint: result.hint,
    data: {
      ...data,
      lastDay: day,
      shownToday: (data.lastDay === day ? data.shownToday : 0) + (result.hint === "none" ? 0 : 1),
      features: { ...data.features, [id]: next },
    },
  }
}

/** Only live UI callers can supply openings and confirmed completions. No dispatch or timer. */
export class ShortcutDiscovery {
  #session = 0
  readonly #listeners = new Set<() => void>()
  constructor(
    private readonly store: DiscoveryStore,
    private readonly today = () => Math.floor(Date.now() / 86_400_000),
  ) {}

  inspect() {
    return this.store.read()
  }

  subscribe(listener: () => void) {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  private commit(data: DiscoveryData | null) {
    this.store.write(data)
    // Keep inspection and opt-outs current in other help panels on this App.
    for (const refresh of this.#listeners) refresh()
  }

  configure(change: Partial<Pick<DiscoveryData, "off" | "releaseIntroductions">>) {
    const { data } = this.inspect()
    this.commit({
      ...data,
      off: change.off ?? data.off,
      releaseIntroductions: change.releaseIntroductions ?? data.releaseIntroductions,
    })
  }

  mute(id: DiscoveryId, muted: boolean) {
    const { data } = this.inspect()
    this.commit({
      ...data,
      muted: discoveryIds.filter((key) => (key === id ? muted : data.muted.includes(key))),
    })
  }

  reset() {
    this.commit(null)
  }

  /** Called after a successful live mode change, never for a key match or attempted action. */
  confirmed(id: DiscoveryId) {
    const { data } = this.inspect()
    const result = transition(data, id, "success", this.today(), String(this.#session))
    if (result) this.commit(result.data)
  }

  /** Exactly one call on the trusted collapsed -> expanded edge, not on render/refresh. */
  open(available: (id: DiscoveryId) => boolean, present: (hint: DiscoveryHint) => boolean) {
    const session = String(++this.#session)
    const { data } = this.inspect()
    const day = this.today()
    if (data.off || (data.lastDay === day && data.shownToday >= dailyLimit)) return
    // Due reminders before introductions; otherwise prefer the least exposed lesson.
    const priority = ({ id }: DiscoveryHint["feature"]) => {
      const record = data.features[id]
      return record?.due_day != null && record.due_day <= day ? -1 : (record?.introductions ?? 0)
    }
    for (const feature of [...lessons].sort((a, b) => priority(a) - priority(b))) {
      const id = feature.id
      if (!available(id) || data.muted.includes(id)) continue
      const result = transition(data, id, "opportunity", day, session)
      if (!result || result.hint === "none") continue
      const introduction = result.hint === "introduce"
      if (introduction && feature.introducedIn && !data.releaseIntroductions) continue
      // A release introduction is the first ordinary introduction, never an extra budget.
      const release = introduction && !data.features[id] ? feature.introducedIn : undefined
      if (present({ feature, kind: result.hint, release })) this.commit(result.data)
      return
    }
  }
}

// Share memory fallback (including a failed write or opt-out) across views of the same App.
const instances = new WeakMap<ObsidianAppLike, ShortcutDiscovery>()
export function discoveryFor(app: ObsidianAppLike | undefined) {
  const existing = app && instances.get(app)
  if (existing) return existing
  const discovery = new ShortcutDiscovery(new DiscoveryStore(app))
  if (app) instances.set(app, discovery)
  return discovery
}
