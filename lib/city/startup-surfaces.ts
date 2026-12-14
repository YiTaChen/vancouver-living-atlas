import * as THREE from 'three';
export interface Packet {
  meta: { meshes: MeshRecord[] };
  buffer: ArrayBuffer;
}
interface MeshRecord {
  name: string;
  userData?: Record<string, unknown>;
  attributes: [string, number][];
  count: number;
}
export function* unpackGeometry({ meta, buffer }: Packet) {
  const bytes = new Uint8Array(buffer),
    view = new DataView(buffer);
  let cursor = 0;
  for (const record of meta.meshes as MeshRecord[]) {
    const geometry = new THREE.BufferGeometry();
    for (const [key, size] of record.attributes) {
      if (size === 0) {
        geometry.computeVertexNormals();
        continue;
      }
      const words = new Uint32Array(record.count * size);
      for (let c = 0; c < size; c++) {
        for (let i = c; i < words.length; i += size) {
          let d = bytes[cursor++];
          if (!d) {
            words[i] = view.getUint32(cursor, true);
            cursor += 4;
            continue;
          }
          if (d >= 128) {
            d &= 127;
            for (let shift = 7; shift < 32; shift += 7) {
              const v = bytes[cursor++];
              d |= (v & 127) << shift;
              if (v < 128) break;
            }
          }
          words[i] = words[i - d * size];
        }
      }
      geometry.setAttribute(
        key,
        new THREE.BufferAttribute(new Float32Array(words.buffer), size),
      );
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    yield { geometry, name: record.name, userData: record.userData ?? {} };
  }
  if (cursor !== bytes.length)
    throw Error('Unexpected startup geometry length');
}
export type Surface =
  ReturnType<typeof unpackGeometry> extends Generator<infer S> ? S : never;
