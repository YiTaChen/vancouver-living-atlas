import * as THREE from 'three';
import { triangleHeight } from './skytrain-station-floor';
import type { StationStreetAccess } from './skytrain-street-access';
import type { RuntimeStationData, StationVector } from './skytrain-stations';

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
      // Keep the crest/foot of an in-line stair. Collapsing those to one
      // sloped diagonal would hang the exit boards between physical levels.
      const before = end.clone().sub(corners.at(-2)!).normalize();
      const after = point.clone().sub(end).normalize();
      if (dot > 0 && before.dot(after) < 0.998) break;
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
      const board = walkingSignAt(
        b.clone().addScaledVector(approach, -0.36),
        approach,
        onward,
        exit,
      );
      // At each end of a Main Street flight, the hanging panel must also
      // clear the raised tread directly beneath its approach-side offset.
      // Leave the painted chevron at the level of the landing.
      if (
        id === 'main-street-science-world' &&
        (Math.abs(a.y - b.y) > 0.5 || Math.abs(c.y - b.y) > 0.5)
      )
        board.boardHeight = 2.7;
      signs.push(board);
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
        walkingSignAt(
          point.clone().addScaledVector(alongPlatform, -1.02),
          alongPlatform,
          alongPlatform,
          true,
          false,
        ),
      );
  }
  const [line, street] =
    stationDestinations[id as keyof typeof stationDestinations];
  return { line, street, signs };
}

// Project each rod vertically onto the underside of the actual roof panel,
// including angled vaults. Prepare the panel frames once for all sign banks.
export function stationSignSupports(data: RuntimeStationData) {
  const up = new THREE.Vector3(0, 1, 0);
  const deck = data.platforms[0];
  const panels = data.parts
    .filter(
      (p) =>
        ['ceiling', 'soffit', 'removable-roof'].includes(p.role) &&
        p.material !== 'light' &&
        Math.max(p.size[0], p.size[2]) > 1.3,
    )
    .map((p) => {
      const inverse = p.quaternion
        ? new THREE.Quaternion(...p.quaternion).invert()
        : new THREE.Quaternion().setFromAxisAngle(up, (-p.yaw * Math.PI) / 180);
      const direction = up.clone().applyQuaternion(inverse);
      return {
        inverse,
        direction,
        center: new THREE.Vector3(...p.position),
        size: p.size,
      };
    });
  const probe = new THREE.Vector3();
  const roof = (top: THREE.Vector3, floor: number) => {
    // The legacy platforms and the underground City Centre corridor have
    // generated shells outside the authored part list.
    if (
      !data.authoredInterior &&
      deck &&
      Math.abs(floor - deck.floorHeight) < 0.04 &&
      Math.abs(top.z) < deck.length / 2 &&
      Math.abs(top.x) < deck.width / 2
    )
      return floor + (data.id === 'main-street-science-world' ? 3.47 : 3.4);
    if (data.id === 'vancouver-city-centre' && floor < -0.1)
      return floor + 3.07;
    let best = Infinity;
    for (const p of panels) {
      const { direction: d, center, size } = p;
      if (Math.abs(d.y) < 0.2 || Math.abs(center.y - top.y) > 7.5) continue;
      probe.copy(top).sub(center).applyQuaternion(p.inverse);
      const lift = ((-Math.sign(d.y) * size[1]) / 2 - probe.y) / d.y;
      if (lift < 0 || lift >= best || lift > 6.8) continue;
      probe.addScaledVector(d, lift);
      if (
        Math.abs(probe.x) <= size[0] / 2 + 0.01 &&
        Math.abs(probe.z) <= size[2] / 2 + 0.01
      )
        best = lift;
    }
    return Number.isFinite(best) ? top.y + best + 0.012 : null;
  };
  function footing(post: THREE.Vector3, floor: number) {
    for (const f of data.floors) {
      const y = triangleHeight(post.x, post.z, f);
      if (y !== null && Math.abs(y - floor) < 0.25) return y;
    }
    for (const c of data.connections) {
      if (c.type !== 'stairs') continue;
      for (const tread of c.treads) {
        if (Math.abs(tread.vertices[0][1] - floor) > 0.5) continue;
        const y = triangleHeight(post.x, post.z, {
          ...tread,
          level: c.from,
          kind: 'stair',
        });
        if (y !== null) return y;
      }
    }
    return floor;
  }
  return { roof, footing };
}

/** Static station signage. All board faces and painted turn arrows share one
 * atlas, one draw call and the station's existing disposal/cutaway lifecycle. */
export function buildStationWalkingSigns(
  access: StationStreetAccess,
  cutaway: THREE.Plane,
) {
  const layout = stationWalkingSigns(access);
  return (
    layout &&
    buildWalkingSignMesh(layout, cutaway, stationSignSupports(access.geometry))
  );
}
export function buildWalkingSignMesh(
  layout: { line: string; street: string; signs: WalkingSign[] },
  cutaway: THREE.Plane,
  support: ReturnType<typeof stationSignSupports>,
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
  const fittings: {
    center: THREE.Vector3;
    right: THREE.Vector3;
    normal: THREE.Vector3;
    size: StationVector;
    casing: boolean;
  }[] = [];
  for (const sign of layout.signs) {
    const { point, normal, onward, exit } = sign;
    const right = new THREE.Vector3(normal.z, 0, -normal.x);
    const boardCenter = point
      .clone()
      .add(new THREE.Vector3(0, sign.boardHeight ?? 2.1, 0));
    const corner =
      sign.floorArrow && (sign.arrow === '←' || sign.arrow === '→');
    // The chevrons stay on the decision point. Hang the two crossing boards
    // back along their respective approaches instead of through one another.
    if (corner) boardCenter.addScaledVector(normal, 0.64);
    const halfWidth = sign.floorArrow && !corner ? 1.05 : 0.88;
    const halfHeight = halfWidth * 0.245;
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([x, y]) =>
      boardCenter
        .clone()
        .addScaledVector(right, x * halfWidth)
        .addScaledVector(THREE.Object3D.DEFAULT_UP, y * halfHeight),
    );
    // A few midpoint reminders intentionally share a position and face
    // opposite ways. A rear casing here would obscure the other message.
    const paired =
      !sign.floorArrow &&
      layout.signs.some(
        (other) =>
          other !== sign &&
          !other.floorArrow &&
          other.point.distanceToSquared(point) < 0.0001 &&
          other.normal.dot(normal) < -0.999,
      );
    const back = boardCenter
      .clone()
      .addScaledVector(normal, paired ? 0 : -0.032);
    const box = (center: THREE.Vector3, size: StationVector, casing = false) =>
      fittings.push({ center, right, normal, size, casing });
    if (!paired)
      box(back, [halfWidth * 2 + 0.016, halfHeight * 2 + 0.016, 0.06], true);
    const top = back.clone();
    top.y += halfHeight;
    let attached = false;
    for (const side of [-1, 1]) {
      const pin = top.clone().addScaledVector(right, halfWidth * 0.69 * side);
      let y = support.roof(pin, point.y);
      // A platform stair opening can be directly above the board. Reach a
      // neighbouring soffit with a small cantilever, keeping the lane clear.
      if (y === null && !sign.floorArrow) {
        for (const offset of [
          normal.clone().multiplyScalar(0.8),
          right.clone().multiplyScalar(side * 1.06),
        ]) {
          const anchor = pin.clone().add(offset);
          y = support.roof(anchor, point.y);
          if (y === null) continue;
          const arm = pin.clone().lerp(anchor, 0.5);
          box(arm, [
            Math.abs(offset.dot(right)) + 0.036,
            0.039,
            Math.abs(offset.dot(normal)) + 0.036,
          ]);
          pin.copy(anchor);
          break;
        }
      }
      if (y === null) continue;
      attached = true;
      const h = y - pin.y;
      pin.y += h / 2;
      box(pin, [0.027, h, 0.027]);
      box(pin.clone().setY(y - 0.016), [0.114, 0.034, 0.089]);
    }
    // The open-air stair landings have no ceiling. Carry the board on an
    // edge frame with the same clear width as the stair handrails.
    if (!attached) {
      const span = 1.14;
      top.y += 0.022;
      box(top, [span * 2 + 0.044, 0.052, 0.052]);
      for (const side of [-1, 1]) {
        const post = top.clone().addScaledVector(right, span * side);
        const h = top.y - support.footing(post, point.y);
        post.y -= h / 2;
        box(post, [0.044, h, 0.044]);
      }
    }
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
  // Append hardware after all sign / pavement pairs to preserve the layout
  // used by the station floor and stair clearance probes.
  const faces = [
    0, 2, 1, 2, 3, 1, 4, 5, 6, 6, 5, 7, 0, 1, 4, 4, 1, 5, 2, 6, 3, 3, 6, 7, 0,
    4, 2, 2, 4, 6, 1, 3, 5, 5, 3, 7,
  ];
  // Do not compete with the printed face in the depth buffer at long range.
  const casingFaces = [...faces.slice(0, 6), ...faces.slice(12)];
  const metal = Array.from({ length: 8 }, () => [0.46, 0.96]).flat();
  for (const {
    center,
    normal,
    right,
    casing,
    size: [w, h, d],
  } of fittings) {
    const corners = [];
    for (let i = 0; i < 8; i++) {
      const v = center
        .clone()
        .addScaledVector(right, (i & 1 ? w : -w) / 2)
        .addScaledVector(normal, (i & 4 ? d : -d) / 2);
      v.y += (i & 2 ? h : -h) / 2;
      corners.push(v);
    }
    face(corners, metal, casing ? casingFaces : faces);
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
  // Only the board between a third-person camera and its walker cuts away.
  // It must never pull the camera arm in as the passenger crosses a landing.
  mesh.userData.travelOcclusion = true;
  return { mesh, geometry, material, texture };
}
