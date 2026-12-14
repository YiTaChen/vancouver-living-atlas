// A close view must not depend on the city-wide collision bake. These are
// separate from the four speculative trip packets: only a visible area pays
// for high precision terrain, shoreline, models and a complete local forest.
import * as T from 'three';
import { packForest } from './startup-districts.mjs';
import { writePack } from './startup-pack.mjs';
import { packPositions } from './startup-vertices.mjs';

export function saveRegions(
  folder,
  e,
  gardens,
  { details, forests },
  readPositions,
) {
  const cells = new Map();
  const key = (x, z) => x + ',' + z;
  for (const d of details)
    cells.set(key(d.x, d.z), {
      district: d,
      layers: [[], []],
      trees: forests.get(key(d.x, d.z)),
    });
  const sun = new T.Vector3(-0.68, 0.85, 0.42).normalize();
  const points = Array.from({ length: 3 }, () => new T.Vector3());
  const colors = Array.from({ length: 3 }, () => new T.Color());
  const normal = new T.Vector3(),
    base = new T.Color(),
    vertexColor = new T.Color();
  // Keep triangles that cross a cell edge in both parcels. The GPU clips
  // them at that same world-space edge independently of arrival order.
  function append(mesh, layer) {
    if (!mesh.isMesh) return;
    const g = mesh.geometry,
      p = g.attributes.position;
    const n = g.attributes.normal,
      c = g.attributes.color;
    const matrix = new T.Matrix4(),
      nm = new T.Matrix3();
    const count = mesh.isInstancedMesh ? mesh.count : 1;
    for (let k = 0; k < count; k++) {
      matrix.copy(mesh.matrixWorld);
      base.copy(mesh.material.color ?? new T.Color());
      if (mesh.isInstancedMesh) {
        const instance = new T.Matrix4();
        mesh.getMatrixAt(k, instance);
        matrix.multiply(instance);
        if (mesh.instanceColor) mesh.getColorAt(k, base);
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
          if (n) normal.fromBufferAttribute(n, index).applyNormalMatrix(nm);
          else normal.set(0, 1, 0);
          const color = colors[j].copy(base);
          if (c) color.multiply(vertexColor.fromBufferAttribute(c, index));
          color.multiplyScalar(0.5 + 0.78 * Math.max(0, normal.dot(sun)));
        }
        for (
          let x = 600 * Math.round(x0 / 600);
          x <= 600 * Math.round(x1 / 600);
          x += 600
        )
          for (
            let z = 600 * Math.round(z0 / 600);
            z <= 600 * Math.round(z1 / 600);
            z += 600
          ) {
            const data = cells.get(key(x, z))?.layers[layer];
            if (!data) continue;
            for (let j = 0; j < 3; j++) {
              const v = points[j],
                color = colors[j];
              data.push(v.x - x, v.y, v.z - z, color.r, color.g, color.b);
            }
          }
      }
    }
  }
  e.scene.updateMatrixWorld(true);
  e.terrain.traverseVisible((m) => append(m, 0));
  for (const m of e.scene.children)
    if (m.isLOD && m.children[0]?.name.endsWith('-beach-amenities'))
      append(m.children[0], 0);
  // Use the authored close level on the west shore. Its distant silhouette
  // still belongs to the opening panorama, so never render both copies.
  for (const child of e.landmarks.children) {
    const root =
      child === e.siwashRock.holder ? e.siwashRock.levels.high : child;
    if (root === child) root.traverseVisible((m) => append(m, 1));
    else root.traverse((m) => append(m, 1));
  }
  for (const lod of gardens) {
    lod.updateMatrixWorld(true);
    append(lod.children[0], 1);
  }
  let id = 0;
  for (const { district, layers, trees } of cells.values()) {
    const sections = [packForest(trees)];
    const info = layers.map((data) => {
      const count = data.length / 6,
        xyz = [],
        rgb = new Uint8Array(3 * count);
      let scale = 64;
      for (let i = 0; i < data.length; i += 6)
        while (
          Math.max(Math.abs(data[i]), Math.abs(data[i + 2])) * scale >
          32767
        )
          scale /= 2;
      for (let i = 0; i < data.length; i += 6) {
        xyz.push(
          Math.round(data[i] * scale),
          Math.round(data[i + 1] * 64),
          Math.round(data[i + 2] * scale),
        );
        for (let j = 0; j < 3; j++)
          rgb[i / 2 + j] = Math.min(
            255,
            Math.max(0, Math.round(data[i + 3 + j] * 255)),
          );
      }
      const { unique, bytes } = packPositions(xyz, readPositions);
      sections.push(bytes, Buffer.from(rgb));
      return { count, unique, scale };
    });
    const { x, z } = district;
    district.region = writePack(
      folder,
      'region-' + id++,
      { x, z, layers: info, trees: trees.length },
      sections,
    );
  }
}
