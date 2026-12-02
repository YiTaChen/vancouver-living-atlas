import { LibraryMesh } from './library-interior-mesh';
import type { LibraryFixture } from './library-interior-layout';

const oak = 0xc79869,
  edge = 0xd9b484,
  darkOak = 0x836047,
  metal = 0x737d7d,
  fabric = 0x6b7772;
const spines = [
  0xb66c53, 0x69747b, 0xc2ac83, 0x617a79, 0x805b64, 0xe5d6b2, 0x879070,
  0x49606c, 0xaf865e,
];

function chair(
  m: LibraryMesh,
  x: number,
  y: number,
  z: number,
  facing: number,
  tone: number,
) {
  m.box(x, y + 0.45, z, 0.55, 0.13, 0.56, tone);
  m.box(x, y + 0.76, z + facing * 0.24, 0.55, 0.51, 0.085, tone);
  for (const dx of [-0.2, 0.2])
    m.box(x + dx, y + 0.21, z, 0.055, 0.42, 0.44, metal);
}

function workstation(
  m: LibraryMesh,
  x: number,
  y: number,
  z: number,
  width: number,
  microfilm = false,
) {
  if (microfilm) {
    m.box(x, y + 0.25, z, 0.83, 0.5, 0.51, 0x676b67);
    m.box(x, y + 0.59, z - 0.02, 0.9, 0.31, 0.52, 0x565c59);
    m.box(x, y + 0.58, z + 0.251, 0.69, 0.21, 0.028, 0xc9cfa8);
    for (const dx of [-0.23, 0.23])
      m.cylinder(x + dx, y + 0.06, z + 0.36, 0.1, 0.06, 0xaca99c, 10);
  } else {
    m.box(x, y + 0.04, z, 0.44, 0.08, 0.31, 0x4d5154);
    m.box(x, y + 0.18, z, 0.1, 0.28, 0.08, metal);
    m.box(x, y + 0.41, z, width, 0.46, 0.062, 0x3c4547);
    m.box(x, y + 0.41, z + 0.034, width - 0.06, 0.39, 0.012, 0x779498);
    m.box(x, y + 0.04, z + 0.33, 0.48, 0.05, 0.19, 0x51595a);
  }
}

function table(m: LibraryMesh, f: LibraryFixture, y: number) {
  const { x, z, width: w, depth: d, kind } = f;
  const seats = Math.max(1, Math.floor((w - 0.45) / 1.9));
  m.box(
    x,
    y + 0.75,
    z,
    w - 0.18,
    0.12,
    d * 0.58,
    kind === 'microfilm' ? 0xaaa99b : oak,
  );
  for (const dx of [-w * 0.36, w * 0.36]) {
    m.box(x + dx, y + 0.35, z, 0.14, 0.7, d * 0.43, metal);
    m.box(x + dx, y + 0.055, z, 0.68, 0.11, d * 0.46, metal);
  }
  for (let i = 0; i < seats; i++) {
    const X = x + ((i - (seats - 1) / 2) * (w - 0.6)) / seats;
    chair(m, X, y, z + d * 0.4, 1, kind === 'meeting' ? 0x72888b : fabric);
    if (kind !== 'microfilm') chair(m, X, y, z - d * 0.4, -1, fabric);
    if (kind === 'computers' || kind === 'microfilm')
      workstation(m, X, y + 0.81, z - 0.1, 0.8, kind === 'microfilm');
    else {
      m.box(X + 0.3, y + 0.825, z, 0.37, 0.045, 0.28, 0x8b7460);
      if (i % 2 === 0 && kind === 'reading') {
        m.box(X - 0.3, y + 0.98, z, 0.035, 0.32, 0.035, 0x666c65);
        m.box(X - 0.3, y + 1.14, z, 0.39, 0.095, 0.13, 0xcec7af);
      }
    }
  }
}

function bookshelf(
  m: LibraryMesh,
  f: LibraryFixture,
  y: number,
  level: number,
) {
  const { x, z, width: w, depth: d } = f;
  const longZ = d > w,
    span = (longZ ? d : w) - 0.12,
    across = longZ ? w : d;
  const low = f.kind === 'low-shelves',
    rows = low ? 3 : 5,
    h = low ? 1.12 : 1.78;
  function board(
    t: number,
    a: number,
    height: number,
    length: number,
    thick: number,
    high: number,
    c: number,
  ) {
    m.box(
      x + (longZ ? a : t),
      y + height,
      z + (longZ ? t : a),
      longZ ? thick : length,
      high,
      longZ ? length : thick,
      c,
    );
  }
  board(0, 0, h / 2, span, 0.09, h, darkOak);
  for (const e of [-1, 1]) {
    board(e * span * 0.5, 0, h / 2, 0.09, across, h, oak);
    board(
      e * (span * 0.5 + 0.05),
      0,
      h - 0.27,
      0.014,
      across * 0.68,
      0.1,
      0xe4d9bd,
    );
  }
  for (let j = 0; j <= rows; j++)
    board(
      0,
      0,
      0.085 + (j * (h - 0.13)) / rows,
      span,
      across,
      0.065,
      j === rows ? oak : edge,
    );
  // Small runs sit at slightly different depths. Each face carries many individual 2–5.5 cm
  // jackets; their irregular height, labels and gaps do not require a box or a draw per book.
  const segments = Math.ceil(span / 1.1),
    usable = span - 0.16,
    segment = usable / segments;
  const shelfSeed = Math.abs(Math.round(x * 137 + z * 193 + level * 491));
  for (let j = 0; j < rows; j++)
    for (const side of [-1, 1]) {
      const seed = shelfSeed + 47 * j + side * 19;
      for (let k = 0; k < segments; k++) {
        const alongStart = -usable / 2 + k * segment,
          alongEnd = alongStart + segment;
        const acrossFace =
          side * (across * 0.42 - ((seed + 17 * k) % 7) * 0.006);
        const point = (along: number): [number, number] => [
          x + (longZ ? acrossFace : along),
          z + (longZ ? along : acrossFace),
        ];
        const reverse = longZ === (side === 1);
        const a = point(reverse ? alongEnd : alongStart),
          b = point(reverse ? alongStart : alongEnd);
        const phase =
          ((seed * 73) % 997) / 997 + ((reverse ? -k : k) * segment) / 5.12;
        m.bookFront(
          a,
          b,
          y + 0.122 + (j * (h - 0.13)) / rows,
          (h - 0.13) / rows - 0.036,
          phase,
          Math.abs(seed + Math.floor(k / 3) * 3) % 8,
        );
      }
    }
}

function periodicals(m: LibraryMesh, f: LibraryFixture, y: number) {
  const longZ = f.depth > f.width,
    span = longZ ? f.depth : f.width;
  m.box(f.x, y + 0.64, f.z, f.width, 1.28, f.depth, 0xaa8968);
  for (const sign of [-1, 1])
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < Math.floor(span / 0.56); i++) {
        const offset = -span / 2 + 0.35 + i * 0.56;
        const x = f.x + (longZ ? sign * (f.width / 2 + 0.014) : offset);
        const z = f.z + (longZ ? offset : sign * (f.depth / 2 + 0.014));
        m.box(
          x,
          y + 0.25 + j * 0.4,
          z,
          longZ ? 0.018 : 0.39,
          0.29,
          longZ ? 0.39 : 0.018,
          spines[(i + j * 3) % spines.length],
        );
      }
}

function sofa(m: LibraryMesh, f: LibraryFixture, y: number) {
  const { x, z, width: w, depth: d } = f;
  m.box(x, y + 0.23, z, w - 0.22, 0.33, d - 0.15, darkOak);
  for (let i = 0; i < 3; i++)
    m.box(
      x + (i - 1) * w * 0.29,
      y + 0.47,
      z + 0.06,
      w * 0.275,
      0.24,
      d * 0.7,
      0x9b8c6e,
    );
  m.box(x, y + 0.72, z - d * 0.33, w - 0.15, 0.68, 0.22, 0x7f806f);
  for (const sign of [-1, 1])
    m.box(x + sign * (w * 0.5 - 0.1), y + 0.52, z, 0.2, 0.56, d, oak);
}

function serviceDesk(m: LibraryMesh, f: LibraryFixture, y: number) {
  const { x, z, width: w, depth: d } = f;
  m.box(x, y + 0.52, z, w - 0.12, 1.04, d - 0.1, oak);
  m.box(x, y + 1.04, z, w, 0.09, d, 0xc4c5b6);
  for (let a = -w * 0.5 + 0.18; a < w * 0.5 - 0.14; a += 0.28)
    m.box(x + a, y + 0.52, z + d * 0.5 - 0.035, 0.024, 0.9, 0.045, edge);
  const units = f.kind === 'self-check' ? 3 : 2;
  for (let i = 0; i < units; i++)
    workstation(
      m,
      x + (i - (units - 1) / 2) * (w / units),
      y + 1.1,
      z - 0.18,
      0.64,
    );
}

function display(m: LibraryMesh, f: LibraryFixture, y: number) {
  const { x, z, width: w, depth: d } = f;
  m.box(x, y + 0.39, z, w - 0.18, 0.78, d - 0.08, darkOak);
  m.box(x, y + 0.86, z, w, 0.2, d, 0x9faeaa);
  for (const side of [-1, 1])
    m.box(x + side * (w / 2 - 0.035), y + 1.11, z, 0.065, 0.47, d, metal);
  m.box(x, y + 1.36, z, w, 0.055, d, 0xaab9b2);
  for (let i = 0; i < 5; i++)
    m.box(
      x + (i - 2) * w * 0.17,
      y + 0.98,
      z,
      w * 0.12,
      0.04,
      d * 0.7,
      spines[i + 1],
    );
}

function partition(
  m: LibraryMesh,
  f: LibraryFixture,
  y: number,
  level: number,
) {
  const { x, z, width: w, depth: d } = f;
  m.box(x, y + 2.28, z, w, 4.56, d, level === 8 ? 0xae8a68 : 0xbfb9a9);
  m.box(x, y + 0.11, z, w + 0.025, 0.22, d + 0.025, darkOak);
}

function archive(m: LibraryMesh, f: LibraryFixture, y: number) {
  m.box(f.x, y + 2.3, f.z, f.width, 4.6, f.depth, 0xc2bcaf);
  const edgeX = f.x + f.width / 2 + 0.016;
  m.box(edgeX, y + 1.08, -5.5, 0.05, 2.16, 1.8, 0x97775a);
  m.box(edgeX + 0.04, y + 1.51, -5.5, 0.03, 0.7, 1.22, 0x84948e);
  m.box(edgeX + 0.09, y + 1.04, -6.05, 0.12, 0.04, 0.23, metal);
}

function garden(m: LibraryMesh, f: LibraryFixture, y: number) {
  const { x, z, width: w, depth: d } = f;
  if (f.kind === 'garden-bench') {
    for (const dx of [-w * 0.33, w * 0.33])
      m.box(x + dx, y + 0.23, z, 0.14, 0.46, d * 0.78, metal);
    for (let i = 0; i < 5; i++)
      m.box(x, y + 0.48, z + (i - 2) * d * 0.16, w, 0.08, d * 0.135, oak);
    return;
  }
  m.box(x, y + 0.21, z, w, 0.42, d, 0x817d70);
  m.box(x, y + 0.43, z, w - 0.16, 0.1, d - 0.16, 0x657453);
  for (let i = 0; i < 9; i++) {
    const xp = x + (i - 4) * w * 0.098,
      zp = z + ((i % 3) - 1) * d * 0.22;
    m.cylinder(
      xp,
      y + 0.46,
      zp,
      0.6,
      0.45,
      i % 3 === 0 ? 0x899369 : 0x70855a,
      7,
      0.37,
    );
    if (i % 3 === 1) {
      m.cylinder(xp, y + 0.5, zp, 0.11, 1.28, 0x846951, 8, 0.085);
      m.cylinder(xp, y + 1.55, zp, 0.65, 0.88, 0x799455, 8, 0.9);
      m.cylinder(xp, y + 2.43, zp, 0.9, 0.8, 0x8a9a5a, 8, 0.28);
    } else if (i % 2)
      m.cylinder(xp + 0.15, y + 0.85, zp, 0.26, 0.22, 0xb1a4bd, 7, 0.16);
  }
}

export function addLibraryFixture(
  m: LibraryMesh,
  f: LibraryFixture,
  level: number,
  y: number,
) {
  const { x, z, width: w, depth: d } = f;
  switch (f.kind) {
    case 'shelves':
    case 'low-shelves':
      return bookshelf(m, f, y, level);
    case 'periodicals':
      return periodicals(m, f, y);
    case 'carrel':
      m.box(x, y + 0.77, z - 0.23, w, 0.095, 0.82, oak);
      for (const side of [-1, 1])
        m.box(
          x + side * (w / 2 - 0.05),
          y + 0.56,
          z - 0.23,
          0.075,
          1.12,
          0.84,
          0xac9172,
        );
      m.box(x, y + 0.97, z - 0.62, w, 0.29, 0.07, 0xc5ad8a);
      m.box(x - 0.28, y + 0.83, z - 0.18, 0.34, 0.045, 0.25, 0x7d8270);
      chair(m, x + 0.1, y, z + 0.44, 1, 0x6f7974);
      return;
    case 'reading':
    case 'computers':
    case 'microfilm':
    case 'meeting':
      return table(m, f, y);
    case 'self-check':
    case 'help':
      return serviceDesk(m, f, y);
    case 'display':
      return display(m, f, y);
    case 'sofa':
      return sofa(m, f, y);
    case 'patio':
      m.cylinder(x, y, z, 0.15, 0.71, metal, 8);
      m.cylinder(x, y + 0.71, z, 0.57, 0.075, 0xddb63b, 12);
      for (const side of [-1, 1]) {
        m.box(x + side * 0.97, y + 0.47, z, 0.46, 0.09, 0.48, 0xe0b62a);
        m.box(x + side * 1.17, y + 0.72, z, 0.075, 0.43, 0.48, 0xe0b62a);
        for (const dz of [-0.18, 0.18])
          m.box(x + side * 0.97, y + 0.24, z + dz, 0.41, 0.46, 0.045, metal);
      }
      return;
    case 'planter':
    case 'garden-bench':
      return garden(m, f, y);
    case 'partition':
      return partition(m, f, y, level);
    case 'archive':
      return archive(m, f, y);
    case 'column':
      m.cylinder(x, y, z, w * 0.5, 4.58, 0xb6b3a4, 12, w * 0.5, false);
      m.cylinder(x, y + 4.43, z, w * 0.64, 0.18, 0xc3beb0, 12, w * 0.64, false);
      return;
    case 'lift':
      m.box(x, y + 2.22, z, w, 4.44, d, level >= 8 ? 0xc48c44 : 0xb0aa9a);
      // Brushed metal call plate and two illuminated buttons between the door pairs.
      m.box(x, y + 1.21, z + d / 2 + 0.053, 0.27, 0.57, 0.085, 0x576365);
      for (const dy of [-0.105, 0.105]) {
        m.box(x, y + 1.21 + dy, z + d / 2 + 0.104, 0.13, 0.13, 0.025, 0xe8d9b0);
      }
      for (const dx of [-1.76, 1.76]) {
        m.box(x + dx, y + 1.16, z + d / 2 + 0.012, 1.66, 2.32, 0.046, 0x5c6563);
        for (const side of [-1, 1])
          m.box(
            x + dx + side * 0.37,
            y + 1.1,
            z + d / 2 + 0.046,
            0.71,
            2.17,
            0.06,
            0x9aa49d,
          );
      }
      return;
    case 'bridge-rail':
      m.box(x, y + 1, z, w, 0.09, d, railColour);
      m.box(x, y + 0.24, z, w, 0.05, d, metal);
      for (const s of [-0.46, 0, 0.46])
        m.box(
          x + (w > d ? w * s : 0),
          y + 0.5,
          z + (w > d ? 0 : d * s),
          0.07,
          1,
          0.07,
          metal,
        );
      return;
    case 'booth':
      m.box(x, y + 0.15, z, w, 0.3, d, darkOak);
      m.box(x, y + 1.4, z - d * 0.45, w, 2.75, 0.18, 0x647574);
      m.box(x, y + 2.68, z, w, 0.19, d, 0x9ea7a0);
      for (const s of [-0.47, 0, 0.47])
        m.box(x + w * s, y + 1.42, z, 0.16, 2.55, d, metal);
      for (const s of [-0.23, 0.23])
        workstation(m, x + w * s, y + 0.87, z - 0.3, 0.8);
      return;
    case 'map':
      m.box(x, y + 0.51, z, w, 1.02, d, 0x86928d);
      for (let j = 0; j < 6; j++) {
        m.box(
          x,
          y + 0.18 + j * 0.14,
          z + d * 0.51,
          w - 0.07,
          0.025,
          0.045,
          0x4f5a59,
        );
        for (const dx of [-w * 0.28, w * 0.28])
          m.box(
            x + dx,
            y + 0.21 + j * 0.14,
            z + d * 0.53,
            0.39,
            0.046,
            0.11,
            0xc3ba91,
          );
      }
      m.box(x, y + 1.05, z, w - 0.28, 0.06, d - 0.19, 0xd2c5a2);
      m.box(x + 0.47, y + 1.09, z, w * 0.47, 0.025, d * 0.73, 0xb8c3ad);
      return;
    case 'theatre':
      m.box(x, y + 0.18, z, w, 0.36, d, 0x53524e);
      for (let i = 0; i < 10; i++) {
        const xp = x + ((i - 4.5) * w) / 10;
        chair(m, xp, y + 0.3, z, 1, 0x68605a);
        m.box(xp - 0.32, y + 0.89, z, 0.12, 0.32, 0.47, oak);
      }
      return;
    case 'screen':
      m.box(x, y + 2.12, z, w, 3.55, d, 0x292e30);
      m.box(x, y + 2.15, z + d * 0.51, w - 0.55, 2.76, 0.04, 0xd8d8cc);
      return;
  }
}
const railColour = 0xacb6b4;
