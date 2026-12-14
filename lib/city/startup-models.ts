import type { StationId } from './skytrain-network';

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
    const timer = setTimeout(() => controller.abort(), 4000);
    this.saved.set(
      id,
      fetch('/models/skytrain-stations/' + id + '.json', {
        signal: controller.signal,
        priority: 'high',
        cache: 'no-cache',
      })
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null)
        .finally(() => {
          clearTimeout(timer);
          if (this.pending === request) this.pending = undefined;
        }),
    );
  }
  take(id: StationId) {
    const ready = this.saved.get(id);
    this.saved.delete(id);
    return ready;
  }
}
