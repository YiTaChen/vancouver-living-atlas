import * as THREE from 'three';
import { CivicMeshBuilder } from './civic-mesh-builder';
import { FacadeSurface, type Point3 } from './facade-surface';

// Bogue Babicki's published dimensions are 110 ft square for the hung floors
// and 36 ft for the concrete core. The reconciled outline records the core only.
const width = 33.528;
const coreWidth = 10.973;
const soffitY = 10.97;
const roofY = 58.45;
const floors = 12;

function cable(
  builder: CivicMeshBuilder,
  a: Point3,
  b: Point3,
  radius: number,
) {
  const start = new THREE.Vector3(...a);
  const end = new THREE.Vector3(...b);
  const direction = end.clone().sub(start);
  const tube = new THREE.CylinderGeometry(
    radius,
    radius,
    direction.length(),
    7,
  );
  const rotation = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.normalize(),
  );
  tube.applyQuaternion(rotation);
  const centre = start.lerp(end, 0.5);
  builder.add(tube, 0x393e40, centre.x, centre.y, centre.z);
}

function curtainWall(builder: CivicMeshBuilder, detail: boolean) {
  const glass = new FacadeSurface();
  const half = width / 2,
    storey = (roofY - soffitY) / floors;
  const bays = 12;
  // The body behind the glass supplies the dark mullions and the deep soffit.
  builder.box(
    width,
    roofY - soffitY,
    width,
    0x353b3e,
    0,
    (roofY + soffitY) / 2,
    0,
  );
  const skyTone = new THREE.Color(0x99acb7);
  const glazing = [0x6b7a82, 0x80909a, 0x66727b, 0x79848a, 0x626f77];
  for (let side = 0; side < 4; side++) {
    const angle = (side * Math.PI) / 2,
      cos = Math.cos(angle),
      sin = Math.sin(angle);
    const point = (u: number, y: number, offset = 0.025): Point3 => [
      cos * u + sin * (half + offset),
      y,
      -sin * u + cos * (half + offset),
    ];
    for (let floor = 0; floor < floors; floor++) {
      const y = soffitY + storey * floor;
      for (let i = 0; i < bays; i++) {
        const left = -half + (i * width) / bays + 0.045;
        const right = -half + ((i + 1) * width) / bays - 0.045;
        const panel =
          glazing[
            (side + Math.floor(i / 3) + Math.floor(floor / 4)) % glazing.length
          ];
        glass.quad(
          point(left, y + 0.12),
          point(right, y + 0.12),
          point(right, y + storey * 0.31),
          point(left, y + storey * 0.31),
          0x5d6467,
        );
        glass.quad(
          point(left, y + storey * 0.31 + 0.09),
          point(right, y + storey * 0.31 + 0.09),
          point(right, y + storey - 0.07),
          point(left, y + storey - 0.07),
          new THREE.Color(panel)
            .lerp(skyTone, (0.32 * floor) / (floors - 1))
            .getHex(),
        );
        if (detail && (i * 7 + floor * 11 + side) % 19 === 4) {
          // Operable vents added in the residential conversion; the lower edge tips out.
          glass.quad(
            point(left + 0.09, y + 0.18, 0.18),
            point(right - 0.09, y + 0.18, 0.18),
            point(right - 0.09, y + storey * 0.3, 0.05),
            point(left + 0.09, y + storey * 0.3, 0.05),
            0x34444c,
          );
        }
      }
    }
    // The paired diagonal hangers turn down along the glass, never to the plaza.
    for (const col of [-width / 3, 0, width / 3]) {
      const roofEdge = point(col, roofY + 0.28, 0.1);
      const top: Point3 = [
        cos * col * 0.33 + sin * 4.75,
        66.6,
        -sin * col * 0.33 + cos * 4.75,
      ];
      cable(builder, top, roofEdge, 0.18);
      cable(builder, roofEdge, point(col, soffitY + 0.16, 0.1), 0.13);
    }
  }
  builder.add(glass.geometry(), 0xffffff);
}

export function createQube(detail: boolean): THREE.Group {
  const builder = new CivicMeshBuilder();
  builder.box(coreWidth, 68, coreWidth, 0xb7b3a6, 0, 28, 0);
  // Paired curved shoulders of the mechanical head emerge above the roofline.
  const cap = new THREE.Shape();
  cap.moveTo(-5.4, 60.5);
  cap.lineTo(5.4, 60.5);
  cap.lineTo(5.4, 65.5);
  cap.quadraticCurveTo(5.4, 69.9, 0.3, 70);
  cap.lineTo(-1.4, 70);
  cap.quadraticCurveTo(-5.4, 69.5, -5.4, 65.2);
  cap.closePath();
  for (const z of [-5.45, 0.12]) {
    builder.add(
      new THREE.ExtrudeGeometry(cap, {
        depth: 5.32,
        bevelEnabled: false,
        curveSegments: detail ? 9 : 5,
      }),
      0xd2cec2,
      0,
      0,
      z,
    );
  }
  curtainWall(builder, detail);
  // The core meets the pedestrian plaza. The corners under the first hung floor stay open.
  const doorZ = coreWidth / 2 + 0.03;
  builder.box(4.16, 4.45, 0.12, 0x595b57, 0, 2.1, doorZ);
  for (const x of [-0.87, 0.87]) {
    builder.box(1.63, 3.44, 0.09, 0x394a50, x, 1.62, doorZ + 0.09);
    if (detail)
      builder.box(0.055, 0.65, 0.08, 0xb8b5a4, x * 0.45, 1.2, doorZ + 0.16);
  }
  // Ribbed metal soffit above the open plaza, visible from pedestrian height.
  builder.box(width - 0.1, 0.1, width - 0.1, 0x818681, 0, soffitY - 0.04, 0);
  const ribs = detail ? 16 : 8;
  for (let i = -ribs; i <= ribs; i++) {
    builder.box(
      0.06,
      0.075,
      width - 0.22,
      0x565e5a,
      i * (width / (2 * ribs + 1)),
      soffitY - 0.12,
      0,
    );
  }
  for (let level = 1; level < 4; level++) {
    builder.box(
      coreWidth + 0.04,
      0.035,
      coreWidth + 0.04,
      0x898a81,
      0,
      level * 2.5,
      0,
    );
  }
  return builder.finish('The Qube');
}
