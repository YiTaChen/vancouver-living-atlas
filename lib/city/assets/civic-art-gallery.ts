import * as THREE from 'three';
import { CivicMeshBuilder } from './civic-mesh-builder';
import { FacadeSurface, type Point3 } from './facade-surface';

// Local metres from the courthouse dome. +X is the Georgia plaza, +Z is Howe.
// Both disjoint rings of osm-structure-215 are buildings; the southwest ring
// is Hooper's annex. City part 160438 is the enclosed link between them.
const stone = 0xc9c3b3,
  limestone = 0xd6cfbd,
  moulding = 0xdfd7c5,
  granite = 0xa39e94,
  rustication = 0x8e8981,
  roof = 0x626665,
  copper = 0x82a59b,
  domeCopper = 0x637671,
  shadow = 0x393b39;

function elevation(x: number, z: number, direction: number) {
  const nx = Math.cos(direction),
    nz = Math.sin(direction);
  return {
    at: (u: number, y: number, d = 0): Point3 => [
      x - nz * u + nx * d,
      y,
      z + nx * u + nz * d,
    ],
    normal: [nx, 0, nz] as Point3,
    yaw: -Math.PI / 2 - direction,
  };
}

type Face = ReturnType<typeof elevation>;

function slab(
  b: CivicMeshBuilder,
  f: Face,
  u: number,
  y: number,
  d: number,
  width: number,
  height: number,
  depth: number,
  color: number,
) {
  b.box(width, height, depth, color, ...f.at(u, y, d), f.yaw);
}

function panel(
  s: FacadeSurface,
  f: Face,
  u: number,
  bottom: number,
  top: number,
  width: number,
  color: number,
  d = 0.02,
) {
  const l = u - width / 2,
    r = u + width / 2;
  s.quad(
    f.at(l, bottom, d),
    f.at(r, bottom, d),
    f.at(r, top, d),
    f.at(l, top, d),
    color,
    f.normal,
  );
}

function sash(
  s: FacadeSurface,
  f: Face,
  u: number,
  bottom: number,
  height: number,
  width: number,
  detail: boolean,
) {
  const top = bottom + height;
  panel(s, f, u, bottom, top, width, shadow);
  panel(s, f, u, bottom + 0.09, top - 0.13, width - 0.2, 0x596362, 0.035);
  panel(s, f, u, top - height * 0.29, top - 0.13, width - 0.2, 0x758080, 0.04);
  panel(
    s,
    f,
    u,
    top - height * 0.31,
    top - height * 0.28,
    width - 0.1,
    shadow,
    0.05,
  );
  if (detail) {
    panel(s, f, u, bottom, top, 0.075, shadow, 0.055);
    const l = u - width / 2,
      r = u + width / 2;
    s.quad(
      f.at(l - 0.12, bottom, 0.22),
      f.at(r + 0.12, bottom, 0.22),
      f.at(r + 0.12, bottom + 0.09, 0.02),
      f.at(l - 0.12, bottom + 0.09, 0.02),
      moulding,
      [0, 1, 0],
    );
  }
}

// A gable with actual inclined copper faces. The raised border on a pediment
// casts a shadow against its inset stone tympanum on both levels of detail.
function gable(
  s: FacadeSurface,
  f: Face,
  width: number,
  length: number,
  eave: number,
  rise: number,
  pediment: boolean,
  detail: boolean,
) {
  const w = width / 2,
    faceColor = pediment ? limestone : stone;
  for (const sign of [-1, 1]) {
    const edge = sign * w;
    s.quad(
      f.at(0, eave + rise),
      f.at(edge, eave),
      f.at(edge, eave, -length),
      f.at(0, eave + rise, -length),
      copper,
      [0, 1, 0],
    );
    if (detail) {
      for (let t = 1.2; t < length; t += 1.2) {
        s.quad(
          f.at(0, eave + rise + 0.02, -t),
          f.at(edge, eave + 0.02, -t),
          f.at(edge, eave + 0.02, -t - 0.045),
          f.at(0, eave + rise + 0.02, -t - 0.045),
          0x648a80,
          [0, 1, 0],
        );
      }
    }
  }
  s.triangle(
    f.at(-w, eave),
    f.at(w, eave),
    f.at(0, eave + rise),
    faceColor,
    f.normal,
  );
  s.triangle(
    f.at(-w, eave, -length),
    f.at(w, eave, -length),
    f.at(0, eave + rise, -length),
    faceColor,
    [-f.normal[0], 0, -f.normal[2]],
  );
  if (!pediment) return;
  const innerEave = eave + 0.32;
  s.triangle(
    f.at(-w + 1.55, innerEave, 0.04),
    f.at(w - 1.55, innerEave, 0.04),
    f.at(0, eave + rise - 0.44, 0.04),
    0xb0aa9e,
    f.normal,
  );
  for (const sign of [-1, 1]) {
    s.quad(
      f.at(sign * w, eave, 0.18),
      f.at(0, eave + rise, 0.18),
      f.at(0, eave + rise - 0.23, 0.18),
      f.at(sign * (w - 0.7), eave, 0.18),
      moulding,
      f.normal,
    );
  }
}

function column(
  b: CivicMeshBuilder,
  f: Face,
  u: number,
  d: number,
  low: number,
  high: number,
  radius: number,
  detail: boolean,
) {
  const bottom = low + radius * 0.75,
    top = high - radius * 0.95;
  slab(
    b,
    f,
    u,
    low + radius * 0.2,
    d,
    radius * 2.55,
    radius * 0.4,
    radius * 2.55,
    stone,
  );
  const segments = detail ? 12 : 8;
  b.add(
    new THREE.CylinderGeometry(
      radius * 1.12,
      radius * 1.24,
      radius * 0.4,
      segments,
    ),
    moulding,
    ...f.at(u, low + radius * 0.57, d),
  );
  b.add(
    new THREE.CylinderGeometry(radius * 0.88, radius, top - bottom, segments),
    limestone,
    ...f.at(u, (bottom + top) / 2, d),
  );
  b.add(
    new THREE.CylinderGeometry(
      radius * 1.22,
      radius * 0.88,
      radius * 0.5,
      segments,
    ),
    stone,
    ...f.at(u, top + radius * 0.25, d),
  );
  slab(
    b,
    f,
    u,
    high - radius * 0.2,
    d,
    radius * 2.55,
    radius * 0.4,
    radius * 2.28,
    moulding,
  );
  if (detail) {
    for (const sign of [-1, 1]) {
      const scroll = new THREE.CylinderGeometry(
        radius * 0.32,
        radius * 0.32,
        radius * 1.7,
        8,
      ).rotateZ(Math.PI / 2);
      b.add(
        scroll,
        moulding,
        ...f.at(u + sign * radius * 0.98, high - radius * 0.48, d),
        f.yaw + Math.PI / 2,
      );
    }
  }
}

function lion(b: CivicMeshBuilder, f: Face, u: number, detail: boolean) {
  slab(b, f, u, 1.35, 0, 2.26, 5.2, 3.8, granite);
  slab(b, f, u, 4.08, 0, 2.5, 0.3, 4.02, moulding);
  // Recumbent granite lion: elongated haunches, raised mane, projecting muzzle
  // and two separated forepaws, looking out over the north plaza.
  const form = (
    w: number,
    h: number,
    depth: number,
    off: number,
    y: number,
    d: number,
    color: number,
  ) => {
    const g = new THREE.SphereGeometry(1, detail ? 9 : 7, detail ? 5 : 4).scale(
      w,
      h,
      depth,
    );
    b.add(g, color, ...f.at(u + off, y, d), f.yaw);
  };
  form(0.62, 0.55, 1.17, 0, 4.74, -0.27, stone);
  form(0.57, 0.72, 0.57, 0, 5.22, 0.55, stone);
  form(0.38, 0.36, 0.43, 0, 5.43, 0.91, limestone);
  form(0.23, 0.14, 0.19, 0, 5.43, 1.22, stone);
  for (const sign of [-1, 1]) {
    form(0.2, 0.19, 0.48, sign * 0.31, 4.44, 0.83, limestone);
    form(0.15, 0.18, 0.12, sign * 0.36, 5.72, 0.63, stone);
  }
}

function dome(b: CivicMeshBuilder, s: FacadeSurface, detail: boolean) {
  b.box(12.2, 5.45, 12.15, stone, 0, 22.75, 0);
  b.box(12.65, 0.37, 12.6, moulding, 0, 25.5, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2,
      f = elevation(6.11 * Math.cos(a), 6.11 * Math.sin(a), a);
    for (const u of [-5.43, 5.43])
      slab(b, f, u, 22.8, 0, 0.68, 4.95, 0.32, limestone);
    // The drum has a semicircular light on each of its four faces.
    for (let j = 0; j < 10; j++) {
      const p = (j * Math.PI) / 10,
        q = ((j + 1) * Math.PI) / 10;
      const arch = (angle: number, r: number) =>
        f.at(r * Math.cos(angle), 20.65 + r * Math.sin(angle), 0.07);
      s.triangle(
        f.at(0, 20.65, 0.07),
        arch(p, 1.64),
        arch(q, 1.64),
        shadow,
        f.normal,
      );
      s.quad(
        arch(p, 1.65),
        arch(p, 1.95),
        arch(q, 1.95),
        arch(q, 1.65),
        limestone,
        f.normal,
      );
    }
  }
  const segments = detail ? 48 : 24;
  const profile = [
    [6.35, 25.65],
    [6.2, 26.14],
    [5.81, 26.99],
    [5.16, 28],
    [4.29, 28.92],
    [3.43, 29.5],
    [2.35, 29.92],
    [1.23, 30.17],
    [0.05, 30.32],
  ];
  b.add(
    new THREE.LatheGeometry(
      profile.map(([r, y]) => new THREE.Vector2(r, y)),
      segments,
    ),
    domeCopper,
  );
  // Thin standing seams follow the curvature of the dome, with the small
  // raised cap visible in aerial photographs; there is no tall lantern.
  const pt = (r: number, y: number, a: number): Point3 => [
    r * Math.sin(a),
    y,
    r * Math.cos(a),
  ];
  for (let n = 0; n < (detail ? 32 : 16); n++) {
    const a = (n * 2 * Math.PI) / (detail ? 32 : 16);
    for (let j = 1; j < profile.length - 1; j++) {
      const [r, y] = profile[j - 1],
        [r2, y2] = profile[j];
      s.quad(
        pt(r + 0.029, y, a),
        pt(r + 0.029, y, a + 0.009),
        pt(r2 + 0.029, y2, a + 0.009),
        pt(r2 + 0.029, y2, a),
        0x9dad9f,
        [Math.sin(a), 0.5, Math.cos(a)],
      );
    }
  }
  b.add(
    new THREE.CylinderGeometry(1.17, 1.33, 0.29, segments / 2),
    limestone,
    0,
    30.3,
    0,
  );
  b.add(new THREE.ConeGeometry(1.24, 0.32, segments / 2), copper, 0, 30.59, 0);
}

const approaches = [
  {
    f: elevation(22.05, 0, 0),
    center: 0,
    width: 13.4,
    run: 8.05,
    foot: 0,
    height: 4.16,
    count: 26,
    landing: 5.55,
  },
  {
    f: elevation(-20.2, 3.1, Math.PI),
    center: 0,
    width: 19.4,
    run: 9.1,
    foot: 0.56,
    height: 3.24,
    count: 20,
    landing: 2.8,
  },
];

function approachesGeometry(s: FacadeSurface, treadsOnly: boolean) {
  const nosing = new THREE.Color(0xe2ded1);
  for (const {
    f,
    center,
    width,
    run,
    height,
    foot,
    count,
    landing,
  } of approaches) {
    const l = center - width / 2,
      r = center + width / 2;
    const tread = (d: number, back: number, y: number) =>
      s.quad(
        f.at(l, y, d),
        f.at(r, y, d),
        f.at(r, y, back),
        f.at(l, y, back),
        0xc3beb2,
        [0, 1, 0],
      );
    for (let i = 0; i < count; i++) {
      const d = run * (1 - i / count),
        back = run * (1 - (i + 1) / count);
      const y = foot + ((height - foot) * (i + 1)) / count;
      tread(d, back, y);
      if (treadsOnly) continue;
      const low = i ? foot + ((height - foot) * i) / count : -1.35;
      const firstRiserVertex = s.positions.length;
      s.quad(
        f.at(l, low, d),
        f.at(r, low, d),
        f.at(r, y, d),
        f.at(l, y, d),
        i % 2 ? 0x77736b : 0x888278,
        f.normal,
      );
      // From below the top flight its treads disappear behind the risers.
      // The light worn nosing and darker recessed lower edge use the existing
      // six riser vertices, keeping each level readable at walking eye height.
      for (let k = firstRiserVertex; k < s.positions.length; k += 3) {
        if (s.positions[k + 1] === y) nosing.toArray(s.colors, k);
      }
      for (const sign of [-1, 1]) {
        const u = sign < 0 ? l : r;
        const n: Point3 = [-sign * f.normal[2], 0, sign * f.normal[0]];
        s.quad(
          f.at(u, -1.35, d),
          f.at(u, -1.35, back),
          f.at(u, y, back),
          f.at(u, y, d),
          granite,
          n,
        );
      }
    }
    tread(0, -landing, height);
  }
}

export function createGalleryApproachSurface(): THREE.Mesh {
  const tops = new FacadeSurface();
  approachesGeometry(tops, true);
  const mesh = new THREE.Mesh(tops.geometry(), new THREE.MeshBasicMaterial());
  mesh.name = 'Courthouse public exterior stairs and landings';
  mesh.visible = false;
  mesh.userData.walkSurface = true;
  return mesh;
}

function portico(
  b: CivicMeshBuilder,
  s: FacadeSurface,
  sign: number,
  detail: boolean,
) {
  const north = sign > 0,
    f = elevation(sign * (north ? 20.52 : 16.85), 0, north ? 0 : Math.PI);
  const base = north ? 4.16 : 3.24,
    eave = north ? 16.52 : 15.95,
    width = north ? 17.5 : 17.7;
  const recessed = north ? -4.52 : -1.6;
  // A full-height background is set back from the shafts. The historic Georgia
  // portico reads as an open four-column porch even without an exhibition banner.
  slab(
    b,
    f,
    0,
    (base + eave) / 2,
    recessed - 0.12,
    width - 0.8,
    eave - base,
    0.24,
    0xb3ae9f,
  );
  for (const u of [-4.7, 0, 4.7]) {
    panel(s, f, u, base, base + 3.5, 3.2, shadow, recessed + 0.03);
    panel(s, f, u, base + 0.2, base + 2.72, 2.77, 0x676862, recessed + 0.05);
  }
  for (const u of [-4.7, 0, 4.7]) {
    panel(s, f, u, base + 6.1, base + 8.9, 2.42, shadow, recessed + 0.035);
    panel(s, f, u, base + 6.25, base + 8.76, 2.16, 0x707b75, recessed + 0.05);
    panel(s, f, u, base + 6.1, base + 8.9, 0.09, shadow, recessed + 0.06);
    if (!north) {
      // The Gallery's own Robson exterior photograph shows three vertical
      // burgundy hanging banners between the four gallery-level columns.
      panel(s, f, u, base + 1.45, base + 10.7, 1.35, 0x963b55, -0.64);
      panel(s, f, u - 0.48, base + 1.45, base + 10.7, 0.14, 0xaf5365, -0.63);
    }
  }
  for (let i = 1; i < 14; i++) {
    const y = base + i * 0.74;
    panel(s, f, 0, y, y + 0.035, width - 1.1, 0xada795, recessed + 0.014);
  }
  for (const u of [-6.95, -2.38, 2.38, 6.95])
    column(b, f, u, 0, base, eave - 1.23, 0.67, detail);
  for (const u of [-8.11, 8.11])
    slab(
      b,
      f,
      u,
      (eave + base) / 2,
      recessed / 2,
      0.8,
      eave - base,
      Math.abs(recessed) + 0.2,
      stone,
    );
  slab(b, f, 0, eave - 0.75, -1.8, width, 1.05, 5.05, limestone);
  slab(b, f, 0, eave - 0.17, -1.8, width + 0.46, 0.32, 5.45, moulding);
  if (detail) {
    for (let i = -18; i <= 18; i++) {
      const u = i * 0.45;
      slab(b, f, u, eave - 0.43, 0.83, 0.21, 0.19, 0.24, moulding);
    }
  }
  const gableFace = elevation(
    sign * (north ? 21.45 : 17.7),
    0,
    north ? 0 : Math.PI,
  );
  gable(
    s,
    gableFace,
    width + 0.57,
    north ? 5.1 : 3.72,
    eave,
    3.15,
    true,
    detail,
  );
  if (north) {
    const plinth = elevation(22.9, 0, 0);
    lion(b, plinth, -8.05, detail);
    lion(b, plinth, 8.05, detail);
  } else {
    // Recessed glass doors under the modern terrace on the Robson Square side.
    b.box(3.43, 5.12, 6.36, granite, -17.835, 0.49, 15.96);
    b.box(3.61, 0.24, 6.53, stone, -17.84, 3.15, 15.96);
    const terrace = elevation(-19.55, 0, Math.PI);
    for (const u of [-16.1, -13.4])
      sash(s, terrace, u, 0.12, 2.52, 2.55, detail);
  }
}

function courthouse(b: CivicMeshBuilder, s: FacadeSurface, detail: boolean) {
  b.box(32.45, 6.26, 61.45, granite, 0, 1.03, 0);
  b.box(32.95, 0.38, 61.82, moulding, 0, 4.04, 0);
  // Two long wing fronts leave room for the projecting Georgia portico and the
  // recessed colonnade on Robson. The more modest wings have low blank roofs.
  for (const z of [-19.78, 19.78]) {
    b.box(32.45, 9.74, 21.92, stone, 0, 8.96, z);
    b.box(32.99, 0.44, 22.2, moulding, 0, 13.79, z);
    b.box(32.51, 0.16, 21.99, roof, 0, 14.11, z);
  }
  b.box(29.75, 15.7, 17.9, stone, 0, 11.97, 0);
  b.box(33.8, 2.84, 17.95, stone, -0.09, 18.77, 0);
  b.box(34.43, 0.43, 18.62, moulding, -0.1, 20.18, 0);
  b.box(33.82, 0.16, 18.03, roof, -0.1, 20.46, 0);

  for (const sign of [-1, 1]) {
    const face = elevation(sign * 16.225, 0, sign > 0 ? 0 : Math.PI);
    for (const wing of [-1, 1]) {
      const bay = wing * 19.6;
      for (let i = -2; i <= 2; i++) {
        const u = bay + i * 2.72;
        sash(s, face, u, 1.22, 1.47, 1.36, detail);
        sash(s, face, u, 4.89, 4.22, sign > 0 ? 2.18 : 1.55, detail);
        sash(s, face, u, 10.25, 2.4, sign > 0 ? 2.06 : 1.56, detail);
      }
      if (sign > 0) {
        for (let i = 0; i < 6; i++)
          column(
            b,
            face,
            bay + (i - 2.5) * 2.72,
            0.29,
            4.38,
            13.54,
            0.39,
            detail,
          );
      }
      const corner = wing * 28.45;
      for (const [y, h] of [
        [4.92, 4.24],
        [10.25, 2.4],
      ])
        sash(s, face, corner, y, h, 1.6, detail);
      slab(b, face, corner, 9.34, 0.2, 2.2, 0.24, 0.48, moulding);
      for (const u of [wing * 26.59, wing * 30.24])
        slab(b, face, u, 8.98, 0.08, 0.56, 9.14, 0.36, limestone);
      // A perforated stone balustrade sits above either side of the historic portico.
      if (sign > 0) {
        slab(b, face, bay, 14.94, 0, 21.1, 0.2, 0.46, moulding);
        for (let u = -10.3; u < 10.5; u += detail ? 0.76 : 1.05)
          slab(b, face, bay + u, 14.5, 0, 0.23, 0.78, 0.31, stone);
      }
    }
    // Rusticated granite plinth courses under the two-storey stone elevations.
    for (let i = 1; i < 6; i++)
      panel(s, face, 0, i * 0.64, i * 0.64 + 0.045, 61.37, rustication);
    portico(b, s, sign, detail);
  }
  for (const sign of [-1, 1]) {
    const f = elevation(0, sign * 30.725, (sign * Math.PI) / 2);
    // Howe and Hornby have recessed temple fronts, flanked by stone end pavilions.
    for (const u of [-12, -8.9, -3.6, 0, 3.6, 8.9, 12]) {
      sash(s, f, u, 1.15, 1.49, 1.45, detail);
      sash(s, f, u, 4.84, 4.15, 1.84, detail);
      sash(s, f, u, 10.21, 2.52, 1.64, detail);
    }
    for (const u of [-5.25, -1.75, 1.75, 5.25])
      column(b, f, u, 0.07, 4.33, 15.6, 0.43, detail);
    // Narrow copper gables span the upper lights along the long Howe–Hornby axis.
    const loft = elevation(0, sign * 30.34, (sign * Math.PI) / 2);
    slab(b, loft, 0, 15.25, -10.5, 12.04, 2.5, 21, stone);
    for (const x of [-1, 1]) {
      const side = elevation(x * 6.02, sign * 20, x > 0 ? 0 : Math.PI);
      for (let i = -3; i <= 3; i++)
        sash(s, side, i * 2.7, 14.38, 1.9, 2.18, detail);
    }
    gable(s, loft, 12.95, 21.57, 16.47, 2.3, true, detail);
  }
  dome(b, s, detail);
}

function annex(b: CivicMeshBuilder, s: FacadeSurface, detail: boolean) {
  // The two perpendicular upper wings extend beyond four lower corner roofs
  // which remain independent parts in the municipal survey.
  const cx = -47.21,
    cz = -18.48;
  for (const [x, z, w, d] of [
    [-49.13, cz, 39.28, 13.95],
    [cx, -18.21, 15.44, 24.1],
  ]) {
    b.box(w, 6.02, d, granite, x, 1, z);
    b.box(w + 0.22, 0.3, d + 0.22, moulding, x, 4.05, z);
    b.box(w, 9.83, d, stone, x, 9.1, z);
    b.box(w + 0.34, 0.46, d + 0.34, moulding, x, 14.06, z);
    b.box(w + 0.08, 0.28, d + 0.08, roof, x, 14.42, z);
  }
  for (const sign of [-1, 1]) {
    const face = elevation(cx, sign > 0 ? -6.16 : -30.26, (sign * Math.PI) / 2);
    for (const u of [-5.8, -2.9, 0, 2.9, 5.8]) {
      sash(s, face, u, 4.79, 4.12, 1.8, detail);
      sash(s, face, u, 10.17, 2.37, 1.78, detail);
    }
    for (const u of [-6.85, -4.35, -1.45, 1.45, 4.35, 6.85])
      slab(b, face, u, 8.9, 0.09, 0.46, 9.5, 0.34, limestone);
    const end = elevation(
      sign > 0 ? -29.48 : -68.77,
      cz,
      sign > 0 ? 0 : Math.PI,
    );
    for (const u of [-4.86, -1.62, 1.62, 4.86]) {
      sash(s, end, u, 1.13, 1.45, 1.5, detail);
      sash(s, end, u, 4.82, 4.21, 1.93, detail);
      sash(s, end, u, 10.26, 2.38, 1.85, detail);
    }
  }
  b.box(38.92, 1.64, 10.9, stone, -49.17, 15.34, cz);
  gable(s, elevation(-29.6, cz, 0), 11.82, 39.04, 16.12, 2.03, true, detail);
  b.box(11.68, 1.8, 23.5, stone, cx, 15.53, -18.21);
  gable(
    s,
    elevation(cx, -6.22, Math.PI / 2),
    12.38,
    23.98,
    16.38,
    2.08,
    true,
    detail,
  );
  // 160438, the lower two-storey link. The gallery's event floor plan labels
  // the connector beside the Robson entry lobby; glass faces the courtyard.
  b.box(12.88, 10.63, 12.9, stone, -23.03, 3.2, -13.71);
  b.box(13.11, 0.26, 13.29, moulding, -23.03, 8.57, -13.71);
  const lobby = elevation(-23.03, -7.26, Math.PI / 2);
  for (let i = -2; i <= 2; i++) {
    sash(s, lobby, i * 2.28, 0.46, 3.3, 2.12, detail);
    sash(s, lobby, i * 2.28, 4.39, 3.31, 2.12, detail);
  }
}

export function createArtGallery(detail: boolean): THREE.Group {
  const b = new CivicMeshBuilder(),
    s = new FacadeSurface();
  courthouse(b, s, detail);
  annex(b, s, detail);
  for (const { f, center, width, height, landing } of approaches) {
    slab(
      b,
      f,
      center,
      (height - 1.54) / 2,
      -landing / 2,
      width,
      height + 1.5,
      landing,
      granite,
    );
  }
  approachesGeometry(s, false);
  b.add(s.geometry(), 0xffffff);
  return b.finish('Vancouver Art Gallery');
}
