/** A foreground request bypasses the background pool, even when every slot
 * is occupied. In-flight HTTP bodies can finish. Park queued requests and
 * CPU continuations until a matching tile is on screen or fails. */
export class StartupQueue {
  private active = 0;
  private pending: (() => void)[] = [];
  private foreground: AbortController | null = null;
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
    if (this.foreground) return;
    for (const wake of this.sleepers) wake();
    this.sleepers.clear();
    while (
      !this.foreground &&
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
    while (this.foreground && !this.signal.aborted)
      await new Promise<void>((resolve) => this.sleepers.add(resolve));
  }
  get paused() {
    return !!this.foreground;
  }
  cancel() {
    this.foreground?.abort();
    this.foreground = null;
    this.resume();
  }
  async prioritize(run: (signal: AbortSignal) => Promise<void>) {
    if (this.signal.aborted) return;
    this.foreground?.abort();
    const current = (this.foreground = new AbortController());
    try {
      await run(current.signal);
    } finally {
      if (current === this.foreground) {
        this.foreground = null;
        this.resume();
      }
    }
  }
}
