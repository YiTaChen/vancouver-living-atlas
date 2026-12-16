import * as T from 'three';
import {
  saveGeometry as encodeGeometry,
  splitDistrict,
} from './startup-pack.mjs';

// Sample the exact city field, including contributions from lamps *outside*
// this cell. One texel of overlap preserves linear filtering at every edge.
export function nightPatches(lighting, x, z) {
  const result = [];
  for (const [field, light] of (lighting?.receiverFields ?? []).entries()) {
    const { data, width: size } = light.texture.image;
    const bounds = light.uniforms.uAtlasNightBounds.value;
    const start = (p, lo, inv) =>
      Math.max(0, Math.floor((p - 300 - lo) * inv * size) - 1);
    const end = (p, lo, inv) =>
      Math.min(size, Math.ceil((p + 300 - lo) * inv * size) + 1);
    const left = start(x, bounds.x, bounds.z);
    const top = start(z, bounds.y, bounds.w);
    const width = end(x, bounds.x, bounds.z) - left;
    const height = end(z, bounds.y, bounds.w) - top;
    if (width <= 0 || height <= 0) continue;
    const patch = Buffer.alloc(width * height * 4);
    for (let row = 0; row < height; row++) {
      const i = 4 * ((top + row) * size + left);
      patch.set(data.subarray(i, i + 4 * width), 4 * row * width);
    }
    if (!patch.some(Boolean)) continue;
    result.push({
      field,
      left,
      top,
      width,
      height,
      heights: light.uniforms.uAtlasNightHeights.value.toArray(),
      pixels: patch.toString('base64'),
    });
  }
  return result;
}

// Collect runs of adjacent triangles before copying attributes. Keeping only
// spans until a cell is written avoids expanding the whole city into JS arrays.
function append(cell, name, geometry, start, count) {
  let spans = cell.batches.get(name);
  if (!spans) cell.batches.set(name, (spans = []));
  const last = spans.at(-1);
  if (last?.geometry === geometry && last.start + last.count === start)
    last.count += count;
  else spans.push({ geometry, start, count });
}

function batch([name, spans]) {
  const geometry = new T.BufferGeometry();
  const count = spans.reduce((n, span) => n + span.count, 0);
  for (const [key, { itemSize }] of Object.entries(
    spans[0].geometry.attributes,
  )) {
    const values = new Float32Array(count * itemSize);
    let offset = 0;
    for (const span of spans) {
      const src = span.geometry.attributes[key];
      if (src.itemSize !== itemSize)
        throw Error('Mismatched district attribute ' + key);
      values.set(
        src.array.subarray(
          span.start * itemSize,
          (span.start + span.count) * itemSize,
        ),
        offset,
      );
      offset += span.count * itemSize;
    }
    geometry.setAttribute(key, new T.BufferAttribute(values, itemSize));
  }
  return { name, geometry };
}

// Match the city's world-space surfaces, including ground corrections.
// All local draws are self-contained. Travel still uses the verified sources.
export function prepareDistricts(
  folder,
  e,
  roads,
  envelope,
  saveGeometry = encodeGeometry,
  lighting,
  waterfront,
) {
  const cells = new Map();
  const key = (x, z) => x + ',' + z;
  const centre = (x) => 600 * Math.round(x / 600);
  function district(x, z) {
    const id = key(x, z);
    let cell = cells.get(id);
    if (!cell) {
      cell = {
        x,
        z,
        owner: cells.size + 1,
        batches: new Map(),
        buildings: 0,
        trees: [],
        lamps: [],
      };
      if (cell.owner > 127) throw Error('District exceeds overview owner byte');
      cells.set(id, cell);
    }
    return cell;
  }
  e.scene.updateMatrixWorld(true);
  const identity = new T.Matrix4();
  function worldGeometry(mesh) {
    const g = mesh.geometry;
    if (g.index) throw Error('Unexpected indexed district mesh ' + mesh.name);
    return mesh.matrixWorld.equals(identity)
      ? g
      : g.clone().applyMatrix4(mesh.matrixWorld);
  }
  function road(mesh) {
    const g = worldGeometry(mesh);
    const p = g.attributes.position.array;
    const { groundPath, groundObstruction, asphaltSurface } = mesh.userData;
    const kind = mesh.name.startsWith('Road paint ')
      ? 'paint'
      : groundPath
        ? 'path'
        : groundObstruction
          ? 'curb'
          : asphaltSurface
            ? 'asphalt'
            : 'sidewalk';
    const name = g.hasAttribute('aHeritagePaving') ? 'brick-' + kind : kind;
    for (let i = 0; i < p.length; i += 9) {
      const x = 600 * Math.round((p[i] + p[i + 3] + p[i + 6]) / 1800);
      const z = 600 * Math.round((p[i + 2] + p[i + 5] + p[i + 8]) / 1800);
      append(district(x, z), name, g, i / 3, 3);
    }
  }
  for (const m of roads) road(m);
  for (const m of e.roads.children)
    if (m.userData.groundPath || m.name.startsWith('Road paint ')) road(m);

  // Keep the shell intact, independently of passenger or interior state.
  const station = district(
    centre(envelope.position.x),
    centre(envelope.position.z),
  );
  for (const root of [envelope, waterfront?.group]) {
    root?.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const g = worldGeometry(mesh);
      const prefix = root === envelope ? 'station' : 'station-interior';
      const kind = mesh.userData.interiorRoof
        ? 'station-roof'
        : mesh.material.transparent
          ? prefix + '-glass'
          : mesh.material.isMeshBasicMaterial
            ? prefix + '-light'
            : prefix;
      append(station, kind, g, 0, g.attributes.position.count);
    });
  }
  if (waterfront) {
    const { origin, yaw, floor, polys } = waterfront;
    station.interior = { origin, yaw, floor, polys };
  }
  if (!cells.get('1200,0')?.batches.has('station'))
    throw Error('Missing Waterfront shell');

  const body = worldGeometry(e.data.rocketBuildingMesh);
  const owners = new Uint8Array(body.attributes.position.count);
  const deferred = new Map();
  const parts = e.data.rocketBuildingParts;
  // Retain complete multi-part structures if any floor dominates the skyline.
  const large = new Set();
  for (const part of parts) {
    const { minX, maxX, minZ, maxZ } = part.bounds;
    if (part.maxY - part.minY >= 12 || (maxX - minX) * (maxZ - minZ) >= 280)
      large.add(part.key);
  }
  let vertices = 0;
  for (const { start, count, center, key } of parts) {
    if (start !== vertices || count % 3) throw Error('Invalid building span');
    if (!count) continue;
    vertices += count;
    const cell = district(centre(center[0]), centre(center[1]));
    append(cell, 'bodies', body, start, count);
    if (large.has(key)) owners.fill(cell.owner, start, start + count);
    else {
      deferred.set(start, count);
      cell.buildings++;
    }
  }
  if (vertices !== owners.length)
    throw Error('Incomplete district building bodies');

  // Each pole and its cap have one owner, even if the arm crosses an edge.
  // The reconciled list includes surveyed Stanley Park fixtures.
  for (const [x, z, yaw] of e.data.streetLampPoints ?? [])
    district(centre(x), centre(z)).lamps.push(x, e.elevation(x, z) + 1, z, yaw);

  const cellAt = (x, z) => cells.get(key(centre(x), centre(z)));
  // Keep the tallest silhouette in each small patch. Individual tree positions
  // are packed only once across the base and the optional district overlays.
  const canopy = new Map(),
    trees = [];
  for (const tree of e.detailedTrees.trees) {
    const key = Math.floor(tree.x / 22) + ',' + Math.floor(tree.z / 22);
    if (!canopy.has(key) || canopy.get(key).h < tree.h) canopy.set(key, tree);
  }
  const tallest = new Set(canopy.values());
  for (const tree of e.detailedTrees.trees) {
    const cell = cellAt(Math.round(tree.x * 4) / 4, Math.round(tree.z * 4) / 4);
    if (!cell || tallest.has(tree)) trees.push(tree);
    else cell.trees.push(tree);
  }
  const totals = Array.from(cells.values());
  if (
    totals.reduce((sum, c) => sum + c.buildings, 0) !== deferred.size ||
    trees.length + totals.reduce((sum, c) => sum + c.trees.length, 0) !==
      e.detailedTrees.trees.length
  )
    throw Error('Scenery omitted or duplicated in overview partition');
  const extraTrees = Math.max(...totals.map((c) => c.trees.length));
  const forests = new Map();
  const details = totals.map(
    ({ x, z, batches, buildings, trees, lamps, interior }, i) => {
      forests.set(key(x, z), trees);
      const name = 'detail-' + i;
      const packet = saveGeometry(folder, name, Array.from(batches, batch), {
        x,
        z,
        buildings,
        lamps,
        interior,
        night: nightPatches(lighting, x, z),
      });
      return {
        x,
        z,
        atlas: [
          'asphalt',
          'sidewalk',
          'brick-asphalt',
          'brick-sidewalk',
          'curb',
          'bodies',
        ].some((k) => batches.has(k)),
        ...splitDistrict(folder, name, packet),
      };
    },
  );
  return {
    deferred,
    owners,
    stationEnvelope: envelope,
    stationOwner: station.owner,
    trees,
    extraTrees,
    details,
    forests,
  };
}
export function packForest(trees) {
  const forest = new Int16Array(trees.length * 4);
  trees.forEach((t, i) =>
    forest.set(
      [
        Math.round(t.x * 4),
        Math.round(t.y * 4),
        Math.round(t.z * 4),
        Math.round(t.h * 4) * (t.conifer ? -1 : 1),
      ],
      i * 4,
    ),
  );
  return Buffer.from(forest.buffer);
}
