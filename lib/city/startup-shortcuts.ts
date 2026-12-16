import { readPack, type District } from './startup-cache';
import type { StartupQueue } from './startup-queue';
import type { Departure } from './startup-destinations';

// These are district centres, never player coordinates. The controllers still
// choose a legal starting point, including nearby water/air clearance checks.
// The integration test compares those actual starts to the predicted packets.
const centres: Record<Departure, [number, number]> = {
  walk: [1200, 0],
  drive: [600, 0],
  boat: [0, -1200],
  seaplane: [600, -600],
  helicopter: [1200, 0],
};
type Packet = Awaited<ReturnType<typeof readPack>>;
type Job = {
  part: District;
  controller: AbortController;
  result: Promise<Packet>;
  readers: number;
};

/** One optional background lane. It never attaches a mesh or changes the
 * camera. Limit retained CPU packets to the distinct preset districts. */
export class StartupShortcuts {
  private presets = new Map<Departure, District>();
  private cache = new Map<District, Packet>();
  // Direct reads belong to district residency. Interrupting the prediction
  // lane must not abort a visible district or start a second copy of it.
  private direct = new Map<District, Job>();
  private pending?: Job;
  private pausedUntil = 0;
  private closed = false;
  private failures = new Set<District>();
  private open = false;
  private requested?: District;
  private selected?: District;
  private unlock!: () => void;
  private afterPaint = new Promise<void>((resolve) => {
    this.unlock = resolve;
  });
  interactive() {
    if (this.open || this.closed) return;
    this.open = true;
    performance.mark('atlas.overview-interactive');
    this.unlock();
    if (this.requested) this.request(this.requested, true);
    this.requested = undefined;
  }
  constructor(
    districts: District[],
    private queue: StartupQueue,
  ) {
    for (const mode of Object.keys(centres) as Departure[]) {
      const [x, z] = centres[mode];
      const part = districts.find((d) => d.x === x && d.z === z);
      if (part) this.presets.set(mode, part);
    }
  }
  start(shared: Promise<unknown>) {
    if (
      (navigator as Navigator & { connection?: { saveData?: boolean } })
        .connection?.saveData
    )
      return;
    // Enqueue after the three travel inputs, before bulk scenery. Give
    // buildings and terrain a head start; they are common to every choice.
    void this.queue
      .background(async () => {
        await Promise.all([shared, this.afterPaint]);
        while (!this.closed) {
          if (this.queue.paused) {
            await this.queue.unblocked();
            if (this.closed) return;
            // The travel controller reports its actual district on the next
            // frame. Avoid starting and immediately aborting a new prediction.
            await new Promise((resolve) => setTimeout(resolve, 50));
            continue;
          }
          const wait = this.pausedUntil - performance.now();
          if (wait > 0) {
            await new Promise((resolve) => setTimeout(resolve, wait));
            continue;
          }
          const part = [...this.presets.values()].find(
            (d) =>
              !this.cache.has(d) &&
              !this.direct.has(d) &&
              !this.failures.has(d),
          );
          if (!part) return;
          const job = this.pending ?? this.request(part, false);
          await job.result.catch(() => {
            /* A click can retry a failed prediction. */
          });
        }
      })
      .catch(() => {
        /* A failed required source is handled by the engine. */
      });
  }
  private request(part: District, urgent: boolean, prediction = true) {
    const controller = new AbortController();
    if (prediction)
      performance.mark(
        'atlas.shortcut-' + (urgent ? 'promote' : 'prefetch') + '.' + part.file,
      );
    const job: Job = {
      part,
      controller,
      readers: 0,
      result: readPack(
        part,
        controller.signal,
        () => urgent || this.selected === part,
        prediction ? 4000 : undefined,
      )
        .then((packet) => {
          controller.signal.throwIfAborted();
          if (!this.closed) {
            this.cache.set(part, packet);
            performance.mark('atlas.shortcut-cached.' + part.file);
          }
          return packet;
        })
        .catch((error) => {
          if (prediction && !controller.signal.aborted) this.failures.add(part);
          throw error;
        })
        .finally(() => {
          if (this.pending === job) this.pending = undefined;
          if (this.direct.get(part) === job) this.direct.delete(part);
        }),
    };
    if (prediction) {
      this.pending = job;
      // A speculative request can be superseded before a consumer joins.
      void job.result.catch(() => {});
    } else this.direct.set(part, job);
    return job;
  }
  interrupt(keep?: District) {
    this.selected = keep;
    this.requested = undefined;
    this.pausedUntil = performance.now() + 320;
    if (this.pending && this.pending.part !== keep) {
      performance.mark('atlas.shortcut-cancel.' + this.pending.part.file);
      this.pending.controller.abort();
      this.pending = undefined;
    }
  }
  select(mode: Departure) {
    const part = this.presets.get(mode);
    this.interrupt(part);
    if (
      this.closed ||
      !part ||
      this.cache.has(part) ||
      this.pending ||
      this.direct.has(part)
    )
      return;
    if (this.open) this.request(part, true);
    else this.requested = part;
  }
  async read(part: District, signal: AbortSignal, urgent = true) {
    if (!this.open) await this.afterPaint;
    signal.throwIfAborted();
    if (this.closed) throw new DOMException('Closed', 'AbortError');
    if (urgent) this.interrupt(part);
    const cached = this.cache.get(part);
    if (cached) {
      performance.mark('atlas.shortcut-hit.' + part.file);
      return cached;
    }
    if (this.pending?.part === part) {
      const job = this.pending;
      // An in-flight prediction becomes the selected request. Cancelling
      // a stale selection must not abort a later selection of this same tile.
      performance.mark('atlas.shortcut-join.' + part.file);
      const packet = await job.result;
      signal.throwIfAborted();
      return packet;
    }
    if (![...this.presets.values()].includes(part))
      return readPack(part, signal, () => urgent || this.selected === part);
    const job = this.direct.get(part) ?? this.request(part, urgent, false);
    job.readers++;
    const stop = () => {
      if (--job.readers || this.direct.get(part) !== job) return;
      // A rapid return to this district must see a fresh request immediately.
      this.direct.delete(part);
      job.controller.abort();
    };
    signal.addEventListener('abort', stop, { once: true });
    try {
      const packet = await job.result;
      signal.throwIfAborted();
      return packet;
    } finally {
      signal.removeEventListener('abort', stop);
    }
  }
  dispose() {
    this.closed = true;
    this.unlock();
    this.interrupt();
    for (const job of this.direct.values()) job.controller.abort();
    this.direct.clear();
    this.cache.clear();
  }
}
