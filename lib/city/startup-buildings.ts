import type { BuildingPlan } from './building-bodies';

// This job overlaps the overview and road decode. A failed worker falls back
// to the identical local factory. Only the requesting engine can consume it.
export function requestBuildingPlan(
  data: Record<string, unknown>,
  signal: AbortSignal,
) {
  return new Promise<BuildingPlan | null>((resolve) => {
    if (signal.aborted || typeof Worker === 'undefined') {
      resolve(null);
      return;
    }
    let worker: Worker | undefined;
    const cancel = () => finish(null);
    const timeout = setTimeout(cancel, 5000);
    const finish = (plan: BuildingPlan | null) => {
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
      worker?.terminate();
      resolve(signal.aborted ? null : plan);
    };
    try {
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
      worker.onmessage = (event) => finish(event.data);
      const { buildings, beachCoast, elevation } = data;
      worker.postMessage({ buildings, beachCoast, elevation });
    } catch {
      cancel();
    }
  });
}
