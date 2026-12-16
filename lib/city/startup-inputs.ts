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
      const signal = key === 'collision' ? this.collisionSignal() : this.signal;
      p = readPack(this.parts[key], signal, urgent).catch((error) => {
        this.pending.delete(key);
        throw error;
      });
      this.pending.set(key, p);
    }
    return p;
  }
  private collisionSignal() {
    // Whichever source wins, a shared map that is now complete supersedes
    // every fallback reader. Release the compressed packet and its metadata.
    const controller = new AbortController();
    const retire = () => {
      this.signal.removeEventListener('abort', retire);
      this.pending.delete('collision');
      controller.abort();
    };
    if (this.signal.aborted) retire();
    else this.signal.addEventListener('abort', retire, { once: true });
    void this.shared.then(retire, retire);
    return controller.signal;
  }
  private async obstacles(urgent: boolean) {
    if (!urgent || !this.parts.collision) {
      await this.shared;
      return;
    }
    // Source downloads normally win. Never require the entire source GIS
    // to finish before an explicit first walk, drive or harbour departure.
    const loaded = this.shared.then(() => true);
    if (
      await Promise.race([
        loaded,
        new Promise<false>((resolve) => setTimeout(() => resolve(false), 160)),
      ])
    )
      return;
    const fallback = this.get('collision', true)
      .then(({ meta }) => {
        if (!meta?.elevation || !Array.isArray(meta.buildings?.features))
          throw Error('Invalid travel collision data');
        return meta;
      })
      .catch(async () => {
        this.signal.throwIfAborted();
        await this.shared;
      });
    return Promise.race([this.shared.then(() => undefined), fallback]);
  }
  async prepare(flying: boolean, boat: boolean, urgent = true) {
    const [water, roads, air, collision] = await Promise.all([
      this.get('water', urgent),
      boat ? null : this.get('roads', urgent),
      flying ? this.get('air', urgent) : null,
      this.obstacles(urgent),
    ]);
    this.signal.throwIfAborted();
    if (!this.matches()) throw Error('Travel source mismatch');
    return { collision, water: water.meta, roads: roads?.meta, air: air?.meta };
  }
}
