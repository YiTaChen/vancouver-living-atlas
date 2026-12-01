import * as THREE from 'three';
import { CivicMeshBuilder } from './civic-mesh-builder';

type Point = [number, number, number];
type XZ = [number, number];
type Rim = { x: number; z: number; nx: number; nz: number; u: number };
const white = 0xf1efe9,
  pearl = 0xd8d7d2,
  paleMetal = 0xc8c5bd;
const roofDeck = 171.45;
const windows = [0x4b6670, 0x48616b, 0x526e77, 0x3d565e, 0x445f69];
const atRim = (p: Rim, y: number, out = 0): Point => [
  p.x + p.nx * out,
  y,
  p.z + p.nz * out,
];

// Surveyed perimeter in metres east/south of -123.12656, 49.28185.
// Two pairs of circular lobes are joined by recessed garden galleries.
// The south-west gallery opens towards Nelson Street.
const westSeam: XZ = [-12.79, -11.12],
  northNotch: XZ = [3.19, -8.62];
const eastNotch: XZ = [7.21, -6.08],
  eastSeam: XZ = [14.49, 9.39];
const southNotch: XZ = [-1.58, 9.86],
  westNotch: XZ = [-7.85, 5.26];
const wings = [
  {
    center: [-4.34, -12.83] as XZ,
    start: westSeam,
    end: northNotch,
    arch: 26,
    facing: 0.56,
    crown: 178.6,
  },
  {
    center: [9.8, 2.09] as XZ,
    start: eastNotch,
    end: eastSeam,
    arch: 37,
    facing: 0.6,
    crown: 175.5,
  },
  {
    center: [6.57, 12.74] as XZ,
    start: eastSeam,
    end: southNotch,
    arch: 36,
    facing: 0.48,
    crown: 178.6,
  },
  {
    center: [-9.51, -3.17] as XZ,
    start: westNotch,
    end: westSeam,
    arch: 24,
    facing: 0.41,
    crown: 175.5,
  },
];

function curvedRim(wing: (typeof wings)[number], u: number): Rim {
  const [cx, cz] = wing.center;
  const angle = (p: XZ) => Math.atan2(p[1] - cz, p[0] - cx);
  const radius = (p: XZ) => Math.hypot(p[0] - cx, p[1] - cz);
  const sweep =
    (angle(wing.end) - angle(wing.start) + 2 * Math.PI) % (2 * Math.PI);
  const a = angle(wing.start) + sweep * u,
    nx = Math.cos(a),
    nz = Math.sin(a);
  const r = radius(wing.start) * (1 - u) + radius(wing.end) * u;
  return { x: cx + r * nx, z: cz + r * nz, nx, nz, u };
}

class Skin {
  private positions: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  private tints = new Map<number, THREE.Color>();

  private vertex(p: Point, hex: number) {
    let color = this.tints.get(hex);
    if (!color) this.tints.set(hex, (color = new THREE.Color(hex)));
    const i = this.positions.length / 3;
    this.positions.push(...p);
    this.colors.push(color.r, color.g, color.b);
    return i;
  }

  // Each horizontal row follows the lot clockwise in the x/z plane.
  strip(lower: Point[], upper: Point[], tint: number) {
    let lastLow = 0,
      lastHigh = 0;
    for (let i = 0; i < lower.length; i++) {
      const low = this.vertex(lower[i], tint),
        high = this.vertex(upper[i], tint);
      if (i) this.indices.push(lastLow, lastHigh, high, lastLow, high, low);
      lastLow = low;
      lastHigh = high;
    }
  }

  triangle(a: Point, b: Point, c: Point, tint: number) {
    this.indices.push(
      this.vertex(a, tint),
      this.vertex(b, tint),
      this.vertex(c, tint),
    );
  }

  finish(builder: CivicMeshBuilder) {
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(this.positions, 3),
    );
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    builder.add(g, 0xffffff);
  }
}

function makeWing(
  skin: Skin,
  wing: (typeof wings)[number],
  segments: number,
  detail: boolean,
) {
  const rim = Array.from({ length: segments + 1 }, (_, i) =>
    curvedRim(wing, i / segments),
  );
  // A vertical parabolic chamfer cuts into each lobe. Its lower glazing is folded
  // back while the precast courses above run to the original radius.
  const arch = (p: Rim) =>
    wing.arch * Math.max(0, 1 - ((p.u - wing.facing) / 0.37) ** 2);
  const recess = (p: Rim, fraction: number) =>
    -0.42 - (1 - fraction) * arch(p) * 0.13;

  for (let i = 0; i < segments; i++) {
    const a = rim[i],
      b = rim[i + 1],
      edge = [a, b];
    const tint = windows[(i + (wing.crown > 177 ? 2 : 0)) % windows.length];
    skin.strip(
      edge.map((p) => atRim(p, arch(p), -0.42)),
      edge.map((p) => atRim(p, roofDeck, -0.42)),
      tint,
    );
    if (detail) {
      const mullion = [a, curvedRim(wing, (i + 0.044) / segments)];
      skin.strip(
        mullion.map((p) => atRim(p, arch(p), -0.39)),
        mullion.map((p) => atRim(p, roofDeck, -0.39)),
        0x304750,
      );
    }
    // Triangular cathedral glass folds form the sheltered base. Each bay
    // reflects a different plane, including from a pedestrian's eye level.
    const rows = detail ? 5 : 4;
    const fold = (p: Rim, v: number, extra = 0) =>
      atRim(p, -2.1 + (arch(p) + 2.1) * v, recess(p, v) + extra);
    for (let j = 0; j < rows; j++) {
      const l = j / rows,
        h = (j + 1) / rows;
      const peak = fold(
        curvedRim(wing, (i + 0.5) / segments),
        (l + h) / 2,
        0.34,
      );
      const al = fold(a, l),
        ah = fold(a, h),
        bl = fold(b, l),
        bh = fold(b, h);
      skin.triangle(al, ah, peak, 0x587079);
      skin.triangle(ah, bh, peak, 0x839292);
      skin.triangle(bh, bl, peak, 0x52656e);
      skin.triangle(bl, al, peak, 0x3c515b);
    }
  }
  const atArch = (dy: number, outset: number) =>
    rim.map((p) => atRim(p, arch(p) + dy, outset));
  skin.strip(atArch(-0.35, -0.4), atArch(0.22, 0.04), paleMetal);
  skin.strip(atArch(0.22, 0.04), atArch(0.38, -0.42), white);

  // Paired GFRC patterns alternate phase above the 14th level. Their broad
  // crests and narrow waists change the thickness and rise of each course.
  for (let floor = 1; floor <= 54; floor++) {
    const y = 1.4 + floor * 3.12;
    const phase = floor >= 14 && floor % 2 ? Math.PI : 0;
    const rows: Point[][] = [[], [], []];
    const flush = () => {
      if (rows[0].length >= 2) {
        skin.strip(rows[0], rows[1], pearl);
        skin.strip(rows[1], rows[2], white);
      }
      for (const row of rows) row.length = 0;
    };
    const sample = (p: Rim) => {
      const wave = Math.sin(p.u * Math.PI * 2.5 + phase);
      const half = 0.76 + 0.53 * wave,
        level = y + 0.58 * wave;
      rows[0].push(atRim(p, level - half, -0.46));
      rows[1].push(atRim(p, level + 0.12 * half, 0.08 + 0.43 * (half / 1.29)));
      rows[2].push(atRim(p, level + half, -0.46));
    };
    // Interpolate where a horizontal course reaches the sloping cut. This
    // keeps the silver arch edge continuous from the sidewalk to the apex.
    for (let i = 0; i < segments; i++) {
      const a = rim[i],
        b = rim[i + 1],
        da = y - arch(a),
        db = y - arch(b);
      if (da >= 0 && !rows[0].length) sample(a);
      if (da >= 0 !== db >= 0) {
        sample(curvedRim(wing, (i + da / (da - db)) / segments));
        if (da >= 0) flush();
      }
      if (db >= 0) sample(b);
    }
    flush();
  }

  return rim.map((p) => atRim(p, roofDeck, -0.42));
}

// Revery's roof plan shows four circular terraces. Two diagonally opposite
// ones carry a taller roof ring, with open bays around a recessed penthouse.
function makeCrown(skin: Skin, wing: (typeof wings)[number], detail: boolean) {
  const steps = detail ? 23 : 16,
    radius = 8.29;
  const [cx, cz] = wing.center,
    top = wing.crown;
  const rim = Array.from({ length: steps + 1 }, (_, i) => {
    const u = i / steps,
      angle = 2 * Math.PI * u,
      nx = Math.cos(angle),
      nz = Math.sin(angle);
    return { x: cx + radius * nx, z: cz + radius * nz, nx, nz, u };
  });
  const row = (y: number, out: number) => rim.map((p) => atRim(p, y, out));
  const high = top > 177,
    galleryFloor = high ? roofDeck + 2.8 : roofDeck;
  if (high) {
    skin.strip(
      row(roofDeck, -0.48),
      row(galleryFloor - 0.34, -0.48),
      windows[3],
    );
    skin.strip(row(galleryFloor - 0.34, -0.48), row(galleryFloor, 0.08), white);
  }
  for (let i = 0; i < steps; i++) {
    const a = rim[i],
      b = rim[i + 1],
      edge = [a, b];
    // The inner dark volume can be seen through the open perimeter bays.
    const open = a.nx * cx + a.nz * cz > 5;
    const face = open ? -2.4 : -0.38;
    skin.strip(
      edge.map((p) => atRim(p, galleryFloor, face)),
      edge.map((p) => atRim(p, top - 0.65, face)),
      windows[i % windows.length],
    );
    if (open || detail) {
      const upright = {
        ...a,
        x: a.x + (b.x - a.x) * 0.095,
        z: a.z + (b.z - a.z) * 0.095,
      };
      skin.strip(
        [a, upright].map((p) => atRim(p, galleryFloor, -0.24)),
        [a, upright].map((p) => atRim(p, top - 0.65, -0.24)),
        paleMetal,
      );
    }
  }
  skin.strip(row(top - 0.68, -2.42), row(top - 0.66, 0.04), pearl);
  skin.strip(row(top - 0.66, 0.04), row(top, -0.36), white);
  for (let i = 0; i < steps; i++)
    skin.triangle(
      atRim(rim[i + 1], top, -0.36),
      atRim(rim[i], top, -0.36),
      [cx, top, cz],
      0xc1c3be,
    );
}

function makeGallery(
  skin: Skin,
  builder: CivicMeshBuilder,
  start: XZ,
  end: XZ,
  detail: boolean,
  nelson: boolean,
) {
  const dx = end[0] - start[0],
    dz = end[1] - start[1],
    length = Math.hypot(dx, dz);
  const nx = dz / length,
    nz = -dx / length;
  // The balcony lips bow into the notch, in front of a still deeper backing.
  const steps = detail ? 3 : 2;
  const rim: Rim[] = Array.from({ length: steps + 1 }, (_, i) => {
    const u = i / steps,
      set = -1.28 * Math.sin(Math.PI * u);
    return {
      x: start[0] + u * dx + set * nx,
      z: start[1] + u * dz + set * nz,
      nx,
      nz,
      u,
    };
  });

  const row = (y: number, out: number) => rim.map((p) => atRim(p, y, out));
  skin.strip(
    row(-2.1, -2.6),
    rim.map((p) => atRim(p, roofDeck - 0.42, -2.6)),
    0x455459,
  );
  for (const p of [rim[0], rim[steps]]) {
    const first = p.u === 0 ? 0 : -2.6,
      second = p.u === 0 ? -2.6 : 0;
    skin.strip(
      [atRim(p, -2.1, first), atRim(p, -2.1, second)],
      [atRim(p, roofDeck, first), atRim(p, roofDeck, second)],
      pearl,
    );
  }
  for (let floor = 1; floor <= 54; floor++) {
    const y = 1.4 + floor * 3.12;
    skin.strip(row(y - 0.24, -2.62), row(y - 0.2, 0.02), pearl);
    skin.strip(row(y - 0.2, 0.02), row(y + 0.24, 0.02), white);
    skin.strip(row(y + 0.24, 0.02), row(y + 0.25, -2.62), 0xb8b6ac);
    if (detail && floor % 3 === 0) {
      const p = atRim(rim[nelson ? 1 : steps - 1], y, -0.95);
      builder.add(
        new THREE.CylinderGeometry(0.32, 0.23, 0.46, 4, 1, true),
        0xc5c5ba,
        p[0],
        y + 0.46,
        p[2],
      );
      builder.add(
        new THREE.OctahedronGeometry(0.51, 0).scale(0.75, 1.25, 0.68),
        0x778161,
        p[0],
        y + 1.18,
        p[2],
      );
    }
  }
  const roof = rim.map((p) => atRim(p, roofDeck, 0));
  skin.strip(
    rim.map((p) => atRim(p, roofDeck - 0.42, 0)),
    roof,
    pearl,
  );
  // Framed double doors and transom recessed under the Nelson Street breezeway.
  if (nelson) {
    const p = atRim(
        {
          x: (start[0] + end[0]) / 2 - 1.28 * nx,
          z: (start[1] + end[1]) / 2 - 1.28 * nz,
          nx,
          nz,
          u: 0.5,
        },
        0,
        -2.39,
      ),
      yaw = -Math.atan2(dz, dx);
    builder.box(3.35, 3.64, 0.15, 0x9b9f98, p[0], 1.77, p[2], yaw);
    for (const t of [-0.78, 0.78]) {
      const x = p[0] + (dx * t) / length,
        z = p[2] + (dz * t) / length;
      builder.box(
        1.46,
        2.64,
        0.12,
        0x48626a,
        x + 0.14 * nx,
        1.36,
        z + 0.14 * nz,
        yaw,
      );
      if (detail) {
        const side = t > 0 ? -0.55 : 0.55;
        builder.box(
          0.055,
          0.68,
          0.08,
          0xd3cdc0,
          x + 0.22 * nx + (side * dx) / length,
          1.24,
          z + 0.22 * nz + (side * dz) / length,
          yaw,
        );
      }
    }
    builder.box(
      3.07,
      0.61,
      0.12,
      0x6e8287,
      p[0] + 0.14 * nx,
      3.09,
      p[2] + 0.14 * nz,
      yaw,
    );
  }
  return roof;
}

/** Revery's four-lobed, 57-storey residential tower; the historic church occupies its own survey records. */
export function createButterfly(detail: boolean): THREE.Group {
  const builder = new CivicMeshBuilder(),
    skin = new Skin();
  const roof: Point[] = [];
  const segments = detail ? 12 : 9;
  for (const [i, wing] of wings.entries()) {
    const arc = makeWing(skin, wing, segments, detail);
    roof.push(...arc.slice(0, -1));
    makeCrown(skin, wing, detail);
    if (i === 0 || i === 2) {
      const gallery = makeGallery(
        skin,
        builder,
        wing.end,
        wings[i + 1].start,
        detail,
        i === 2,
      );
      roof.push(...gallery.slice(0, -1));
    }
  }
  const outline = roof.map((p) => new THREE.Vector2(p[0], p[2]));
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(outline, []))
    skin.triangle(roof[c], roof[b], roof[a], 0xaaaead);
  skin.finish(builder);
  return builder.finish('The Butterfly');
}
