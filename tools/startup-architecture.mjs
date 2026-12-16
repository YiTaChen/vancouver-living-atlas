import * as T from 'three';
import { writePack } from './startup-pack.mjs';

// Keep the same owner as the body in prepareDistricts. Splitting only at
// building boundaries avoids drawing windows on an absent neighbour's wall.
function owner(ring) {
  const centre = (i) =>
    600 * Math.round(ring.reduce((n, p) => n + p[i], 0) / ring.length / 600);
  return centre(0) + ',' + centre(1);
}

export function saveArchitecture(folder, groups, districts) {
  const areas = new Map(
    districts.map(({ x, z }) => [
      x + ',' + z,
      { x, z, groups: new Map(), shapes: new Map(), bounds: new T.Box3() },
    ]),
  );
  for (const { id, parts } of groups) {
    for (const part of parts) {
      const area = areas.get(owner(part.polygon[0]));
      if (!area) throw Error('Missing architecture body ' + part.key);
      let cell = area.groups.get(id);
      if (!cell) {
        cell = { id, parts: [], bounds: new T.Box3() };
        area.groups.set(id, cell);
      }
      for (const [x, z] of part.polygon[0]) {
        cell.bounds.expandByPoint(
          new T.Vector3(x, part.ground + part.minHeight, z),
        );
        cell.bounds.expandByPoint(
          new T.Vector3(x, part.ground + part.height + 5, z),
        );
      }
      // Multi-level roofs reference the same upper footprints many times.
      // Preserve exact projected coordinates, including courtyard holes.
      const shape = (polygon) => {
        if (!area.shapes.has(polygon))
          area.shapes.set(polygon, area.shapes.size);
        return area.shapes.get(polygon);
      };
      cell.parts.push({
        ...part,
        polygon: shape(part.polygon),
        roofExclusions: part.roofExclusions?.map(shape),
      });
    }
  }
  const result = new Map();
  for (const [key, { x, z, groups, shapes, bounds }] of areas) {
    if (!groups.size) continue;
    const cells = Array.from(groups.values(), (cell) => {
      bounds.union(cell.bounds);
      return {
        id: key + '/' + cell.id,
        parts: cell.parts,
        min: cell.bounds.min.toArray(),
        max: cell.bounds.max.toArray(),
      };
    });
    const part = writePack(
      folder,
      'architecture-' + result.size,
      {
        x,
        z,
        cells,
        shapes: [...shapes.keys()],
      },
      [],
    );
    result.set(key, {
      ...part,
      min: bounds.min.toArray(),
      max: bounds.max.toArray(),
    });
  }
  return result;
}
