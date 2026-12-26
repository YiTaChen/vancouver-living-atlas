import * as THREE from 'three';
import { chooseCampaign, drawCampaign } from './atlas-campaigns';
import type { CabinDescriptor, CabinViewpoint } from './skytrain-cabin-assets';

type Point = [number, number, number];
type Crop = [number, number, number, number];

// Interior cards occupy two columns. The bottom strip holds the line display
// and a white swatch for the light diffusers. No artwork is fetched at runtime.
const card = (i: number): Crop => [
  8 + (i % 2) * 512,
  6 + Math.floor(i / 2) * 168,
  496,
  156,
];
const displayRow = (count: number) => Math.ceil(count / 2) * 168 + 8;

const sheets = new Map<string, { map: THREE.CanvasTexture; owners: number }>();

/** The Canada rear car shares materials with its lead car. Count the whole
 * owner once, even if the two cars are in different parts of the train tree. */
export function releaseCabinTexture(texture: THREE.Texture) {
  for (const [id, sheet] of sheets) {
    if (sheet.map !== texture) continue;
    if (--sheet.owners > 0) return;
    sheets.delete(id);
    break;
  }
  texture.dispose();
}

function printCards(ids: string[], canada: boolean) {
  if (typeof document === 'undefined' || !('createElement' in document))
    return null;
  const key = (canada ? 'canada:' : 'expo:') + ids.join(',');
  const current = sheets.get(key);
  if (current) {
    current.owners++;
    return current.map;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  const top = displayRow(ids.length);
  canvas.height = top + 104;
  const c = canvas.getContext?.('2d');
  if (!c) return null;
  c.fillStyle = '#fff';
  c.fillRect(0, 0, canvas.width, canvas.height);
  ids.forEach((id, i) => drawCampaign(c, id, ...card(i)));
  // This is a fixed line identifier. Arrival information is owned by the HUD.
  c.fillStyle = '#0b1824';
  c.fillRect(0, top, 512, 98);
  c.fillStyle = canada ? '#31c6dc' : '#3ca2fe';
  c.fillRect(12, top + 12, 8, 74);
  c.fillStyle = '#e8f6fe';
  c.font = 'bold 58px Arial, sans-serif';
  c.fillText(canada ? 'Canada Line' : 'Expo Line', 42, top + 70, 385);
  c.fillStyle = '#8ae7f8';
  for (let i = 0; i < 3; i++) c.fillRect(452 + 14 * i, top + 43, 8, 8);
  // Diffuser edge falloff, baked into the unused end of the same row.
  if (c.createLinearGradient) {
    const glint = c.createLinearGradient(0, top, 0, top + 96);
    glint.addColorStop(0, '#a3b4be');
    glint.addColorStop(0.12, '#fbf7de');
    glint.addColorStop(0.35, '#fffffa');
    glint.addColorStop(0.7, '#fffffa');
    glint.addColorStop(0.91, '#f8f4e7');
    glint.addColorStop(1, '#8d9ca3');
    c.fillStyle = glint;
    c.fillRect(548, top, 256, 96);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.name = 'SkyTrain | interior cards';
  sheets.set(key, { map, owners: 1 });
  return map;
}

const steel = 0xb2bfc4,
  gasket = 0x25303a,
  ivory = 0xe1e3df,
  yellow = 0xffb500;
const sides = [-1, 1] as const;

/** Two batches per cabin. Mechanical parts use the scene lights. Printed cards,
 * lamp lenses and signs share a single atlas and stay legible in the tunnels. */
class Surfaces {
  private positions: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  private uvs: number[] = [];
  private color = new THREE.Color();

  constructor(private readonly atlas?: THREE.CanvasTexture | null) {}

  quad(a: Point, b: Point, c: Point, d: Point, tint: number, crop?: Crop) {
    const i = this.positions.length / 3;
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    this.positions.push(...a, ...b, ...c, ...d);
    const { r, g, b: blue } = this.color.setHex(tint);
    for (let j = 0; j < 4; j++) this.colors.push(r, g, blue);
    if (this.atlas) {
      const { width, height } = this.atlas.image;
      const [x, y, w, h] = crop ?? [912, height - 62, 1, 1];
      const u = x / width,
        v = 1 - (y + h) / height,
        u1 = (x + w) / width,
        v1 = 1 - y / height;
      this.uvs.push(u, v, u1, v, u1, v1, u, v1);
    }
  }

  // A rectangular surface along the car. Flipping its longitudinal axis on
  // the opposite side keeps the text upright and readable from the aisle.
  side(
    s: number,
    start: number,
    end: number,
    x: number,
    y: number,
    x1: number,
    y1: number,
    color: number,
    crop?: Crop,
  ) {
    const a = s > 0 ? start : end,
      b = s > 0 ? end : start;
    this.quad(
      [s * x, y, a],
      [s * x, y, b],
      [s * x1, y1, b],
      [s * x1, y1, a],
      color,
      crop,
    );
  }

  collar(
    x: number,
    z: number,
    bottom: number,
    top: number,
    r0: number,
    r1: number,
    color = steel,
  ) {
    let dx = 1,
      dz = 0;
    for (let i = 1; i <= 8; i++) {
      const a = (i * Math.PI) / 4,
        nx = Math.cos(a),
        nz = Math.sin(a);
      this.quad(
        [x + dx * r0, bottom, z + dz * r0],
        [x + dx * r1, top, z + dz * r1],
        [x + nx * r1, top, z + nz * r1],
        [x + nx * r0, bottom, z + nz * r0],
        color,
      );
      dx = nx;
      dz = nz;
    }
  }

  finish(name: string) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(this.positions, 3),
    );
    geometry.setAttribute(
      'color',
      new THREE.Float32BufferAttribute(this.colors, 3),
    );
    geometry.setIndex(this.indices);
    const fittings = this.atlas === undefined;
    if (fittings) geometry.computeVertexNormals();
    if (this.atlas)
      geometry.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute(this.uvs, 2),
      );
    const material = fittings
      ? new THREE.MeshStandardMaterial({
          vertexColors: true,
          side: THREE.DoubleSide,
          roughness: 0.42,
          metalness: 0.16,
        })
      : new THREE.MeshBasicMaterial({
          vertexColors: true,
          map: this.atlas,
          toneMapped: false,
        });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    return mesh;
  }
}

// The Expo rail has a tighter cove. The Canada Line cove descends into the
// header but steps back around the four original dark information housings.
function shoulder(
  parts: Surfaces,
  signs: Surfaces,
  s: number,
  canada: boolean,
  lens: Crop,
) {
  const a = canada ? -10.15 : -7.62,
    b = canada ? 10.13 : 7.36;
  const y = canada ? 3.446 : 2.258;
  const x = canada ? 0.84 : 0.78;
  const lamp = y - 0.064;
  parts.side(s, a, b, x - 0.055, y, x - 0.009, lamp, steel);
  parts.side(s, a, b, x - 0.009, lamp, x, lamp, gasket);
  parts.side(s, a, b, x + 0.146, lamp, x + 0.19, lamp + 0.031, steel);
  // Breaking the diffuser at actual joints lends a measure of distance.
  const n = canada ? 13 : 10;
  for (let i = 1; i <= n; i++) {
    const z = a + ((b - a) * i) / n;
    signs.side(s, z - (b - a) / n, z, x + 0.146, lamp, x, lamp, 0xffffff, lens);
    if (i === n) break;
    parts.side(
      s,
      z - 0.008,
      z + 0.008,
      x,
      lamp - 0.004,
      x + 0.146,
      lamp - 0.004,
      steel,
    );
    parts.quad(
      [0, y, z - 0.004],
      [s * (x - 0.048), y, z - 0.004],
      [s * (x - 0.048), y, z + 0.004],
      [0, y, z + 0.004],
      0x868e91,
    );
  }
  parts.side(s, a, b, 0.55, y, 0.57, y - 0.01, 0x889299);
  parts.side(s, a, b, 0.57, y - 0.01, 0.59, y, steel);
  parts.side(s, a, b, x + 0.19, lamp + 0.031, x + 0.215, lamp + 0.012, gasket);
  if (canada) {
    for (const [l, r] of [
      [a, -5.72],
      [-4.68, 4.68],
      [5.72, b],
    ]) {
      parts.side(s, l, r, 1.395, 3.146, 1.342, 3.175, 0x777e80);
      parts.side(s, l, r, 1.342, 3.175, 1.055, 3.394, ivory);
      parts.side(s, l, r, 1.393, 3.115, 1.395, 3.146, steel);
    }
  } else {
    for (const [l, r] of [
      [a, -5.69],
      [-4.11, -0.79],
      [0.79, 4.11],
      [5.69, b],
    ]) {
      parts.side(s, l, r, 1.21, 1.94, 0.995, 2.206, ivory);
      parts.side(s, l, r, 1.21, 1.94, 1.204, 1.954, steel);
    }
  }
}

function lightbox(
  parts: Surfaces,
  signs: Surfaces,
  s: number,
  z: number,
  canada: boolean,
  index: number,
) {
  const x = canada ? 1.192 : 1.093,
    y = canada ? 3.279 : 2.07;
  const angle = canada ? 0.919 : 0.679;
  const sin = Math.sin(angle),
    cos = Math.cos(angle);
  const h = canada ? 0.144 : 0.132;
  const w = (h * 35) / 11;
  const board = (depth: number, margin: number, color: number, uv?: Crop) => {
    const dx = (h + margin) * sin,
      dy = (h + margin) * cos;
    const u = x - depth * cos,
      v = y - depth * sin;
    (uv ? signs : parts).side(
      s,
      z - w - margin,
      z + w + margin,
      u + dx,
      v - dy,
      u - dx,
      v + dy,
      color,
      uv,
    );
  };
  board(0, 0.017, steel);
  board(0.004, 0.009, gasket);
  board(0.008, 0, 0xffffff, card(index));
}

// Window seals use chamfered corners to soften the rectangular openings.
// Black upper panes and a fine warning stripe are visible from seated eyes.
function windowSeal(
  p: Surfaces,
  s: number,
  a: number,
  b: number,
  canada: boolean,
) {
  const x = canada ? 1.388 : 1.175;
  const top = canada ? 3.119 : 1.863;
  const bottom = canada ? 1.844 : 0.676;
  const w = 0.026,
    r = 0.084;
  const rim = (t: number) =>
    [
      [a + r, bottom + t],
      [b - r, bottom + t],
      [b - t, bottom + r],
      [b - t, top - r],
      [b - r, top - t],
      [a + r, top - t],
      [a + t, top - r],
      [a + t, bottom + r],
    ].map(([z, y]): Point => [s * x, y, z]);
  const outer = rim(0),
    inner = rim(w);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    p.quad(outer[i], outer[j], inner[j], inner[i], gasket);
  }
  p.side(s, a + w, b - w, x, top - 0.274, x, top - 0.248, gasket);
  p.side(s, a + 0.08, b - 0.08, x, top - 0.302, x, top - 0.294, yellow);
  p.side(s, a, b, x, bottom, x + 0.023, bottom - 0.021, steel);
}

// The loops are flat webbing bent in the YZ plane. Hang only from existing
// steel rails, above the camera envelope and away from all six doors.
function strap(p: Surfaces, s: number, z: number) {
  const ring = [
    [0, 3.286],
    [-0.006, 3.095],
    [-0.068, 2.974],
    [-0.053, 2.935],
    [0, 2.913],
    [0.053, 2.935],
    [0.068, 2.974],
    [0.006, 3.095],
    [0, 3.286],
  ];
  const x = s * 0.74;
  for (let i = 1; i < ring.length; i++) {
    const [a, b] = ring[i - 1],
      [c, d] = ring[i];
    p.quad(
      [x - 0.011, b, z + a],
      [x + 0.011, b, z + a],
      [x + 0.011, d, z + c],
      [x - 0.011, d, z + c],
      gasket,
    );
    p.quad(
      [x, b, z + a - 0.006],
      [x, b, z + a + 0.006],
      [x, d, z + c + 0.006],
      [x, d, z + c - 0.006],
      gasket,
    );
  }
  p.side(s, z - 0.019, z + 0.019, 0.725, 3.084, 0.725, 3.12, steel);
}

// Grab rails return to their jambs, leaving the full travelling door width clear.
function grabRail(p: Surfaces, s: number, z: number, jamb: boolean) {
  const start = jamb ? 1.41 : 0.74;
  const direction = jamb ? -1 : 1;
  const dx = s * direction;
  const x = s * start;
  const base = jamb ? 1.954 : 1.99;
  const top = jamb ? 2.933 : 2.76;
  const bend = [
    [0, base, 0],
    [0.07, base, 0],
    [0.102, base + 0.032, Math.PI / 2],
    [0.102, top - 0.032, Math.PI / 2],
    [0.07, top, Math.PI],
    [0, top, Math.PI],
  ];
  let last: Point[] = [];
  for (const [a, b, turn] of bend) {
    const ring: Point[] = [];
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI) / 3,
        r = 0.017 * Math.cos(angle);
      ring[i] = [
        x + dx * (a - r * Math.sin(turn)),
        b + r * Math.cos(turn),
        z + 0.017 * Math.sin(angle),
      ];
    }
    if (last.length)
      for (let i = 0; i < 6; i++) {
        const j = (i + 1) % 6;
        p.quad(last[i], last[j], ring[j], ring[i], yellow);
      }
    last = ring;
  }
  if (jamb)
    for (const y of [base, top])
      p.side(
        s,
        z - 0.028,
        z + 0.028,
        1.385,
        y - 0.026,
        1.385,
        y + 0.026,
        steel,
      );
}

// Fit fine contoured pads and pale surrounds over the original Canada Line
// seat blocks. The top of each seat and the pelvis anchors remain unchanged.
function backrest(p: Surfaces, s: number, z: number, priority: boolean) {
  const pad = priority ? 0x46774a : 0x164464;
  const rim = priority ? 0x9da951 : 0x35627d;
  const x = s * 1.35;
  p.side(s, z - 0.292, z + 0.292, 1.35, 1.6, 1.35, 2.173, ivory);
  p.side(s, z - 0.286, z + 0.286, 1.35, 2.173, 1.361, 2.199, ivory);
  p.side(s, z - 0.28, z + 0.28, 1.361, 2.199, 1.394, 2.207, ivory);
  p.side(s, z - 0.286, z + 0.286, 0.809, 1.511, 0.809, 1.59, ivory);
  p.side(s, z - 0.285, z + 0.285, 0.809, 1.59, 0.822, 1.613, pad);
  p.side(s, z - 0.28, z + 0.28, 0.822, 1.613, 1.35, 1.613, pad);
  p.side(s, z - 0.28, z + 0.28, 0.813, 1.507, 0.845, 1.482, steel);
  // The shell folds around the upholstery. Return it to the cantilever and
  // give the underside a shadow line without adding any floor posts.
  for (const side of sides) {
    const edge = z + side * 0.283;
    p.quad(
      [s * 0.81, 1.51, edge],
      [s * 1.389, 1.51, edge],
      [s * 1.389, 1.606, edge],
      [s * 0.81, 1.606, edge],
      ivory,
    );
    p.quad(
      [x, 1.6, edge],
      [x, 2.177, edge],
      [s * 1.395, 2.19, edge],
      [s * 1.395, 1.6, edge],
      ivory,
    );
  }
  const support = 0x586879;
  for (const side of sides) {
    const edge = z + side * 0.129;
    p.quad(
      [s * 0.975, 1.507, edge],
      [s * 1.389, 1.507, edge],
      [s * 1.389, 1.265, edge],
      [s * 0.975, 1.449, edge],
      support,
    );
  }
  p.side(s, z - 0.129, z + 0.129, 0.975, 1.507, 0.975, 1.449, steel);
  p.side(s, z - 0.129, z + 0.129, 0.975, 1.449, 1.389, 1.265, support);
  const skin = (v: number, y: number, w: number) =>
    [
      [x, y, z - w],
      [s * v, y, z - w + 0.025],
      [s * v, y, z + w - 0.025],
      [x, y, z + w],
    ] as Point[];
  const rows = [
    skin(1.335, 1.611, 0.262),
    skin(1.299, 1.738, 0.265),
    skin(1.322, 2.142, 0.25),
    skin(1.342, 2.18, 0.211),
  ];
  for (let r = 1; r < rows.length; r++)
    for (let j = 0; j < 3; j++)
      p.quad(
        rows[r - 1][j],
        rows[r - 1][j + 1],
        rows[r][j + 1],
        rows[r][j],
        j === 1 ? pad : rim,
      );
}

function canadaDetail(p: Surfaces, signs: Surfaces, s: number, display: Crop) {
  for (const [a, b] of [
    [-10.25, -7.15],
    [-5.65, -0.75],
    [0.75, 5.65],
    [7.15, 10.16],
  ]) {
    const mid = (a + b) * 0.5;
    if (b - a > 4) {
      windowSeal(p, s, a + 0.072, mid - 0.072, true);
      windowSeal(p, s, mid + 0.072, b - 0.072, true);
    } else windowSeal(p, s, a + 0.072, b - 0.072, true);
    p.side(s, a, b, 1.388, 1.107, 1.388, 1.21, steel);
    p.side(s, a, b, 1.385, 1.107, 1.385, 1.136, gasket);
  }
  for (const z of [-5.2, 5.2]) {
    signs.side(
      s,
      z - 0.47,
      z + 0.47,
      1.316,
      3.16,
      1.316,
      3.34,
      0xffffff,
      display,
    );
    p.side(s, z - 0.51, z + 0.51, 1.32, 3.371, 1.055, 3.394, ivory);
  }
  for (const z of [-7.35, -5.45, -0.97, 0.97, 5.45, 7.35]) {
    if (s * z === 0.97) continue;
    p.collar(s * 0.74, z, 3.363, 3.45, 0.026, 0.066);
    p.collar(s * 0.74, z, 1.102, 1.139, 0.05, 0.022);
  }
  for (const z of [-6.4, 0, 6.4]) {
    for (const edge of sides) {
      grabRail(p, s, z + 0.792 * edge, true);
      const t = z + edge * 0.773;
      p.side(s, t - 0.021, t + 0.021, 1.39, 1.109, 1.39, 3.158, gasket);
      p.side(s, t - 0.018, t + 0.018, 1.381, 1.11, 1.381, 3.149, steel);
    }
    p.side(s, z - 0.75, z + 0.75, 1.387, 3.132, 1.39, 3.164, gasket);
    p.side(s, z - 0.75, z + 0.75, 1.345, 1.103, 1.399, 1.103, steel);
    p.side(s, z - 0.73, z + 0.73, 1.309, 1.104, 1.342, 1.104, yellow);
  }
  for (const z of [-5.45, 5.45]) grabRail(p, s, z, false);
  for (const z of [-8.17, -3.46, -2.43, -1.34, 1.41, 2.38, 3.41, 8.14])
    strap(p, s, z);
}

// Reconstruct omitted lightweight seat backs from the camera's authored
// local facing and 190 mm forward offset. Stay within the existing shell.
function seatShell(p: Surfaces, view: CabinViewpoint) {
  const [x, , z] = view.positionM,
    [fx, fz] = view.facingXZ;
  // Leave the aft single by the vestibule entirely to the source model.
  if ([-4.9, 0, 4.9].some((door) => Math.abs(z - 0.19 * fz - door) < 0.86))
    return;
  const at = (u: number, y: number, v: number): Point => [
    x + u * fz + fx * (v - 0.19),
    y,
    z - u * fx + fz * (v - 0.19),
  ];
  const rim = [
    [-0.207, 1.04],
    [-0.208, 1.213],
    [-0.17, 1.252],
    [0.17, 1.252],
    [0.208, 1.213],
    [0.207, 1.04],
  ];
  for (let i = 1; i < rim.length; i++) {
    const [a, b] = rim[i - 1],
      [c, d] = rim[i];
    const w = Math.abs(d - b) > 0.025 ? 0.014 : 0;
    const h =
      Math.abs(c - a) > 0.025
        ? i === 2
          ? 0.013
          : i === 4
            ? -0.013
            : 0.014
        : 0;
    p.quad(
      at(a - w, b + h, -0.074),
      at(a + w, b - h, -0.074),
      at(c + w, d - h, -0.074),
      at(c - w, d + h, -0.074),
      0x77838b,
    );
    p.quad(
      at(a, b, -0.056),
      at(a, b, -0.092),
      at(c, d, -0.092),
      at(c, d, -0.056),
      steel,
    );
  }
  p.quad(
    at(-0.21, 0.49, -0.052),
    at(0.21, 0.49, -0.052),
    at(0.199, 1.082, -0.117),
    at(-0.199, 1.082, -0.117),
    0x87939a,
  );
  p.quad(
    at(-0.174, 0.57, -0.066),
    at(0.174, 0.57, -0.066),
    at(0.162, 1.031, -0.117),
    at(-0.162, 1.031, -0.117),
    steel,
  );
  p.quad(
    at(-0.032, 0.008, 0),
    at(0.032, 0.008, 0),
    at(0.032, 0.474, 0),
    at(-0.032, 0.474, 0),
    steel,
  );
  p.quad(
    at(0, 0.008, -0.035),
    at(0, 0.008, 0.035),
    at(0, 0.474, 0.035),
    at(0, 0.474, -0.035),
    steel,
  );
}

function expoDetail(p: Surfaces, s: number, level: 0 | 1) {
  for (const z of [-6.6, -3.1, 1.8, 5.8]) {
    p.collar(s * 0.8, z, 2.075, 2.206, 0.028, 0.036);
    p.collar(s * 0.8, z, 2.206, 2.244, 0.036, 0.05);
    if (s > 0) p.collar(0, z, 2.075, 2.266, 0.026, 0.045);
  }
  for (const z of [-4.9, 0, 4.9]) {
    if (s > 0) {
      p.collar(0, z, 0.006, 0.139, 0.035, 0.026);
      p.collar(0, z, 2.045, 2.106, 0.034, 0.034);
    }
    for (const edge of sides) {
      const t = z + 0.93 * edge;
      p.collar(s * 0.71, t, 0.001, 0.126, 0.036, 0.029);
      p.collar(s * 0.72, t, 1.6, 1.648, 0.03, 0.03);
      // Clamp and contrasting edge make the transparent partition readable.
      for (const y of [0.71, 1.715])
        p.quad(
          [s * 0.715, y - 0.027, t + 0.024],
          [s * 0.814, y - 0.027, t + 0.024],
          [s * 0.814, y + 0.027, t + 0.024],
          [s * 0.715, y + 0.027, t + 0.024],
          steel,
        );
      p.quad(
        [s * 0.748, 0.595, t],
        [s * 0.762, 0.595, t],
        [s * 0.762, 1.713, t],
        [s * 0.748, 1.713, t],
        0x849da7,
      );
      p.quad(
        [s * 0.762, 1.398, t],
        [s * 1.186, 1.398, t],
        [s * 1.186, 1.411, t],
        [s * 0.762, 1.411, t],
        0xa0bfc8,
      );
    }
  }
  if (level === 1) {
    // The light GLB retains the leaning pads but omits their support.
    const bay = s * 2.45;
    p.side(s, bay - 1.3, bay + 1.3, 1.079, 0.857, 1.079, 0.905, yellow);
    p.side(s, bay - 1.3, bay + 1.3, 1.079, 0.905, 1.123, 0.905, yellow);
    for (const direction of sides) {
      const z = bay + direction * 0.59;
      p.collar(s * 1.09, z, 0.572, 0.85, 0.02, 0.02, yellow);
      p.quad(
        [s * 1.09, 0.579, z - 0.042],
        [s * 1.23, 0.579, z - 0.042],
        [s * 1.23, 0.579, z + 0.042],
        [s * 1.09, 0.579, z + 0.042],
        steel,
      );
    }
    for (const [a, b] of [
      [-7.8, -5.7],
      [-4.1, -0.8],
      [0.8, 4.1],
      [5.7, 7.62],
    ])
      windowSeal(p, s, a + 0.217, b - 0.217, false);
  }
}

export function buildCarFinishes(cabin: CabinDescriptor, level: 0 | 1) {
  const canada = cabin.id === 'canada-line';
  const locations = canada ? [-8.52, -2.9, 2.89, 8.37] : [-2.46, 2.46];
  const ids = Array.from({ length: locations.length * 2 }, (_, i) =>
    chooseCampaign(cabin.id, i),
  );
  const map = printCards(ids, canada);
  const top = displayRow(ids.length);
  const display: Crop = [3, top + 3, 506, 92];
  const lens: Crop = [575, top, 198, 96];
  const p = new Surfaces(),
    signs = new Surfaces(map);
  let i = 0;
  for (const s of sides) {
    shoulder(p, signs, s, canada, lens);
    for (const z of locations) lightbox(p, signs, s, z, canada, i++);
    if (canada) canadaDetail(p, signs, s, display);
    else expoDetail(p, s, level);
  }
  if (canada) {
    for (const view of cabin.viewpoints) {
      if (view.kind !== 'seat') continue;
      const [x, , z] = view.positionM;
      backrest(p, Math.sign(x), z, /-0[36]$/.test(view.id));
    }
  } else {
    if (level === 1)
      for (const view of cabin.viewpoints)
        if (view.kind === 'seat' && view.facingXZ[1] !== 0) seatShell(p, view);
    signs.quad(
      [-0.45, 2.088, -7.644],
      [0.45, 2.088, -7.644],
      [0.45, 2.24, -7.644],
      [-0.45, 2.24, -7.644],
      0xffffff,
      display,
    );
  }
  const group = new THREE.Group();
  group.name = 'SkyTrain | car fittings';
  group.userData.campaigns = ids;
  group.add(
    p.finish('Cabin | fixtures'),
    signs.finish('Cabin | lamps and interior cards'),
  );
  return group;
}
