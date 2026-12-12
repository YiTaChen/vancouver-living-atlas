import * as THREE from 'three';
import { streetLights, type StreetCarSpec } from '../street-car-specs';

type P = [number, number, number];
type Finish = readonly [rgb: number, roughness: number, metalness: number];
type Detail = 'player' | 'near' | 'mid';
// -1 marks the painted sheet metal, so fleet instance colour never tints the glass,
// trim, signal lenses, stripes, wheel rims or passengers' windows.
const paint: Finish = [-1, 0.26, 0.34];
const rubber: Finish = [0x15191d, 0.87, 0.015];
const trim: Finish = [0x233039, 0.47, 0.14];
const metal: Finish = [0xbac8d0, 0.24, 0.72];
const satin: Finish = [0x697e89, 0.31, 0.58];
const glass: Finish = [0x214053, 0.13, 0.34];
const frontGlass: Finish = [0x365769, 0.15, 0.34];
const head: Finish = [0xf3faff, 0.17, 0.12];
const rear: Finish = [0xe12826, 0.19, 0.08];
const orange: Finish = [0xff9b26, 0.26, 0.12];
const cream: Finish = [0xf5ede0, 0.27, 0.21];
const gold: Finish = [0xffbf33, 0.24, 0.36];
const blue: Finish = [0x2584ff, 0.21, 0.14];
const dark: Finish = [0x101820, 0.51, 0.17];
const noWheel = [0, 0, 0, 0] as const;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** All faces carry their surface finish. Only one material is needed for an
 * entire NPC fleet, including separately coloured high-gloss and matt parts. */
export function applyStreetFinish(material: THREE.MeshStandardMaterial) {
  // oxlint-disable-next-line typescript/unbound-method
  const previous = material.onBeforeCompile;
  // oxlint-disable-next-line typescript/unbound-method
  const previousKey = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 fleetFinish; varying vec2 vFleetSurface;',
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
#ifdef USE_INSTANCING_COLOR
  vColor.rgb = mix(color.rgb, vColor.rgb, fleetFinish.x);
#endif
vFleetSurface = fleetFinish.yz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec2 vFleetSurface;',
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = vFleetSurface.x;',
      )
      .replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nmetalnessFactor = vFleetSurface.y;',
      );
  };
  material.customProgramCacheKey = () =>
    previousKey.call(material) + '/atlas-street-fleet-v1';
  return material;
}

/** Flat breaks for sheet metal and glazing. Parametric sections are shared across
 * player and traffic LODs. Anchors use the existing instanced traffic wheel shader. */
class Panels {
  private positions: number[] = [];
  private colors: number[] = [];
  private finishes: number[] = [];
  private anchors: number[] = [];
  private indices: number[] = [];
  private color = new THREE.Color();
  wheel: readonly number[] = noWheel;
  constructor(
    private readonly bodyColor: number,
    private readonly npc: boolean,
  ) {}
  face(f: Finish, a: P, b: P, c: P, d?: P) {
    const i = this.positions.length / 3;
    this.positions.push(...a, ...b, ...c);
    this.indices.push(i, i + 1, i + 2);
    if (d) {
      this.positions.push(...d);
      this.indices.push(i, i + 2, i + 3);
    }
    this.color.setHex(f === paint ? this.bodyColor : f[0]);
    for (let v = 0; v < (d ? 4 : 3); v++) {
      this.colors.push(this.color.r, this.color.g, this.color.b);
      this.finishes.push(f === paint ? 1 : 0, f[1], f[2]);
      if (this.npc) this.anchors.push(...this.wheel);
    }
  }
  /** Rings are CCW viewed from the advancing end. */
  loft(f: Finish, a: P[], b: P[]) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      this.face(f, a[i], a[j], b[j], b[i]);
    }
  }
  cap(f: Finish, ring: P[]) {
    for (let i = 1; i < ring.length - 1; i++)
      this.face(f, ring[0], ring[i], ring[i + 1]);
  }
  box(
    f: Finish,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    length: number,
  ) {
    const x0 = x - width / 2,
      x1 = x + width / 2,
      y0 = y - height / 2,
      y1 = y + height / 2;
    const section = (q: number): P[] => [
      [x0, y0, q],
      [x1, y0, q],
      [x1, y1, q],
      [x0, y1, q],
    ];
    const a = section(z - length / 2),
      b = section(z + length / 2);
    this.loft(f, a, b);
    this.face(f, b[0], b[1], b[2], b[3]);
    this.face(f, a[3], a[2], a[1], a[0]);
  }
  /** Lens, badge, trim or graphic on a front/rear plane. */
  badge(
    f: Finish,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    thickness: number,
  ) {
    const q = z + (Math.sign(z) * thickness) / 2;
    const left = x - (Math.sign(z) * w) / 2,
      right = x + (Math.sign(z) * w) / 2;
    this.face(
      f,
      [left, y - h / 2, q],
      [right, y - h / 2, q],
      [right, y + h / 2, q],
      [left, y + h / 2, q],
    );
  }
  finish() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(this.positions, 3),
    );
    geometry.setAttribute(
      'color',
      new THREE.Float32BufferAttribute(this.colors, 3),
    );
    geometry.setAttribute(
      'fleetFinish',
      new THREE.Float32BufferAttribute(this.finishes, 3),
    );
    if (this.npc)
      geometry.setAttribute(
        'trafficWheel',
        new THREE.Float32BufferAttribute(this.anchors, 4),
      );
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

function wheel(
  p: Panels,
  spec: StreetCarSpec,
  detail: Detail,
  x: number,
  y: number,
  z: number,
) {
  const r = spec.radius,
    n = detail === 'player' ? 24 : detail === 'near' ? 10 : 8;
  const width =
    spec.id === 'sport' || spec.id === 'suv' || spec.id === 'pickup'
      ? 0.124
      : 0.108;
  const polished =
    spec.id === 'rally'
      ? gold
      : spec.id === 'sport' || spec.id === 'patrol'
        ? satin
        : metal;
  const rimSize =
    spec.id === 'suv' || spec.id === 'pickup'
      ? 0.55
      : spec.id === 'sport' || spec.id === 'coupe'
        ? 0.78
        : 0.675;
  const point = (dx: number, size: number, i: number): P => [
    x + dx,
    y + r * size * Math.cos((2 * Math.PI * i) / n),
    z + r * size * Math.sin((2 * Math.PI * i) / n),
  ];
  const ring = (dx: number, size: number) =>
    Array.from({ length: n }, (_, i) => point(dx, size, i));
  p.loft(rubber, ring(-width, 1), ring(width, 1));
  for (const sign of [-1, 1]) {
    const face = ring(sign * width, 1);
    if (sign * x < 0) {
      p.cap(rubber, sign > 0 ? face : face.reverse());
      continue;
    }
    const inner = ring(sign * width, rimSize);
    if (sign > 0) p.loft(rubber, face, inner);
    else p.loft(rubber, inner, face);
    if (detail === 'mid') {
      p.cap(satin, sign > 0 ? inner : inner.reverse());
      continue;
    }
    const lip = ring(sign * (width + 0.004), rimSize - 0.084);
    if (sign > 0) p.loft(polished, inner, lip);
    else p.loft(polished, lip, inner);
    p.cap(trim, sign > 0 ? lip : lip.reverse());
    const spokes = spec.id === 'muscle' ? 5 : spec.id === 'rally' ? 8 : 6;
    for (let k = 0; k < spokes; k++) {
      const i = (k * n) / spokes,
        dx = sign * (width + 0.01);
      const spoke: P[] = [
        point(dx, 0.11, i - (0.16 * n) / spokes),
        point(dx, rimSize - 0.045, i),
        point(dx, rimSize - 0.045, i + (0.25 * n) / spokes),
        point(dx, 0.11, i + (0.2 * n) / spokes),
      ];
      if (sign < 0) spoke.reverse();
      p.face(polished, spoke[0], spoke[1], spoke[2], spoke[3]);
    }
    const hub = ring(sign * (width + 0.012), 0.16);
    p.cap(polished, sign > 0 ? hub : hub.reverse());
  }
}
export function buildStreetWheel(spec: StreetCarSpec) {
  const p = new Panels(0xffffff, false);
  wheel(p, spec, 'player', 0, 0, 0);
  return p.finish();
}

function shell(p: Panels, spec: StreetCarSpec, detail: Detail) {
  const { axle, radius: r, id, belt: h } = spec;
  const wide = id === 'pickup' || id === 'suv' || id === 'rally';
  const w = spec.width / 2,
    l = spec.length / 2;
  const cut = r + (wide ? 0.066 : 0.043);
  const floor = wide ? 0.265 : id === 'sport' ? 0.13 : 0.18;
  const segments = detail === 'player' ? 12 : detail === 'near' ? 6 : 0;
  const slices = [-l, -l + 0.15];
  if (segments)
    for (const center of [-axle, axle]) {
      slices.push(center - cut - 0.015);
      for (let i = 0; i <= segments; i++)
        slices.push(center - cut * Math.cos((i * Math.PI) / segments));
      slices.push(center + cut + 0.015);
    }
  slices.push(l - 0.15, l);
  const profile = (z: number): P[] => {
    const dist = Math.abs(Math.abs(z) - axle);
    const arch =
      dist <= cut + 0.000001
        ? r + Math.sqrt(Math.max(0, cut ** 2 - dist ** 2))
        : floor;
    const end = Math.max(0, Math.abs(z) - l + 0.15) / 0.15;
    const taper = id === 'sport' ? 0.14 : id === 'coupe' ? 0.102 : 0.064;
    const width = w - end * taper;
    const top = h - end * (z > 0 ? (id === 'sport' ? 0.14 : 0.082) : 0.05);
    const lowerWidth = width - (dist < cut + 0.03 ? 0 : 0.026);
    return [
      [-lowerWidth, arch, z],
      [lowerWidth, arch, z],
      [width, top - 0.074, z],
      [width - 0.076, top, z],
      [-width + 0.076, top, z],
      [-width, top - 0.074, z],
    ];
  };
  let previous = profile(slices[0]);
  p.cap(paint, previous.slice().reverse());
  for (let i = 1; i < slices.length; i++) {
    const next = profile(slices[i]);
    p.loft(paint, previous, next);
    if (
      detail !== 'mid' &&
      Math.abs(Math.abs((slices[i] + slices[i - 1]) / 2) - axle) < cut + 0.012
    ) {
      // A dark flare follows the opening at its true radius, above the tyre.
      for (const sign of [-1, 1]) {
        const edge = (section: P[], offset: number): P => [
          sign * (section[1][0] + 0.006),
          section[1][1] + offset,
          section[1][2],
        ];
        const a = sign > 0 ? previous : next,
          b = sign > 0 ? next : previous;
        p.face(
          wide ? trim : rubber,
          edge(a, 0),
          edge(a, wide ? 0.036 : 0.018),
          edge(b, wide ? 0.036 : 0.018),
          edge(b, 0),
        );
      }
    }
    previous = next;
  }
  p.cap(paint, previous);
  if (!segments) return;
  p.box(
    rubber,
    0,
    floor + 0.05,
    0,
    spec.width - 0.54,
    0.115,
    spec.length - 0.45,
  );
  for (const sign of [-1, 1]) {
    // Side skirts and a continuous lower character line.
    p.box(
      wide ? satin : trim,
      sign * (w - 0.027),
      floor + 0.04,
      0,
      0.062,
      0.085,
      2 * (axle - cut),
    );
  }
}

/** Glazing and pillars lie on the same sloping edges instead of flat boxes. */
function greenhouse(p: Panels, spec: StreetCarSpec, detail: Detail) {
  const {
    id,
    cabin: [rearBase, rearTop, frontTop, frontBase],
    height,
    belt: h,
  } = spec;
  const tall = id === 'van' || id === 'suv' || id === 'camper';
  const w = spec.width / 2 - 0.081,
    top = w - (tall ? 0.055 : id === 'sport' ? 0.195 : 0.136);
  const roof =
    id === 'camper' || id === 'hatch'
      ? cream
      : id === 'sport' || id === 'rally' || id === 'coupe'
        ? trim
        : paint;
  const roofBottom = height - (tall ? 0.096 : 0.057);
  const a: P[] = [
    [-w, h, frontBase],
    [w, h, frontBase],
    [w, h, rearBase],
    [-w, h, rearBase],
  ];
  const b: P[] = [
    [-top, roofBottom, frontTop],
    [top, roofBottom, frontTop],
    [top, roofBottom, rearTop],
    [-top, roofBottom, rearTop],
  ];
  for (let side = 0; side < 4; side++) {
    const j = (side + 1) % 4;
    const point = (u: number, v: number): P =>
      [0, 1, 2].map((k) =>
        mix(mix(a[side][k], a[j][k], u), mix(b[side][k], b[j][k], u), v),
      ) as P;
    const panel = (
      f: Finish,
      left: number,
      right: number,
      bottom: number,
      high: number,
    ) => {
      p.face(
        f,
        point(left, bottom),
        point(right, bottom),
        point(right, high),
        point(left, high),
      );
    };
    const flank = side % 2 === 1;
    const sidePost = flank ? 0.037 : 0.055;
    const frame = id === 'camper' ? cream : paint;
    if (id === 'van' && side === 2) {
      panel(paint, 0, 0.493, 0, 1);
      panel(trim, 0.493, 0.507, 0, 1);
      panel(paint, 0.507, 1, 0, 1);
      continue;
    }
    panel(frame, 0, sidePost, 0, 1);
    panel(frame, 1 - sidePost, 1, 0, 1);
    panel(
      tall ? frame : satin,
      sidePost,
      1 - sidePost,
      0,
      tall ? 0.115 : 0.056,
    );
    panel(tall ? frame : trim, sidePost, 1 - sidePost, tall ? 0.88 : 0.961, 1);
    const pane = (f: Finish, u: number, v: number) =>
      panel(f, u, v, tall ? 0.115 : 0.056, tall ? 0.88 : 0.961);
    if (!flank) {
      pane(side === 0 ? frontGlass : glass, sidePost, 1 - sidePost);
    } else {
      const along = (f: Finish, l: number, r: number) =>
        side === 1 ? pane(f, l, r) : pane(f, 1 - r, 1 - l);
      const twoDoor = ['pickup', 'coupe', 'muscle', 'sport'].includes(id);
      if (twoDoor) along(glass, sidePost, 1 - sidePost);
      else {
        const split = tall
          ? id === 'suv'
            ? 0.392
            : 0.322
          : id === 'wagon'
            ? 0.408
            : 0.476;
        along(frontGlass, sidePost, split - 0.018);
        along(trim, split - 0.018, split + 0.018);
        if (id === 'van') along(paint, split + 0.018, 1 - sidePost);
        else if (tall || id === 'wagon') {
          along(glass, split + 0.018, 0.69);
          along(frame, 0.69, 0.722);
          along(glass, 0.722, 1 - sidePost);
        } else along(glass, split + 0.018, 1 - sidePost);
      }
    }
  }
  const ridge: P[] = [
    [-top + 0.046, height, frontTop - 0.049],
    [top - 0.046, height, frontTop - 0.049],
    [top - 0.046, height, rearTop + 0.049],
    [-top + 0.046, height, rearTop + 0.049],
  ];
  p.loft(roof, b, ridge);
  p.cap(roof, ridge);
  if (detail === 'mid') return;
  for (const sign of [-1, 1]) {
    p.box(
      trim,
      sign * (w + 0.021),
      h + 0.083,
      frontBase - 0.239,
      0.212,
      0.035,
      0.061,
    );
    p.box(
      roof,
      sign * (w + 0.156),
      h + 0.114,
      frontBase - 0.27,
      0.153,
      0.108,
      0.188,
    );
    p.box(
      satin,
      sign * (w + 0.156),
      h + 0.113,
      frontBase - 0.366,
      0.119,
      0.073,
      0.012,
    );
    const frontDoor =
      id === 'pickup' ? -0.245 : (frontBase + rearBase) / 2 + 0.088;
    p.box(metal, sign * (w + 0.077), h - 0.131, frontDoor, 0.028, 0.039, 0.172);
    if (
      ['sedan', 'taxi', 'rally', 'patrol', 'wagon', 'suv', 'hatch'].includes(id)
    )
      p.box(
        metal,
        sign * (w + 0.077),
        h - 0.131,
        rearBase + 0.316,
        0.028,
        0.039,
        0.172,
      );
  }
}

function fascia(p: Panels, spec: StreetCarSpec, detail: Detail) {
  const { head: lamp, tail } = streetLights(spec);
  const l = spec.length / 2,
    w = spec.width / 2,
    h = spec.belt;
  const vintage = spec.id === 'muscle' || spec.id === 'camper';
  const offroad = spec.id === 'suv' || spec.id === 'pickup';
  const sport = spec.id === 'sport' || spec.id === 'coupe';
  // Recessed grilles and thin, bright lens inserts, tied to night-lamp anchors.
  p.badge(trim, 0, lamp[1] - 0.03, l, w * 1.69, lamp[4] + 0.143, 0.015);
  p.badge(dark, 0, h * 0.505, l, w * (sport ? 1.55 : 0.97), 0.148, 0.029);
  p.badge(trim, 0, h - 0.166, -l, w * 1.69, tail[4] + 0.056, 0.018);
  for (const sign of [-1, 1]) {
    p.badge(head, sign * lamp[0], lamp[1], l + 0.012, lamp[3], lamp[4], 0.01);
    p.badge(rear, sign * tail[0], tail[1], -l - 0.012, tail[3], tail[4], 0.01);
    if (detail === 'mid') continue;
    p.badge(
      orange,
      sign * (lamp[0] + lamp[3] / 2 - 0.026),
      lamp[1],
      l + 0.02,
      0.041,
      lamp[4],
      0.012,
    );
    p.badge(
      cream,
      sign * (tail[0] - 0.077),
      tail[1],
      -l - 0.019,
      0.052,
      tail[4] * 0.58,
      0.008,
    );
    if (vintage || spec.id === 'suv')
      p.badge(
        trim,
        sign * lamp[0],
        lamp[1],
        l + 0.022,
        0.033,
        lamp[4] + 0.013,
        0.014,
      );
    if (sport || spec.id === 'muscle')
      p.box(trim, sign * w * 0.624, 0.278, -l - 0.016, 0.204, 0.087, 0.077);
    if (offroad)
      p.badge(gold, sign * w * 0.51, h * 0.412, l + 0.036, 0.19, 0.076, 0.026);
  }
  if (detail === 'mid') return;
  p.badge(metal, 0, h * 0.598, -l - 0.018, 0.427, 0.169, 0.021);
  p.badge(cream, 0, h * 0.598, -l - 0.031, 0.378, 0.126, 0.01);
  p.badge(blue, 0, h * 0.598 + 0.037, -l - 0.038, 0.36, 0.018, 0.008);
  p.badge(satin, 0, h * 0.598 - 0.006, -l - 0.038, 0.231, 0.035, 0.008);
  for (const sign of [-1, 1])
    p.box(
      vintage ? metal : trim,
      0,
      offroad ? 0.383 : 0.299,
      sign * (l - 0.02),
      w * 1.8,
      offroad ? 0.141 : 0.097,
      0.093,
    );
  for (let n = -1; n <= 1; n++)
    p.badge(
      vintage ? metal : satin,
      0,
      lamp[1] + n * 0.043,
      l + 0.022,
      w * 0.721,
      0.015,
      0.016,
    );
  p.badge(metal, 0, lamp[1], l + 0.036, 0.093, 0.066, 0.022);
  if (sport) p.box(metal, 0, 0.233, l - 0.073, w * 1.916, 0.038, 0.206);
}

/** Limited, model-specific roof equipment and liveries remain visible at mid LOD. */
function signatures(p: Panels, spec: StreetCarSpec, detail: Detail) {
  const {
    id,
    height: t,
    belt: h,
    cabin: [, roofRear, roofFront, base],
  } = spec;
  const l = spec.length / 2,
    w = spec.width / 2,
    roofZ = (roofFront + roofRear) / 2;
  const near = detail !== 'mid';
  const rack = () => {
    for (const side of [-1, 1]) {
      p.box(
        trim,
        0.55 * side,
        t + 0.038,
        roofZ,
        0.056,
        0.073,
        (roofFront - roofRear) * 0.94,
      );
      p.box(satin, 0, t + 0.087, roofZ + side * 0.51, 1.37, 0.046, 0.063);
    }
  };
  const wing = (height: number, span: number, z: number) => {
    for (const side of [-1, 1]) {
      p.box(trim, 0.51 * side, h + height / 2, z, 0.042, height, 0.103);
      p.box(dark, (span / 2) * side, h + height, z, 0.038, 0.126, 0.281);
    }
    p.box(trim, 0, h + height, z, span, 0.068, 0.237);
  };
  const sideBand = (
    f: Finish,
    y: number,
    depth: number,
    z: number,
    length: number,
    offset = 0,
  ) => {
    for (const side of [-1, 1]) {
      const x = side * (w + 0.007 + offset),
        q = (side * length) / 2;
      p.face(
        f,
        [x, y - depth / 2, z + q],
        [x, y - depth / 2, z - q],
        [x, y + depth / 2, z - q],
        [x, y + depth / 2, z + q],
      );
    }
  };
  switch (id) {
    case 'hatch':
      p.box(cream, 0, t - 0.025, roofRear - 0.049, 1.39, 0.086, 0.236);
      sideBand(cream, h - 0.211, 0.041, 0, spec.length - 0.48);
      p.box(cream, 0, h - 0.195, l + 0.028, 0.791, 0.037, 0.021);
      break;
    case 'coupe':
      p.box(trim, 0, h + 0.025, -l + 0.219, 1.54, 0.058, 0.167);
      for (const side of [-1, 1]) {
        p.box(dark, side * 0.418, h + 0.01, l - 0.692, 0.186, 0.03, 0.469);
        if (near)
          for (let i = 0; i < 3; i++)
            p.box(
              satin,
              side * 0.418,
              h + 0.032,
              l - 0.55 - i * 0.12,
              0.183,
              0.023,
              0.023,
            );
      }
      sideBand(metal, h - 0.223, 0.023, 0, spec.length - 0.45);
      break;
    case 'wagon':
      rack();
      // Tapered ski pod with a clamshell rim.
      p.box(trim, 0, t + 0.139, roofZ, 0.79, 0.081, 2.109);
      p.box(satin, 0, t + 0.228, roofZ - 0.043, 0.744, 0.143, 1.824);
      p.box(satin, 0, t + 0.304, roofZ - 0.117, 0.63, 0.063, 1.517);
      sideBand(trim, h - 0.26, 0.061, 0, spec.length - 0.402);
      break;
    case 'pickup':
      // A recessed, ribbed bed and separate rails behind the two-seat cab.
      p.box(dark, 0, h + 0.011, -1.322, 1.692, 0.031, 1.689);
      for (const side of [-1, 1]) {
        p.box(
          paint,
          side * (w - 0.089),
          h + 0.081,
          -1.325,
          0.166,
          0.175,
          1.804,
        );
        p.box(trim, side * (w - 0.089), h + 0.178, -1.325, 0.191, 0.037, 1.821);
        if (near)
          for (let i = 1; i <= 4; i++)
            p.box(
              satin,
              0.167 * i * side,
              h + 0.04,
              -1.312,
              0.044,
              0.034,
              1.639,
            );
      }
      p.box(paint, 0, h + 0.083, -l + 0.179, 1.743, 0.186, 0.109);
      p.box(trim, 0, 1.034, -l - 0.012, 0.327, 0.064, 0.037);
      sideBand(trim, h - 0.191, 0.071, 0, spec.length - 0.421);
      break;
    case 'van':
      // Split rear doors, loading step and an asymmetric three-bar courier mark.
      sideBand(blue, h - 0.203, 0.089, 0, spec.length - 0.424);
      p.box(trim, 0, h / 2, -l - 0.041, 0.026, h - 0.273, 0.013);
      p.box(trim, 0, 0.266, -l + 0.017, 1.4, 0.083, 0.125);
      for (const side of [-1, 1]) {
        p.box(dark, side * 0.18, h + 0.252, -l + 0.081, 0.174, 0.065, 0.046);
        for (let i = 0; i < 3; i++) {
          const u = 0.35 + i * 0.12;
          const x = side * (w - 0.08 - 0.055 * u + 0.01);
          p.box(
            i === 0 ? orange : blue,
            x,
            mix(h, t - 0.096, u),
            -0.89 + 0.091 * i,
            0.022,
            0.092,
            1.24 - 0.252 * i,
          );
        }
      }
      break;
    case 'sport':
      wing(0.228, 1.822, -l + 0.293);
      sideBand(dark, 0.369, 0.227, -0.603, 0.661);
      for (const side of [-1, 1]) {
        p.box(dark, side * 0.209, h + 0.012, 1.626, 0.097, 0.028, 0.773);
        if (near)
          for (let i = 0; i < 5; i++)
            p.box(
              trim,
              side * 0.402,
              h + 0.022,
              -1.54 - 0.099 * i,
              0.481,
              0.044,
              0.052,
            );
      }
      break;
    case 'rally':
      wing(0.495, 1.743, -l + 0.19);
      p.box(cream, 0, t + 0.043, -0.142, 0.53, 0.092, 0.38);
      p.box(trim, 0, t + 0.05, 0.053, 0.402, 0.058, 0.034);
      sideBand(gold, h - 0.224, 0.163, 0, spec.length - 0.483);
      sideBand(cream, h - 0.336, 0.036, 0, spec.length - 0.493);
      for (const side of [-1, 1]) {
        p.box(cream, side * w, 0.667, 0.12, 0.058, 0.384, 0.433);
        for (const i of [1, 3]) {
          p.box(
            trim,
            side * i * 0.109,
            h - 0.113,
            l + 0.031,
            0.203,
            0.201,
            0.084,
          );
          p.box(
            head,
            side * i * 0.109,
            h - 0.113,
            l + 0.075,
            0.159,
            0.159,
            0.013,
          );
        }
      }
      break;
    case 'suv': {
      rack();
      p.box(trim, 0, t + 0.14, roofZ, 1.286, 0.103, 1.847);
      if (near)
        for (const x of [-0.53, -0.27, 0, 0.27, 0.53])
          p.box(satin, x, t + 0.207, roofZ, 0.036, 0.038, 1.819);
      // Rear spare mounted to the tailgate, normal along -Z.
      const ring = (z: number, r: number): P[] =>
        Array.from({ length: 16 }, (_, i) => [
          r * Math.cos((Math.PI * i) / 8),
          0.995 + r * Math.sin((Math.PI * i) / 8),
          z,
        ]);
      const out = ring(-l - 0.189, 0.38);
      p.loft(rubber, out, ring(-l + 0.062, 0.38));
      p.cap(rubber, out.reverse());
      p.cap(satin, ring(-l - 0.192, 0.224).reverse());
      p.cap(trim, ring(-l - 0.199, 0.115).reverse());
      sideBand(trim, h - 0.194, 0.113, 0, spec.length - 0.386);
      break;
    }
    case 'taxi':
      p.box(trim, 0, t + 0.024, roofZ, 0.636, 0.057, 0.284);
      p.box(cream, 0, t + 0.132, roofZ, 0.559, 0.166, 0.221);
      if (near) {
        // Checker band on both flanks, kept in the same mesh as the body.
        for (let n = -14; n <= 14; n++)
          sideBand(dark, h - (n % 2 ? 0.209 : 0.147), 0.066, n * 0.133, 0.13);
        for (const side of [-1, 1])
          for (const i of [-2, -1, 0, 1, 2])
            p.box(
              dark,
              i * 0.083,
              t + 0.132,
              roofZ + side * 0.112,
              0.051,
              0.083,
              0.011,
            );
      } else sideBand(trim, h - 0.156, 0.103, 0, spec.length - 0.48);
      break;
    case 'muscle':
      for (const side of [-1, 1]) {
        const x = side * 0.203;
        p.box(
          cream,
          x,
          h + 0.006,
          (l - 0.151 + base) / 2,
          0.267,
          0.014,
          l - 0.15 - base,
        );
        p.box(
          cream,
          x,
          t + 0.006,
          roofZ,
          0.267,
          0.014,
          roofFront - roofRear - 0.09,
        );
        p.box(cream, x, h + 0.006, -2.036, 0.267, 0.014, 0.369);
      }
      p.box(paint, 0, h + 0.06, 1.312, 0.524, 0.127, 0.703);
      p.box(trim, 0, h + 0.073, 1.67, 0.415, 0.069, 0.028);
      sideBand(metal, h - 0.16, 0.039, 0, spec.length - 0.436);
      break;
    case 'camper':
      rack();
      p.box(cream, 0, t + 0.221, roofZ, 1.349, 0.223, 2.197);
      // Rounded surfboard nose and tail with centre stringer and two straps.
      for (const sign of [-1, 1]) {
        p.box(trim, 0, t + 0.358, roofZ + sign * 0.83, 1.461, 0.064, 0.077);
        p.box(orange, 0, t + 0.404, roofZ + sign * 1.313, 0.488, 0.083, 0.439);
        p.box(orange, 0, t + 0.404, roofZ + sign * 1.57, 0.305, 0.07, 0.134);
      }
      p.box(orange, 0, t + 0.405, roofZ, 0.549, 0.085, 2.217);
      p.box(cream, 0, t + 0.453, roofZ, 0.032, 0.016, 3.131);
      for (const sign of [-1, 1])
        p.box(dark, 0, t + 0.453, roofZ + sign * 0.829, 0.593, 0.022, 0.045);
      sideBand(cream, h - 0.18, 0.143, 0, spec.length - 0.438);
      sideBand(orange, h - 0.293, 0.044, 0, spec.length - 0.445);
      break;
    case 'sedan':
      p.box(glass, 0, t + 0.002, roofZ, 1.093, 0.015, 1.103);
      p.box(metal, 0, h - 0.236, -l - 0.024, 1.331, 0.031, 0.014);
      sideBand(metal, h - 0.163, 0.027, 0, spec.length - 0.403);
      break;
    case 'patrol':
      p.box(trim, 0, t + 0.026, roofZ, 1.287, 0.057, 0.316);
      p.box(cream, 0, t + 0.115, roofZ, 0.39, 0.134, 0.264);
      for (const side of [-1, 1]) {
        p.box(
          side > 0 ? redLens : blue,
          side * 0.416,
          t + 0.115,
          roofZ,
          0.426,
          0.134,
          0.263,
        );
        p.box(trim, side * 0.361, 0.625, l + 0.042, 0.068, 0.617, 0.078);
        p.box(cream, side * (w + 0.003), 0.609, 0, 0.05, 0.608, 1.936);
        p.box(blue, side * (w + 0.036), 0.51, 0, 0.021, 0.107, 1.935);
        p.box(gold, side * (w + 0.039), 0.73, 0.239, 0.02, 0.192, 0.225);
      }
      p.box(dark, 0, 0.498, l + 0.073, 1.524, 0.067, 0.067);
      break;
  }
}
const redLens: Finish = [0xff2332, 0.166, 0.13];

/** Geometry is built once per template, never inside the simulation loop. */
export function buildStreetBody(
  spec: StreetCarSpec,
  detail: Detail,
  bodyColor = 0xffffff,
) {
  const p = new Panels(bodyColor, detail !== 'player');
  shell(p, spec, detail);
  greenhouse(p, spec, detail);
  fascia(p, spec, detail);
  signatures(p, spec, detail);
  if (detail !== 'player') {
    for (const side of [-1, 1])
      for (const end of [-1, 1]) {
        const x = side * (spec.width / 2 - 0.093),
          z = end * spec.axle;
        p.wheel = [x, spec.radius, z, spec.radius];
        wheel(p, spec, detail, x, spec.radius, z);
      }
  }
  return p.finish();
}
