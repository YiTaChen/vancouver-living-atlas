import * as T from 'three';
import { writePack } from './startup-pack.mjs';

// View-only packets. Full travel still uses the verified Float32 surfaces.
// Centres lie on multiples of 600 m, keeping the entire station in one tile.
export function prepareDistricts(folder, e, roads, envelope) {
  const cells = new Map(),
    point = new T.Vector3(),
    normal = new T.Vector3();
  const sun = new T.Vector3(-0.68, 0.85, 0.42).normalize();
  const color = new T.Color();
  function append(m, station = false, part, destination) {
    const g = m.geometry,
      p = g.attributes.position,
      c = g.attributes.color,
      n = g.attributes.normal;
    const matrix = new T.Matrix3().getNormalMatrix(m.matrixWorld);
    const tint = m.userData.groundPath
      ? 0xbdb092
      : m.name.includes('brick')
        ? 0xa57560
        : m.userData.asphaltSurface
          ? 0x616971
          : m.userData.groundObstruction
            ? 0x827967
            : 0xc8bfab;
    const v = [point, point.clone(), point.clone()];
    const index = (i) => (g.index ? g.index.getX(i) : i);
    const start = part?.start ?? 0;
    const end = part ? start + part.count : (g.index?.count ?? p.count);
    for (let i = start; i < end; i += 3) {
      for (let j = 0; j < 3; j++)
        v[j].fromBufferAttribute(p, index(i + j)).applyMatrix4(m.matrixWorld);
      const x = 600 * Math.round((v[0].x + v[1].x + v[2].x) / 1800);
      const z = 600 * Math.round((v[0].z + v[1].z + v[2].z) / 1800);
      const key = x + ',' + z;
      if (!destination && !cells.has(key))
        cells.set(key, {
          x,
          z,
          xyz: [[], [], []],
          rgb: [],
          station: 0,
          buildings: 0,
          walls: [],
          trees: [],
        });
      const cell = destination ?? cells.get(key);
      if (station) cell.station++;
      for (let j = 0; j < 3; j++) {
        const pos = v[j];
        cell.xyz[0].push(Math.round((pos.x - cell.x) * 32));
        cell.xyz[1].push(Math.round(pos.y * 64));
        cell.xyz[2].push(Math.round((pos.z - cell.z) * 32));
        if (station || part) {
          if (c) color.fromBufferAttribute(c, index(i + j));
          else color.copy(m.material.color);
          normal.fromBufferAttribute(n, index(i + j)).applyNormalMatrix(matrix);
          if (part) {
            const wall = Math.abs(normal.y) < 0.5;
            cell.walls.push(Number(wall));
            if (wall) color.lerp(glass, 0.34);
            color.multiplyScalar(
              (0.51 + 0.78 * Math.max(0, normal.dot(sun))) * (wall ? 0.83 : 1),
            );
          } else
            color.multiplyScalar(0.58 + 0.77 * Math.max(0, normal.dot(sun)));
        } else color.setHex(tint);
        for (const k of ['r', 'g', 'b'])
          cell.rgb.push(Math.min(255, Math.round(color[k] * 255)));
      }
    }
  }
  e.scene.updateMatrixWorld(true);
  for (const m of roads) append(m);
  for (const m of e.roads.children) if (m.userData.groundPath) append(m);
  envelope.traverse((m) => {
    if (m.isMesh) append(m, true);
  });
  if (!cells.get('1200,0')?.station) throw Error('Missing Waterfront shell');
  // Preserve the existing road cell order. Appending scenery after the station
  // keeps all of it out of the placement and street-height draw range.
  const cellAt = (x, z) =>
    cells.get(600 * Math.round(x / 600) + ',' + 600 * Math.round(z / 600));
  const glass = new T.Color(0x7aabbd);
  const deferred = new Map();
  const parts = e.data.rocketBuildingParts;
  // Retain complete multi-part structures if any floor dominates the skyline.
  const large = new Set();
  for (const part of parts) {
    const { minX, maxX, minZ, maxZ } = part.bounds;
    if (part.maxY - part.minY >= 12 || (maxX - minX) * (maxZ - minZ) >= 280)
      large.add(part.key);
  }
  for (const part of parts) {
    const cell = cellAt(...part.center);
    if (!cell || large.has(part.key) || !part.count) continue;
    deferred.set(part.start, part.count);
    cell.buildings++;
    append(e.data.rocketBuildingMesh, false, part, cell);
  }
  // Keep the tallest silhouette in each small patch. Individual tree positions
  // are packed only once across the base and the optional district overlays.
  const canopy = new Map(),
    trees = [];
  for (const tree of e.detailedTrees.trees) {
    const key = Math.floor(tree.x / 22) + ',' + Math.floor(tree.z / 22);
    if (!canopy.has(key) || canopy.get(key).h < tree.h) canopy.set(key, tree);
  }
  const tallest = new Set(canopy.values());
  for (const tree of e.detailedTrees.trees) {
    const cell = cellAt(Math.round(tree.x * 4) / 4, Math.round(tree.z * 4) / 4);
    if (!cell || tallest.has(tree)) trees.push(tree);
    else cell.trees.push(tree);
  }
  const bodyVertices = Array.from(cells.values()).reduce(
    (sum, c) => sum + c.walls.length,
    0,
  );
  if (
    bodyVertices !==
      Array.from(deferred.values()).reduce(
        (total, count) => total + count,
        0,
      ) ||
    trees.length +
      Array.from(cells.values()).reduce((sum, c) => sum + c.trees.length, 0) !==
      e.detailedTrees.trees.length
  ) {
    throw Error('Scenery omitted or duplicated in overview partition');
  }
  const extraTrees = Math.max(
    ...Array.from(cells.values(), (c) => c.trees.length),
  );
  console.log(
    'Opening LOD',
    parts.length - deferred.size,
    trees.length,
    'deferred',
    deferred.size,
    e.detailedTrees.trees.length - trees.length,
  );
  const forests = new Map();
  const details = Array.from(
    cells.values(),
    ({ x, z, xyz, rgb, station, buildings, walls, trees }, i) => {
      forests.set(x + ',' + z, trees);
      const count = rgb.length / 3;
      if (
        xyz.some((a) =>
          a.some((v) => !Number.isFinite(v) || Math.abs(v) > 32767),
        )
      )
        throw Error('Invalid preview district ' + x + ',' + z);
      return {
        x,
        z,
        ...writePack(
          folder,
          'detail-' + i,
          {
            x,
            z,
            count,
            station,
            buildings,
            bodyVertices: walls.length,
          },
          [
            ...xyz.map((a) => Buffer.from(new Int16Array(a).buffer)),
            Buffer.from(rgb),
            Buffer.from(walls),
          ],
        ),
      };
    },
  );
  return { deferred, trees, extraTrees, details, forests };
}
export function packForest(trees) {
  const forest = new Int16Array(trees.length * 4);
  trees.forEach((t, i) =>
    forest.set(
      [
        Math.round(t.x * 4),
        Math.round(t.y * 4),
        Math.round(t.z * 4),
        Math.round(t.h * 4) * (t.conifer ? -1 : 1),
      ],
      i * 4,
    ),
  );
  return Buffer.from(forest.buffer);
}
