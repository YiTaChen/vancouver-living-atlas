import type { StationId } from './skytrain-network';
import { transfer } from './startup-transfer';

/** Only the selected destination can speculate on a model. Route alignment,
 * validation, station ownership and GPU upload stay in SkyTrainTravel. */
export class StartupModels {
  private saved = new Map<StationId, Promise<ArrayBuffer | null>>();
  private pending?: { id: StationId; controller: AbortController };
  constructor(private signal: AbortSignal) {
    signal.addEventListener(
      'abort',
      () => {
        this.cancel();
        this.saved.clear();
      },
      { once: true },
    );
  }
  cancel() {
    if (!this.pending) return;
    this.pending.controller.abort();
    this.saved.delete(this.pending.id);
    this.pending = undefined;
  }
  warm(view: string) {
    if (this.signal.aborted) return;
    if (view === 'central-library') {
      void import('./assets/library-interior').catch(() => {
        /* LibraryVisit can retry. */
      });
      return;
    }
    const id =
      view === 'skytrain'
        ? 'main-street-science-world'
        : view === 'waterfront'
          ? 'waterfront'
          : null;
    if (!id || this.saved.has(id)) return;
    this.cancel();
    const controller = new AbortController();
    const request = (this.pending = { id, controller });
    // Station files have stable names. Revalidate even on a warm cache,
    // reset the watchdog while bytes arrive and retry temporary failures.
    const load = transfer(
      '/models/skytrain-stations/' + id + '.json',
      controller.signal,
      true,
      4000,
      (url, init) =>
        fetch(url, {
          ...init,
          cache: init?.cache === 'reload' ? 'reload' : 'no-cache',
        }),
    )
      .catch(() => {
        // A late abort must not evict a new visit to the same station.
        if (this.pending === request) this.saved.delete(id);
        return null;
      })
      .finally(() => {
        if (this.pending === request) this.pending = undefined;
      });
    this.saved.set(id, load);
  }
  take(id: StationId) {
    const ready = this.saved.get(id);
    this.saved.delete(id);
    return ready;
  }
}
