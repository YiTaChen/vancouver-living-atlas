// Lossless per-component back distances. Retain each Float32 bit (including
// signed zero), original triangle order and duplicated flat-shaded vertices.
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
export const digest = (data) => createHash('sha256').update(data).digest('hex');
function writeBytes(folder, name, bytes) {
  const sha = digest(bytes);
  const file = name + '-' + sha.slice(0, 16) + '.bin';
  writeFileSync(folder + '/' + file, bytes);
  console.log(file, bytes.length);
  return { file, sha };
}
export function writePack(folder, name, meta, sections) {
  const json = Buffer.from(JSON.stringify(meta));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(json.length);
  const bytes = gzipSync(Buffer.concat([size, json, ...sections]), {
    level: 6,
  });
  return writeBytes(folder, name, bytes);
}

// Split the verified gzip stream, preserving the exact geometry, compression
// ratio and decoder. Only the fragments of a large packet are published.
function splitPacket(folder, name, packet, target, threshold = target) {
  const bytes = readFileSync(folder + '/' + packet.file);
  if (bytes.length <= threshold) return packet;
  const count = Math.ceil(bytes.length / target);
  const size = Math.ceil(bytes.length / count);
  const [first, ...tail] = Array.from({ length: count }, (_, i) =>
    writeBytes(
      folder,
      i ? 'chunk-' + name + '-' + i : name,
      bytes.subarray(i * size, (i + 1) * size),
    ),
  );
  return { ...first, split: { tail, packetSha: packet.sha } };
}
export function splitDistrict(folder, name, packet) {
  return splitPacket(folder, name, packet, 192 * 1024, 480 * 1024);
}
export function splitOverview(folder, packet) {
  return splitPacket(folder, 'overview', packet, 512 * 1024);
}
function values({ array, itemSize }) {
  if (!(array instanceof Float32Array)) throw Error('Unexpected attribute');
  const words = new Uint32Array(array.buffer, array.byteOffset, array.length);
  const output = Buffer.allocUnsafe(5 * words.length);
  let cursor = 0;
  for (let c = 0; c < itemSize; c++) {
    const last = new Map();
    for (let i = c; i < words.length; i += itemSize) {
      const w = words[i],
        prev = last.get(w);
      last.set(w, i);
      if (prev === undefined) {
        output[cursor++] = 0;
        output.writeUInt32LE(w, cursor);
        cursor += 4;
      } else {
        let d = (i - prev) / itemSize;
        while (d >= 128) {
          output[cursor++] = 128 | (d & 127);
          d >>>= 7;
        }
        output[cursor++] = d;
      }
    }
  }
  return output.subarray(0, cursor);
}
export function saveGeometry(folder, name, entries, extra = {}) {
  const buffers = [];
  const meshes = entries.map(({ geometry: g, name, userData }, order) => {
    if (g.index) throw Error('Unexpected index');
    const attributes = [];
    for (const [key, a] of Object.entries(g.attributes)) {
      if (key === 'normal') {
        const clone = g.clone();
        clone.computeVertexNormals();
        const normals = clone.attributes.normal;
        if (
          Buffer.from(a.array.buffer).equals(Buffer.from(normals.array.buffer))
        ) {
          attributes.push([key, 0]);
          continue;
        }
      }
      attributes.push([key, a.itemSize]);
      buffers.push(values(a));
    }
    return {
      name,
      userData,
      count: g.attributes.position.count,
      attributes,
      order,
    };
  });
  return writePack(folder, name, { meshes, ...extra }, buffers);
}
