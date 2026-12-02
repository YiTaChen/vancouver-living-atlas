import * as THREE from 'three';
import { libraryConcourseY } from '../library-concourse';
import {
  libraryFloorY,
  LIBRARY_FIXTURES,
  LIBRARY_LEVEL_NAMES,
  LIBRARY_LEVELS,
} from './library-interior-layout';

type Sign = {
  title: string;
  detail: string;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  yaw: number;
  light?: boolean;
  diagram?: number;
};

function sign(
  title: string,
  detail: string,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  yaw = 0,
  light = false,
): Sign {
  return { title, detail, x, y, z, width, height, yaw, light };
}

const exterior: Sign[] = [];
for (const [x, z, side, street] of [
  [-33.6, 18.15, -1, 'Robson Street'],
  [35, 19.1, 1, 'West Georgia Street'],
] as const) {
  const y = libraryConcourseY(x, z) + 4.08;
  exterior.push(
    sign(
      'Vancouver Public Library',
      side < 0 ? 'Main entrance ahead on left' : 'Main entrance ahead on right',
      x + side * 2.12,
      y - 0.18,
      z,
      6.8,
      0.92,
      (side * Math.PI) / 2,
    ),
  );
  exterior.push(
    sign(
      street,
      'Exit to plaza and street',
      x - side * 0.36,
      y,
      z,
      6.8,
      0.92,
      (-side * Math.PI) / 2,
    ),
  );
}
exterior.push(
  sign(
    'Vancouver Public Library',
    'Central Library  ·  Main entrance',
    0,
    libraryFloorY(2) + 3.76,
    11.72,
    6.7,
    0.95,
  ),
);
exterior.push(
  sign(
    'Exit to promenade',
    '← West Georgia Street     Robson Street →',
    0,
    libraryFloorY(2) + 3.76,
    10.9,
    6.7,
    0.95,
    Math.PI,
  ),
);

// The lower-level plan, local collections and room names follow VPL's public floor map.
// Text is original wayfinding for this walkable model, including return directions at both ends of the flights.
const departments: Record<number, [string, string]> = {
  1: ['Meeting rooms', 'Alice MacKay  ·  Alma VanDusen  ·  Peter Kaye'],
  2: ['Borrowing Services', 'Library cards  ·  Holds  ·  Self-checkout'],
  3: ['Inspiration Lab', 'Recording & digitization    ·    Public computers'],
  4: ['Business & Science', 'Law  ·  Health  ·  Engineering'],
  5: ['Quiet Floor', 'Arts  ·  Periodicals  ·  Newspaper reading'],
  6: ['Maps & Atlases', 'Music  ·  Genealogy  ·  History'],
  7: ['Special Collections', 'British Columbia history  ·  Microfilm'],
  8: [
    'Pat Graham Reading Room',
    'Montalbano Family Theatre  ·  Grand staircase',
  ],
  9: [
    'Phillips, Hager and North Garden',
    'Outdoor terrace  ·  Community spaces',
  ],
};
const levelSigns = new Map<number, Sign[]>();
for (const level of LIBRARY_LEVELS) {
  const y = libraryFloorY(level),
    id = level === 1 ? 'LL' : String(level);
  const label = LIBRARY_LEVEL_NAMES[level];
  const signs: Sign[] = [
    sign(
      id + '   ' + departments[level][0],
      departments[level][1],
      6.0,
      y + 1.6,
      2.19,
      3.9,
      0.9,
      0,
      true,
    ),
    sign(
      id + '   ' + departments[level][0],
      departments[level][1],
      6.0,
      y + 1.6,
      1.85,
      3.9,
      0.9,
      Math.PI,
      true,
    ),
    sign('Elevators   /   ' + id, label, 3.45, y + 2.95, -21.45, 6.4, 0.9),
  ];
  // The real directory is double-sided: department list on one side, a floor map on the other.
  signs[1].title = 'Floor map   /   ' + id;
  signs[1].detail = 'Stairs  ·  Elevators';
  signs[1].diagram = level;
  if (level === 9)
    signs.push(
      sign(
        'Level 9   /   Roof Garden',
        'Terrace doors  →',
        5.15,
        y + 2.35,
        -14.51,
        4.5,
        0.84,
      ),
    );
  if (level <= 8) {
    const upstairs =
      level === 8
        ? '↑ Grand staircase to garden'
        : level === 1
          ? '↑ Main library & street exit'
          : '↑ Escalator to level ' + (level + 1);
    signs.push(
      sign(
        upstairs,
        LIBRARY_LEVEL_NAMES[level + 1],
        level === 8 ? 5.5 : 0,
        level === 8 ? y + 2.35 : y + 3.12,
        level === 8 ? -2.65 : -3.48,
        4.5,
        0.84,
      ),
    );
  }
  if (level >= 2)
    signs.push(
      sign(
        '↓ ' + (level === 2 ? 'Lower level' : 'Level ' + (level - 1)),
        level === 3
          ? 'Main library & street exit'
          : LIBRARY_LEVEL_NAMES[level - 1],
        level === 9 ? 5.15 : 0,
        level === 9 ? y + 2.35 : y + 3.18,
        -14.79,
        4.5,
        0.84,
        Math.PI,
      ),
    );
  if (level === 1)
    signs.push(
      sign(
        'Children’s Library',
        'Renewal work  ·  Children’s collections on Level 2',
        -21,
        y + 2.35,
        6.63,
        7.4,
        0.94,
      ),
    );
  if (level === 2)
    signs.push(
      sign(
        'Fiction & Children’s',
        'Borrowing Services',
        -8.4,
        y + 2.22,
        3.94,
        5.4,
        0.72,
      ),
    );
  if (level === 7)
    signs.push(
      sign(
        'Staff access',
        'Special Collections  →',
        -9.52,
        y + 2.1,
        -5.5,
        4.2,
        0.78,
        Math.PI / 2,
      ),
    );
  if (level === 8)
    signs.push(
      sign(
        'Montalbano Family Theatre',
        'Screenings, talks and performances',
        21.5,
        y + 2.26,
        2.05,
        7.2,
        0.91,
      ),
    );
  if (level === 9)
    for (const x of [-9, 9]) {
      signs.push(
        sign(
          'Roof Garden  ↑',
          'Phillips, Hager and North Garden',
          x,
          y + 2.88,
          -1.82,
          3.95,
          0.76,
          Math.PI,
        ),
      );
      signs.push(
        sign(
          'Grand staircase  ↑',
          'Community rooms  ·  Return to Level 8',
          x,
          y + 2.88,
          -1.58,
          3.95,
          0.76,
        ),
      );
    }
  levelSigns.set(level, signs);
}

export function createLibrarySigns() {
  if (typeof document === 'undefined') return () => null;
  const all = [...exterior, ...Array.from(levelSigns.values()).flat()];
  const tileWidth = 384,
    tileHeight = 72,
    cols = 4,
    rows = Math.ceil(all.length / cols);
  const canvas = document.createElement('canvas');
  canvas.width = cols * tileWidth;
  canvas.height = rows * tileHeight;
  const g = canvas.getContext('2d');
  if (!g) return () => null;
  const atlas = new Map<Sign, number>();
  for (let i = 0; i < all.length; i++) {
    const s = all[i],
      x = (i % cols) * tileWidth,
      y = Math.floor(i / cols) * tileHeight;
    atlas.set(s, i);
    g.fillStyle = s.light ? '#efece2' : '#203c40';
    g.fillRect(x, y, tileWidth, tileHeight);
    g.fillStyle = s.light ? '#963d38' : '#b3c791';
    g.fillRect(x, y, 7, tileHeight);
    g.fillStyle = s.light ? '#23393a' : '#faf7eb';
    g.textBaseline = 'middle';
    g.font = '600 31px Arial, sans-serif';
    g.fillText(s.title, x + 14, y + 24, tileWidth - (s.diagram ? 150 : 24));
    g.font = '18px Arial, sans-serif';
    g.fillStyle = s.light ? '#423d37' : '#dce5d4';
    g.fillText(s.detail, x + 15, y + 54, tileWidth - (s.diagram ? 150 : 25));
    if (s.diagram) {
      const px = x + 260,
        pz = y + 6,
        scale = 1.76;
      g.fillStyle = '#e0ddce';
      g.fillRect(px, pz, 60 * scale, 34.2 * scale);
      g.strokeStyle = '#78837c';
      g.lineWidth = 1.2;
      g.strokeRect(px, pz, 60 * scale, 34.2 * scale);
      for (const f of LIBRARY_FIXTURES[s.diagram]) {
        g.fillStyle = f.kind === 'lift' ? '#4c8090' : '#92998a';
        g.fillRect(
          px + (f.x - f.width / 2 + 28) * scale,
          pz + (f.z - f.depth / 2 + 23) * scale,
          Math.max(1.5, f.width * scale),
          Math.max(1.5, f.depth * scale),
        );
      }
      g.fillStyle = '#597d85';
      g.fillRect(px + 25 * scale, pz + 9 * scale, 6 * scale, 11 * scale);
      g.fillStyle = '#b65041';
      g.beginPath();
      g.arc(px + 34 * scale, pz + 25.02 * scale, 3.0, 0, Math.PI * 2);
      g.fill();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  return (level: number | null): THREE.Mesh | null => {
    const group = level === null ? exterior : levelSigns.get(level);
    if (!group?.length) return null;
    const positions: number[] = [],
      uv: number[] = [],
      indices: number[] = [];
    for (const s of group) {
      const i = atlas.get(s)!,
        sx = (i % cols) * tileWidth,
        sy = Math.floor(i / cols) * tileHeight;
      const xAxis = Math.cos(s.yaw),
        zAxis = -Math.sin(s.yaw);
      const n = positions.length / 3;
      for (const [horizontal, vertical] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        positions.push(
          s.x + (horizontal * s.width * xAxis) / 2,
          s.y + (vertical * s.height) / 2,
          s.z + (horizontal * s.width * zAxis) / 2,
        );
        uv.push(
          (sx + (horizontal < 0 ? 1 : tileWidth - 1)) / canvas.width,
          1 - (sy + (vertical < 0 ? tileHeight - 1 : 1)) / canvas.height,
        );
      }
      indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(positions, 3),
    );
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(indices);
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData.cameraCollision = false;
    mesh.name =
      level === null
        ? 'Library entrances and street exits'
        : 'Library floor directory ' + level;
    return mesh;
  };
}
