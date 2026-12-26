import { trackside } from './skytrain-trackside';
import * as THREE from 'three';
import { chooseCampaign, drawCampaign } from './atlas-campaigns';
import type { RuntimeStationData, StationPart } from './skytrain-stations';

export interface StationPoster {
  anchor: string;
  center: THREE.Vector3;
  normal: THREE.Vector3;
  width: number;
  height: number;
  campaign: string;
  area: 'track' | 'passage' | 'platform';
}

// Named physical hosts, inward side (+ local X on a long Z wall, + local Z
// on a long X wall) and offsets in metres from its centre. No guessed global
// coordinates. Deliberately leave the ticket banks, heritage lobby and signs clear.
type Wall = readonly [string, 1 | -1, readonly number[]];
const walls: Partial<Record<RuntimeStationData['id'], readonly Wall[]>> = {
  waterfront: [
    ['waterfront-expo-paid-annex-north-0', 1, [-3.4, -1.98, 2.95]],
    ['waterfront-under-cordova-passage-0-side--1', 1, [-11, -9.55, 5, 6.45]],
    ['waterfront-under-cordova-passage-1-side-1', -1, [-2, 0, 2]],
    ['waterfront-under-cordova-passage-2-side--1', 1, [-8.4, -6.95, 6.95, 8.4]],
    ['waterfront-under-cordova-passage-3-side-1', -1, [-4.6, 3.4, 4.85]],
    ['waterfront-howe-platform-tunnel-0-side--1', 1, [-8.5, -7.05, 6.6, 8.05]],
    ['waterfront-howe-mall-vestibule-0-side-1', -1, [-1, 0.45]],
  ],
  granville: [
    ['granville-mall-entrance-east-0', -1, [-3.25, -1.8, 2.6]],
    ['granville-original-mall-passage-west-0', 1, [-6.5, -5.05, 4.8, 6.25]],
    [
      'granville-original-mall-crosspassage-north-0',
      1,
      [-23, -21.55, -6.6, -5.15, 9, 10.45, 23.1],
    ],
    [
      'granville-original-mall-crosspassage-south-0',
      -1,
      [-14.2, -12.75, 4.8, 6.25, 18],
    ],
    ['granville-dunsmuir-entry-north-passage-west-0', 1, [-1.5, 0, 1.5]],
    ['granville-dunsmuir-entry-lower-hall-south-0', -1, [2.55, 4]],
    ['granville-dunsmuir-lower-hub-north-0', 1, [-8.4, -6.95, 4, 5.45]],
    ['granville-lower-hub-north-0', 1, [-6.5, -5, 5]],
  ],
  burrard: [
    ['burrard-royal-centre-passage-north-0', 1, [-0.75, 0.75]],
    ['burrard-bentall-centre-passage-west-0', 1, [-1.8, 1.8]],
    ['burrard-atrium-lift-passage-north-0', 1, [-2.2, -0.75, 3.8]],
    ['burrard-upper-hub-north-0', 1, [3.8, 5.25]],
    ['burrard-lower-hub-west-0', 1, [-5.1, 3.3, 4.75]],
  ],
  'stadium-chinatown': [
    ['stadium-beatty-pavilion-west-0', 1, [-0.8, 0.8]],
    ['stadium-keefer-hall-north-0', 1, [0]],
    ['stadium-west-platform-passage-west-0', 1, [-5.8, -4.35, 3.5, 4.95]],
    ['stadium-expo-boulevard-enclosure-east-0', -1, [-3.3, -1.85, 2.8]],
  ],
  'yaletown-roundhouse': [
    [
      'yaletown-concourse-enclosure-west-0',
      1,
      [-14, -12.55, -3.8, -2.35, 11, 12.45],
    ],
    ['yaletown-unpaid-hall-enclosure-north-0', 1, [-2.45, -1]],
    ['yaletown-concourse-enclosure-east-1', -1, [-4.2, 5, 6.45]],
  ],
  'main-street-science-world': [
    ['main-east-lobby-glazed-rear', -1, [-1.75, -0.3, 1.15]],
  ],
};

const up = new THREE.Vector3(0, 1, 0);
const rotation = (p: StationPart) =>
  p.quaternion
    ? new THREE.Quaternion(...p.quaternion)
    : new THREE.Quaternion().setFromAxisAngle(up, (p.yaw * Math.PI) / 180);

export function stationPosters(
  data: RuntimeStationData,
  generated: readonly StationPart[] = [],
): StationPoster[] {
  const parts = new Map(data.parts.map((p) => [p.id, p]));
  const posters: StationPoster[] = [];
  const mount = (
    host: StationPart,
    side: number,
    offset: number,
    height: number,
    w: number,
    h: number,
    area: StationPoster['area'],
    slot: string,
    index: number,
  ) => {
    const [sx, sy, sz] = host.size,
      alongZ = sz > sx,
      q = rotation(host);
    if (
      Math.abs(offset) + w / 2 > Math.max(sx, sz) / 2 + 0.001 ||
      Math.abs(height) + h / 2 > sy / 2 + 0.001
    )
      return;
    const normal = new THREE.Vector3(
      alongZ ? side : 0,
      0,
      alongZ ? 0 : side,
    ).applyQuaternion(q);
    normal.y = 0;
    normal.normalize();
    const center = new THREE.Vector3(
      alongZ ? 0 : offset,
      height,
      alongZ ? offset : 0,
    )
      .applyQuaternion(q)
      .add(new THREE.Vector3(...host.position))
      .addScaledVector(normal, Math.min(sx, sz) / 2 + 0.009);
    posters.push({
      anchor: host.id,
      center,
      normal,
      width: w,
      height: h,
      campaign: chooseCampaign(slot, index),
      area,
    });
  };
  let count = 0;
  for (const [id, side, offsets] of walls[data.id] ?? []) {
    const host = parts.get(id);
    if (host)
      for (const offset of offsets)
        mount(
          host,
          side,
          offset,
          1.45 - host.size[1] / 2,
          1.04,
          1.49,
          'passage',
          data.id,
          count++,
        );
  }
  const rows = new Map<string, number>();
  for (const p of data.parts) {
    // Use the actual face pair so the rotated Canada platforms and both
    // opposite track walls point toward the viewer, never mirrored.
    if (/-ad-(art|panel)-/.test(p.id)) {
      const back = parts.get(p.id.replace(/-ad-(art|panel)-/, '-ad-frame-'));
      if (!back) continue;
      const delta = new THREE.Vector3(...p.position)
        .sub(new THREE.Vector3(...back.position))
        .applyQuaternion(rotation(p).invert());
      const sign = Math.sign(p.size[0] < p.size[2] ? delta.x : delta.z);
      if (!sign) continue;
      const row = p.id.split('-ad-')[0] + sign;
      const i = rows.get(row) ?? 0;
      rows.set(row, i + 1);
      mount(
        p,
        sign,
        0,
        0,
        Math.max(p.size[0], p.size[2]),
        p.size[1],
        'track',
        row,
        i,
      );
    } else if (/^(burrard|granville)-(lower|upper)-poster-/.test(p.id)) {
      const row = p.id.split('-poster-')[0],
        i = rows.get(row) ?? 0;
      rows.set(row, i + 1);
      mount(p, -1, 0, 0, p.size[2], p.size[1], 'track', row, 2 * i);
      const wall = parts.get(row + '-opposite-track-wall');
      if (wall)
        mount(
          wall,
          -1,
          p.position[2] - wall.position[2] + 1.4,
          0.25,
          p.size[2],
          p.size[1],
          'track',
          row,
          2 * i + 1,
        );
    } else if (/^heritage-column-(7|24)-(-26|-10|6)$/.test(p.id)) {
      // Small bronze-framed cards on the nave side, fitted to the existing
      // round column shell. Leave the high frieze and through doors unobstructed.
      const side = p.id.startsWith('heritage-column-7-') ? -1 : 1;
      const normal = new THREE.Vector3(side, 0, 0).applyQuaternion(rotation(p));
      const center = new THREE.Vector3(...p.position).addScaledVector(
        normal,
        0.433,
      );
      center.y += 1.57 - p.size[1] / 2;
      posters.push({
        anchor: p.id,
        center,
        normal,
        width: 0.72,
        height: 1.12,
        campaign: chooseCampaign('cordova', count++),
        area: 'passage',
      });
    } else if (p.id.startsWith('stadium-retaining-wall-')) {
      const side = p.position[0] < 0 ? 1 : -1;
      [-29, -27.4, -18, -16.4, -6, -4.4, 7, 8.6, 18, 19.6, 29, 30.6].forEach(
        (z, i) => mount(p, side, z, 0, 1.17, 1.77, 'track', p.id, i),
      );
    }
    // On the open elevated station there are no tunnel walls. Keep all
    // artwork above walking height and attached to existing canopy columns.
    else if (/^main-expo-column-[0145]$/.test(p.id)) {
      for (const side of [-1, 1]) {
        const normal = new THREE.Vector3(0, 0, side);
        const center = new THREE.Vector3(...p.position).addScaledVector(
          normal,
          p.size[2] * 0.5 + 0.009,
        );
        center.y += 0.86;
        posters.push({
          anchor: p.id,
          normal,
          center,
          width: 1.13,
          height: 0.82,
          area: 'platform',
          campaign: chooseCampaign(data.id, count++),
        });
      }
    }
  }
  for (const p of generated) {
    if (p.id.startsWith('platform-enclosure-')) {
      const side = p.id.endsWith('left') ? 1 : -1;
      for (let bay = -2; bay <= 2; bay++)
        for (let slot = 0; slot < 4; slot++)
          mount(
            p,
            side,
            bay * 9 + (slot - 1.5) * 1.44,
            0,
            1.17,
            1.77,
            'track',
            p.id,
            (bay + 2) * 4 + slot,
          );
    } else if (
      p.id.startsWith(
        'underground-vcc-canada-platform-passage-floor-side-x--1-',
      ) &&
      p.size[1] >= 2.38 &&
      p.size[2] > 8
    ) {
      for (const offset of [-3.8, -2.35, 2.35, 3.8])
        mount(p, 1, offset, 0.18, 1.04, 1.49, 'passage', data.id, count++);
    } else if (
      p.id.startsWith(
        'underground-vancouver-city-centre-granville-georgia-concourse-side-floor-side-x-1-',
      ) &&
      p.size[1] >= 2.38 &&
      p.size[2] > 4
    ) {
      for (const offset of [-0.77, 0.77])
        mount(p, -1, offset, 0.18, 1.04, 1.49, 'passage', data.id, count++);
    }
  }
  return posters;
}

// A sheet holds up to sixteen distinct prints. Repeated faces share one cell.
// The dark margin protects mipmaps. The unprinted swatch supplies the steel
// frame, reveal and backing in the same draw call as the glass front.
const cell = 352,
  row = 480,
  border = 7;
const printKey = (p: StationPoster) =>
  p.campaign + (p.width > p.height ? '-panel' : '-poster');
export function buildStationAdvertising(
  data: RuntimeStationData,
  plane: THREE.Plane,
  generated: readonly StationPart[] = [],
) {
  if (typeof document === 'undefined' || !('createElement' in document))
    return [];
  const sites = stationPosters(data, generated);
  const keys = [...new Set(sites.map(printKey))];
  const sheets = [];
  for (let start = 0; start < keys.length; start += 16) {
    const page = keys.slice(start, start + 16);
    const canvas = document.createElement('canvas');
    const columns = Math.min(4, page.length);
    canvas.width = columns * cell;
    canvas.height = Math.ceil(page.length / columns) * row + 128;
    const c = canvas.getContext?.('2d');
    if (!c) continue;
    c.fillStyle = '#131a20';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = '#fff';
    c.fillRect(0, canvas.height - 32, canvas.width, 32);
    const white = [0.5, 16 / canvas.height, 0.5, 16 / canvas.height] as const;
    const cells = new Map<string, readonly number[]>();
    const vertices: number[] = [],
      uv: number[] = [],
      tints: number[] = [],
      indices: number[] = [];
    const quad = (
      corners: THREE.Vector3[],
      color: number,
      rect: readonly number[] = white,
    ) => {
      const base = vertices.length / 3;
      for (const v of corners) {
        vertices.push(v.x, v.y, v.z);
        tints.push(color, color, color);
      }
      const [u0, v0, u1, v1] = rect;
      uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      indices.push(base, base + 1, base + 2, base + 2, base + 3, base);
    };
    for (const site of sites) {
      const key = printKey(site),
        index = page.indexOf(key);
      if (index < 0) continue;
      let crop = cells.get(key);
      if (!crop) {
        const x = (index % columns) * cell + border,
          y = Math.floor(index / columns) * row + border;
        const w = cell - border * 2,
          h = site.width > site.height ? 264 : row - border * 2;
        drawCampaign(c, site.campaign, x, y, w, h);
        crop = [
          (x + 1) / canvas.width,
          1 - (y + h - 1) / canvas.height,
          (x + w - 1) / canvas.width,
          1 - (y + 1) / canvas.height,
        ];
        cells.set(key, crop);
      }
      const right = new THREE.Vector3().crossVectors(up, site.normal);
      const point = (x: number, y: number, z: number) =>
        site.center
          .clone()
          .addScaledVector(right, x)
          .addScaledVector(up, y)
          .addScaledVector(site.normal, z);
      const rim = (margin: number, z: number) => {
        const x = site.width / 2 + margin,
          y = site.height / 2 + margin;
        return [
          point(-x, -y, z),
          point(x, -y, z),
          point(x, y, z),
          point(-x, y, z),
        ];
      };
      const depth = site.area === 'track' ? 0.016 : 0.047;
      const glass = rim(-0.024, depth - 0.005);
      const reveal = rim(-0.013, depth),
        caseFront = rim(0.016, depth),
        back = rim(0.016, -0.01);
      quad(glass, 0.98, crop);
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        quad([reveal[i], reveal[j], glass[j], glass[i]], 0.008);
        quad(
          [caseFront[i], caseFront[j], reveal[j], reveal[i]],
          i === 2 ? 0.23 : 0.054,
        );
        quad(
          [back[i], back[j], caseFront[j], caseFront[i]],
          i === 2 ? 0.31 : 0.023,
        );
      }
      quad(back.reverse(), 0.036);
    }
    const faceCount = vertices.length / (14 * 4 * 3);
    if (!start)
      trackside(data, generated, c, canvas.width, canvas.height, quad);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    texture.name = 'Atlas / station prints';
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      vertexColors: true,
      toneMapped: false,
      clippingPlanes: [plane],
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(vertices, 3),
    );
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(tints, 3));
    geometry.setIndex(indices);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'station-atlas-posters';
    mesh.userData.stationCutawayPlane = plane;
    mesh.userData.cameraCollision = false;
    mesh.userData.travelOcclusion = true;
    mesh.userData.printCount = cells.size;
    mesh.userData.faceCount = faceCount;
    sheets.push({ mesh, geometry, material, texture });
  }
  return sheets;
}
