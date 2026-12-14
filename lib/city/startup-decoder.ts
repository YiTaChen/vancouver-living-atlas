import * as T from 'three';
import type { Packet, Surface } from './startup-surfaces';

interface Decoded {
  name: string;
  userData: Record<string, unknown>;
  attributes: { key: string; array: Float32Array; itemSize: number }[];
  min: number[];
  max: number[];
  centre: number[];
  radius: number;
}

function restore({
  name,
  userData,
  attributes,
  min,
  max,
  centre,
  radius,
}: Decoded): Surface {
  const geometry = new T.BufferGeometry();
  for (const { key, array, itemSize } of attributes)
    geometry.setAttribute(key, new T.BufferAttribute(array, itemSize));
  geometry.boundingBox = new T.Box3(
    new T.Vector3().fromArray(min),
    new T.Vector3().fromArray(max),
  );
  geometry.boundingSphere = new T.Sphere(
    new T.Vector3().fromArray(centre),
    radius,
  );
  return { geometry, name, userData };
}

export class SurfaceDecoder {
  private worker?: Worker;
  private id = 0;
  private requests = new Map<number, (items: Surface[] | null) => void>();
  constructor(private signal: AbortSignal) {
    if (signal.aborted || typeof Worker === 'undefined') return;
    try {
      this.worker = new Worker(
        new URL('./surfaces.worker.ts', import.meta.url),
        { type: 'module', name: 'Vancouver surfaces' },
      );
      this.worker.onerror = (e) => {
        e.preventDefault();
        this.dispose();
      };
      this.worker.onmessageerror = this.dispose;
      this.worker.onmessage = ({
        data,
      }: {
        data: { id: number; items: Decoded[] };
      }) => {
        const done = this.requests.get(data.id);
        if (!done) return;
        try {
          done(data.items.map(restore));
        } catch {
          this.dispose();
        }
      };
      signal.addEventListener('abort', this.dispose, { once: true });
    } catch {
      this.dispose();
    }
  }
  read(packet: Packet) {
    const worker = this.worker;
    if (!worker) return null;
    const id = ++this.id;
    return new Promise<Surface[] | null>((resolve) => {
      const timer = setTimeout(this.dispose, 8000);
      this.requests.set(id, (items) => {
        clearTimeout(timer);
        this.requests.delete(id);
        resolve(items);
      });
      try {
        // Retain the validated packet for local fallback without another GET.
        const buffer = packet.buffer.slice(0);
        worker.postMessage({ id, packet: { meta: packet.meta, buffer } }, [
          buffer,
        ]);
      } catch {
        this.dispose();
      }
    });
  }
  dispose = () => {
    this.signal.removeEventListener('abort', this.dispose);
    this.worker?.terminate();
    this.worker = undefined;
    for (const finish of this.requests.values()) finish(null);
  };
}
