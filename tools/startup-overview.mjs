import { packForest } from './startup-districts.mjs';
// A camera-independent low-detail mesh. Quantization is ONLY for this layer.
// The playable surfaces are stored separately, in the original Float32 format.
import { packPositions } from './startup-vertices.mjs';
import * as T from 'three';
import { writePack } from './startup-pack.mjs';
export function saveOverview(
  folder,
  e,
  context,
  roads,
  readPositions,
  inset,
  { deferred, owners, stationEnvelope, stationOwner, trees, extraTrees },
) {
  const arrays = [],
    layers = [];
  // Each complete silhouette has a stable slot, including triangles beyond
  // the road grid. Only small ground plans and bounds accompany the panorama.
  const landmarkOwners = new Map();
  const landmarks = (e.landmarkDetails ?? []).map((site, i) => {
    if (!site.groundPlan || i >= 8) throw Error('Unexpected startup landmark');
    site.holder.traverse((object) => landmarkOwners.set(object, i + 1));
    return {
      plan: site.groundPlan,
      min: site.bounds.min.toArray(),
      max: site.bounds.max.toArray(),
    };
  });
  const color = new T.Color(),
    normal = new T.Vector3(),
    pt = new T.Vector3(),
    sun = new T.Vector3(-0.68, 0.85, 0.42).normalize();
  // A tiny directional height map for the overview. Rasterizing just the
  // skyline at build time avoids a second 3D pass while the user drags.
  const size = 1536,
    span = 6144;
  const shade = new Uint8Array(size * size);
  const sunXZ = [sun.x / sun.y, sun.z / sun.y];
  function cast(coords, scale) {
    const point = (i) => {
      const h = coords[i + 1] / 8;
      return [
        ((coords[i] / scale - h * sunXZ[0]) * size) / span + size / 2,
        ((coords[i + 2] / scale - h * sunXZ[1]) * size) / span + size / 2,
        h,
      ];
    };
    for (let i = 0; i < coords.length; i += 9) {
      const [ax, ay, ah] = point(i),
        [bx, by, bh] = point(i + 3),
        [cx, cy, ch] = point(i + 6);
      const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(det) < 0.001) continue;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))),
        x1 = Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx)));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))),
        y1 = Math.min(size - 1, Math.ceil(Math.max(ay, by, cy)));
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const u =
            ((by - cy) * (x + 0.5 - cx) + (cx - bx) * (y + 0.5 - cy)) / det;
          const v =
            ((cy - ay) * (x + 0.5 - cx) + (ax - cx) * (y + 0.5 - cy)) / det;
          if (u >= 0 && v >= 0 && u + v <= 1) {
            const z = Math.round(ah * u + bh * v + ch * (1 - u - v));
            shade[y * size + x] = Math.min(
              255,
              Math.max(z, shade[y * size + x]),
            );
          }
        }
    }
  }
  // The material library derives its colour from the shader, so the white
  // material tint alone cannot represent the elevated pavement in an overview.
  const decks = new Map(
    ['asphalt-fine', 'sidewalk-concrete']
      .map((key) => [e.roadMaterials.get(key), key])
      .filter(([material]) => material),
  );
  function layer(root, scale, minArea, building = false, deck) {
    const positions = [],
      colors = [];
    root.updateMatrixWorld(true);
    function append(m) {
      // The station travels with the district instead of the landmark layer.
      const station = m.parent === stationEnvelope;
      if (
        !m.isMesh ||
        (root === e.roads && decks.get(m.material) !== deck) ||
        m.isInstancedMesh ||
        (station && !building) ||
        roads.includes(m) ||
        m.name.startsWith('Road paint ') ||
        m.name === 'Geographic ground paths'
      )
        return;
      const g = m.geometry,
        p = g.attributes.position,
        n = g.attributes.normal,
        c = g.attributes.color;
      const body = m === e.data.rocketBuildingMesh;
      const landmark = landmarkOwners.get(m) ?? 0;
      const matrix = new T.Matrix3().getNormalMatrix(m.matrixWorld);
      const ix = (i) => (g.index ? g.index.getX(i) : i);
      const a = new T.Vector3(),
        b = a.clone(),
        d = a.clone();
      for (let i = 0; i < (g.index?.count ?? p.count); i += 3) {
        // Body geometry is non-indexed. Skip whole vertex spans, never
        // individual faces, so the skyline has no partially drawn buildings.
        if (body && deferred.has(i)) {
          i += deferred.get(i) - 3;
          continue;
        }
        const owner = body ? owners[i] : station ? stationOwner : landmark;
        if (minArea) {
          a.fromBufferAttribute(p, ix(i));
          b.fromBufferAttribute(p, ix(i + 1));
          d.fromBufferAttribute(p, ix(i + 2));
          if (b.sub(a).cross(d.sub(a)).lengthSq() < 4 * minArea * minArea)
            continue;
        }
        for (let j = i; j < i + 3; j++) {
          const k = ix(j);
          pt.fromBufferAttribute(p, k).applyMatrix4(m.matrixWorld);
          if (n) normal.fromBufferAttribute(n, k).applyNormalMatrix(matrix);
          else normal.set(0, 1, 0);
          if (deck) color.setHex(deck === 'asphalt-fine' ? 0x484b4b : 0xb4b1a7);
          else if (c) color.fromBufferAttribute(c, k);
          else color.copy(m.material.color ?? new T.Color(0xd6e1db));
          const wall = building && !station && Math.abs(normal.y) < 0.5;
          if (wall) color.lerp(new T.Color(0x7aabbd), 0.34);
          color.multiplyScalar(
            (0.51 + 0.78 * Math.max(0, normal.dot(sun))) * (wall ? 0.83 : 1),
          );
          positions.push(
            Math.round(pt.x * scale),
            Math.round(pt.y * 8),
            Math.round(pt.z * scale),
          );
          // Ground has no window bands. Reserve its low bit for open water.
          const flag = root === e.terrain ? Boolean(m.userData.waterId) : wall;
          colors.push(color.getHex() | ((2 * owner + Number(flag)) << 24));
        }
      }
    }
    root.traverseVisible(append);
    if (building) stationEnvelope.traverseVisible(append);
    // Single contiguous stream per channel compresses repeated roof heights,
    // flat colours and alternating wall endpoints without a JS decode loop.
    if (building || root === e.landmarks) cast(positions, scale);
    const count = colors.length;
    console.log('overview layer', count);
    while (positions.some((n, i) => i % 3 !== 1 && Math.abs(n) > 32767)) {
      scale /= 2;
      for (let i = 0; i < positions.length; i++)
        if (i % 3 !== 1) positions[i] = Math.round(positions[i] / 2);
    }
    const { unique, bytes } = packPositions(positions, readPositions);
    layers.push({ count, scale, unique, deck });
    // Bits 1–7 encode a district for wall batches or a landmark for layer 4.
    const rgba = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) {
      const code = colors[i];
      color.setHex(code & 0xffffff);
      for (let j = 0; j < 3; j++)
        rgba[3 * i + j] = Math.round(color[['r', 'g', 'b'][j]] * 255);
      rgba[3 * count + i] = code >>> 24;
    }
    arrays.push(Buffer.from(rgba.buffer), bytes);
  }
  layer(context, 1, 0);
  layer(e.terrain, 8, 0);
  layer(e.roads, 8, 0.7);
  layer(e.buildings, 8, 0, true);
  layer(e.landmarks, 8, 0.25);
  for (const deck of decks.values()) layer(e.roads, 8, 0.7, false, deck);
  const streets = [],
    ribbon = [];
  const graph = e.data.roadGraph;
  for (const edge of graph.edges) {
    const [x, z] = graph.nodes[edge.a].point,
      [u, v] = graph.nodes[edge.b].point;
    const len = Math.hypot(x - u, z - v);
    if (len < 0.1) continue;
    const steps = Math.ceil(len / 28);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps,
        px = x + (u - x) * t,
        pz = z + (v - z) * t,
        py = e.elevation(px, pz) + 1.5;
      const w = (edge.width * 0.5) / len;
      for (const side of [-1, 1])
        streets.push(px + side * w * (z - v), py, pz + side * w * (u - x));
      if (i === 0) continue;
      const start = streets.length - 12;
      for (const j of [0, 1, 2, 2, 1, 3])
        for (let k = 0; k < 3; k++)
          ribbon.push(Math.round(streets[start + 3 * j + k] * 4));
    }
    streets.length = 0;
  }
  arrays.push(
    Buffer.alloc(layers.reduce((n, l) => n + l.count, 0) % 2),
    Buffer.from(new Int16Array(ribbon).buffer),
    packForest(trees),
    Buffer.from(shade.buffer),
  );
  return writePack(
    folder,
    'overview',
    {
      inset,
      buildings: e.stats.buildings - deferred.size,
      extraTrees,
      landmarks,
      layers,
      streets: ribbon.length,
      trees: trees.length,
      size,
      span,
      sunXZ,
    },
    arrays,
  );
}
