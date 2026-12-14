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
};

/** One optional background lane. It never attaches a mesh or changes the
 * camera. Limit retained CPU packets to the distinct preset districts. */
export class StartupShortcuts {
  private presets = new Map<Departure, District>();
  private cache = new Map<District, Packet>();
  private pending?: Job;
  private pausedUntil = 0;
  private closed = false;
  private failures = new Set<District>();
  private open = false;
  private requested?: District;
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
            (d) => !this.cache.has(d) && !this.failures.has(d),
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
  private request(part: District, urgent: boolean) {
    const controller = new AbortController();
    performance.mark(
      'atlas.shortcut-' + (urgent ? 'promote' : 'prefetch') + '.' + part.file,
    );
    const job: Job = {
      part,
      controller,
      result: readPack(part, controller.signal, urgent, 4000)
        .then((packet) => {
          controller.signal.throwIfAborted();
          if (!this.closed) {
            this.cache.set(part, packet);
            performance.mark('atlas.shortcut-cached.' + part.file);
          }
          return packet;
        })
        .catch((error) => {
          if (!controller.signal.aborted) this.failures.add(part);
          throw error;
        })
        .finally(() => {
          if (this.pending === job) this.pending = undefined;
        }),
    };
    this.pending = job;
    // A speculative request can be superseded before a consumer joins.
    void job.result.catch(() => {});
    return job;
  }
  interrupt(keep?: District) {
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
    if (this.closed || !part || this.cache.has(part) || this.pending) return;
    if (this.open) this.request(part, true);
    else this.requested = part;
  }
  async read(part: District, signal: AbortSignal) {
    if (!this.open) await this.afterPaint;
    signal.throwIfAborted();
    if (this.closed) throw new DOMException('Closed', 'AbortError');
    this.interrupt(part);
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
      return job.result;
    }
    const packet = await readPack(part, signal, true);
    signal.throwIfAborted();
    if (!this.closed && [...this.presets.values()].includes(part)) {
      this.cache.set(part, packet);
      performance.mark('atlas.shortcut-cached.' + part.file);
    }
    return packet;
  }
  dispose() {
    this.closed = true;
    this.unlock();
    this.interrupt();
    this.cache.clear();
  }
}
