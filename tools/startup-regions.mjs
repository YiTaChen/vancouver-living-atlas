// A close view must not depend on the city-wide collision bake. These are
// separate from the four speculative trip packets: only a visible area pays
// for high precision terrain, shoreline, models and a complete local forest.
import * as T from 'three';
import { writePack } from './startup-pack.mjs';
import { packPositions } from './startup-vertices.mjs';

// The panorama only needs silhouettes. Local trees need their original
// positions, ground heights and seeds to match the full city's selection.
function packLocalTrees(trees) {
  const bytes = Buffer.alloc(trees.length * 24);
  trees.forEach((t, i) => {
    const offset = i * 24;
    bytes.writeFloatLE(t.x, offset);
    bytes.writeFloatLE(t.y, offset + 4);
    bytes.writeFloatLE(t.z, offset + 8);
    bytes.writeFloatLE(t.conifer ? -t.h : t.h, offset + 12);
    bytes.writeDoubleLE(t.seed, offset + 16);
  });
  return bytes;
}

export function saveRegions(
  folder,
  e,
  gardens,
  { details, forests, stationEnvelope },
  readPositions,
  railway,
  architecture,
  mainStreet,
) {
  const cells = new Map();
  const key = (x, z) => x + ',' + z;
  for (const d of details)
    cells.set(key(d.x, d.z), {
      district: d,
      layers: [new Map(), new Map()],
      extraTrees: forests.get(key(d.x, d.z)).length,
      trees: [],
    });
  // Assign by the *panorama's* rounded position, matching its GPU mask.
  const treeCell = (x) => 600 * Math.round(Math.round(x * 4) / 2400);
  for (const t of e.detailedTrees.trees)
    cells.get(key(treeCell(t.x), treeCell(t.z)))?.trees.push(t);

  const points = Array.from({ length: 3 }, () => new T.Vector3());
  const colors = Array.from({ length: 3 }, () => new T.Color());
  const normals = Array.from({ length: 3 }, () => new T.Vector3());
  const base = new T.Color(),
    vertexColor = new T.Color();
  // Keep triangles that cross a cell edge in both parcels. The GPU clips
  // them at that same world-space edge independently of arrival order.
  function append(mesh, layer, interior, track = false, station = false) {
    if (!mesh.isMesh) return;
    const g = mesh.geometry,
      p = g.attributes.position,
      n = g.attributes.normal,
      c = g.attributes.color,
      mat = mesh.material;
    const emissive = mat.emissive?.getHex();
    const surface = {
      track: track || undefined,
      station: station || undefined,
      interior: interior?.id,
      interiorFloor: interior && mesh.userData.walkSurface === true,
      emissive: emissive || undefined,
      intensity: emissive ? mat.emissiveIntensity : undefined,
      night: mat.userData.nightIntensity,
      opacity: mat.transparent ? mat.opacity : undefined,
      depthWrite: mat.depthWrite ? undefined : false,
      wetland: mesh.userData.wetlandBounds,
      water: mesh.userData.waterId ? true : undefined,
      basic: !!mat.isMeshBasicMaterial,
      roughness: mat.roughness ?? 1,
      metalness: mat.metalness ?? 0,
      side: mat.side,
      cast: mesh.castShadow,
      receive: mesh.receiveShadow,
    };
    const signature = JSON.stringify(surface);
    const matrix = new T.Matrix4(),
      nm = new T.Matrix3();
    const count = mesh.isInstancedMesh ? mesh.count : 1;
    for (let k = 0; k < count; k++) {
      matrix.copy(mesh.matrixWorld);
      base.copy(mat.color ?? new T.Color());
      if (mesh.isInstancedMesh) {
        const instance = new T.Matrix4();
        mesh.getMatrixAt(k, instance);
        matrix.multiply(instance);
        if (mesh.instanceColor) {
          mesh.getColorAt(k, vertexColor);
          base.multiply(vertexColor);
        }
      }
      nm.getNormalMatrix(matrix);
      for (let i = 0; i < (g.index?.count ?? p.count); i += 3) {
        let x0 = Infinity,
          z0 = Infinity,
          x1 = -Infinity,
          z1 = -Infinity;
        for (let j = 0; j < 3; j++) {
          const index = g.index ? g.index.getX(i + j) : i + j;
          const v = points[j]
            .fromBufferAttribute(p, index)
            .applyMatrix4(matrix);
          x0 = Math.min(x0, v.x);
          x1 = Math.max(x1, v.x);
          z0 = Math.min(z0, v.z);
          z1 = Math.max(z1, v.z);
          if (n) normals[j].fromBufferAttribute(n, index).applyNormalMatrix(nm);
          else normals[j].set(0, 1, 0);
          const color = colors[j].copy(base);
          if (c && mat.vertexColors)
            color.multiply(vertexColor.fromBufferAttribute(c, index));
        }
        // A whole hall has one owner. Some of Canada Place extends into a
        // water-only cell, where no district packet exists to host its floor.
        const left = interior?.x ?? 600 * Math.round(x0 / 600),
          right = interior?.x ?? 600 * Math.round(x1 / 600),
          top = interior?.z ?? 600 * Math.round(z0 / 600),
          bottom = interior?.z ?? 600 * Math.round(z1 / 600);
        // Adjacent cells must quantize a shared triangle identically.
        const span = Math.max(x1 - left, right - x0, z1 - top, bottom - z0);
        let scale = 64;
        while (span * scale > 32767) scale /= 2;
        const id = signature + scale;
        for (let x = left; x <= right; x += 600)
          for (let z = top; z <= bottom; z += 600) {
            const batches = cells.get(key(x, z))?.layers[layer];
            if (!batches) continue;
            let batch = batches.get(id);
            if (!batch) {
              batch = { surface, scale, xyz: [], rgb: [], normals: [] };
              batches.set(id, batch);
            }
            for (let j = 0; j < 3; j++) {
              const v = points[j],
                color = colors[j],
                normal = normals[j];
              batch.xyz.push(
                Math.round((v.x - x) * scale),
                Math.round(v.y * 64),
                Math.round((v.z - z) * scale),
              );
              batch.rgb.push(color.r, color.g, color.b);
              batch.normals.push(normal.x, normal.y, normal.z);
            }
          }
      }
    }
  }
  e.scene.updateMatrixWorld(true);
  e.terrain.traverseVisible((m) => append(m, 0));
  // Track, piers and sleepers are direct meshes. The smoke mesh and the
  // moving carriage groups must never become part of a static district.
  if (railway)
    for (const mesh of railway.group.children)
      if (mesh.isMesh && mesh !== railway.smoke.mesh)
        append(mesh, 0, undefined, true);
  // Only the elevated station fits its entire above-ground structure in
  // one district. Underground stops need the live world's portal masks.
  if (mainStreet) {
    const { origin, yaw, group } = mainStreet;
    const x = Math.round(origin[0] / 600) * 600;
    const z = Math.round(origin[2] / 600) * 600;
    const owner = cells.get(key(x, z));
    const seed = e.data.buildingProfiles.get('osm-structure-303')?.seed;
    const podium = e.data.buildingProfiles.get('133436')?.seed;
    const railY = mainStreet.toWorld(
      mainStreet.trainStop('expo', 'westbound').position,
    )[1];
    if (!owner || ![...origin, yaw, seed, podium, railY].every(Number.isFinite))
      throw Error('Invalid Main Street station placement');
    owner.station = { origin, yaw, seed, podium, railY };
    group.updateMatrixWorld(true);
    group.traverseVisible((m) => {
      if (!m.isMesh) return;
      const b = new T.Box3().setFromObject(m);
      if (
        b.min.x < x - 300 ||
        b.max.x >= x + 300 ||
        b.min.z < z - 300 ||
        b.max.z >= z + 300
      )
        throw Error('Station exceeds its district');
      append(m, 0, undefined, true, true);
    });
  }
  for (const m of e.scene.children)
    if (m.isLOD && m.children[0]?.name.endsWith('-beach-amenities'))
      append(m.children[0], 0);
  // The authored sea stack lies wholly inside one cell. Use its actual
  // three-level factory at runtime instead of flattening it into a batch.
  const rock = e.siwashRock.holder;
  // Named landmarks use the worker's original materials and complete geometry.
  // The panorama retains each whole silhouette until its replacement commits.
  const native = new Set((e.landmarkDetails ?? []).map((site) => site.holder));
  for (const { id, group, origin, yaw, floor, polys } of e.interiors?.sites ??
    []) {
    if (id !== 'science' && id !== 'canada') continue;
    native.add(group);
    const x = 600 * Math.round(origin.x / 600);
    const z = 600 * Math.round(origin.z / 600);
    const cell = cells.get(key(x, z));
    if (!cell || cell.interior) throw Error('Invalid interior owner ' + id);
    cell.interior = { id, origin, yaw, floor, polys };
    group.updateMatrixWorld(true);
    group.traverseVisible((m) => append(m, 1, { id, x, z }));
  }
  for (const child of e.landmarks.children)
    if (child !== rock && child !== stationEnvelope && !native.has(child))
      child.traverseVisible((m) => append(m, 1));
  for (const lod of gardens) {
    lod.updateMatrixWorld(true);
    append(lod.children[0], 1);
  }
  let id = 0;
  for (const {
    district,
    layers,
    trees,
    extraTrees,
    interior,
    station,
  } of cells.values()) {
    const sections = [packLocalTrees(trees)];
    const info = layers.map((layer) =>
      Array.from(layer.values(), ({ surface, scale, xyz, rgb, normals }) => {
        const { unique, bytes } = packPositions(xyz, readPositions);
        const colors = Uint8ClampedArray.from(rgb, (v) => v * 255);
        const directions = Int8Array.from(normals, (v) => Math.round(v * 127));
        sections.push(
          bytes,
          Buffer.from(colors.buffer),
          Buffer.from(directions.buffer),
        );
        return { surface, scale, unique, count: xyz.length / 3 };
      }),
    );
    const { x, z } = district;
    const siwash =
      x === 600 * Math.round(rock.position.x / 600) &&
      z === 600 * Math.round(rock.position.z / 600);
    if (trees.length) district.forest = true;
    district.region = writePack(
      folder,
      'region-' + id++,
      {
        version: 2,
        x,
        z,
        layers: info,
        architecture: architecture?.get(key(x, z)),
        station,
        interior,
        siwash,
        trees: extraTrees,
        localTrees: trees.length,
      },
      sections,
    );
  }
}
