import * as T from 'three';
import type { CityEngine } from './engine';
import { Workshop, bulbs, enamel } from './festival-fixtures';
import { closestOnSegment, type RoadSegment } from './placement-geometry';

type XYZ = [number, number, number];
type Foot = { x: number; y: number; z: number; k: number };
type Gate = { a: Foot; b: Foot; t: number; top: number };

const tau = 2 * Math.PI;
const brass = 0xcc8641,
  iron = 0x513625,
  gold = 0xffb238,
  white = 0xfff1cb,
  pearl = 0xffd987,
  rose = 0xf22849,
  green = 0x14503e;
const strandLength = 17;
// Johnston Street has no survey poles. Metres along the municipal centreline
// and across it, leaving openings at Duranleau, Anderson and the bridge pier.
const stations = [
  -66, -52, -24, -6, 12, 29, 46, 92, 109, 126, 143, 160, 177, 192,
];
// Local +X follows the curb-to-curb crossbar. Local -Z follows the road.
const angle = Math.atan2(-0.641, -0.768);
function location(t: number, k: number) {
  return { x: -556 + 0.641 * t - 0.768 * k, z: 1506 + 0.768 * t + 0.641 * k };
}
function at(g: Gate, u: number) {
  return new T.Vector3(
    T.MathUtils.lerp(g.a.x, g.b.x, u),
    g.top + sag(u),
    T.MathUtils.lerp(g.a.z, g.b.z, u),
  );
}
function sag(u: number) {
  return -1.72 * u * (1 - u);
}

function layout(e: CityEngine) {
  const nav = e.navigation!;
  // Screen the bridge deck list once for this short stretch of Johnston.
  const bridges = ((e.data.bridgeSurfaces ?? []) as RoadSegment[]).filter(
    (deck) => {
      const projection = closestOnSegment(-516, 1554, deck);
      return projection && projection.distance < 146 + (deck.width ?? 0) / 2;
    },
  );
  function clearSpan(x: number, z: number, top: number) {
    for (const deck of bridges) {
      if (deck.h0 === undefined || deck.h1 === undefined) continue;
      const q = closestOnSegment(x, z, deck);
      if (!q || q.distance > (deck.width ?? 0) / 2 + 1) continue;
      // Allow for the underside of the elevated deck and the post finial.
      if (T.MathUtils.lerp(deck.h0, deck.h1, q.t) < top + 2.5) return false;
    }
    return true;
  }
  function foot(t: number, side: number): Foot | undefined {
    const centre = 0.318 + 0.0054 * t;
    for (const offset of [5.32, 5.05, 4.76, 4.53, 4.28, 4.04]) {
      const k = centre + side * offset;
      if (side > 0 && k < 5.12) continue;
      const { x, z } = location(t, k);
      if (!nav.clearGround(x, z, 'walk')) continue;
      if (
        !nav.clearGround(x - 0.31, z, 'walk') ||
        !nav.clearGround(x + 0.31, z, 'walk') ||
        !nav.clearGround(x, z - 0.31, 'walk') ||
        !nav.clearGround(x, z + 0.31, 'walk')
      )
        continue;
      const y = nav.groundHeight(x, z);
      if (Number.isFinite(y)) return { x, y, z, k };
    }
  }
  function gate(t: number): Gate | undefined {
    const a = foot(t, -1),
      b = foot(t, 1);
    if (!a || !b) return;
    const g = { a, b, t, top: Math.max(a.y, b.y) + 7.55 };
    for (let j = 1; j < 8; j++) {
      const { x, z } = at(g, j / 8);
      if (!nav.clearGround(x, z, 'walk')) return;
      g.top = Math.max(g.top, nav.groundHeight(x, z) + 7.55);
    }
    if (!Number.isFinite(g.top) || g.top - Math.min(a.y, b.y) > 8.8) return;
    for (let j = 0; j <= 6; j++) {
      const p = at(g, j / 6);
      if (!clearSpan(p.x, p.z, g.top)) return;
    }
    return g;
  }
  const gates: Gate[] = [];
  for (const t of stations) {
    const g = gate(t) ?? gate(t - 1.5) ?? gate(t + 1.5);
    if (g) gates.push(g);
  }
  function connect(a: Gate, b: Gate) {
    if (b.t - a.t > 21 || Math.abs(a.top - b.top) > 1.8) return false;
    for (const u of [0.065, 0.5, 0.935]) {
      const from = at(a, u),
        to = at(b, u);
      for (let i = 1; i < 8; i++) {
        const { x, y, z } = new T.Vector3().lerpVectors(from, to, i / 8);
        if (
          !nav.clearGround(x, z, 'walk') ||
          nav.groundHeight(x, z) > y - 5.95 ||
          !clearSpan(x, z, y)
        )
          return false;
      }
    }
    return true;
  }
  return { gates, connect };
}

function post() {
  const w = new Workshop();
  w.turn(
    [0, 0, 0],
    [
      [0.253, 0],
      [0.253, 0.15],
      [0.2, 0.225],
      [0.188, 0.48],
      [0.208, 0.6],
      [0.144, 0.72],
      [0.114, 3.9],
      [0.078, 7.26],
      [0.187, 7.38],
      [0.098, 7.61],
    ],
    iron,
  );
  for (const [y, r] of [
    [0.17, 0.25],
    [0.52, 0.216],
    [0.71, 0.183],
    [2.63, 0.169],
    [5.52, 0.147],
    [7.36, 0.211],
    [7.57, 0.142],
  ]) {
    w.turn(
      [0, y, 0],
      [
        [0.092, -0.073],
        [r, -0.034],
        [r, 0.032],
        [0.084, 0.061],
      ],
      brass,
      10,
      0.11,
    );
  }
  w.light([0, 7.762, 0], white, 0.189);
  w.turn(
    [0, 7.92, 0],
    [
      [0.115, 0],
      [0.081, 0.077],
      [0.016, 0.261],
    ],
    brass,
  );
  const path: XYZ[] = [];
  for (let i = 0; i <= 72; i++) {
    const a = (i * tau) / 12,
      x = Math.sin(a),
      z = Math.cos(a),
      y = 0.86 + 0.085 * i;
    const r = 0.186 - i * 0.00087;
    path.push([x * r, y, z * r]);
    if (!(i % 2))
      w.ellipsoid(
        [x * r, y, z * r],
        [0.105, 0.165, 0.114],
        i % 4 ? green : 0x2f774c,
        a,
        0.091,
      );
    w.light(
      [x * (r + 0.078), y, z * (r + 0.078)],
      i % 9 ? (i % 3 ? pearl : white) : rose,
      0.044,
    );
  }
  w.curve(path, 0.083, green, 72);
  for (const y of [2.68, 5.6]) {
    for (let i = -3; i <= 3; i++)
      w.ellipsoid(
        [i * 0.107, y + 0.094 - Math.abs(i) * 0.037, 0],
        [0.195, 0.109, 0.183],
        i % 2 ? green : 0x338655,
        -i * 0.19,
        0.078,
      );
    w.bow(0, y);
  }
  return w;
}

function sphere(w: Workshop, x: number, y: number, r: number) {
  const coords = (a: number, b: number): XYZ => [
    x + r * Math.sin(a) * Math.cos(b),
    y + r * Math.cos(a),
    r * Math.sin(a) * Math.sin(b),
  ];
  for (let i = 0; i < 10; i++) {
    const b = (tau * i) / 10;
    const line: XYZ[] = [];
    for (let j = 0; j <= 10; j++) {
      const v = coords((Math.PI * j) / 10, b);
      line.push(v);
      if (j > 0 && j < 10 && j % 2 === i % 2)
        w.light(v, j % 3 ? pearl : white, 0.032);
    }
    w.curve(line, 0.012, gold, 10, 0.67);
  }
  for (const band of [-1, 0, 1]) {
    const a = Math.PI / 2 + band * 0.605;
    const line: XYZ[] = [];
    for (let j = 0; j <= 20; j++) line.push(coords(a, (tau * j) / 20));
    w.curve(line, 0.018, gold, 20, 0.65);
  }
  w.turn(
    [x, y + r - 0.033, 0],
    [
      [0.131, 0],
      [0.107, 0.116],
      [0.036, 0.17],
    ],
    brass,
    10,
    0.36,
  );
  w.light([x, y, 0], gold, 0.124);
  w.halo([x, y, 0], gold, r * 2);
}

function crossbar(orbs: boolean) {
  const w = new Workshop();
  const line: XYZ[] = [];
  for (let i = 0; i <= 50; i++) {
    const u = i / 50;
    const p: XYZ = [10 * u - 5, sag(u), 0];
    line.push(p);
    w.light(p, i % 4 ? white : gold, 0.046);
  }
  w.curve(line, 0.029, iron, 24);
  for (const i of [-2, -1, 0, 1, 2]) {
    const star = orbs ? Math.abs(i) === 1 : i % 2 === 0;
    const x = i * 1.962,
      top = sag(0.5 + x / 10);
    const y = top - (i === 0 ? 1.055 : i % 2 ? 0.708 : 1.158);
    const r = i === 0 ? 0.716 : i % 2 ? 0.397 : 0.461;
    w.stem([x, top, 0], [x, y + r * 0.92, 0], 0.018, brass, 0.346);
    if (star) {
      w.star(x, y, r, 5, false);
      for (let j = 0; j < 10; j++) {
        const a = (j * tau) / 10,
          b = ((j + 1) * tau) / 10;
        const ra = j % 2 ? r * 0.29 : r,
          rb = j % 2 ? r : r * 0.29;
        w.light(
          [
            x + (Math.sin(a) * ra + Math.sin(b) * rb) / 2,
            y + (Math.cos(a) * ra + Math.cos(b) * rb) / 2,
            0,
          ],
          white,
          0.034,
        );
      }
    } else sphere(w, x, y, r);
  }
  return w;
}

// Each strand begins and ends exactly on the sagging crossbar, even when the
// two sides of the street rise at different rates or the curb narrows.
function strand() {
  const w = new Workshop();
  const wire: XYZ[] = [];
  for (let j = 0; j <= 56; j++) {
    const t = j / 56;
    const p: XYZ = [0, -2.2 * t * (1 - t), -strandLength * t];
    wire.push(p);
    if (j > 0 && j < 56)
      w.light(p, j % 7 ? (j % 3 ? white : pearl) : gold, j % 4 ? 0.043 : 0.055);
  }
  w.curve(wire, 0.01, iron, 15);
  return w;
}

export function makeIsland(e: CityEngine) {
  const group = new T.Group();
  group.name = 'Johnston Street • tunnel of lights';
  group.userData.sheltered = true;
  const { gates, connect } = layout(e);
  const feet: Foot[] = [],
    columns: T.Matrix4[] = [],
    stars: T.Matrix4[] = [],
    globes: T.Matrix4[] = [],
    strands: T.Matrix4[] = [];
  for (let i = 0; i < gates.length; i++) {
    const g = gates[i];
    for (const f of [g.a, g.b]) {
      feet.push(f);
      columns.push(
        new T.Matrix4()
          .makeRotationY(angle)
          .scale(new T.Vector3(1, (g.top - f.y) / 7.55, 1))
          .setPosition(f.x, f.y, f.z),
      );
    }
    const centre = at(g, 0.5);
    (i % 2 ? stars : globes).push(
      new T.Matrix4()
        .makeRotationY(angle)
        .scale(new T.Vector3((g.b.k - g.a.k) / 10, 1, 1))
        .setPosition(centre.x, g.top, centre.z),
    );
    if (!i || !connect(gates[i - 1], g)) continue;
    for (let j = 0; j <= 8; j++) {
      const u = 0.065 + (0.87 * j) / 8;
      const start = at(gates[i - 1], u),
        end = at(g, u);
      const axis = start.clone().sub(end).divideScalar(strandLength);
      const across = new T.Vector3(axis.z, 0, -axis.x).normalize();
      strands.push(
        new T.Matrix4()
          .makeBasis(across, new T.Vector3(0, 1, 0), axis)
          .setPosition(start),
      );
    }
  }
  const material = enamel(e.snowCover.night);
  function batch(name: string, w: Workshop, poses: T.Matrix4[]) {
    const mesh = new T.InstancedMesh(w.geometry(), material, poses.length);
    mesh.name = name;
    mesh.count = 0;
    mesh.visible = false;
    mesh.raycast = () => {};
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    group.add(mesh);
    const sites = poses.map((pose) => ({
      pose,
      sphere: mesh.geometry.boundingSphere!.clone().applyMatrix4(pose),
    }));
    return { mesh, sites, lamps: w.lamps };
  }
  const batches = [
    batch('Bronze standards', post(), columns),
    batch('Gold wire globes', crossbar(true), globes),
    batch('Gilded stars', crossbar(false), stars),
    batch('Pearl canopy', strand(), strands),
  ];
  const glow = bulbs(
    e,
    batches.reduce((n, b) => n + b.sites.length * b.lamps.length, 0),
  );
  group.add(glow.points);
  const last = new T.Vector3(Infinity, 0, 0);
  const facing = new T.Quaternion(),
    projection = new T.Matrix4(),
    view = new T.Matrix4();
  const frustum = new T.Frustum();
  const bound = new T.Sphere();
  let disposed = false;
  group.visible = false;
  function update(camera: T.Camera) {
    if (disposed) return;
    const p = camera.position;
    group.visible =
      e.roads.visible &&
      Math.abs(p.x + 517) < 225 &&
      Math.abs(p.z - 1555) < 250 &&
      p.y < 60;
    if (!group.visible) return;
    glow.height.value = e.renderer.domElement.height;
    if (
      last.distanceToSquared(p) < 16 &&
      Math.abs(facing.dot(camera.quaternion)) > 0.998 &&
      projection.equals(camera.projectionMatrix)
    )
      return;
    last.copy(p);
    facing.copy(camera.quaternion);
    projection.copy(camera.projectionMatrix);
    view.makeRotationFromQuaternion(facing).setPosition(last).invert();
    frustum.setFromProjectionMatrix(view.premultiply(projection));
    for (const { mesh, sites, lamps } of batches) {
      mesh.count = 0;
      for (const { pose, sphere } of sites) {
        const d = sphere.center.distanceTo(p);
        if (d > 140 + sphere.radius) continue;
        bound.copy(sphere);
        bound.radius += 4 + d * 0.13;
        if (!frustum.intersectsSphere(bound)) continue;
        mesh.setMatrixAt(mesh.count++, pose);
        glow.append(lamps, pose);
      }
      mesh.visible = mesh.count > 0;
      if (mesh.visible) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    }
    glow.flush();
  }
  function blocked(x: number, z: number, r: number) {
    return (
      !disposed &&
      group.visible &&
      e.roads.visible &&
      feet.some((f) => (x - f.x) ** 2 + (z - f.z) ** 2 < (r + 0.254) ** 2)
    );
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    group.removeFromParent();
    for (const { mesh } of batches) {
      mesh.dispose();
      mesh.geometry.dispose();
    }
    material.dispose();
    glow.points.geometry.dispose();
    glow.points.material.dispose();
    group.clear();
    feet.length = 0;
  }
  return { group, update, blocked, dispose };
}
