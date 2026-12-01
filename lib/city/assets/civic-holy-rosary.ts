import * as THREE from 'three';
import { CivicMeshBuilder } from './civic-mesh-builder';

const sandstone = 0x8f8978;
const dressed = 0xa69f8c;
const granite = 0x76766c;
const roof = 0x60676a;
const zinc = 0x7b8384;
const tracery = 0xb7b4a6;
const glass = 0x44545c;
const timber = 0x443b37;

function pointed(width: number, height: number) {
  const r = width / 2,
    spring = height - width * 0.7;
  const path = new THREE.Shape();
  path.moveTo(-r, 0);
  path.lineTo(r, 0);
  path.lineTo(r, spring);
  path.quadraticCurveTo(r, spring + width * 0.3, 0, height);
  path.quadraticCurveTo(-r, spring + width * 0.3, -r, spring);
  path.closePath();
  return path;
}

// Nave runs from the three Dunsmuir portals at -Z to the polygonal apse at
// +Z. The taller bell tower is on the visitor's left when facing the church.
export function createHolyRosary(detail: boolean): THREE.Group {
  const b = new CivicMeshBuilder();
  function arch(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    yaw: number,
    door = false,
  ) {
    function face(
      width: number,
      height: number,
      up: number,
      out: number,
      color: number,
    ) {
      const geo = new THREE.ShapeGeometry(
        pointed(width, height),
        detail ? 6 : 3,
      );
      b.add(
        geo,
        color,
        x + Math.sin(yaw) * out,
        y + up,
        z + Math.cos(yaw) * out,
        yaw,
      );
    }
    face(w, h, 0, 0.025, dressed);
    face(w * 0.81, h - 0.4, 0.08, 0.05, door ? timber : glass);
    if (detail)
      face(w * 0.7, h * 0.49, 0.16, 0.075, door ? 0x51423a : 0x546167);
    if (door)
      b.box(
        0.09,
        h * 0.55,
        0.12,
        0x292a27,
        x + Math.sin(yaw) * 0.09,
        y + h * 0.275,
        z + Math.cos(yaw) * 0.09,
        yaw,
      );
    else
      b.box(
        0.1,
        h * 0.68,
        0.11,
        tracery,
        x + Math.sin(yaw) * 0.09,
        y + h * 0.34,
        z + Math.cos(yaw) * 0.09,
        yaw,
      );
  }
  function gable(
    x: number,
    z: number,
    w: number,
    d: number,
    y: number,
    h: number,
    yaw = 0,
  ) {
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2, 0);
    shape.lineTo(w / 2, 0);
    shape.lineTo(0, h);
    shape.closePath();
    const volume = new THREE.ExtrudeGeometry(shape, {
      depth: d,
      bevelEnabled: false,
    }).translate(0, 0, -d / 2);
    b.add(volume, roof, x, y, z, yaw);
    for (const sign of [-1, 1]) {
      const face = new THREE.ShapeGeometry(shape);
      b.add(
        face,
        sandstone,
        x + Math.sin(yaw) * (d / 2 + 0.012) * sign,
        y,
        z + Math.cos(yaw) * (d / 2 + 0.012) * sign,
        yaw + (sign === 1 ? 0 : Math.PI),
      );
    }
  }
  function spire(
    x: number,
    z: number,
    w: number,
    d: number,
    shoulder: number,
    top: number,
  ) {
    const tall = top > 50,
      yaw = Math.PI,
      depth = z - d / 2;
    b.box(w, shoulder + 2, d, sandstone, x, (shoulder - 2) / 2, z);
    for (const y of [1.35, 8.8, shoulder - 0.55])
      b.box(w + 0.32, 0.36, d + 0.32, dressed, x, y, z);
    b.box(w + 0.44, 0.22, d + 0.44, granite, x, shoulder - 0.13, z);
    // Slightly projecting diagonal corner piers narrow towards the bell stage.
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const bx = x + sx * (w / 2 - 0.15),
          bz = z + sz * (d / 2 - 0.15);
        b.box(0.59, shoulder * 0.7, 0.7, dressed, bx, shoulder * 0.35, bz);
        b.box(0.44, shoulder * 0.31, 0.55, sandstone, bx, shoulder * 0.85, bz);
      }
    arch(x, 1.0, depth - 0.02, w * 0.58, 6.1, yaw, true);
    arch(x, 10.1, depth - 0.02, w * 0.49, 6.8, yaw);
    if (tall) {
      for (const a of [-0.12, 0.12]) {
        for (const angle of [Math.PI, Math.PI / 2, Math.PI * 1.5]) {
          const s = Math.sin(angle),
            c = Math.cos(angle);
          const plane = (Math.abs(s) > 0.5 ? w : d) / 2 + 0.04;
          arch(
            x + s * plane + c * w * a,
            20.3,
            z + c * plane - s * w * a,
            w * 0.205,
            8.2,
            angle,
          );
          const louvres = [];
          for (let y = 21.1; y < 26.65; y += detail ? 0.44 : 0.82) {
            const half = w * 0.073;
            louvres.push(
              -half,
              y,
              0,
              half,
              y,
              0,
              half,
              y + 0.14,
              0,
              -half,
              y,
              0,
              half,
              y + 0.14,
              0,
              -half,
              y + 0.14,
              0,
            );
          }
          const slats = new THREE.BufferGeometry();
          slats.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(louvres, 3),
          );
          b.add(
            slats,
            0x6b726b,
            x + s * (plane + 0.115) + c * w * a,
            0,
            z + c * (plane + 0.115) - s * w * a,
            angle,
          );
        }
      }
    }
    const radius = w * 0.535,
      drumHeight = tall ? 7.0 : 4.75;
    const bottom = shoulder + 0.02;
    b.add(
      new THREE.CylinderGeometry(
        radius,
        radius,
        drumHeight,
        8,
        1,
        false,
        Math.PI / 8,
      ),
      zinc,
      x,
      bottom + drumHeight / 2,
      z,
    );
    const side = radius * Math.cos(Math.PI / 8);
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4,
        s = Math.sin(angle),
        c = Math.cos(angle);
      const gableHeight = tall ? 2.7 : 1.7;
      gable(
        x + s * (side - 0.14),
        z + c * (side - 0.14),
        radius * 0.77,
        0.46,
        bottom + drumHeight - 0.12,
        gableHeight,
        angle,
      );
      arch(
        x + s * (side + 0.02),
        bottom + 0.18,
        z + c * (side + 0.02),
        radius * 0.56,
        drumHeight - 0.47,
        angle,
      );
    }
    const tip = top - 1.72,
      start = bottom + drumHeight - 0.25;
    b.add(
      new THREE.ConeGeometry(
        radius * 0.96,
        tip - start,
        8,
        1,
        false,
        Math.PI / 8,
      ),
      roof,
      x,
      (tip + start) / 2,
      z,
    );
    b.box(0.11, 2.05, 0.11, zinc, x, top - 1.025, z);
    b.box(0.85, 0.12, 0.12, zinc, x, top - 0.72, z);
  }

  // Survey splits the 9 m side aisles and the short northwestern tower into
  // three city parts beside the OSM nave; the rectory beyond the apse is separate.
  b.box(11.2, 18.5, 34.6, sandstone, -1.95, 7.25, -4.0);
  gable(-1.95, -4.1, 11.95, 34.9, 16.5, 7.05);
  for (const sign of [-1, 1]) {
    const x = -1.75 + sign * 7.28,
      z = -6.8,
      yaw = (sign * Math.PI) / 2;
    b.box(4.45, 11.15, 24.9, sandstone, x, 3.825, z);
    // Mono-pitched zinc over each aisle rises up against the nave wall.
    const slope = new THREE.BoxGeometry(4.65, 0.27, 25.1).rotateZ(-sign * 0.28);
    b.add(slope, roof, x, 10.0, z);
    for (const zz of [-14.35, -9.45, -4.55, 0.35]) {
      arch(x + sign * 2.225, 2.75, zz, 2.35, 5.45, yaw);
      arch(-1.95 + sign * 5.61, 11.35, zz, 1.55, 3.85, yaw);
      if (detail) {
        b.box(0.8, 6.75, 0.5, dressed, x + sign * 2.24, 3.68, zz + 2.05);
        b.box(0.54, 2.28, 0.47, dressed, x + sign * 2.18, 8.15, zz + 2.05);
      }
    }
  }
  b.box(31.1, 15.55, 10.85, sandstone, -2.55, 5.775, 7.32);
  gable(-2.55, 7.32, 11.15, 31.42, 13.55, 8.15, Math.PI / 2);
  for (const sign of [-1, 1]) {
    const x = -2.55 + sign * 15.55,
      yaw = (sign * Math.PI) / 2;
    for (const zz of [4.85, 7.32, 9.79])
      arch(x + sign * 0.035, 4.15, zz, 2.24, 8.35, yaw);
    for (const zz of [2.2, 12.42]) b.box(0.68, 12, 0.72, dressed, x, 4.3, zz);
  }
  b.box(9.8, 16.8, 8.0, sandstone, -2.1, 6.4, 16.11);
  gable(-2.1, 16, 10.5, 8.2, 14.8, 6.65);
  const apse = new THREE.Shape();
  apse.moveTo(-7.0, -19.5);
  apse.lineTo(2.8, -19.5);
  apse.lineTo(1.2, -22.65);
  apse.lineTo(-1.2, -23.8);
  apse.lineTo(-3.7, -23.45);
  apse.lineTo(-5.8, -22.1);
  apse.closePath();
  const apseWall = new THREE.ExtrudeGeometry(apse, {
    depth: 16.75,
    bevelEnabled: false,
  });
  b.add(apseWall.rotateX(-Math.PI / 2), sandstone, 0, -2, 0);
  b.add(new THREE.ConeGeometry(5.2, 6.8, 8), roof, -2.1, 18.14, 19.1);

  const front = -23.48,
    mid = -2.18;
  b.box(8.15, 18.75, 3.2, sandstone, mid, 7.375, front + 1.6);
  gable(mid, front + 1.6, 8.55, 3.23, 16.75, 7.1);
  arch(mid, 1.0, front - 0.02, 4.8, 7.15, Math.PI, true);
  arch(mid, 9, front - 0.02, 6.0, 9.0, Math.PI);
  const roseY = 12.36,
    radius = 2.22;
  b.add(
    new THREE.CircleGeometry(radius, 24),
    glass,
    mid,
    roseY,
    front - 0.1,
    Math.PI,
  );
  b.add(
    new THREE.TorusGeometry(radius, 0.12, 4, 24),
    tracery,
    mid,
    roseY,
    front - 0.14,
  );
  b.add(
    new THREE.TorusGeometry(0.47, 0.1, 4, 12),
    tracery,
    mid,
    roseY,
    front - 0.14,
  );
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const petal = new THREE.TorusGeometry(1, 0.085, 4, detail ? 14 : 8);
    petal.scale(0.43, 0.86, 1);
    petal.rotateZ(-a);
    b.add(
      petal,
      tracery,
      mid + Math.sin(a) * 1.28,
      roseY + Math.cos(a) * 1.28,
      front - 0.15,
    );
  }
  arch(mid, 18.13, front - 0.035, 1.55, 2.85, Math.PI);
  b.box(7.75, 0.32, 0.58, dressed, mid, 8.58, front);
  b.box(0.16, 1.05, 0.16, dressed, mid, 24.18, front + 0.12);
  b.box(0.59, 0.14, 0.14, dressed, mid, 24.43, front + 0.12);
  spire(3.75, -19.09, 8.55, 7.45, 32.6, 66.14);
  spire(-8.05, -21.38, 5.35, 5.13, 20.38, 39.65);
  // One shallow flight spans all three thresholds on the Dunsmuir side.
  for (let i = 0; i < 4; i++) {
    const d = 2.15 - i * 0.43;
    b.box(
      18.9,
      0.5 + i * 0.19,
      d,
      granite,
      -1.12,
      -0.09 + i * 0.095,
      -23.2 - d / 2,
    );
  }

  if (detail) {
    for (const [x, z, w, d, yMax] of [
      [3.75, -19.09, 8.55, 7.45, 32.6],
      [-8.05, -21.38, 5.35, 5.13, 20.38],
    ]) {
      for (let y = 3.0; y < yMax - 1.1; y += 1.2) {
        // Shallow coursing at the corners leaves the carved portals untouched.
        for (const sign of [-1, 1])
          b.box(
            w * 0.17,
            0.045,
            0.09,
            granite,
            x + sign * w * 0.4,
            y,
            z - d / 2 - 0.025,
          );
      }
    }
  }
  return b.finish('Holy Rosary Cathedral');
}
