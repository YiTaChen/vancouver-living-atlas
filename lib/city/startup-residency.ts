import type { District } from './startup-cache';

type Pending = {
  controller: AbortController;
  done: Promise<void>;
  selected: boolean;
};

// Keep geometry resident independently for each layer. Only the layer that
// actually became drawable hides its matching fallback. Tile identity is the
// manifest entry (never the current camera or an in-flight request number).
export class DistrictLayer<View> {
  private cache = new Map<District, View>();
  private pending = new Map<District, Pending>();
  private failures = new Map<District, { attempts: number; after: number }>();
  visible: District[] = [];
  constructor(
    private capacity: number,
    private read: (
      d: District,
      signal: AbortSignal,
      urgent: boolean,
    ) => Promise<View>,
    private attach: (view: View, show: boolean) => void,
    private release: (view: View) => void,
    private changed: () => void,
  ) {}
  get size() {
    return this.cache.size;
  }
  get(d: District) {
    return this.cache.get(d);
  }
  forEach(fn: (view: View) => void) {
    this.cache.forEach(fn);
  }
  retain(wanted: District[]) {
    for (const [d, job] of this.pending) {
      if (wanted.includes(d)) continue;
      this.pending.delete(d);
      job.controller.abort();
    }
    for (const d of this.failures.keys())
      if (!wanted.includes(d)) this.failures.delete(d);
  }
  // Retained cells may fill every slot while a new target is downloading.
  // Test cell identity and attachment, not just cache or visible counts.
  covers(wanted: District[], ready?: (view: View) => boolean) {
    return wanted.every((cell) => {
      const view = this.cache.get(cell);
      return (
        view !== undefined &&
        this.visible.includes(cell) &&
        (!ready || ready(view))
      );
    });
  }
  reconnect() {
    for (const failure of this.failures.values()) failure.after = 0;
  }
  show(wanted: District[]) {
    const next = wanted.filter((d) => this.cache.has(d));
    // While panning, keep drawing the previous edge until its replacement
    // is present. Reserve spare slots so a late decode never evicts a draw.
    if (next.length < wanted.length)
      for (const d of this.visible) {
        if (next.length >= Math.max(wanted.length, this.visible.length)) break;
        if (!next.includes(d)) next.push(d);
      }
    if (
      next.length === this.visible.length &&
      next[0] === this.visible[0] &&
      next.every((d) => this.visible.includes(d))
    )
      return;
    for (const d of this.visible)
      if (!next.includes(d)) this.attach(this.cache.get(d)!, false);
    for (const d of next) {
      const view = this.cache.get(d)!;
      if (!this.visible.includes(d)) this.attach(view, true);
      this.cache.delete(d);
      this.cache.set(d, view);
    }
    this.visible = next;
    this.changed();
  }
  private request(d: District, urgent: boolean) {
    const current = this.pending.get(d);
    if (current) return current;
    const controller = new AbortController();
    const job = {
      controller,
      selected: false,
      done: this.read(d, controller.signal, urgent)
        .then((view) => {
          if (controller.signal.aborted) {
            this.release(view);
            return;
          }
          this.failures.delete(d);
          this.cache.set(d, view);
          if (this.cache.size > this.capacity) {
            for (const [key, old] of this.cache) {
              if (key === d || this.visible.includes(key)) continue;
              this.cache.delete(key);
              this.release(old);
              break;
            }
          }
        })
        .catch((error) => {
          if (!controller.signal.aborted) {
            const attempts = 1 + (this.failures.get(d)?.attempts ?? 0);
            this.failures.set(d, {
              attempts,
              // Back off on a persistent outage but keep a stationary camera
              // eligible for recovery. Leaving the view forgets the failure.
              after:
                performance.now() +
                Math.min(30000, 650 * 2 ** Math.min(attempts - 1, 6)),
            });
          }
          throw error;
        })
        .finally(() => {
          if (this.pending.get(d) === job) this.pending.delete(d);
        }),
    };
    this.pending.set(d, job);
    return job;
  }
  async select(d: District, signal: AbortSignal) {
    signal.throwIfAborted();
    this.retain([d]);
    if (this.cache.has(d) && !this.pending.has(d)) return;
    const job = this.request(d, true);
    // A promoted fill shares its fetch and decode. The selecting caller now
    // owns publication, even if the fill queued its completion handler first.
    job.selected = true;
    const stop = () => {
      if (this.pending.get(d) === job) this.pending.delete(d);
      job.controller.abort();
    };
    signal.addEventListener('abort', stop, { once: true });
    try {
      await job.done;
      signal.throwIfAborted();
    } finally {
      signal.removeEventListener('abort', stop);
    }
  }
  // A single optional request at a time. Selection adopts a matching request.
  fill(wanted: District[], now: number, finish: (d: District) => void) {
    this.retain(wanted);
    if (this.pending.size) return;
    const d = wanted.find((cell) => {
      const failed = this.failures.get(cell);
      return !this.cache.has(cell) && (!failed || failed.after <= now);
    });
    if (!d) return;
    const job = this.request(d, d === wanted[0]);
    void job.done.then(
      () => {
        if (!job.selected && !job.controller.signal.aborted) finish(d);
      },
      () => {
        /* A later frame can retry without blocking the main scene. */
      },
    );
  }
  dispose() {
    this.retain([]);
    this.cache.forEach(this.release);
    this.cache.clear();
    this.visible = [];
  }
}
