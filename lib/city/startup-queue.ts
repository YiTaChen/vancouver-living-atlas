/** A foreground request bypasses the background pool, even when every slot
 * is occupied. In-flight HTTP bodies can finish. Park queued requests and
 * CPU continuations until a matching tile is on screen or fails. */
export class StartupQueue {
  private active = 0;
  private pending: (() => void)[] = [];
  private foreground: AbortController | null = null;
  private released?: AbortController;
  private sleepers = new Set<() => void>();
  constructor(
    private signal: AbortSignal,
    private slots = 4,
  ) {
    signal.addEventListener(
      'abort',
      () => {
        this.foreground?.abort();
        this.foreground = null;
        this.resume();
      },
      { once: true },
    );
  }
  private resume() {
    if (this.paused) return;
    for (const wake of this.sleepers) wake();
    this.sleepers.clear();
    while (
      !this.paused &&
      this.pending.length &&
      (this.active < this.slots || this.signal.aborted)
    )
      this.pending.shift()!();
  }
  async background<T>(run: () => Promise<T>): Promise<T> {
    await new Promise<void>((resolve) => {
      this.pending.push(() => {
        this.active++;
        resolve();
      });
      this.resume();
    });
    try {
      await this.unblocked();
      this.signal.throwIfAborted();
      return await run();
    } finally {
      this.active--;
      this.resume();
    }
  }
  async unblocked() {
    while (this.paused && !this.signal.aborted)
      await new Promise<void>((resolve) => this.sleepers.add(resolve));
  }
  get paused() {
    return !!this.foreground && this.foreground !== this.released;
  }
  get selecting() {
    return !!this.foreground;
  }
  cancel() {
    this.foreground?.abort();
    this.foreground = null;
    this.resume();
  }
  async prioritize(
    run: (signal: AbortSignal) => Promise<void>,
    reserveMs?: number,
  ) {
    if (this.signal.aborted) return;
    this.foreground?.abort();
    const current = (this.foreground = new AbortController());
    // A healthy slow request keeps its progress and priority, even after the
    // background receives permission to proceed. A newer selection can still
    // cancel it. Never extend a slow transfer into a full-map stall.
    const timer =
      reserveMs === undefined
        ? undefined
        : setTimeout(() => {
            if (this.foreground === current) {
              this.released = current;
              this.resume();
            }
          }, reserveMs);
    try {
      await run(current.signal);
    } finally {
      clearTimeout(timer);
      if (current === this.released) this.released = undefined;
      if (current === this.foreground) {
        this.foreground = null;
        this.resume();
      }
    }
  }
}
