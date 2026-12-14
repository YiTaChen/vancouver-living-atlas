// Positions are shared across hard edges. Decode the original triangle stream
// without welding its independent flat colours or introducing new rounding.
export function readPositions(
  buffer: ArrayBuffer,
  offset: number,
  count: number,
  unique: number,
) {
  const bytes = new Uint8Array(buffer, offset, 6 * unique + 3 * count);
  const coords = new Int16Array(unique * 3);
  for (let c = 0; c < 3; c++) {
    let value = 0;
    for (let i = c * unique; i < (c + 1) * unique; i++) {
      const code = bytes[i] | (bytes[3 * unique + i] << 8);
      // Modulo Int16, including a jump across the signed boundary.
      value += (code >>> 1) ^ -(code & 1);
      coords[i] = value;
    }
  }
  const indices = new Uint32Array(count);
  let index = 0;
  for (let i = 0; i < count; i++) {
    const j = 6 * unique + i;
    const code =
      bytes[j] | (bytes[j + count] << 8) | (bytes[j + 2 * count] << 16);
    index += (code >>> 1) ^ -(code & 1);
    if (index < 0 || index >= unique) throw Error('Invalid overview triangle');
    indices[i] = index;
  }
  return { coords, indices, next: offset + bytes.length };
}
