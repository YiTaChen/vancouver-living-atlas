import * as THREE from 'three';
import { hash, inPolygon, lines, project } from './geo';
import type { FeatureCollection } from './types';
import type { WaterSurface } from './water-world';

// The Ravine Trail junction is the open-water viewing pocket described in the
// Park Board's Beaver Lake Nature Walk. The shoreline is OSM 24705947. Plant
// beds depict the growing season and do not locate individual surveyed plants.
export const BEAVER_LAKE_ARRIVAL = [-123.1383249, 49.3051506] as const;
const arrival = project(BEAVER_LAKE_ARRIVAL);
const TAU = 2 * Math.PI;
// The Park Board trail guide places the lodge roughly 30 m off the arrival shore.
const lodgeCentre = [arrival[0] - 21, arrival[1] + 26];
export const BEAVER_LODGE_FOOTPRINT = [
  Array.from({ length: 11 }, (_, i) => {
    const angle = (i / 10) * TAU;
    return [
      lodgeCentre[0] + 2.35 * Math.cos(angle),
      lodgeCentre[1] + 1.8 * Math.sin(angle),
    ];
  }),
];

function lakeBounds(ring: number[][]) {
  const xs = ring.map(([x]) => x),
    zs = ring.map(([, z]) => z);
  return {
    x: Math.min(...xs),
    z: Math.min(...zs),
    width: Math.max(...xs) - Math.min(...xs),
    depth: Math.max(...zs) - Math.min(...zs),
  };
}

/** The broad lily beds and open channels remain legible from the city overview
 * at the cost of the existing water draw and one small mipmapped texture. */
export function wetlandMap(bounds: ReturnType<typeof lakeBounds>) {
  const size = 256;
  const bytes = new Uint8Array(size * size * 4);
  let seed = 24705947;
  const next = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  function noise(scale: number) {
    const stride = Math.ceil(size / scale) + 1;
    const values = Float32Array.from({ length: stride * stride }, next);
    return (x: number, z: number) => {
      const col = Math.floor(x / scale),
        row = Math.floor(z / scale);
      const u = x / scale - col,
        v = z / scale - row;
      const i = col + row * stride;
      return (
        (values[i] * (1 - u) + values[i + 1] * u) * (1 - v) +
        (values[i + stride] * (1 - u) + values[i + stride + 1] * u) * v
      );
    };
  }
  const broad = noise(36),
    small = noise(9);
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const x = bounds.x + (col / size) * bounds.width,
        z = bounds.z + (row / size) * bounds.depth;
      const pocket = Math.min(
        1,
        Math.hypot((x - arrival[0] + 5) / 46, (z - arrival[1] - 12) / 38),
      );
      const variation = small(col, row),
        shade = next();
      const density = (0.61 * broad(col, row) + 0.39 * variation) * pocket;
      const pad = density + (shade - 0.5) * 0.21 > 0.47;
      const i = (row * size + col) * 4;
      bytes[i] = pad ? 76 + shade * 39 + variation * 17 : 44 + variation * 9;
      bytes[i + 1] = pad
        ? 96 + shade * 37 + variation * 24
        : 75 + variation * 11;
      bytes[i + 2] = pad
        ? 51 + shade * 27 + variation * 10
        : 76 + variation * 14;
      bytes[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(bytes, size, size);
  texture.name = 'Beaver Lake open water and floating lily beds';
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function mapWetlandUV(
  geometry: THREE.BufferGeometry,
  bounds: ReturnType<typeof lakeBounds>,
  x = 0,
  z = 0,
) {
  const pos = geometry.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[2 * i] = (pos.getX(i) + x - bounds.x) / bounds.width;
    uv[2 * i + 1] = (pos.getZ(i) + z - bounds.z) / bounds.depth;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export function finishBeaverLakeSurface(
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>,
  surface: WaterSurface,
) {
  const bounds = lakeBounds(surface.polygon![0]);
  mesh.userData.wetlandBounds = bounds;
  mapWetlandUV(mesh.geometry, bounds);
  mesh.material.map = wetlandMap(bounds);
  mesh.material.color.setHex(0xffffff);
  mesh.material.metalness = 0.035;
  mesh.material.roughness = 0.62;
}

/** Static sedge tufts, notched floating leaves and occasional pale flowers
 * share one opaque near-field draw on the water side of the trail. */
export function createBeaverLakePlants(
  surface: WaterSurface,
  paths: FeatureCollection,
  elevation: (x: number, z: number) => number,
) {
  const polygon = surface.polygon!,
    ring = polygon[0];
  const bounds = lakeBounds(ring);
  const cx = bounds.x + bounds.width / 2,
    cz = bounds.z + bounds.depth / 2,
    level = surface.level;
  const vertices: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const color = new THREE.Color();
  function vertex(p: number[], tint: number) {
    color.setHex(tint);
    const index = vertices.length / 3;
    vertices.push(p[0] - cx, p[1] - level, p[2] - cz);
    colors.push(color.r, color.g, color.b);
    return index;
  }
  function triangle(a: number[], b: number[], c: number[], tint: number) {
    indices.push(vertex(a, tint), vertex(b, tint), vertex(c, tint));
  }
  const grasses = [0x747e42, 0x8b9250, 0x879151, 0xa59a54, 0x596e3e];
  const leaves = [0x738749, 0x82965a, 0x58764b, 0x84904a, 0x8d9b62];
  let seed = 0;
  const random = () => hash(++seed);
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1],
      b = ring[i];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.1) continue;
    // The narrow shoreline community is raised just enough to show its green
    // and russet profile from the trail. Ragged inner edges surround the
    // deeper channels and taper away from the clear opening along Ravine Trail.
    let lastBank: number | undefined, lastMat: number | undefined;
    const steps = Math.ceil(len / 3.6);
    for (let j = 0; j <= steps; j++) {
      const t = j / steps,
        x = a[0] + (b[0] - a[0]) * t,
        z = a[1] + (b[1] - a[1]) * t;
      const inward = Math.hypot(cx - x, cz - z);
      const towardX = (cx - x) / inward,
        towardZ = (cz - z) / inward;
      const open = Math.min(
        1,
        Math.max(0, (Math.hypot(x - arrival[0], z - arrival[1]) - 13) / 28),
      );
      const undulation = Math.sin(x * 0.067 + z * 0.049);
      const width = (4.4 + 3.2 * undulation + 4.7 * random()) * open;
      const bank = vertex(
        [x, level + 0.09 + open * (0.13 + 0.18 * random()), z],
        random() > 0.4 ? 0x809044 : 0x939453,
      );
      const mat = vertex(
        [x + towardX * width, level + 0.03 + 0.05 * open, z + towardZ * width],
        random() > 0.45 ? 0x647943 : 0x789154,
      );
      if (
        width > 0.3 &&
        lastBank !== undefined &&
        lastMat !== undefined &&
        inPolygon([x + towardX * width, z + towardZ * width], polygon)
      ) {
        indices.push(lastBank, bank, lastMat, bank, mat, lastMat);
      }
      lastBank = bank;
      lastMat = mat;
    }
    const dx = (b[0] - a[0]) / len,
      dz = (b[1] - a[1]) / len;
    for (let along = random() * 2; along < len; along += 2.6 + random() * 3.7) {
      const x = a[0] + along * dx,
        z = a[1] + along * dz;
      const direction = inPolygon([x - dz, z + dx], polygon) ? 1 : -1;
      const nx = -dz * direction,
        nz = dx * direction;
      const nearOutlet = Math.hypot(x - arrival[0], z - arrival[1]) < 11;
      if (!nearOutlet && random() > 0.2) {
        const offset = 0.9 + random() * 1.5;
        const baseX = x + nx * offset,
          baseZ = z + nz * offset;
        if (inPolygon([baseX, baseZ], polygon)) {
          for (let k = 0; k < 11; k++) {
            const angle = random() * TAU,
              sin = Math.sin(angle),
              cos = Math.cos(angle);
            const spread = random() * 1.22,
              bx = baseX + cos * spread,
              bz = baseZ + sin * spread;
            const h = 0.52 + random() * 0.83,
              width = 0.08 + random() * 0.11;
            triangle(
              [bx - sin * width, level - 0.1, bz + cos * width],
              [bx + sin * width, level - 0.1, bz - cos * width],
              [bx + 0.32 * cos, level + h, bz + 0.32 * sin],
              grasses[Math.floor(random() * grasses.length)],
            );
          }
        }
      }
      const band = nearOutlet ? 4 : 2.1 + random() * 7;
      for (let k = 0; k < 4; k++) {
        const depth = band + random() * 3,
          slip = (random() - 0.5) * 4.2;
        const lx = x + nx * depth + dx * slip,
          lz = z + nz * depth + dz * slip;
        if (!inPolygon([lx, lz], polygon)) continue;
        const radius = 0.13 + random() * 0.15,
          yaw = random() * TAU;
        const tint = leaves[Math.floor(random() * leaves.length)];
        const y = level + 0.024 + random() * 0.016;
        const rim = (j: number) => {
          const angle = yaw + (j * (TAU - 0.64)) / 6;
          return [
            lx + radius * Math.cos(angle),
            y + 0.008,
            lz + 0.88 * radius * Math.sin(angle),
          ];
        };
        const centre = vertex([lx, y, lz], tint);
        let edge = vertex(rim(0), tint);
        for (let j = 1; j <= 6; j++) {
          const next = vertex(rim(j), tint);
          indices.push(centre, next, edge);
          edge = next;
        }
        if (random() < 0.09) {
          for (let j = 0; j < 4; j++) {
            const angle = yaw + (j * Math.PI) / 2;
            triangle(
              [lx, y + 0.025, lz],
              [
                lx + 0.075 * Math.cos(angle - 0.55),
                y + 0.1,
                lz + 0.075 * Math.sin(angle - 0.55),
              ],
              [
                lx + 0.09 * Math.cos(angle + 0.55),
                y + 0.095,
                lz + 0.09 * Math.sin(angle + 0.55),
              ],
              0xe4d9bb,
            );
          }
        }
      }
    }
  }
  // Break up the otherwise bare ground seen from the two approaches. Keep all
  // roots outside the actual gravel trail width, including the Ravine junction.
  const nearbyTrails = paths.features
    .filter((f) =>
      /^(Beaver Lake Trail|Ravine Trail)$/.test(String(f.properties.name)),
    )
    .flatMap((f) =>
      lines(f)
        .flatMap((line) =>
          line
            .slice(1)
            .map((p, i) => ({
              a: project(line[i]),
              b: project(p),
              margin: Number(f.properties.width || 3) * 0.5 + 1.1,
            })),
        )
        .filter(
          (s) =>
            Math.hypot(s.a[0] - arrival[0], s.a[1] - arrival[1]) < 85 ||
            Math.hypot(s.b[0] - arrival[0], s.b[1] - arrival[1]) < 85,
        ),
    );
  const onTrail = (x: number, z: number) =>
    nearbyTrails.some(({ a, b, margin }) => {
      const dx = b[0] - a[0],
        dz = b[1] - a[1];
      const t = Math.max(
        0,
        Math.min(
          1,
          ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1),
        ),
      );
      return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz) < margin;
    });
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1],
      b = ring[i],
      len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let along = 0.6; along < len; along += 1.45) {
      const t = along / len,
        x = a[0] + t * (b[0] - a[0]),
        z = a[1] + t * (b[1] - a[1]);
      if (Math.hypot(x - arrival[0], z - arrival[1]) > 59) continue;
      const inland = Math.hypot(x - cx, z - cz),
        off = 0.5 + random() * 4.8;
      const bx = x + ((x - cx) * off) / inland,
        bz = z + ((z - cz) * off) / inland;
      if (onTrail(bx, bz) || inPolygon([bx, bz], polygon)) continue;
      const by = elevation(bx, bz) + 0.09;
      const h = 0.36 + random() * 0.56;
      for (let n = 0; n < 8; n++) {
        const angle = random() * TAU,
          ux = Math.cos(angle),
          uz = Math.sin(angle);
        const d = random() * 0.56,
          stemX = bx + d * ux,
          stemZ = bz + d * uz;
        const width = 0.09 + random() * 0.08;
        triangle(
          [stemX + width * uz, by, stemZ - width * ux],
          [stemX - width * uz, by, stemZ + width * ux],
          [stemX + 0.38 * ux, by + h + 0.29, stemZ + 0.38 * uz],
          grasses[Math.floor(random() * grasses.length)],
        );
      }
    }
  }
  // A bleached trunk, like the snag visible from the city's lakeshore photo,
  // lies partly in the water. Its small side branches reach above the pads.
  const logRoot = project([-123.138335, 49.305078]),
    logTip = project([-123.138431, 49.305033]);
  function wood(a: number[], b: number[], r1: number, r2: number) {
    const dir = new THREE.Vector3(
      b[0] - a[0],
      b[1] - a[1],
      b[2] - a[2],
    ).normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize(),
      up = dir.clone().cross(side);
    const rim = (p: number[], r: number, j: number) => {
      const cs = r * Math.cos((TAU * j) / 5),
        sn = r * Math.sin((TAU * j) / 5);
      return [
        p[0] + side.x * cs + up.x * sn,
        p[1] + up.y * sn,
        p[2] + side.z * cs + up.z * sn,
      ];
    };
    for (let j = 0; j < 5; j++) {
      const tint = [0x988467, 0xc0ad8d, 0xb8a588, 0x786c55, 0x88775e][j];
      triangle(rim(a, r1, j), rim(b, r2, j), rim(a, r1, j + 1), tint);
      triangle(rim(a, r1, j + 1), rim(b, r2, j), rim(b, r2, j + 1), tint);
    }
  }
  const start = [logRoot[0], level + 0.33, logRoot[1]],
    end = [logTip[0], level - 0.09, logTip[1]];
  wood(start, end, 0.26, 0.11);
  for (let j = 0; j < 5; j++) {
    const t = 0.17 + j * 0.14,
      p = start.map((v, i) => v + (end[i] - v) * t);
    wood(
      p,
      [p[0] - 0.5, p[1] + 0.46 + random() * 0.28, p[2] + (j % 2 ? 0.6 : -0.7)],
      0.085,
      0.025,
    );
  }
  // Low mud-and-stick dome at the edge of the outlet pool. The coarse mound
  // provides the silhouette and overlapping tapered stems catch the daylight.
  const [lx, lz] = lodgeCentre;
  const dome = (angle: number, radius: number) => [
    lx + 2.3 * radius * Math.cos(angle),
    level + 1.12 * (1 - radius * radius),
    lz + 1.72 * radius * Math.sin(angle),
  ];
  for (let i = 0; i < 10; i++) {
    const a = (TAU * i) / 10,
      b = (TAU * (i + 1)) / 10;
    triangle(dome(a, 0), dome(b, 0.62), dome(a, 0.62), 0x594f3a);
    triangle(dome(a, 0.62), dome(b, 0.62), dome(a, 1), 0x695d41);
    triangle(dome(b, 0.62), dome(b, 1), dome(a, 1), 0x61583e);
  }
  for (let i = 0; i < 88; i++) {
    const angle = random() * TAU;
    const top = dome(angle - 0.34 + random() * 0.68, 0.12 + random() * 0.64);
    const base = dome(angle, 0.79 + random() * 0.22);
    const bark = i % 3 === 0 ? 0xb0a188 : 0x907e60;
    const radius = 0.022 + random() * 0.05;
    const rim = dome(angle + radius, 0.82 + random() * 0.16);
    top[1] += 0.08;
    triangle(base, rim, top, bark);
    triangle([base[0], base[1] + 0.08, base[2]], base, top, 0x7e6d53);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(vertices, 3),
  );
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      side: THREE.DoubleSide,
    }),
  );
  mesh.name = 'Beaver Lake shoreline sedges, water lilies and beaver lodge';
  const lod = new THREE.LOD();
  lod.name = 'Beaver Lake wetland';
  lod.position.set(cx, level, cz);
  lod.addLevel(mesh, 0);
  lod.addLevel(new THREE.Group(), 400, 0.12);
  return lod;
}
