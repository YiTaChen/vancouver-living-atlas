import * as THREE from 'three';
import { CivicMeshBuilder } from './assets/civic-mesh-builder';
import {
  parkRailObstacle,
  type StanleyParkObstacle,
} from './stanley-park-obstacles';
import { project } from './geo';
import { addBrocktonForeshore } from './brockton-foreshore';
import { createLandmarkGroundSampler } from './landmark-ground';
import type { CityEngine } from './engine';

// © OpenStreetMap contributors (ODbL). West/east approach ways 731790213 /
// 106705068, the intervening covered way 731790214 and lighthouse node 1309734989.
// Photo references: City of Vancouver's Stanley Park Mobility Study, Appendix A,
// p. vii (Emily Holmes), and Enoch Leung's "Portal – Brockton Point Lighthouse".
const west = [
  [-123.1177169, 49.300615],
  [-123.1176335, 49.3006766],
  [-123.1175332, 49.3007364],
  [-123.1174345, 49.3007789],
  [-123.1173631, 49.3008037],
  [-123.1173138, 49.3008166],
  [-123.1172146, 49.300833],
  [-123.1171697, 49.3008351],
  [-123.1171422, 49.3008696],
  [-123.1171043, 49.3008894],
  [-123.1170518, 49.3009005],
  [-123.1170213, 49.3008966],
];
const bore = west.length;
const approach = [
  ...west,
  [-123.1169952, 49.3008935],
  [-123.1169641, 49.3008853],
  [-123.1169424, 49.3008684],
  [-123.1169277, 49.3008478],
  [-123.1169202, 49.3008248],
  [-123.1169214, 49.3007939],
  [-123.1168335, 49.3007501],
  [-123.1167821, 49.3007176],
  [-123.1167196, 49.3006556],
  [-123.1166647, 49.3005864],
  [-123.1166309, 49.3005257],
  [-123.1165925, 49.3004192],
].map(project);

const centre = project([-123.1169953, 49.3008938]);
const yaw = Math.atan2(
  approach[bore + 1][0] - approach[bore - 1][0],
  approach[bore + 1][1] - approach[bore - 1][1],
);
const cos = Math.cos(yaw),
  sin = Math.sin(yaw);
const outerX = 2.42,
  outerZ = 2.18,
  openX = 1.49,
  openZ = 1.32;

function local(x: number, z: number) {
  const dx = x - centre[0],
    dz = z - centre[1];
  return [cos * dx - sin * dz, sin * dx + cos * dz] as const;
}
function world(x: number, z: number) {
  return [
    centre[0] + cos * x + sin * z,
    centre[1] - sin * x + cos * z,
  ] as const;
}

function arch(
  b: CivicMeshBuilder,
  half: number,
  opening: number,
  edge: number,
  rotation: number,
) {
  const spring = 1.85,
    rise = 1.3,
    cap = 4.05;
  const outline = new THREE.Shape();
  outline.moveTo(-half, -1.2);
  outline.lineTo(-opening, -1.2);
  outline.lineTo(-opening, spring);
  outline.absellipse(0, spring, opening, rise, Math.PI, 0, true, 0);
  outline.lineTo(opening, -1.2);
  outline.lineTo(half, -1.2);
  outline.lineTo(half, cap);
  outline.lineTo(-half, cap);
  outline.closePath();
  const archStone = new THREE.ExtrudeGeometry(outline, {
    depth: 0.52,
    bevelEnabled: false,
    curveSegments: 10,
  });
  b.add(
    archStone,
    0x454744,
    Math.sin(rotation) * (edge - 0.52),
    0,
    Math.cos(rotation) * (edge - 0.52),
    rotation,
  );
  // Individually shaded voussoirs frame both street portals and the view to sea.
  const stones = 13;
  for (let i = 0; i < stones; i++) {
    const a = (i * Math.PI) / stones + 0.009,
      a2 = ((i + 1) * Math.PI) / stones - 0.009;
    const section = new THREE.Shape();
    section.moveTo(Math.cos(a) * opening, spring + Math.sin(a) * rise);
    section.lineTo(
      Math.cos(a) * (opening + 0.22),
      spring + Math.sin(a) * (rise + 0.24),
    );
    section.lineTo(
      Math.cos(a2) * (opening + 0.22),
      spring + Math.sin(a2) * (rise + 0.24),
    );
    section.lineTo(Math.cos(a2) * opening, spring + Math.sin(a2) * rise);
    section.closePath();
    b.add(
      new THREE.ExtrudeGeometry(section, { depth: 0.05, bevelEnabled: false }),
      [0x67655c, 0x5b5c56, 0x717068][i % 3],
      Math.sin(rotation) * edge,
      0,
      Math.cos(rotation) * edge,
      rotation,
    );
  }
}

function shaft(b: CivicMeshBuilder) {
  const chalk = 0xeeeae0,
    red = 0xb22e32;
  for (const angle of [0, Math.PI]) arch(b, outerX, openX, outerZ, angle);
  for (const angle of [Math.PI / 2, -Math.PI / 2])
    arch(b, outerZ, openZ, outerX, angle);
  b.box(4.92, 0.18, 4.48, 0xaaa69b, 0, 4.09, 0);

  // Cast-concrete square shaft, striped across all four faces; distinct from
  // the small plain white navigation light under the Prospect Point bluff.
  for (const [bottom, top, wb, wt, color] of [
    [4.18, 6.16, 4.12, 3.94, chalk],
    [6.16, 7.25, 3.94, 3.84, red],
    [7.25, 9.85, 3.84, 3.58, chalk],
  ]) {
    const g = new THREE.CylinderGeometry(
      wt / Math.SQRT2,
      wb / Math.SQRT2,
      top - bottom,
      4,
      1,
      false,
      Math.PI / 4,
    );
    b.add(g, color, 0, (bottom + top) / 2, 0);
  }
  // The landward maintenance door and a small sash on the harbour side.
  b.box(0.08, 1.78, 0.79, 0x48625f, -2.035, 5.09, 0);
  b.box(0.08, 0.63, 0.43, 0x35505a, 1.918, 7.63, 0);
  b.box(0.14, 0.09, 0.56, 0xd8d5c9, 1.94, 7.29, 0);
  b.box(4.45, 0.17, 4.45, chalk, 0, 9.89, 0);
  for (let side = 0; side < 4; side++) {
    const angle = (side * Math.PI) / 2,
      c = Math.cos(angle),
      s = Math.sin(angle);
    for (const t of [-1.58, -0.8, 0, 0.8, 1.58]) {
      b.box(
        0.21,
        0.29,
        0.37,
        0xd4d1c5,
        c * t + s * 1.88,
        9.66,
        -s * t + c * 1.88,
        angle,
      );
    }
    b.box(4.38, 0.13, 0.15, chalk, s * 2.08, 10.72, c * 2.08, angle);
    for (let i = -4; i <= 4; i++) {
      const t = i * 0.5;
      b.box(
        0.15,
        0.75,
        0.16,
        chalk,
        c * t + s * 2.08,
        10.31,
        -s * t + c * 2.08,
        angle,
      );
    }
  }
  const cylinder = (
    rt: number,
    rb: number,
    h: number,
    y: number,
    color: number,
  ) => b.add(new THREE.CylinderGeometry(rt, rb, h, 8), color, 0, y, 0);
  cylinder(1.26, 1.29, 0.43, 10.17, red);
  cylinder(1.2, 1.2, 1.12, 10.94, 0x55757e);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    b.box(
      0.11,
      1.16,
      0.11,
      red,
      1.17 * Math.sin(a),
      10.94,
      1.17 * Math.cos(a),
      a,
    );
  }
  cylinder(1.3, 1.3, 0.15, 11.52, red);
  cylinder(0.13, 1.39, 0.54, 11.85, 0x9e292b);
  cylinder(0.065, 0.095, 0.27, 12.24, 0x4e4140);
}

function pierFootprints(): StanleyParkObstacle[] {
  return [-1, 1].flatMap((i) =>
    [-1, 1].map((j) => {
      const ring = [
        [openX, openZ],
        [outerX, openZ],
        [outerX, outerZ],
        [openX, outerZ],
        [openX, openZ],
      ].map(([x, z]): [number, number] => [...world(x * i, z * j)]);
      return { ring };
    }),
  );
}

export function addBrocktonLighthouse(e: CityEngine) {
  const paths = e.roads.children.filter((m) => m.userData.groundPath);
  const sample = createLandmarkGroundSampler(
    paths,
    [{ x: centre[0], z: centre[1], radius: 66 }],
    (x, z) => e.elevation(x, z),
  ).sample;
  const walkwayY = approach.map(
    ([x, z]) => sample(x, z) ?? e.elevation(x, z) + 1.5,
  );
  // The inner point is in the original 4.3 m gap. Interpolate the neighbouring
  // pavement, including its existing cross slope, rather than dropping to DEM.
  walkwayY[bore] = THREE.MathUtils.lerp(
    walkwayY[bore - 1],
    walkwayY[bore + 1],
    Math.hypot(
      approach[bore][0] - approach[bore - 1][0],
      approach[bore][1] - approach[bore - 1][1],
    ) /
      Math.hypot(
        approach[bore + 1][0] - approach[bore - 1][0],
        approach[bore + 1][1] - approach[bore - 1][1],
      ),
  );
  const base = walkwayY[bore] + 0.04,
    b = new CivicMeshBuilder();
  const obstacles = pierFootprints();
  shaft(b);
  const pathPositions: number[] = [],
    harbourRail: THREE.Vector3[] = [];
  const pairs = approach.map(([x, z], i) => {
    const prev = approach[Math.max(i - 1, 0)],
      next = approach[Math.min(i + 1, approach.length - 1)];
    const dx = next[0] - prev[0],
      dz = next[1] - prev[1],
      length = Math.hypot(dx, dz);
    const nx = dz / length,
      nz = -dx / length;
    const edge = (s: number) => {
      const f =
        i === bore ? undefined : sample(x + s * nx * 1.35, z + s * nz * 1.35);
      return new THREE.Vector3(
        x + s * nx * 1.51,
        (f ?? walkwayY[i]) + 0.045,
        z + s * nz * 1.51,
      );
    };
    const shore = edge(1);
    const [lx, lz] = local(shore.x, shore.z);
    harbourRail.push(new THREE.Vector3(lx, shore.y - base, lz));
    return [edge(-1), shore];
  });
  for (let i = 1; i < pairs.length; i++) {
    const [l, r] = pairs[i - 1],
      [ln, rn] = pairs[i];
    for (const p of [l, ln, r, r, ln, rn]) pathPositions.push(p.x, p.y, p.z);
  }
  const floor = new THREE.Mesh(
    e.geometry(pathPositions),
    new THREE.MeshStandardMaterial({
      color: 0x99948a,
      roughness: 0.98,
      side: THREE.DoubleSide,
    }),
  );
  floor.name = 'Brockton Point Seawall through the tower';
  floor.userData.walkSurface = true;
  floor.receiveShadow = true;
  e.terrain.add(floor);

  const up = new THREE.Vector3(0, 1, 0);
  function rail(a: THREE.Vector3, c: THREE.Vector3, h: number) {
    const dir = c.clone().sub(a);
    const g = new THREE.CylinderGeometry(0.034, 0.034, dir.length(), 5);
    g.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(up, dir.normalize()),
    );
    const mid = a.clone().lerp(c, 0.5);
    b.add(g, 0x8d9290, mid.x, mid.y + h, mid.z);
  }
  for (let i = 0; i < harbourRail.length; i++) {
    const a = harbourRail[i];
    b.box(0.1, 1.08, 0.1, 0x4d504b, a.x, a.y + 0.54, a.z);
    const c = harbourRail[i + 1];
    if (!c) continue;
    for (const h of [0.49, 1.0]) rail(a, c, h);
    obstacles.push(
      parkRailObstacle(
        world(a.x, a.z),
        world(c.x, c.z),
        0.17,
        base + Math.min(a.y, c.y) - 0.2,
        base + Math.max(a.y, c.y) + 1.05,
      ),
    );
  }
  addBrocktonForeshore(
    e,
    pairs.map((pair) => pair[1]),
  );
  const tower = b.finish('Brockton Point Lighthouse');
  tower.position.set(centre[0], base, centre[1]);
  tower.rotation.y = yaw;
  e.landmarks.add(tower);
  // Four discrete pillars let the Seawall continue beneath the tower. The
  // vaulted superstructure is deliberately excluded from the ground-floor index.
  (e.data.stanleyParkObstacles ??= []).push(...obstacles);
}
