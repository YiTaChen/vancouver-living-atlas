import * as THREE from 'three';
import type { StationStreetAccess } from './skytrain-street-access';
import type { StationVector } from './skytrain-stations';

type Arrow = '↑' | '←' | '→' | '↶';
export type WalkingSign = {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  onward: THREE.Vector3;
  arrow: Arrow;
  exit: boolean;
  floorArrow: boolean;
  boardHeight?: number;
};

const stationDestinations = {
  'main-street-science-world': ['Expo Line', 'Terminal Avenue · East'],
  'vancouver-city-centre': ['Canada Line', 'Granville / W Georgia'],
} as const;

function direction(a: THREE.Vector3, b: THREE.Vector3) {
  return b.clone().sub(a).setY(0).normalize();
}

// Route primitives include the endpoints of overlapping flat slabs. A sign
// belongs at a change of walking direction, not at an internal slab seam.
function walkingCorners(points: StationVector[]) {
  const corners: THREE.Vector3[] = [];
  for (const xyz of points) {
    const point = new THREE.Vector3(...xyz);
    let end = corners.at(-1);
    if (end && point.distanceTo(end) < 0.05) continue;
    while (corners.length > 1) {
      end = corners.at(-1)!;
      const approach = direction(corners.at(-2)!, end);
      const onward = direction(end, point);
      const dot = approach.dot(onward);
      if (Math.abs(dot) < 0.998) break;
      // Backtracking to a coplanar slab anchor traces the same traversable
      // strip twice. A reversal across different levels is a real turn.
      if (
        dot < 0 &&
        (Math.abs(corners.at(-2)!.y - end.y) > 0.03 ||
          Math.abs(end.y - point.y) > 0.03)
      )
        break;
      corners.pop();
    }
    if (!corners.length || point.distanceTo(corners.at(-1)!) >= 0.05)
      corners.push(point);
  }
  return corners;
}

export function walkingSignAt(
  point: THREE.Vector3,
  approach: THREE.Vector3,
  onward: THREE.Vector3,
  exit: boolean,
  floorArrow = true,
): WalkingSign {
  // Looking along +Z, the player's right is -X.
  const incoming = approach.clone().setY(0).normalize();
  const outgoing = onward.clone().setY(0).normalize();
  const turn = incoming.x * outgoing.z - incoming.z * outgoing.x;
  const reverse = incoming.dot(outgoing) < -0.85;
  return {
    point,
    normal: incoming.negate(),
    onward: outgoing,
    arrow: reverse ? '↶' : Math.abs(turn) < 0.4 ? '↑' : turn > 0 ? '→' : '←',
    exit,
    floorArrow,
  };
}

export function stationWalkingSigns(access: StationStreetAccess) {
  const { id, floors } = access.geometry;
  if (!(id in stationDestinations)) return null;
  const route = access.routes[0];
  if (!route) return null;
  const platform = floors.find((f) => f.id === route.platformSurfaceId);
  if (!platform) return null;
  const bounds = new THREE.Box3().setFromPoints(
    platform.vertices.map((p) => new THREE.Vector3(...p)),
  );
  const center = bounds.getCenter(new THREE.Vector3());
  const corners = walkingCorners(route.points);
  // The route ends just inside the platform. Continuing its last segment
  // into the island gives both arriving and departing riders the correct end.
  const platformEnd = corners.at(-1)!;
  const alongPlatform = direction(platformEnd, corners.at(-2)!);
  const halfLength = (bounds.max.z - bounds.min.z) / 2;
  const distal = center.clone().addScaledVector(alongPlatform, -halfLength + 2);
  distal.x = platformEnd.x;
  corners.push(distal);
  const signs: WalkingSign[] = [];
  for (const exit of [false, true]) {
    const path = exit ? [...corners].reverse() : corners;
    for (let i = 1; i < path.length - 1; i++) {
      const a = path[i - 1],
        b = path[i],
        c = path[i + 1];
      const approach = direction(a, b),
        onward = direction(b, c);
      // The Main Street gallery continues over the switchback. A rider on
      // either edge needs to see the turn ahead, and still see it at the
      // junction instead of looking below the deck for the next flight.
      if (
        id === 'main-street-science-world' &&
        exit &&
        a.distanceTo(b) > 14 &&
        Math.abs(a.y - b.y) < 0.05 &&
        Math.abs(b.y - center.y) < 0.05 &&
        approach.z > 0.99 &&
        onward.x > 0.99
      ) {
        const farSide = walkingSignAt(
          b.clone().addScaledVector(approach, 3.8),
          approach,
          onward,
          true,
          false,
        );
        // This board sits beyond the turn. Mount its centre at reading
        // height so the mobile mode switcher does not cover the street name.
        farSide.boardHeight = 1.52;
        signs.push(farSide);
        // A reassurance arrow on the approach leads to the landing. Reserve
        // the sideways floor chevron for the actual opening onto the stair.
        signs.push(
          walkingSignAt(
            b.clone().addScaledVector(approach, -5.2),
            approach,
            approach,
            true,
          ),
        );
      }
      if (a !== distal && Math.abs(a.y - b.y) < 0.05 && a.distanceTo(b) > 14) {
        signs.push(
          walkingSignAt(
            a.clone().lerp(b, 0.5),
            approach,
            approach,
            exit,
            false,
          ),
        );
      }
      // These two levels share an island. Reassure riders at its actual
      // access mouth when leaving; arriving riders can already see the train
      // boarding signs, so leave the platform itself clear of inbound arrows.
      if (!exit && b === platformEnd) continue;
      signs.push(
        walkingSignAt(
          b.clone().addScaledVector(approach, -0.36),
          approach,
          onward,
          exit,
        ),
      );
    }
    if (exit) {
      const threshold = path.at(-1)!;
      const outward = direction(path.at(-2)!, threshold);
      signs.push(
        walkingSignAt(
          threshold.clone().addScaledVector(outward, 0.8),
          outward,
          outward,
          true,
        ),
      );
    }
  }
  // Alighting passengers initially face across the island. One readable face
  // for each track points along the platform, even when viewed from the
  // opposite track. A third face reassures people walking toward the stairs.
  const platformData = access.geometry.platforms.find(
    (p) => p.surfaceId === platform.id,
  )!;
  for (const [index, door] of platformData.doors.entries()) {
    const point = new THREE.Vector3(center.x, center.y, door.waiting[2]);
    for (const x of [-1, 1]) {
      const across = new THREE.Vector3(x, 0, 0);
      signs.push(
        walkingSignAt(
          point.clone().addScaledVector(across, 0.85),
          across,
          alongPlatform,
          true,
          false,
        ),
      );
    }
    if (index % 2 === 0)
      signs.push(
        walkingSignAt(point, alongPlatform, alongPlatform, true, false),
      );
  }
  const [line, street] =
    stationDestinations[id as keyof typeof stationDestinations];
  return { line, street, signs };
}

/** Static station signage. All board faces and painted turn arrows share one
 * atlas, one draw call and the station's existing disposal/cutaway lifecycle. */
export function buildStationWalkingSigns(
  access: StationStreetAccess,
  cutaway: THREE.Plane,
) {
  const layout = stationWalkingSigns(access);
  return layout && buildWalkingSignMesh(layout, cutaway);
}
export function buildWalkingSignMesh(
  layout: { line: string; street: string; signs: WalkingSign[] },
  cutaway: THREE.Plane,
) {
  if (!layout.signs.length || typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const arrows: readonly Arrow[] = ['↑', '←', '→', '↶'];
  for (const exit of [false, true]) {
    const x = exit ? 512 : 0;
    for (const [row, arrow] of arrows.entries()) {
      const y = 128 * row;
      ctx.fillStyle = exit ? '#193426' : '#103958';
      ctx.fillRect(x, y, 512, 128);
      ctx.fillStyle = exit ? '#ffe192' : '#86d6ff';
      ctx.fillRect(x, y, 8, 128);
      ctx.font = 'bold 78px system-ui,sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(arrow, x + 52, y + 67, 80);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 54px system-ui,sans-serif';
      ctx.fillText(exit ? 'Exit' : 'Trains', x + 107, y + 37, 390);
      ctx.font = 'bold 36px system-ui,sans-serif';
      ctx.fillText(exit ? layout.street : layout.line, x + 107, y + 93, 391);
    }
    // A solid swatch supplies the flat pavement-chevron colour.
    ctx.fillStyle = exit ? '#ffce71' : '#1783b0';
    ctx.fillRect(x + 492, 492, 20, 20);
  }
  const positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  function face(
    vertices: THREE.Vector3[],
    texcoords: number[],
    triangles: number[],
  ) {
    const base = positions.length / 3;
    for (const vertex of vertices) positions.push(vertex.x, vertex.y, vertex.z);
    uvs.push(...texcoords);
    indices.push(...triangles.map((i) => base + i));
  }
  for (const sign of layout.signs) {
    const { point, normal, onward, exit } = sign;
    const right = new THREE.Vector3(normal.z, 0, -normal.x);
    const boardCenter = point
      .clone()
      .add(new THREE.Vector3(0, sign.boardHeight ?? 2.1, 0));
    const halfWidth = sign.floorArrow ? 1.15 : 1.3;
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([x, y]) =>
      boardCenter
        .clone()
        .addScaledVector(right, x * halfWidth)
        .addScaledVector(THREE.Object3D.DEFAULT_UP, y * 0.27),
    );
    const u = exit ? 0.5 : 0;
    const v = 1 - (arrows.indexOf(sign.arrow) + 1) / 4;
    face(
      corners,
      [
        u + 0.001,
        v + 0.002,
        u + 0.499,
        v + 0.002,
        u + 0.499,
        v + 0.248,
        u + 0.001,
        v + 0.248,
      ],
      [0, 1, 2, 0, 2, 3],
    );
    if (!sign.floorArrow) continue;
    // The floor cue is offset on its approach to keep the two walking
    // directions distinct. Place the point on the flat landing before a turn.
    const base = point
      .clone()
      .addScaledVector(normal, 0.25)
      .addScaledVector(right, 0.21);
    base.y += 0.035;
    const lateral = new THREE.Vector3(onward.z, 0, -onward.x);
    const chevron = [
      [-0.27, -0.25],
      [0, 0],
      [0.27, -0.25],
      [0.27, -0.04],
      [0, 0.24],
      [-0.27, -0.04],
    ].map(([x, z]) =>
      base.clone().addScaledVector(lateral, x).addScaledVector(onward, z),
    );
    face(
      chevron,
      Array.from({ length: 6 }, () => [u + 0.49, 0.018]).flat(),
      [0, 4, 1, 0, 5, 4, 1, 3, 2, 1, 4, 3],
    );
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    clippingPlanes: [cutaway],
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'station-walking-direction-signs';
  mesh.userData.cameraCollision = false;
  return { mesh, geometry, material, texture };
}
