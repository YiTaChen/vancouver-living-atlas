import { strict as assert } from 'node:assert';

// Keep the quantization and the triangle order of the original overview.
// Delta code each axis independently. Separated high bytes gzip well.
export function packPositions(xyz, readPositions) {
  const ids = new Map(),
    axes = [[], [], []],
    count = xyz.length / 3;
  const indices = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const x = xyz[i * 3],
      y = xyz[i * 3 + 1],
      z = xyz[i * 3 + 2];
    if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > 32767)
      throw Error('Overview coordinate out of range');
    const key = x * 4294967296 + y * 65536 + z;
    if (!ids.has(key)) {
      ids.set(key, ids.size);
      axes[0].push(x);
      axes[1].push(y);
      axes[2].push(z);
    }
    indices[i] = ids.get(key);
  }
  const unique = ids.size;
  assert(unique < 1 << 23);
  const bytes = new Uint8Array(6 * unique + 3 * count);
  for (let c = 0; c < 3; c++) {
    let prev = 0;
    for (let i = 0; i < unique; i++) {
      const x = axes[c][i],
        d = ((x - prev) << 16) >> 16,
        code = (d << 1) ^ (d >> 31);
      bytes[c * unique + i] = code;
      bytes[(c + 3) * unique + i] = code >>> 8;
      prev = x;
    }
  }
  let prev = 0;
  for (let i = 0; i < count; i++) {
    const d = indices[i] - prev,
      code = (d << 1) ^ (d >> 31),
      j = unique * 6 + i;
    bytes[j] = code;
    bytes[j + count] = code >>> 8;
    bytes[j + 2 * count] = code >>> 16;
    prev = indices[i];
  }
  const result = readPositions(bytes.buffer, 0, count, unique);
  assert.equal(result.next, bytes.length);
  for (let i = 0; i < count; i++)
    for (let c = 0; c < 3; c++) {
      if (result.coords[c * unique + result.indices[i]] !== xyz[3 * i + c])
        throw Error('Overview coordinate mismatch');
    }
  return { unique, bytes: Buffer.from(bytes.buffer) };
}
