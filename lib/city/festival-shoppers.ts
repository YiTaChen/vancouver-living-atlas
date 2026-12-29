import * as T from 'three';
import type { CityEngine } from './engine';
import type { makeShopfronts } from './festival-shops';
import { visitorFabric, visitorModelSteps } from './gallery-crowd';
import { advanceFestival } from './festival-steps';
import { finishSteps } from './startup-steps';
import { festivalIntensity, nearestStreet } from './festival-districts';
import { hash } from './geo';

type Fronts = ReturnType<typeof makeShopfronts>['selected'];
const coats = [
  0x165955, 0xb32234, 0xd97858, 0xf6c04c, 0x286f8c, 0x3a3056, 0xe9ceaa,
];
const complexions = [0xce8c60, 0xe4af87, 0x955841, 0xf1bc9c, 0x70412a];
const limit = 17;

// A small group browsing a window, carrying a parcel or pointing at the
// lights. Colours, poses and heights depend on the frontage, not camera order.
export function makeShoppers(e: CityEngine, staged = false) {
  const group = new T.Group();
  group.name = 'Christmas window shoppers';
  group.userData.sheltered = true;
  const { fabric, time, glow } = visitorFabric();
  const pose = new T.Object3D();
  const tint = new T.Color();
  const shapes = ['shop', 'point', 'cocoa', 'chat'] as const;
  const people: T.InstancedMesh[] = [];
  const shadow = new T.CircleGeometry(0.43, 14)
    .rotateX(-Math.PI / 2)
    .translate(0, 0.023, 0);
  const alpha = new Float32Array(shadow.attributes.position.count * 4);
  alpha[3] = 0.45;
  shadow.setAttribute('color', new T.Float32BufferAttribute(alpha, 4));
  const shade = new T.InstancedMesh(
    shadow,
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    }),
    limit,
  );
  shade.count = 0;
  shade.raycast = () => {};
  function* populate() {
    const models = yield* visitorModelSteps(shapes, !!e.compatibleGraphics);
    for (const [shape, geo] of models) {
      for (const attr of ['knit', 'complexion'])
        geo.setAttribute(
          attr,
          new T.InstancedBufferAttribute(new Float32Array(limit * 3), 3),
        );
      const mesh = new T.InstancedMesh(geo, fabric, limit);
      mesh.count = 0;
      mesh.name = 'Holiday shoppers / ' + shape;
      mesh.raycast = () => {};
      people.push(mesh);
      group.add(mesh);
    }
    group.add(shade);
  }
  const stages = populate();
  let disposed = false;
  let ready = !staged;
  if (ready) finishSteps(stages);
  let previous: Fronts | undefined;
  let budget = 0;
  const nearby: T.Vector3[] = [];
  const last = new T.Vector3(Infinity, Infinity, Infinity);
  function update(camera: T.Camera, selected: Fronts) {
    if (disposed) return;
    const pos = camera.position;
    time.value = performance.now() * 0.001;
    glow.value = 0.035 + 0.53 * e.snowCover.night.value;
    group.visible = selected.length > 0;
    if (!group.visible) {
      previous = undefined;
      return;
    }
    if (!ready) {
      ready = advanceFestival(stages);
      if (!ready) return;
    }
    const max = e.settings.quality === 'balanced' ? 11 : limit;
    if (
      previous === selected &&
      budget === max &&
      last.distanceToSquared(pos) < 7 ** 2
    )
      return;
    last.copy(pos);
    previous = selected;
    budget = max;
    for (const mesh of people) mesh.count = 0;
    shade.count = 0;
    nearby.length = 0;
    const nav = e.navigation!;
    for (const f of selected) {
      const { nx, nz, seed } = f;
      if (
        festivalIntensity(f.x, f.z) < 0.63 ||
        f.district === 'park' ||
        f.district === 'residential' ||
        (f.x - pos.x) ** 2 + (f.z - pos.z) ** 2 > 54 ** 2 ||
        Math.abs(pos.y - f.sill) > 22
      )
        continue;
      const head =
        f.windowOffset ?? f.door + (f.door > 0 ? -1 : 1) * (f.jamb + 0.95);
      const pair = hash(seed + 7) > 0.29;
      const family = hash(seed + 97) < 0.51;
      const stop = pair ? 2 : 1;
      for (let i = 0; i < stop && nearby.length < max; i++) {
        const offset = head + (pair ? i - 0.5 : 0) * 1.01;
        const dist = 1.28 + 0.46 * hash(seed + 9 * i);
        let x = f.x + offset * nz + dist * nx,
          z = f.z - offset * nx + dist * nz;
        // Some compounds have a recessed strip between the wall and the
        // public pavement. Find a level patch for both feet on the high side.
        let y = nav.groundHeight(x, z);
        const grades = [0.5, 1, 1.5, 2].map((d) =>
          nav.groundHeight(x + d * nx, z + d * nz),
        );
        const high = Math.max(y, ...grades);
        const step = grades.findIndex((h) => h >= high - 0.18);
        if (y < high - 0.32 && step >= 0) {
          x += (0.83 + step * 0.5) * nx;
          z += (0.83 + step * 0.5) * nz;
          y = nav.groundHeight(x, z);
        }
        const r = nearestStreet(x, z);
        if (
          !r ||
          r.distance < Math.min(6, r.width * 0.38) ||
          Math.abs(y - f.sill) > 2.5 ||
          nearby.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < 0.88 ** 2) ||
          !nav.clearGround(x, z, 'walk') ||
          !nav.clearGround(x - 0.3 * nx, z - 0.3 * nz, 'walk') ||
          !nav.clearGround(x + 0.45 * nx, z + 0.45 * nz, 'walk') ||
          Math.abs(y - nav.groundHeight(x - 0.22 * nz, z + 0.22 * nx)) > 0.28 ||
          Math.abs(y - nav.groundHeight(x + 0.22 * nz, z - 0.22 * nx)) > 0.28
        )
          continue;
        const index = family ? i : i === 0 ? 2 : 3;
        const mesh = people[index],
          j = mesh.count++;
        const key = seed + 23 * i;
        pose.position.set(x, y + 0.018, z);
        pose.scale.setScalar(
          (index === 1 ? 0.72 : 0.94) + hash(key + 4) * 0.09,
        );
        pose.rotation.y =
          Math.atan2(-nx, -nz) +
          (pair ? (i ? 1 : -1) * (family ? 0.34 : 1.21) : 0);
        pose.updateMatrix();
        nearby.push(pose.position.clone());
        mesh.setMatrixAt(j, pose.matrix);
        shade.setMatrixAt(shade.count++, pose.matrix);
        mesh.setColorAt(j, tint.setHex(coats[key % coats.length]));
        tint.setHex(coats[(key + 3) % coats.length]);
        mesh.geometry.attributes.knit.setXYZ(j, tint.r, tint.g, tint.b);
        tint.setHex(complexions[seed % complexions.length]);
        mesh.geometry.attributes.complexion.setXYZ(j, tint.r, tint.g, tint.b);
      }
      if (nearby.length >= max) break;
    }
    for (const m of [...people, shade]) {
      m.visible = m.count > 0;
      if (!m.visible) continue;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      if (m !== shade) {
        m.geometry.attributes.knit.needsUpdate = true;
        m.geometry.attributes.complexion.needsUpdate = true;
      }
      m.computeBoundingSphere();
    }
  }
  return {
    group,
    update,
    dispose() {
      if (disposed) return;
      disposed = true;
      stages.return();
      for (const m of [...people, shade]) {
        m.dispose();
        m.geometry.dispose();
      }
      fabric.dispose();
      shade.material.dispose();
      group.removeFromParent();
      group.clear();
    },
  };
}
