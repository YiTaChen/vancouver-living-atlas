import * as THREE from 'three';
import type { RuntimeStationData } from './skytrain-stations';

// Decorative glazing and closed shopfronts are anchored to full-height solid
// walls only. The ticket hall portals, sightlines and walking mesh stay open.
const bays: Record<string, number> = {
  'west-0': 8,
  'west-1': 1,
  'east-0': 8,
  'east-1': 3,
  'north-0': 5,
  'south-0': 2,
};
const white = [0.985, 0.007, 0.985, 0.007];
function drawArcade(c: CanvasRenderingContext2D) {
  c.fillStyle = '#554539';
  c.fillRect(0, 0, 1024, 1024);
  if (typeof c.createLinearGradient !== 'function') return;
  for (let i = 0; i < 4; i++) {
    const x = (i % 2) * 512,
      y = Math.floor(i / 2) * 450;
    c.save();
    c.translate(x, y);
    const glass = c.createLinearGradient(0, 0, 65, 450);
    glass.addColorStop(0, '#263741');
    glass.addColorStop(0.42, i === 0 ? '#adc8cb' : '#977f60');
    glass.addColorStop(0.62, i === 0 ? '#607985' : '#fae5aa');
    glass.addColorStop(1, '#403d37');
    c.fillStyle = glass;
    c.fillRect(0, 0, 512, 450);
    // Reflections, upper transoms and lit pendants behind the glazing.
    for (let k = 0; k < 3; k++) {
      c.fillStyle = '#fffbe436';
      c.beginPath();
      c.moveTo(40 + 155 * k, 0);
      c.lineTo(155 + 155 * k, 0);
      c.lineTo(20 + 155 * k, 430);
      c.lineTo(155 * k - 85, 430);
      c.fill();
      c.fillStyle = '#463529';
      c.fillRect(112 + k * 144, 0, 4, 142);
      c.fillStyle = '#ffefc8';
      c.beginPath();
      c.arc(114 + k * 144, 142, 15, 0, 2 * Math.PI);
      c.fill();
    }
    for (let col = 0; col <= 6; col++) {
      const x = col * 84;
      c.fillStyle = '#5c5145';
      c.fillRect(x, 0, 9, 450);
      c.fillStyle = '#d8ccad';
      c.fillRect(x + 7, 0, 3, 450);
    }
    for (const y of [76, 166, 223, 305, 432]) {
      c.fillStyle = '#4f483d';
      c.fillRect(0, y, 512, 9);
      c.fillStyle = '#dcd2b8';
      c.fillRect(0, y + 6, 512, 3);
    }
    if (i > 0) {
      const shade = ['', '#63322a', '#294344', '#422a23'][i];
      c.fillStyle = shade;
      c.fillRect(0, 195, 512, 62);
      c.fillRect(0, 383, 512, 67);
      c.fillStyle = '#ddac60';
      for (const y of [195, 251, 383, 389, 442]) c.fillRect(0, y, 512, 3);
      c.textAlign = 'center';
      c.fillStyle = '#ffedcb';
      c.font = 'bold 30px Georgia, serif';
      c.fillText(
        ['', 'C O F F E E', 'N E W S   &   B O O K S', 'F L O W E R S'][i],
        256,
        235,
      );
      for (let j = 0; j < 16; j++) {
        const x = 28 + j * 30,
          sy = 337 + ((7 * j) % 19);
        c.fillStyle = ['#ac6138', '#762e29', '#e4a84c', '#344748'][j % 4];
        c.fillRect(x, sy, 20, 383 - sy);
        if (i === 3) {
          c.fillStyle = j % 2 ? '#a83f4d' : '#f4d09a';
          c.beginPath();
          c.arc(x + 10, sy - 4, 13, 0, 2 * Math.PI);
          c.fill();
        }
      }
      for (let j = 0; j < 9; j++) {
        c.fillStyle = '#fff7d4';
        c.fillRect(26 + 56 * j, 261, 13, 5);
      }
    }
    c.restore();
  }
  // Original Coast Mountains silhouettes, not reproductions of the paintings.
  const sky = c.createLinearGradient(0, 902, 0, 986);
  sky.addColorStop(0, '#477181');
  sky.addColorStop(1, '#eec576');
  c.fillStyle = sky;
  c.fillRect(0, 900, 1024, 94);
  for (let i = 0; i < 2; i++) {
    c.beginPath();
    c.moveTo(0, 994);
    for (let x = 0; x <= 1040; x += 10)
      c.lineTo(
        x,
        947 + i * 25 + Math.sin(x * 0.035) * 18 + Math.cos(1.71 * x) * 7,
      );
    c.lineTo(1024, 994);
    c.fillStyle = i ? '#263e36' : '#426362';
    c.fill();
  }
  c.fillStyle = '#fff';
  c.fillRect(990, 998, 34, 26);
}

export function waterfrontArcade(data: RuntimeStationData, clip: THREE.Plane) {
  if (
    data.id !== 'waterfront' ||
    typeof document === 'undefined' ||
    !('createElement' in document)
  )
    return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const c = canvas.getContext?.('2d');
  if (!c) return null;
  drawArcade(c);
  const vertices: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  for (const p of data.parts) {
    const bay = p.id.replace('waterfront-heritage-hall-', ''),
      frieze = p.id.startsWith('heritage-frieze-panel-');
    if (!frieze && !Object.hasOwn(bays, bay)) continue;
    const across = p.size[0] > p.size[2];
    const side = frieze
      ? p.id.startsWith('heritage-frieze-panel--7-')
        ? -1
        : 1
      : /^(north|west)/.test(bay)
        ? 1
        : -1;
    const normal = new THREE.Vector3(
      across ? 0 : side,
      0,
      across ? side : 0,
    ).applyQuaternion(new THREE.Quaternion(...(p.quaternion ?? [0, 0, 0, 1])));
    const right = new THREE.Vector3(normal.z, 0, -normal.x);
    const origin = new THREE.Vector3(...p.position).addScaledVector(
      normal,
      Math.min(p.size[0], p.size[2]) / 2 + 0.009,
    );
    origin.y -= p.size[1] * 0.5;
    const point = (x: number, y: number, d: number) =>
      origin
        .clone()
        .addScaledVector(right, x)
        .addScaledVector(normal, d)
        .addScaledVector(THREE.Object3D.DEFAULT_UP, y);
    function face(v: THREE.Vector3[], tint: number, region = white) {
      const n = vertices.length / 3,
        col = new THREE.Color(tint);
      for (const a of v) {
        vertices.push(a.x, a.y, a.z);
        colors.push(col.r, col.g, col.b);
      }
      uv.push(
        region[0],
        region[1],
        region[2],
        region[1],
        region[2],
        region[3],
        region[0],
        region[3],
      );
      indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    function panel(
      mid: number,
      bottom: number,
      w: number,
      h: number,
      depth: number,
      tint: number,
      region?: number[],
    ) {
      const a = mid - w / 2,
        b = mid + w / 2,
        t = bottom + h;
      face(
        [
          point(a, bottom, depth),
          point(b, bottom, depth),
          point(b, t, depth),
          point(a, t, depth),
        ],
        tint,
        region,
      );
    }
    function rib(
      mid: number,
      y: number,
      w: number,
      h: number,
      d: number,
      tint: number,
    ) {
      panel(mid, y, w, h, d, tint);
      const a = mid - w / 2,
        b = mid + w / 2,
        t = y + h;
      face(
        [point(b, y, d), point(b, y, 0), point(b, t, 0), point(b, t, d)],
        0x82705d,
      );
      face(
        [point(a, y, 0), point(a, y, d), point(a, t, d), point(a, t, 0)],
        0xa38c74,
      );
      face(
        [point(a, y, 0), point(b, y, 0), point(b, y, d), point(a, y, d)],
        0x907961,
      );
      face(
        [point(a, t, d), point(b, t, d), point(b, t, 0), point(a, t, 0)],
        0xf5e7ce,
      );
    }
    if (frieze) {
      panel(0, -0.018, 5.98, 0.376, 0, 0xbf9353);
      panel(0, 0.008, 5.84, 0.324, 0.006, 0xfff5da, [0.01, 0.035, 0.99, 0.117]);
      continue;
    }
    const count = bays[bay],
      span = Math.max(p.size[0], p.size[2]),
      step = span / count;
    panel(0, 0.05, span, 7.49, 0, 0xe6d7bf);
    rib(0, 0.04, span, 0.26, 0.072, 0x715441);
    const end = across;
    const spring = end ? 3.52 : 4.06,
      r = step * 0.369;
    for (let i = 0; i < count; i++) {
      const mid = (i + 0.5 - count * 0.5) * step;
      const variant =
        end || count < 3 || i % 3 !== 1
          ? 0
          : 1 + ((Math.floor(i / 3) + (side > 0 ? 1 : 0)) % 3);
      const u = (variant % 2) * 0.5,
        top = 1 - (Math.floor(variant / 2) * 450) / 1024;
      panel(mid, 0.3, r * 2, spring - 0.3, 0.012, 0xffffff, [
        u + 0.003,
        top - 0.437,
        u + 0.497,
        top - 0.002,
      ]);
      const arc = (j: number, radius: number, d: number) =>
        point(
          mid + radius * Math.cos((j * Math.PI) / 24),
          spring + radius * Math.sin((j * Math.PI) / 24),
          d,
        );
      for (let j = 0; j < 24; j++) {
        const m = point(mid, spring, 0.012);
        face(
          [m, arc(j, r, 0.012), arc(j + 1, r, 0.012), m],
          j % 2 ? 0x806d54 : 0xa28e70,
        );
        face(
          [
            arc(j, r + 0.24, 0.081),
            arc(j + 1, r + 0.24, 0.081),
            arc(j + 1, r, 0.081),
            arc(j, r, 0.081),
          ],
          j === 11 || j === 12 ? 0xf9edcf : 0xc5b394,
        );
        face(
          [
            arc(j, r, 0.081),
            arc(j + 1, r, 0.081),
            arc(j + 1, r - 0.07, 0.012),
            arc(j, r - 0.07, 0.012),
          ],
          0x594632,
        );
        face(
          [
            arc(j, r + 0.22, 0.087),
            arc(j + 1, r + 0.22, 0.087),
            arc(j + 1, r + 0.158, 0.087),
            arc(j, r + 0.158, 0.087),
          ],
          0xfff4dc,
        );
      }
      for (const sign of [-1, 1]) {
        const x = mid + sign * (r + 0.11);
        rib(x, 0.25, 0.23, spring - 0.24, 0.081, 0xcdbda5);
        rib(x, spring - 0.19, 0.4, 0.19, 0.106, 0xfcf2d7);
        rib(x, 0.28, 0.32, 0.2, 0.098, 0xa89072);
      }
      rib(mid, spring - 0.05, r * 2, 0.115, 0.09, 0xefdfc3);
      if (variant)
        rib(mid, 0.3 + (spring - 0.3) * 0.43, r * 2, 0.065, 0.11, 0xc4914e);
    }
    if (!end) {
      rib(0, 6.98, span, 0.29, 0.107, 0xad9679);
      rib(0, 7.18, span, 0.106, 0.126, 0xfff0d0);
    }
  }
  if (!indices.length) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(vertices, 3),
  );
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    vertexColors: true,
    toneMapped: false,
    clippingPlanes: [clip],
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'waterfront-heritage-arcade';
  mesh.userData.cameraCollision = false;
  mesh.userData.travelOcclusion = true;
  mesh.userData.stationCutawayPlane = clip;
  return { mesh, geometry, material, texture };
}
