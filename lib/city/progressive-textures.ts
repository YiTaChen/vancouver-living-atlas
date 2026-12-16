import * as THREE from 'three';

type Name = 'color' | 'normal' | 'orm' | 'leaf' | 'bark';
type TextureHost = { extraTextures: Set<THREE.Texture>; disposed?: boolean };
declare const __CITY_PACK__: {
  nearTextures?: Partial<Record<Name, string>>;
  fullTextures?: Partial<Record<Name, string>>;
} | null;

type TextureSet<K extends Name> = {
  textures: Record<K, THREE.Texture>;
  readonly usable: boolean;
  readonly full: boolean;
  hasOriginal(key: K): boolean;
  requestOriginal(key: K, wanted?: boolean): void;
  onChange?: () => void;
  retry(): void;
};

// Chrome can run low-priority image requests in parallel with the primary
// district. Hold original-size replacements until the first draw so they
// cannot consume that district's bandwidth, especially on HTTP/1.1.
const holds = new WeakMap<
  TextureHost,
  { count: number; pending: (() => void)[] }
>();
export function reservePrimaryTextures(
  host: TextureHost,
  signal?: AbortSignal,
) {
  const queue = holds.get(host) ?? { count: 0, pending: [] };
  holds.set(host, queue);
  queue.count++;
  let released = false;
  // A replacement acquires its own reservation in the same turn. Never wait
  // for a cancelled worker decode to settle before handing over the queue.
  const cancel = () => queueMicrotask(release);
  const release = () => {
    if (released) return;
    released = true;
    signal?.removeEventListener('abort', cancel);
    if (--queue.count) return;
    holds.delete(host);
    if (!host.disposed) for (const start of queue.pending) start();
  };
  if (signal?.aborted) cancel();
  else signal?.addEventListener('abort', cancel, { once: true });
  return release;
}

/** An engine owns one texture per map throughout both levels. Updating the
 * image preserves references in depth passes, materials and compiled shaders. */
export function loadTextureSet<K extends Name>(
  host: TextureHost,
  loader: THREE.TextureLoader,
  urls: Record<K, string>,
  deferOriginals = false,
): TextureSet<K> {
  const pack = typeof __CITY_PACK__ === 'undefined' ? undefined : __CITY_PACK__;
  const keys = Object.keys(urls) as K[];
  const waiting = new Set(keys);
  const originals = new Set(keys);
  const requested = new Set(deferOriginals ? [] : keys);
  const upgrades = new Map<K, () => void>();
  function start(key: K) {
    const upgrade = upgrades.get(key);
    if (!upgrade || waiting.size || !requested.has(key) || host.disposed)
      return;
    upgrades.delete(key);
    const queue = holds.get(host);
    if (queue) {
      // The next view can change demand while a first draw owns the network.
      // Recheck before issuing a multi-megabyte request, and retain its
      // starter if this view no longer needs the original.
      queue.pending.push(() => {
        upgrades.set(key, upgrade);
        start(key);
      });
    } else upgrade();
  }
  const failures = new Map<() => void, number>();
  const group: TextureSet<K> = {
    textures: {} as Record<K, THREE.Texture>,
    retry() {
      for (const [resume, next] of failures) if (Date.now() >= next) resume();
    },
    hasOriginal: (key) => !originals.has(key),
    requestOriginal(key, wanted = true) {
      if (!wanted) requested.delete(key);
      else {
        requested.add(key);
        start(key);
      }
    },
    get usable() {
      return waiting.size === 0;
    },
    get full() {
      return originals.size === 0;
    },
  };
  for (const key of keys) {
    const loaded = (full: boolean, upgrade?: () => void) => {
      if (host.disposed) return;
      waiting.delete(key);
      if (full) originals.delete(key);
      if (upgrade) upgrades.set(key, upgrade);
      if (!group.usable) return;
      group.onChange?.();
      // Avoid competing with the first level of the same set.
      for (const name of keys) start(name);
    };
    const preview = pack?.nearTextures?.[key];
    const exact = pack?.fullTextures?.[key];
    // Offline geometry baking has no image decoder and supplies a stub loader.
    const texture =
      typeof Image === 'undefined'
        ? loader.load(
            urls[key],
            () => loaded(true),
            undefined,
            () => {},
          )
        : streamImage(
            host,
            preview && '/data/startup/' + preview,
            exact && '/data/startup/' + exact,
            urls[key],
            loaded,
            failures,
          );
    group.textures[key] = texture;
    host.extraTextures.add(texture);
  }
  return group;
}

function streamImage(
  host: TextureHost,
  preview: string | undefined,
  exact: string | undefined,
  original: string,
  loaded: (full: boolean, upgrade?: () => void) => void,
  failures: Map<() => void, number>,
) {
  const texture = new THREE.Texture();
  let active: HTMLImageElement | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let retries = 0;
  let attempts = 0;
  const cancel = () => {
    stopped = true;
    clearTimeout(timer);
    failures.delete(resume);
    globalThis.removeEventListener?.('online', resume);
    if (active) {
      active.onload = active.onerror = null;
      active.removeAttribute('src');
      active = undefined;
    }
  };
  function resume() {
    failures.delete(resume);
    globalThis.removeEventListener?.('online', resume);
    retries = 0;
    request(exact && !attempts ? 'full' : 'png');
  }
  function request(level: 'near' | 'full' | 'png') {
    if (host.disposed || stopped) return;
    const first = level === 'near';
    const image = (active = new Image());
    image.decoding = 'async';
    image.fetchPriority = texture.image ? 'low' : 'high';
    const finish = (success: boolean) => {
      if (active !== image) return;
      active = undefined;
      image.onload = image.onerror = null;
      clearTimeout(timer);
      if (host.disposed || stopped) return;
      if (!success) {
        image.removeAttribute('src');
        // A missing or unsupported WebP goes straight to the source PNG.
        // Keep any usable preview until a full-size replacement decodes.
        if (level !== 'png') request('png');
        else if (retries < 2)
          timer = setTimeout(() => request('png'), [200, 800][retries++]);
        else {
          // No permanent negative entry. A later visit can recover even if
          // only the CDN had a problem and the browser never went offline.
          failures.set(resume, Date.now() + 10000);
          globalThis.addEventListener?.('online', resume, { once: true });
        }
        return;
      }
      if (!first) {
        texture.removeEventListener('dispose', cancel);
        // Three's immutable GPU storage cannot be resized in place.
        if (texture.image) texture.dispose();
      }
      texture.image = image;
      texture.needsUpdate = true;
      loaded(!first, first ? resume : undefined);
    };
    image.onerror = () => finish(false);
    image.onload = () => {
      if (!image.decode) return finish(true);
      void image.decode().then(
        () => finish(true),
        () => finish(false),
      );
    };
    timer = setTimeout(() => finish(false), first ? 4000 : 45000);
    if (first) image.src = preview!;
    else if (level === 'full') image.src = exact!;
    else {
      const suffix = attempts
        ? (original.includes('?') ? '&' : '?') + 'retry=' + attempts
        : '';
      attempts++;
      image.src = original + suffix;
    }
  }
  texture.addEventListener('dispose', cancel);
  if (preview) request('near');
  else resume();
  return texture;
}

const treeSets = new WeakMap<TextureHost, TextureSet<'leaf' | 'bark'>>();

/** Called on a close tree district or by the first near pool. Both use the
 * same pending loads across camera movement and the transfer to the city. */
export function preloadTreeTextures(
  host: TextureHost,
  loader = new THREE.TextureLoader(),
) {
  const cached = treeSets.get(host);
  if (cached) {
    cached.retry();
    return cached;
  }
  const maps = loadTextureSet(
    host,
    loader,
    {
      leaf: '/textures/trees/leaf-atlas.png',
      bark: '/textures/trees/bark-albedo.png',
    },
    true,
  );
  treeSets.set(host, maps);
  return maps;
}
