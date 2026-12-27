import type { BuildingPlan } from './building-bodies';

// Only charge time on the critical path. Road decode, district transfers and
// user input can all continue for longer than the worker's wait budget.
const MAX_WAIT_MS = 5000;

export function requestBuildingPlan(
  data: Record<string, unknown>,
  signal: AbortSignal,
) {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let expire: (() => void) | undefined;
  const result = new Promise<BuildingPlan | null>((resolve) => {
    if (signal.aborted || typeof Worker === 'undefined') {
      resolve(null);
      return;
    }
    let worker: Worker | undefined;
    const cancel = () => finish(null);
    const finish = (plan: BuildingPlan | null, status = 'error') => {
      if (!expire) return;
      expire = undefined;
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
      worker?.terminate();
      if (!signal.aborted) performance.mark('atlas.building-worker-' + status);
      resolve(signal.aborted ? null : plan);
    };
    expire = () => finish(null, 'timeout');
    try {
      performance.mark('atlas.building-worker-start');
      worker = new Worker(new URL('./building.worker.ts', import.meta.url), {
        type: 'module',
        name: 'Vancouver building geometry',
      });
      signal.addEventListener('abort', cancel, { once: true });
      worker.onerror = (event) => {
        event.preventDefault();
        cancel();
      };
      worker.onmessageerror = cancel;
      worker.onmessage = (event) => finish(event.data, 'ready');
      const { buildings, beachCoast, elevation } = data;
      worker.postMessage({ buildings, beachCoast, elevation });
    } catch {
      cancel();
    }
  });
  return {
    wait() {
      if (expire && timeout === undefined) {
        performance.mark('atlas.building-worker-wait');
        timeout = setTimeout(expire, MAX_WAIT_MS);
      }
      return signal.aborted ? null : result;
    },
  };
}
