import * as THREE from 'three';
import type { CityEngine } from './engine';
import { lines, project } from './geo';
import { createLandmarkGroundSampler } from './landmark-ground';

const centre = project([-123.1169953, 49.3008938]);
const radius = 58;
const inReach = (x: number, z: number) =>
  (x - centre[0]) ** 2 + (z - centre[1]) ** 2 <= radius * radius;

/** The citywide shore is a six-metre ribbon above the terrain. Replace just
 * this headland with the physical foreshore down to the existing water mask. */
export function addBrocktonForeshore(e: CityEngine, lip: THREE.Vector3[]) {
  const shore = e.terrain.children.find(
    (m) => m.userData.groundShoreKind === 'seawall',
  );
  if (!(shore instanceof THREE.Mesh) || !e.data.beachCoast?.shoreline) return;
  const geom = shore.geometry,
    p = geom.getAttribute('position'),
    indices: number[] = [];
  // Ground harmonization can split triangles elsewhere in the shared mesh.
  // Retain their draw indices exactly and remove only the local pale surface.
  const oldIndex = geom.index,
    count = oldIndex?.count ?? p.count;
  for (let i = 0; i + 2 < count; i += 3) {
    const a = oldIndex?.getX(i) ?? i,
      b = oldIndex?.getX(i + 1) ?? i + 1,
      c = oldIndex?.getX(i + 2) ?? i + 2;
    const x = (p.getX(a) + p.getX(b) + p.getX(c)) / 3;
    const z = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3;
    if (!inReach(x, z)) indices.push(a, b, c);
  }
  geom.setIndex(indices);
  const ground = createLandmarkGroundSampler(
    [e.terrain.children[0]],
    [{ x: centre[0], z: centre[1], radius: radius + 10 }],
    (x, z) => e.elevation(x, z),
  ).sample;
  const xyz: number[] = [],
    rgb: number[] = [];
  const tide = 0.1;
  function section(wx: number, wz: number) {
    // Project each measured shoreline vertex onto the actual waterside edge of
    // the Seawall. Brockton's paths bend much more sharply than its tidal apron.
    let dist = Infinity,
      back = lip[0];
    for (let i = 1; i < lip.length; i++) {
      const a = lip[i - 1],
        b = lip[i],
        dx = b.x - a.x,
        dz = b.z - a.z;
      const u = THREE.MathUtils.clamp(
        ((wx - a.x) * dx + (wz - a.z) * dz) / (dx * dx + dz * dz),
        0,
        1,
      );
      const nearest = a.clone().lerp(b, u),
        d = (nearest.x - wx) ** 2 + (nearest.z - wz) ** 2;
      if (d < dist) {
        dist = d;
        back = nearest;
      }
    }
    const span = Math.sqrt(dist),
      nx = (wx - back.x) / span,
      nz = (wz - back.z) / span;
    const slope = (t: number) => {
      const along = 0.26 + (span - 0.26) * t;
      const x = back.x + nx * along,
        z = back.z + nz * along;
      const y = ground(x, z) ?? e.elevation(x, z);
      const rough =
        0.035 +
        0.085 *
          Math.abs(
            Math.sin(x * 1.33 + z * 2.77) * Math.cos(z * 0.76 - x * 0.37),
          );
      return new THREE.Vector3(x, y + rough, z);
    };
    const edge = back.clone().add(new THREE.Vector3(nx * 0.26, 0, nz * 0.26));
    const toe = slope(0);
    // Exposed grey coping, a dark retaining face, dry fractured rock, wet
    // intertidal shelves. The last row dips below mean water against the mask.
    return [
      back,
      edge,
      toe,
      ...[0.16, 0.34, 0.51, 0.68, 0.85, 1].map(slope),
      new THREE.Vector3(wx + nx * 0.78, tide - 0.1, wz + nz * 0.78),
    ];
  }
  const tint = new THREE.Color();
  const colors = [
    0x8e8c81, 0x585850, 0x827e71, 0x8b8477, 0x827e70, 0x77776a, 0x73756b,
    0x686c62, 0x505b53,
  ];
  function triangle(
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    color: number,
    variation: number,
  ) {
    tint.setHex(color).multiplyScalar(variation);
    for (const pt of [a, b, c]) {
      xyz.push(pt.x, pt.y, pt.z);
      rgb.push(tint.r, tint.g, tint.b);
    }
  }
  for (const f of e.data.beachCoast.shoreline.features)
    for (const raw of lines(f)) {
      let old: THREE.Vector3[] | undefined;
      for (let i = 1; i < raw.length; i++) {
        const a = project(raw[i - 1]),
          b = project(raw[i]);
        if (!inReach((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5)) {
          old = undefined;
          continue;
        }
        old ??= section(...a);
        const count = Math.max(
          1,
          Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.55),
        );
        for (let j = 1; j <= count; j++) {
          const u = j / count,
            row = section(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u);
          for (let k = 0; k < row.length - 1; k++) {
            const grain = 0.92 + 0.1 * Math.sin(i * 7.3 + j * 3.2 + k * 0.51);
            triangle(old[k], row[k], old[k + 1], colors[k], grain);
            triangle(row[k], row[k + 1], old[k + 1], colors[k], grain + 0.035);
          }
          old = row;
        }
      }
    }
  const beach = new THREE.Mesh(
    e.geometry(xyz, undefined, rgb),
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      side: THREE.DoubleSide,
    }),
  );
  beach.name = 'Brockton Point retaining wall and intertidal rock';
  beach.userData.walkSurface = true;
  beach.receiveShadow = true;
  e.terrain.add(beach);
}
