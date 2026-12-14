import * as T from 'three';
import { writePack } from './startup-pack.mjs';

// View-only packets. Full travel still uses the verified Float32 surfaces.
// Centres lie on multiples of 600 m, keeping the entire station in one tile.
export function saveDistricts(folder, e, roads, envelope) {
  const cells = new Map(),
    point = new T.Vector3(),
    normal = new T.Vector3();
  const sun = new T.Vector3(-0.68, 0.85, 0.42).normalize();
  const color = new T.Color();
  function append(m, station = false) {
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
    for (let i = 0; i < (g.index?.count ?? p.count); i += 3) {
      for (let j = 0; j < 3; j++)
        v[j].fromBufferAttribute(p, index(i + j)).applyMatrix4(m.matrixWorld);
      const x = 600 * Math.round((v[0].x + v[1].x + v[2].x) / 1800);
      const z = 600 * Math.round((v[0].z + v[1].z + v[2].z) / 1800);
      const key = x + ',' + z;
      if (!cells.has(key))
        cells.set(key, { x, z, xyz: [[], [], []], rgb: [], station: 0 });
      const cell = cells.get(key);
      if (station) cell.station++;
      for (let j = 0; j < 3; j++) {
        const pos = v[j];
        cell.xyz[0].push(Math.round((pos.x - x) * 32));
        cell.xyz[1].push(Math.round(pos.y * 64));
        cell.xyz[2].push(Math.round((pos.z - z) * 32));
        if (station) {
          if (c) color.fromBufferAttribute(c, index(i + j));
          else color.copy(m.material.color);
          normal.fromBufferAttribute(n, index(i + j)).applyNormalMatrix(matrix);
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
  return Array.from(cells.values(), ({ x, z, xyz, rgb, station }, i) => {
    const count = rgb.length / 3;
    if (
      xyz.some((a) => a.some((v) => !Number.isFinite(v) || Math.abs(v) > 32767))
    )
      throw Error('Invalid preview district ' + x + ',' + z);
    return {
      x,
      z,
      ...writePack(folder, 'detail-' + i, { x, z, count, station }, [
        ...xyz.map((a) => Buffer.from(new Int16Array(a).buffer)),
        Buffer.from(rgb),
      ]),
    };
  });
}
