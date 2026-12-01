import {
  FacadeSurface,
  finishFacade,
  type Point2,
  type Point3,
} from './facade-surface';

// Metres east/south of [-123.10345, 49.283405]. The three measured building
// sections come from osm-structure-23. The annex east of the party wall is a
// different four-storey building.
const upper: Point2[] = [
  [-21.028, 4.265],
  [-21.413, 3.45],
  [-21.413, 2.539],
  [-20.944, 1.77],
  [-20.178, 1.335],
  [20.999, -8.705],
  [20.294, 6.815],
  [-20.258, 4.71],
];
const shops: Point2[] = [
  [-23.999, 4.62],
  [-24.189, 2.45],
  [-20.178, 1.335],
  [20.999, -8.705],
  [20.294, 6.815],
  [-20.258, 4.71],
];
const roofHouse: Point2[] = [
  [6.701, -4.14],
  [11.887, -4.005],
  [11.887, 0.48],
  [6.701, 0.41],
];

const brick = 0xba9368,
  granite = 0xa8a39b,
  sill = 0xc1b8a6;
const iron = 0x414744,
  eaves = 0x545c57,
  shadow = 0x282d2b;
const shopGlass = 0x627472,
  transom = 0x939e90;
const panes = [0x849293, 0x68787b, 0x9c9d92, 0x748185, 0x8e9289];

function edge(a: Point2, b: Point2) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dx = (b[0] - a[0]) / length,
    dz = (b[1] - a[1]) / length;
  return {
    length,
    at: (u: number, y: number, d = 0): Point3 => [
      a[0] + dx * u + dz * d,
      y,
      a[1] + dz * u - dx * d,
    ],
    normal: [dz, 0, -dx] as Point3,
  };
}
type Edge = ReturnType<typeof edge>;

function edges(ring: Point2[]) {
  return ring.map((p, i) => edge(p, ring[(i + 1) % ring.length]));
}

function offset(ring: Point2[], distance: number): Point2[] {
  const sides = edges(ring);
  return ring.map(([x, z], i) => {
    const a = sides[(i + sides.length - 1) % sides.length].normal;
    const b = sides[i].normal;
    const k = distance / (1 + a[0] * b[0] + a[2] * b[2]);
    return [x + (a[0] + b[0]) * k, z + (a[2] + b[2]) * k];
  });
}

function panel(
  surface: FacadeSurface,
  side: Edge,
  left: number,
  right: number,
  bottom: number,
  top: number,
  colour: number,
  depth = 0,
) {
  surface.quad(
    side.at(left, bottom, depth),
    side.at(right, bottom, depth),
    side.at(right, top, depth),
    side.at(left, top, depth),
    colour,
    side.normal,
  );
}

// Closed convex profiles. Each pair of adjacent rings supplies the actual
// sloping soffit or moulding instead of a flat painted line along the wall.
function course(
  surface: FacadeSurface,
  ring: Point2[],
  profile: readonly (readonly [number, number, number])[],
) {
  const rings = profile.map(([, distance]) => offset(ring, distance));
  for (let j = 1; j < profile.length; j++) {
    const [y, distance, colour] = profile[j],
      [previousY, previousDistance] = profile[j - 1];
    for (let i = 0; i < ring.length; i++) {
      const k = (i + 1) % ring.length;
      const a = rings[j - 1][i],
        b = rings[j - 1][k],
        c = rings[j][k],
        d = rings[j][i];
      const outward = edge(a, b).normal;
      surface.quad(
        [a[0], previousY, a[1]],
        [b[0], previousY, b[1]],
        [c[0], y, c[1]],
        [d[0], y, d[1]],
        colour,
        [
          outward[0] * (y - previousY),
          previousDistance - distance,
          outward[2] * (y - previousY),
        ],
      );
    }
  }
}

function roof(
  surface: FacadeSurface,
  ring: Point2[],
  y: number,
  colour: number,
) {
  for (let i = 1; i + 1 < ring.length; i++) {
    const [a, b, c] = [ring[0], ring[i], ring[i + 1]];
    surface.triangle(
      [a[0], y, a[1]],
      [b[0], y, b[1]],
      [c[0], y, c[1]],
      colour,
      [0, 1, 0],
    );
  }
}

function upperWindow(
  surface: FacadeSurface,
  side: Edge,
  left: number,
  right: number,
  bottom: number,
  top: number,
  tone: number,
  detail: boolean,
) {
  const at = side.at,
    recess = detail ? -0.14 : 0,
    width = right - left;
  if (detail) {
    surface.quad(
      at(left, bottom),
      at(left, bottom, recess),
      at(left, top, recess),
      at(left, top),
      0x776b57,
      [-side.normal[2], 0, side.normal[0]],
    );
    surface.quad(
      at(right, bottom, recess),
      at(right, bottom),
      at(right, top),
      at(right, top, recess),
      0x776b57,
      [side.normal[2], 0, -side.normal[0]],
    );
    surface.quad(
      at(left, top),
      at(left, top, recess),
      at(right, top, recess),
      at(right, top),
      shadow,
      [0, -1, 0],
    );
    surface.quad(
      at(left, bottom, recess),
      at(left, bottom, 0.09),
      at(right, bottom, 0.09),
      at(right, bottom, recess),
      sill,
      [0, 1, 0],
    );
  }
  panel(surface, side, left, right, bottom, top, tone, recess);
  panel(surface, side, left, right, bottom - 0.07, bottom, sill, 0.09);
  const meetingRail = bottom + (top - bottom) * 0.51;
  panel(
    surface,
    side,
    left,
    right,
    meetingRail - 0.035,
    meetingRail + 0.035,
    0x4a4941,
    recess + 0.025,
  );
  if (detail && width > 0.6) {
    panel(
      surface,
      side,
      left,
      left + 0.048,
      bottom,
      top,
      0x514d43,
      recess + 0.03,
    );
    panel(
      surface,
      side,
      right - 0.048,
      right,
      bottom,
      top,
      0x514d43,
      recess + 0.03,
    );
    if (tone === panes[2] || tone === panes[4])
      panel(
        surface,
        side,
        left + 0.052,
        right - 0.052,
        top - 0.34,
        top - 0.05,
        0xbfb6a3,
        recess + 0.012,
      );
  }
}

function upperFloor(
  surface: FacadeSurface,
  side: Edge,
  level: number,
  bays: number,
  detail: boolean,
) {
  const start = 4.52 + level * 3.25,
    bottom = start + 0.42,
    head = start + 2.63;
  panel(surface, side, 0, side.length, start, bottom, brick);
  panel(surface, side, 0, side.length, head, start + 3.25, brick);
  const openings: [number, number][] = [];
  if (bays === 0) {
    // Windows wrap continuously around the rounded tip. Thin masonry posts
    // at the joints separate the curved lights.
    openings.push([0.052, side.length - 0.052]);
  } else {
    const spacing = side.length / bays;
    for (let i = 0; i < bays; i++) {
      for (const fraction of [0.285, 0.715]) {
        const mid = (i + fraction) * spacing;
        openings.push([mid - 0.67, mid + 0.67]);
      }
    }
  }
  let last = 0;
  for (const [i, [left, right]] of openings.entries()) {
    panel(surface, side, last, left, bottom, head, brick);
    upperWindow(
      surface,
      side,
      left,
      right,
      bottom,
      head,
      panes[(i * 3 + level * 7) % panes.length],
      detail,
    );
    last = right;
  }
  panel(surface, side, last, side.length, bottom, head, brick);
}

function pier(surface: FacadeSurface, x: number, z: number, detail: boolean) {
  const facets = detail ? 10 : 6;
  const ring: Point2[] = Array.from({ length: facets }, (_, i) => {
    const angle = (i * 2 * Math.PI) / facets;
    return [x + Math.cos(angle) * 0.28, z + Math.sin(angle) * 0.28];
  });
  if (!detail) {
    course(surface, ring, [
      [-0.75, 0.06, granite],
      [0.38, 0.06, granite],
      [0.48, 0, sill],
      [3.56, 0, granite],
      [3.91, 0.12, sill],
    ]);
    return;
  }
  course(surface, ring, [
    [-0.75, 0.1, granite],
    [0.28, 0.1, granite],
    [0.38, 0.025, sill],
    [0.5, 0.01, granite],
    [3.52, -0.01, granite],
    [3.61, 0.04, sill],
    [3.69, 0.04, granite],
    [3.83, 0.12, sill],
    [3.91, 0.12, granite],
  ]);
}

function door(
  surface: FacadeSurface,
  side: Edge,
  left: number,
  right: number,
  detail: boolean,
) {
  const centre = (left + right) / 2;
  const half = Math.min(1.15, (right - left) * 0.38);
  panel(surface, side, left, right, 0, 4.03, granite, 0.01);
  panel(surface, side, centre - half, centre + half, 0.07, 3.55, shadow, 0.026);
  for (const sign of [-1, 1]) {
    const mid = centre + sign * half * 0.5;
    panel(
      surface,
      side,
      mid - half * 0.43,
      mid + half * 0.43,
      0.24,
      2.78,
      0x654536,
      0.036,
    );
    panel(
      surface,
      side,
      mid - half * 0.31,
      mid + half * 0.31,
      0.73,
      2.5,
      0x687778,
      0.05,
    );
    if (detail)
      panel(
        surface,
        side,
        mid - sign * 0.22 - 0.024,
        mid - sign * 0.22 + 0.024,
        0.97,
        1.3,
        0xc0a66a,
        0.07,
      );
  }
  panel(
    surface,
    side,
    centre - half + 0.05,
    centre + half - 0.05,
    2.88,
    3.45,
    transom,
    0.041,
  );
  if (detail) {
    for (const x of [left + 0.34, right - 0.34]) {
      panel(surface, side, x - 0.18, x + 0.18, 0.26, 0.62, sill, 0.025);
      surface.quad(
        side.at(x, 0.29, 0.04),
        side.at(x + 0.12, 0.44, 0.04),
        side.at(x, 0.59, 0.04),
        side.at(x - 0.12, 0.44, 0.04),
        0x795647,
        side.normal,
      );
    }
  }
}

// Original small display prints behind the lower shop lights facing the square.
// The designs and palette are illustrative, with no reference photo on the mesh.
function displayPrint(
  surface: FacadeSurface,
  side: Edge,
  x: number,
  y: number,
  width: number,
  tone: number,
) {
  const height = width * 1.18;
  panel(surface, side, x, x + width, y, y + height, 0xc1b398, 0.036);
  panel(
    surface,
    side,
    x + 0.05,
    x + width - 0.05,
    y + 0.06,
    y + height - 0.06,
    tone,
    0.041,
  );
  surface.triangle(
    side.at(x + 0.07, y + 0.1, 0.045),
    side.at(x + width * 0.52, y + height * 0.72, 0.045),
    side.at(x + width - 0.08, y + 0.1, 0.045),
    0x5a6461,
    side.normal,
  );
}

function frontage(
  surface: FacadeSurface,
  side: Edge,
  bays: number,
  hasLobby: boolean,
  hasDisplays: boolean,
  detail: boolean,
) {
  const step = side.length / bays;
  panel(surface, side, 0, side.length, -1.0, 4.06, iron);
  for (let i = 0; i < bays; i++) {
    const left = i * step + 0.13,
      right = (i + 1) * step - 0.13;
    if (hasLobby && i === 1) {
      door(surface, side, left, right, detail);
    } else {
      panel(surface, side, left, right, -0.25, 0.63, granite, 0.016);
      panel(surface, side, left, right, 0.67, 3.15, shopGlass, 0.028);
      panel(surface, side, left, right, 3.24, 3.82, transom, 0.028);
      if (hasDisplays && i < 4) {
        const spacing = (right - left) / 4;
        for (const n of detail ? [0, 1, 2, 3] : [0, 2]) {
          const width = Math.min(0.65, spacing * 0.68);
          displayPrint(
            surface,
            side,
            left + spacing * (n + 0.5) - width / 2,
            0.88 + ((i + n) % 3) * 0.2,
            width,
            [0x9c755d, 0x8e9c97, 0xb5a06d][(i + n) % 3],
          );
        }
      }
      panel(
        surface,
        side,
        (left + right) / 2 - 0.055,
        (left + right) / 2 + 0.055,
        0.64,
        3.85,
        iron,
        0.052,
      );
      if (detail) {
        const lights = Math.max(2, Math.round((right - left) / 0.34));
        for (let n = 1; n < lights; n++) {
          const u = left + ((right - left) * n) / lights;
          panel(surface, side, u - 0.015, u + 0.015, 3.24, 3.82, iron, 0.046);
        }
      }
    }
    const p = side.at(i * step, 0, 0.13);
    pier(surface, p[0], p[2], detail);
  }
}

export function createHotelEurope(detail: boolean) {
  const skin = new FacadeSurface();
  const walls = edges(upper);
  for (const [i, side] of walls.entries()) {
    if (i === 5) {
      panel(skin, side, 0, side.length, 4.45, 21.07, 0xb09271);
      continue;
    }
    const long = i === 4 || i === 6;
    for (let level = 0; level < 5; level++)
      upperFloor(skin, side, level, long ? 8 : 0, detail);
    if (detail && long) {
      // Repeated dentils cast a visible shadow beneath the deep metal cornice.
      for (let u = 0.45; u < side.length - 0.3; u += 0.92) {
        const at = side.at,
          w = 0.13;
        skin.quad(
          at(u - w, 20.5, 0.2),
          at(u + w, 20.5, 0.2),
          at(u + w, 20.82, 0.6),
          at(u - w, 20.82, 0.6),
          eaves,
          [side.normal[0], -1, side.normal[2]],
        );
      }
    }
  }

  const shopSides = edges(shops);
  for (const [i, side] of shopSides.entries()) {
    if (i === 3) {
      panel(skin, side, 0, side.length, -1, 4.52, granite);
    } else {
      frontage(
        skin,
        side,
        i === 2 || i === 4 ? 7 : 1,
        i === 4,
        i === 2 || i === 1,
        detail,
      );
    }
  }
  course(skin, shops, [
    [3.88, 0.05, granite],
    [4.01, 0.29, shadow],
    [4.19, 0.25, iron],
    [4.35, 0.36, eaves],
    [4.53, 0.36, iron],
  ]);
  roof(skin, offset(shops, 0.36), 4.53, 0x787b71);

  // The storefront projects west past the rounded wall, creating the prow's
  // little balcony over Maple Tree Square. Keep the wrought-iron profiles thin.
  for (const i of [5, 0, 1]) {
    const side = shopSides[i];
    for (const height of [4.7, 5.4])
      panel(skin, side, 0, side.length, height, height + 0.052, iron);
    for (let u = 0.06; u < side.length; u += detail ? 0.24 : 0.49)
      panel(skin, side, u - 0.018, u + 0.018, 4.54, 5.45, iron);
  }

  course(skin, upper, [
    [20.7, 0, brick],
    [20.79, 0.19, shadow],
    [20.87, 0.68, shadow],
    [20.98, 0.76, eaves],
    [21.12, 1.17, shadow],
    [21.35, 1.17, iron],
    [21.46, 1.05, eaves],
    [21.58, 1.15, iron],
    [21.72, 1.15, eaves],
    [21.83, 0.9, eaves],
    [22, 0.84, iron],
  ]);
  roof(skin, offset(upper, 0.84), 22, 0x73776e);
  course(skin, roofHouse, [
    [22, 0, granite],
    [24.8, 0, 0xaaa292],
    [24.88, 0.1, shadow],
    [25, 0.1, eaves],
  ]);
  roof(skin, offset(roofHouse, 0.1), 25, 0x686c67);
  return finishFacade('Hotel Europe', detail, [
    {
      surface: skin,
      role: 'brick-sash-storefront-and-cornice',
      roughness: 0.8,
      metalness: 0.07,
    },
  ]);
}
