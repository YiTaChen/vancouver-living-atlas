import { readPack, type TravelParts } from './startup-cache';
import type { StartupQueue } from './startup-queue';

/** Background work enters the normal pool. A direct selection can start
 * a still-queued part now, sharing one transfer with the background job. */
export class StartupInputs {
  private pending = new Map<keyof TravelParts, ReturnType<typeof readPack>>();
  constructor(
    private parts: TravelParts,
    private signal: AbortSignal,
    readonly shared: Promise<unknown>,
    queue: StartupQueue,
    private matches: () => boolean,
  ) {
    for (const key of ['water', 'roads', 'air'] as const)
      void queue
        .background(() => this.get(key, false))
        .catch(() => {
          /* Retry on selection. */
        });
  }
  private get(key: keyof TravelParts, urgent: boolean) {
    let p = this.pending.get(key);
    if (!p) {
      p = readPack(this.parts[key], this.signal, urgent).catch((error) => {
        this.pending.delete(key);
        throw error;
      });
      this.pending.set(key, p);
    }
    return p;
  }
  async prepare(flying: boolean, boat: boolean, urgent = true) {
    const [water, roads, air] = await Promise.all([
      this.get('water', urgent),
      boat ? null : this.get('roads', urgent),
      flying ? this.get('air', urgent) : null,
      this.shared,
    ]);
    this.signal.throwIfAborted();
    if (!this.matches()) throw Error('Travel source mismatch');
    return { water: water.meta, roads: roads?.meta, air: air?.meta };
  }
}
