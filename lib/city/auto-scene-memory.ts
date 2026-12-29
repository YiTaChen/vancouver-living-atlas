export type SceneProfile = {
  quality: 'balanced' | 'high';
  resolutionScale: 1 | 0.8 | 0.65;
};

type Store = Pick<Storage, 'getItem' | 'setItem'>;
type Entry = SceneProfile & { key: string; sampled: number; used: number };
const KEY = 'vancouver-atlas-auto-scenes-v1';
const LIMIT = 48;
const WEEK = 7 * 24 * 60 * 60 * 1000;

function browserStore(): Store | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function validKey(key: string) {
  return (
    typeof key === 'string' &&
    /^[a-zA-Z0-9:._+/,|=-]{1,192}$/.test(key) &&
    !Object.hasOwn(Object.prototype, key) &&
    key !== 'prototype'
  );
}

function validProfile(p: SceneProfile) {
  return (
    (p?.quality === 'balanced' || p?.quality === 'high') &&
    (p.resolutionScale === 1 ||
      p.resolutionScale === 0.8 ||
      p.resolutionScale === 0.65)
  );
}

function load(store: Store, now: number): Entry[] {
  const entries: Entry[] = [];
  const raw = store.getItem(KEY);
  if (!raw || raw.length > 16_384) return entries;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return entries;
  }
  if (
    data?.version !== 1 ||
    !Array.isArray(data.entries) ||
    data.entries.length > LIMIT
  )
    return entries;
  for (const item of data.entries) {
    if (!validProfile(item)) continue;
    const { key, sampled, used, quality, resolutionScale } = item;
    if (
      validKey(key) &&
      Number.isSafeInteger(sampled) &&
      Number.isSafeInteger(used) &&
      sampled >= 0 &&
      sampled > now - WEEK &&
      sampled <= used &&
      used <= now
    )
      entries.push({ key, sampled, used, quality, resolutionScale });
  }
  return entries;
}

/** Bounded hints for Auto only. A visit updates recency but never renews
 * the measured result until the controller actually verifies it again. */
export class AutoSceneMemory {
  private entries = new Map<string, Entry>();
  private cancel?: () => void;

  constructor(private store: Store | null = browserStore()) {
    if (store) {
      try {
        for (const entry of load(store, Date.now()))
          this.entries.set(entry.key, entry);
      } catch {
        // Private browsing or damaged storage. Session memory still works.
      }
    }
  }

  read(key: string): SceneProfile | undefined {
    const entry = this.entries.get(key);
    if (!entry) return;
    const now = Date.now();
    if (entry.sampled <= now - WEEK || entry.sampled > now) return;
    entry.used = now;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return { quality: entry.quality, resolutionScale: entry.resolutionScale };
  }

  remember(key: string, profile: SceneProfile) {
    if (!validKey(key) || !validProfile(profile)) return;
    const { quality, resolutionScale } = profile;
    const now = Date.now();
    const old = this.entries.get(key);
    if (
      old?.quality === quality &&
      old.resolutionScale === resolutionScale &&
      old.sampled <= now &&
      now - old.sampled < 3_600_000
    )
      return;
    this.entries.delete(key);
    this.entries.set(key, {
      key,
      quality,
      resolutionScale,
      sampled: now,
      used: now,
    });
    if (this.entries.size > LIMIT)
      this.entries.delete(this.entries.keys().next().value!);
    if (!this.store || this.cancel) return;
    if (
      typeof requestIdleCallback === 'function' &&
      typeof cancelIdleCallback === 'function'
    ) {
      const id = requestIdleCallback(() => this.flush(), { timeout: 2000 });
      this.cancel = () => cancelIdleCallback(id);
    } else {
      const id = setTimeout(() => this.flush(), 1000);
      this.cancel = () => clearTimeout(id);
    }
  }

  flush() {
    if (!this.store || !this.cancel) return;
    this.cancel();
    this.cancel = undefined;
    const now = Date.now();
    try {
      // Keep newer samples written by other tabs during this visit.
      const merged = new Map<string, Entry>();
      for (const item of load(this.store, now)) merged.set(item.key, item);
      for (const [key, entry] of this.entries) {
        if (entry.sampled <= now - WEEK || entry.sampled > now) continue;
        const other = merged.get(key);
        if (other && other.sampled > entry.sampled) continue;
        merged.delete(key);
        merged.set(key, entry);
      }
      const entries = [...merged.values()]
        .sort((a, b) => a.used - b.used)
        .slice(-LIMIT);
      this.store.setItem(KEY, JSON.stringify({ version: 1, entries }));
    } catch {
      // A quota failure must never change rendering.
    }
  }
}
