/** Pack two signed 16-bit cell coordinates without allocating a string.
 * Leave distant imported geometry unbounded and distinct from local cells. */
export function gridCellKey(x: number, z: number) {
  return x >= -32768 && x < 32768 && z >= -32768 && z < 32768
    ? x * 65536 + z
    : `${x},${z}`;
}
