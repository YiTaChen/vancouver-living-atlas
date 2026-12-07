import data from './deadman-cover.json';
import { hash } from './geo';

// Metro Vancouver 2020 land-cover classes aggregated onto the city's metre grid.
// A '.' cell is outside the sampled land or unclassified.
function coverAt(x: number, z: number) {
  const row = Math.round((z - data.z) / data.cell);
  const column = Math.round((x - data.x) / data.cell);
  return data.rows[row]?.[column];
}
const ground: Readonly<Partial<Record<string, number>>> = {
  p: 0x898d88, // paved / built
  b: 0x9c9988, // exposed gravel or rock
  s: 0x948373, // soil, dry vegetation
  c: 0x526748,
  d: 0x61754f,
  h: 0x76815c,
  g: 0x84955d, // low vegetation, including lawns
  e: 0x9e9a88, // existing dry terrain where the newer raster shows water
};
export function deadmanGroundColour(x: number, z: number) {
  return ground[coverAt(x, z) ?? ''];
}

export function deadmanCanopy() {
  return data.crowns.map(([column, row]) => {
    const x = data.x + column * data.cell,
      z = data.z + row * data.cell;
    const seed = x * 3.11 + z * 11.5;
    return {
      x,
      z,
      h: 8 + 6 * hash(seed),
      conifer: data.rows[row][column] === 'c',
      seed,
    };
  });
}
