import * as THREE from 'three';
import { CivicMeshBuilder } from './civic-mesh-builder';

const limestone = 0xbcb4a6;
const sill = 0xd3cbbb;
const ashlar = 0xa99e8c;
const slate = 0x58595a;
const copper = 0x89b9ae;
const bronze = 0x30483e;
const glass = [0x455353, 0x545e59, 0x626b66, 0x47595d];
type Point = [number, number, number];

// A hipped roof with an explicit ridge. The chateau's main roof is much
// taller than the hipped caps over its projecting end bays.
function hip(width: number, depth: number, rise: number, ridge: number) {
  const w = width / 2,
    d = depth / 2,
    r = ridge / 2;
  const vertices: Point[] = [
    [-w, 0, -d],
    [w, 0, -d],
    [w, 0, d],
    [-w, 0, d],
    [-r, rise, 0],
    [r, rise, 0],
  ];
  const geometry = new THREE.BufferGeometry();
  const indices = [0, 4, 5, 0, 5, 1, 1, 5, 2, 2, 5, 4, 2, 4, 3, 3, 4, 0];
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      indices.flatMap((i) => vertices[i]),
      3,
    ),
  );
  return geometry;
}

// Plan origin is the rooftop chimney axis; -Z looks out onto West Georgia.
// Lengths follow the ten reconciled vertical slices of osm-structure-44.
export function createFairmontHotel(detail: boolean): THREE.Group {
  const b = new CivicMeshBuilder();
  const panels = new Map<number, number[]>();
  function panel(
    face: number,
    u: number,
    plane: number,
    bottom: number,
    w: number,
    h: number,
    color: number,
  ) {
    const s = Math.sin((face * Math.PI) / 2),
      c = Math.cos((face * Math.PI) / 2);
    const point = (a: number, y: number): Point => [
      a * c + plane * s,
      y,
      plane * c - a * s,
    ];
    const l = u - w / 2,
      r = u + w / 2;
    let vertices = panels.get(color);
    if (!vertices) panels.set(color, (vertices = []));
    vertices.push(
      ...point(l, bottom),
      ...point(r, bottom),
      ...point(r, bottom + h),
      ...point(l, bottom),
      ...point(r, bottom + h),
      ...point(l, bottom + h),
    );
  }
  function trim(x: number, z: number, w: number, d: number, y: number) {
    b.box(w + 0.45, 0.65, d + 0.45, ashlar, x, y - 0.35, z);
    b.box(w + 0.9, 0.3, d + 0.9, sill, x, y + 0.03, z);
  }
  function rooms(
    x: number,
    z: number,
    w: number,
    d: number,
    low: number,
    high: number,
    sides = [0, 1, 2, 3],
  ) {
    b.box(w, high - low, d, limestone, x, (low + high) / 2, z);
    for (const face of sides) {
      const across = face % 2 === 0 ? w : d;
      const span = face % 2 === 0 ? d : w;
      const s = Math.sin((face * Math.PI) / 2),
        c = Math.cos((face * Math.PI) / 2);
      const mid = x * c - z * s,
        plane = x * s + z * c + span / 2;
      const cols = Math.max(1, Math.round(across / 4.0));
      for (let y = 16.7; y + 2.25 < high; y += 4.05) {
        if (y < low + 0.45) continue;
        // Keep the ballroom's arched openings free of hotel-room windows.
        if (high === 79 && face % 2 === 0 && y > 68) continue;
        for (let i = 0; i < cols; i++) {
          const u = mid + ((i + 0.5) / cols - 0.5) * across,
            tint = glass[(i + Math.round(y * 0.72) + face) % glass.length];
          const width = i % 4 === 1 ? 2.38 : 1.65;
          panel(face, u, plane + 0.035, y, width, 2.45, tint);
          if (width > 2) panel(face, u, plane + 0.05, y, 0.18, 2.45, limestone);
          if (detail) {
            panel(face, u, plane + 0.055, y + 0.93, width, 0.115, 0x817b6b);
            panel(face, u, plane + 0.065, y - 0.16, width + 0.3, 0.17, sill);
          }
        }
      }
    }
    trim(x, z, w, d, high);
  }

  // Lower service wing steps back from the Hornby lane. Its neighbouring
  // surveyed low slab sits east of x=32 and stays in the city's generic pass.
  const podium = [
    [-38.15, -27.65],
    [39.75, -27.65],
    [39.75, 29.55],
    [32.05, 29.55],
    [32.05, 47.15],
    [-13.75, 47.4],
    [-13.75, 52.15],
    [-38.45, 52.15],
    [-38.45, 40.2],
    [-27.55, 40.2],
    [-27.55, 29.6],
    [-38.15, 29.6],
  ];
  const shape = new THREE.Shape(
    podium.map(([x, z]) => new THREE.Vector2(x, -z)),
  );
  const plinth = new THREE.ExtrudeGeometry(shape, {
    depth: 17,
    bevelEnabled: false,
  });
  b.add(plinth.rotateX(-Math.PI / 2), limestone, 0, -2, 0);
  // The central spine is set well behind the West Georgia entrance pavilion.
  rooms(0.45, 0.45, 39, 24.4, 15, 79);
  for (const x of [-28.5, 29.8]) {
    rooms(x, 0.98, 19.15, 56.85, 15, 39.8);
    rooms(x, 0.65, 16.25, 49.65, 40, 59.5);
    // Hornby and Burrard show a slightly forward central bay with a carved cap.
    const side = x < 0 ? -1 : 1;
    const xx = x + side * 8.5;
    b.box(2.1, 10.1, 23.3, limestone, xx, 44.95, -0.2);
    trim(xx, -0.2, 2.1, 23.3, 50);
    for (let i = -2; i <= 2; i++) {
      const face = side > 0 ? 1 : 3;
      panel(
        face,
        side * (i * 4.15),
        side * xx + 1.09,
        43.3,
        1.8,
        3.7,
        glass[1],
      );
    }
    b.box(12, 7.6, 13.9, ashlar, x, 63.5, -0.4);
    b.add(
      new THREE.CylinderGeometry(5.2, 5.2, 4.5, 8),
      limestone,
      x,
      69.45,
      -0.4,
    );
    b.add(new THREE.ConeGeometry(6.15, 10.6, 8), copper, x, 77, -0.4);
    b.add(
      new THREE.CylinderGeometry(0.07, 0.18, 1.2, 6),
      bronze,
      x,
      82.9,
      -0.4,
    );
  }
  // High ballroom arcade, with paired dormers interrupting the stone parapet.
  for (const sign of [-1, 1]) {
    const face = sign === 1 ? 0 : 2;
    b.box(38.8, 0.57, 0.8, sill, 0.45, 69.6, sign * 12.18 + 0.45);
    for (let x = -17; x < 18; x += 2.25)
      b.box(0.46, 0.65, 0.73, ashlar, x, 69.05, sign * 12.22 + 0.45);
    for (let i = -3; i <= 3; i++) {
      const x = i * 3.75;
      b.add(
        new THREE.CylinderGeometry(
          1.36,
          1.36,
          0.15,
          12,
          1,
          false,
          0,
          Math.PI * 2,
        ).rotateX(Math.PI / 2),
        glass[0],
        x,
        74,
        sign * 12.22 + 0.45,
      );
      panel(face, sign * x, sign * 0.45 + 12.34, 70.9, 2.72, 3.1, glass[0]);
    }
  }
  b.add(hip(36.2, 21.5, 25.7, 8.1), copper, 0.45, 79.35, 0.35);
  for (const sign of [-1, 1]) {
    for (const x of [-12, 0, 12]) {
      const z = sign * 8.7 + 0.35;
      b.box(2.9, 4.6, 2.7, limestone, x, 82.2, z);
      b.add(hip(3.6, 3.4, 2.65, 0.25), slate, x, 84.5, z);
      panel(
        sign > 0 ? 0 : 2,
        sign * x,
        sign * z + 1.38,
        81.1,
        1.32,
        2.2,
        glass[0],
      );
    }
  }
  b.add(new THREE.CylinderGeometry(1.52, 1.7, 7.8, 10), ashlar, 0, 106.45, 0);
  b.add(new THREE.CylinderGeometry(1.72, 1.68, 0.65, 10), slate, 0, 110.68, 0);

  // Tall arched shopfronts and a recessed double door beneath the dark green
  // marquee are legible from the Georgia sidewalk even at the lower LOD.
  for (let i = -3; i <= 3; i++) {
    const x = i * 5.55,
      radius = i === 0 ? 2.5 : 1.96;
    const arch = new THREE.Shape();
    arch.moveTo(-radius, 0.16);
    arch.lineTo(radius, 0.16);
    arch.lineTo(radius, 5.24);
    arch.absarc(0, 5.24, radius, 0, Math.PI, false);
    arch.closePath();
    const opening = new THREE.ShapeGeometry(arch, 8).rotateY(Math.PI);
    b.add(opening, glass[(i + 8) % 4], x, 0, -27.72);
    b.box(0.14, 5.1, 0.15, bronze, x, 2.8, -27.76);
    b.box(radius * 2, 0.16, 0.12, bronze, x, 4.6, -27.76);
    {
      const moulding = new THREE.TorusGeometry(
        radius + 0.095,
        0.15,
        detail ? 4 : 3,
        detail ? 14 : 8,
        Math.PI,
      );
      b.add(moulding, sill, x, 5.24, -27.78);
    }
    panel(2, -x, 27.72, 9.0, 3.02, 3.75, glass[2]);
    if (detail) panel(2, -x, 27.75, 10.25, 3.02, 0.15, ashlar);
  }
  for (const side of [-1, 1]) {
    // The wings flanking the seven centre arches carry street-level shops.
    for (const u of [22.6, 28.3, 34]) {
      const x = side * u;
      panel(2, -x, 27.73, 0.23, 4.0, 5.05, glass[side > 0 ? 1 : 2]);
      panel(2, -x, 27.74, 8.7, 2.17, 3.05, glass[2]);
      panel(2, -x, 27.78, 0.23, 0.16, 5.05, bronze);
      const awning = new THREE.BoxGeometry(4.65, 0.23, 1.85).rotateX(-0.2);
      b.add(awning, bronze, x, 5.22, -28.2);
    }
  }
  for (let i = -4; i <= 3; i++) {
    const x = (i + 0.5) * 5.55;
    b.box(0.47, 7.65, 0.38, ashlar, x, 4.16, -27.75);
    b.box(0.78, 0.47, 0.56, sill, x, 6.04, -27.82);
  }
  for (let i = -10; i <= 10; i++)
    b.box(0.42, 0.59, 0.65, ashlar, i * 1.84, 14.28, -27.95);
  b.box(39.1, 0.73, 1.05, sill, 0.2, 15.12, -27.55);
  // Stone balcony over the entrance and shallow crest on the flag parapet.
  b.add(
    new THREE.CylinderGeometry(0.98, 0.98, 0.32, 12).rotateX(Math.PI / 2),
    ashlar,
    0,
    15.36,
    -27.85,
  );
  for (const x of [-3.0, 0, 3.0]) {
    b.box(0.11, 3.5, 0.11, slate, x, 17.36, -27.62);
    if (detail)
      b.box(
        1.06,
        0.52,
        0.04,
        x === 0 ? 0x985e54 : 0x897c60,
        x + 0.49,
        18.7,
        -27.62,
      );
  }
  b.box(78.1, 0.5, 0.64, sill, 0.8, 8.08, -27.62);
  b.box(78.1, 0.65, 0.7, ashlar, 0.8, 14.6, -27.62);
  b.box(7.7, 0.63, 3.5, bronze, 0, 4.25, -29.12);
  b.box(7.85, 0.13, 3.56, 0xab985f, 0, 4.59, -29.12);
  b.box(6.6, 0.8, 1.1, sill, 0, 8.3, -28.06);
  for (const x of [-2.8, 2.8]) {
    b.box(0.42, 2.55, 0.53, ashlar, x, 6.72, -27.87);
    b.box(0.61, 0.39, 0.84, sill, x, 6.05, -28.02);
  }

  for (const sign of [-1, 1]) {
    const face = sign > 0 ? 1 : 3,
      plane = sign > 0 ? 39.79 : 38.19;
    for (let i = -4; i <= 4; i++) {
      const z = i * 5.7;
      panel(face, -sign * z, plane, 0.6, 3.55, 4.9, glass[(i + 4) % 4]);
      panel(face, -sign * z, plane, 8.2, 2.7, 3.7, glass[2]);
      if (detail && i % 2 === 0)
        b.box(2.2, 0.35, 4.15, bronze, sign * (plane + 0.68), 4.95, z);
    }
  }
  for (const [color, vertices] of panels) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(vertices, 3),
    );
    b.add(geometry, color);
  }
  return b.finish('Fairmont Hotel Vancouver');
}
