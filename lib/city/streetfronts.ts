import { finishSteps } from './startup-steps';
import { CITY_REGION_SELECTORS } from './region-rules';
import * as THREE from 'three';
import { getCityMaterialLibrary } from './material-library';
import { cityReliefMaterial } from './city-surface-material';
import { replacedBuilding } from './replaced-buildings';
import type { CityEngine } from './engine';
import type { Feature } from './types';
import {
  StreetscapeKit,
  type StreetBaySource,
  type StreetBayLoader,
} from './streetscape-kit';
import { streetBayCell, streetBayThreshold } from './streetscape-placement';
import {
  createShopIdentityMaterial,
  createShopPanelBatch,
  shopIdentityFor,
  type ShopPanel,
} from './shopfront-identity';
import { project, rings, hash, inPolygon } from './geo';
import { GroundSurfaceIndex } from './ground-surface';
import { heritageFrontage, type HeritageOpening } from './heritage-frontage';
import {
  fitBays,
  fitEntrance,
  windowBounds,
  windowRows,
  hashId,
  type Profile,
} from './facade-profile';
// Original architectural embellishments for the close-view Gastown corridor.
// These are representative street detail, not claims about current businesses.
export function createStreetfronts(e: CityEngine, loader?: StreetBayLoader) {
  return finishSteps(frontageSteps(e, loader));
}
export function* frontageSteps(e: CityEngine, loader?: StreetBayLoader) {
  type Fallback = StreetBaySource & {
    handles: {
      mesh: THREE.InstancedMesh;
      index: number;
      matrix: THREE.Matrix4;
    }[];
  };
  const sources: Fallback[] = [];
  const approaches: { x: number; z: number; yaw: number }[] = [];
  let activeSource: Fallback | undefined;
  const hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  const batches = new Map<
    string,
    {
      instances: {
        values: number[];
        color: number;
        surface: number;
        source?: Fallback;
      }[];
    }
  >();
  const box = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    color: number,
    surface = 1,
  ) => {
    // All opaque relief has the same surface response. Per-instance colors
    // retain each finish without one draw per finish in every spatial cell.
    const key = streetBayCell(x, z);
    if (!batches.has(key)) batches.set(key, { instances: [] });
    batches.get(key)!.instances.push({
      values: [w, h, d, x, y, z, yaw],
      color,
      surface,
      source: activeSource,
    });
  };
  const signBatches = new Map<string, (ShopPanel & { source?: Fallback })[]>();
  const sidewalkMeshes: THREE.Mesh[] = [];
  e.roads.traverse((o) => {
    if (
      o instanceof THREE.Mesh &&
      o.userData.walkSurface &&
      !o.userData.asphaltSurface
    )
      sidewalkMeshes.push(o);
  });
  const sidewalks = yield* GroundSurfaceIndex.createSteps(sidewalkMeshes),
    profiles = e.data.buildingProfiles as Map<string, Profile>,
    foundations = e.data.buildingFoundations as Map<string, number>;
  let featureIndex = 0;
  for (const f of e.data.buildings.features) {
    if (++featureIndex % 64 === 0) yield;
    if (
      replacedBuilding(f.properties) ||
      !CITY_REGION_SELECTORS.heritageStreetfrontHeight(
        f.properties.height,
        f.properties.minHeight,
      )
    )
      continue;
    const key = String(
      f.properties.structureId ?? f.properties.buildingId ?? f.properties.id,
    );
    for (const polygon of rings(f)) {
      const ring = polygon[0].slice(0, -1).map(project),
        center = ring.reduce(
          (a, p) => [a[0] + p[0] / ring.length, a[1] + p[1] / ring.length],
          [0, 0],
        );
      if (
        !CITY_REGION_SELECTORS.heritageStreetfrontRegion(
          center as [number, number],
          key,
        )
      )
        continue;
      const area = ring.reduce((s, a, i) => {
        const b = ring[(i + 1) % ring.length];
        return s + a[0] * b[1] - b[0] * a[1];
      }, 0);
      if (area < 0) ring.reverse();
      const ground = foundations.get(key),
        profile = profiles.get(key);
      if (ground === undefined || !profile || profile.kind !== 'heritage-brick')
        continue;
      const extent = { minHeightM: 0, heightM: Number(f.properties.height) };
      for (let i = 0; i < ring.length; i++) {
        activeSource = undefined;
        const a = ring[i],
          b = ring[(i + 1) % ring.length],
          len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 9 || len > 75) continue;
        const dx = (b[0] - a[0]) / len,
          dz = (b[1] - a[1]) / len,
          nx = dz,
          nz = -dx,
          yaw = Math.atan2(nx, nz);
        // Physical surrounds use the same pane boundaries as the body shader.
        const grid = fitBays(profile, len);
        const acceptedOpenings: HeritageOpening[] = [];
        for (let bay = 0; bay < grid.count; bay++)
          for (const row of windowRows(profile, extent)) {
            const pane = windowBounds(profile, grid, bay, row),
              u = (pane.left + pane.right) / 2,
              y = (pane.bottom + pane.top) / 2,
              w = pane.right - pane.left,
              h = pane.top - pane.bottom,
              x = a[0] + dx * u + nx * 0.1,
              z = a[1] + dz * u + nz * 0.1;
            box(
              w + 0.24,
              0.15,
              0.24,
              x,
              ground + pane.top + 0.055,
              z,
              yaw,
              0xb5aa94,
            );
            box(
              w + 0.34,
              0.2,
              0.32,
              x,
              ground + pane.bottom - 0.07,
              z,
              yaw,
              0xbeb099,
            );
            for (const sign of [-1, 1])
              box(
                0.12,
                h + 0.06,
                0.2,
                x + dx * (w / 2 + 0.035) * sign,
                ground + y,
                z + dz * (w / 2 + 0.035) * sign,
                yaw,
                0xa89d88,
              );
          }
        box(
          len,
          0.4,
          0.6,
          (a[0] + b[0]) / 2 + nx * 0.15,
          ground + f.properties.height - 0.3,
          (a[1] + b[1]) / 2 + nz * 0.15,
          yaw,
          0xbdb298,
        );
        for (let u = 4; u < len - 3; u += 8) {
          const x = a[0] + dx * u,
            z = a[1] + dz * u;
          const jambs = [-2.45, 0, 2.45].map((t) => {
            const px = x + dx * t + nx * 0.5,
              pz = z + dz * t + nz * 0.5;
            if (e.waterWorld.solidAt(px, pz)) return null;
            return sidewalks.sample(px, pz, e.elevation(px, pz) + 1.18) ?? null;
          }) as [number | null, number | null, number | null];
          const entry = fitEntrance(profile, extent, ground, jambs);
          if (!entry) continue;
          approaches.push({ x, z, yaw });
          acceptedOpenings.push({ center: u, threshold: entry.thresholdY });
          const threshold = streetBayThreshold(
            profile,
            extent.heightM,
            0,
            ground,
            jambs,
          );
          const identity = shopIdentityFor(`${key}:${i}:${u}`);
          activeSource = undefined;
          if (!e.compatibleGraphics && threshold !== null) {
            const source: Fallback = {
              id: sources.length,
              identity,
              placement: {
                asset: 'heritage-shop-bay',
                x: x + nx * 0.015,
                y: threshold,
                z: z + nz * 0.015,
                yaw,
              },
              handles: [],
              setDetailed(detailed) {
                for (const { mesh, index, matrix } of source.handles) {
                  mesh.setMatrixAt(index, detailed ? hiddenMatrix : matrix);
                  mesh.instanceMatrix.needsUpdate = true;
                }
              },
            };
            sources.push(source);
            activeSource = source;
          }
          const side = hash(profile.seed + u) > 0.5 ? 0x43564e : 0x624737,
            middle = (entry.thresholdY + entry.headY) / 2;
          box(
            4.8,
            entry.heightM,
            0.18,
            x + nx * 0.15,
            middle,
            z + nz * 0.15,
            yaw,
            0x243b40,
            -1,
          );
          for (const t of [-2.45, 0, 2.45])
            box(
              0.1,
              entry.heightM,
              0.23,
              x + dx * t + nx * 0.28,
              middle,
              z + dz * t + nz * 0.28,
              yaw,
              0x31433f,
              6,
            );
          box(
            4.95,
            0.11,
            0.32,
            x + nx * 0.2,
            entry.thresholdY + 0.02,
            z + nz * 0.2,
            yaw,
            0x837d6d,
          );
          // A compact fascia fits below the first upper window, including slopes.
          box(
            5.25,
            0.14,
            1.3,
            x + nx * 0.6,
            entry.headY + 0.07,
            z + nz * 0.6,
            yaw,
            side,
            6,
          );
          box(
            5.25,
            0.3,
            0.12,
            x + nx * 1.2,
            entry.headY - 0.1,
            z + nz * 1.2,
            yaw,
            side,
            6,
          );
          const signKey = streetBayCell(x, z);
          if (!signBatches.has(signKey)) signBatches.set(signKey, []);
          const panel = (
            role: ShopPanel['role'],
            along: number,
            y: number,
            depth: number,
            width: number,
            height: number,
          ) => {
            const sign = new THREE.Object3D();
            sign.rotation.y = yaw;
            sign.position.set(
              x + dx * along + nx * depth,
              y,
              z + dz * along + nz * depth,
            );
            sign.scale.set(width, height, 1);
            sign.updateMatrix();
            signBatches.get(signKey)!.push({
              matrix: sign.matrix.clone(),
              source: activeSource,
              identity,
              role,
            });
          };
          panel('fascia', 0, entry.headY - 0.1, 1.271, 3.9, 0.29);
          // Painted display/backing replaces the flat fallback glazing only;
          // the existing jambs and window frame stay in front of these planes.
          panel('display', -1.23, middle, 0.245, 2.18, entry.heightM - 0.18);
          panel('notice', 1.23, middle, 0.245, 2.18, entry.heightM - 0.18);
        }
        // These finishes belong to the parent facade and survive the bay's
        // fallback/GLB switch. Pavement validation forbids dressing party walls
        // or inventing a sill/step across a missing or steep sidewalk segment.
        activeSource = undefined;
        const relief = heritageFrontage(
          len,
          ground,
          profile,
          extent,
          acceptedOpenings,
          (u) => {
            const px = a[0] + dx * u + nx * 0.3,
              pz = a[1] + dz * u + nz * 0.3;
            if (e.waterWorld.solidAt(px, pz)) return null;
            return sidewalks.sample(px, pz, e.elevation(px, pz) + 1.18) ?? null;
          },
        );
        for (const part of relief)
          box(
            part.width,
            part.height,
            part.depth,
            a[0] + dx * part.u + nx * part.offset,
            part.y,
            a[1] + dz * part.u + nz * part.offset,
            yaw,
            part.color,
          );
        // Slender timber sashes turn the large flat upper panes into readable
        // human-scale windows. Existing stone surrounds stay in the same place.
        if (acceptedOpenings.length)
          for (let bay = 0; bay < grid.count; bay++)
            for (const row of windowRows(profile, extent)) {
              const pane = windowBounds(profile, grid, bay, row),
                u = (pane.left + pane.right) / 2,
                x = a[0] + dx * u + nx * 0.046,
                z = a[1] + dz * u + nz * 0.046,
                color = profile.seed % 2 ? 0x605e50 : 0x71715d;
              box(
                0.045,
                pane.top - pane.bottom,
                0.07,
                x,
                ground + (pane.bottom + pane.top) / 2,
                z,
                yaw,
                color,
                6,
              );
              box(
                pane.right - pane.left,
                0.065,
                0.07,
                x,
                ground + pane.bottom + (pane.top - pane.bottom) * 0.56,
                z,
                yaw,
                color,
                6,
              );
            }
      }
    }
  }
  yield;
  const detailTransform = new THREE.Object3D();
  let detailMaterial: THREE.MeshStandardMaterial | undefined;
  const detailColor = new THREE.Color();
  for (const { instances } of batches.values()) {
    // Keep unfinished cells CPU-only. If the generator is cancelled at a
    // yield, every existing GPU resource already belongs to the city.
    const surfaces = new Float32Array(instances.length);
    const sizes = new Float32Array(instances.length * 3);
    const colors = new Float32Array(instances.length * 3);
    const matrices = new Float32Array(instances.length * 16);
    const handles: {
      source: Fallback;
      index: number;
      matrix: THREE.Matrix4;
    }[] = [];
    for (let i = 0; i < instances.length; i++) {
      if (i && i % 512 === 0) yield;
      const { values, surface, color, source } = instances[i];
      const [w, h, d, x, y, z, yaw] = values;
      surfaces[i] = surface;
      sizes[i * 3] = w;
      sizes[i * 3 + 1] = h;
      sizes[i * 3 + 2] = d;
      detailTransform.position.set(x, y, z);
      detailTransform.scale.set(w, h, d);
      detailTransform.rotation.set(0, yaw, 0);
      detailTransform.updateMatrix();
      matrices.set(detailTransform.matrix.elements, i * 16);
      detailColor.setHex(color).toArray(colors, i * 3);
      if (source)
        handles.push({
          source,
          index: i,
          matrix: detailTransform.matrix.clone(),
        });
    }
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    geometry.setAttribute(
      'aReliefSurface',
      new THREE.InstancedBufferAttribute(surfaces, 1),
    );
    geometry.setAttribute(
      'aReliefSize',
      new THREE.InstancedBufferAttribute(sizes, 3),
    );
    // Three initializes each instance to identity. Supply our final buffers
    // directly so thousands of matrices are written only once per cell.
    detailMaterial ??= cityReliefMaterial(getCityMaterialLibrary(e));
    const mesh = new THREE.InstancedMesh(geometry, detailMaterial, 0);
    mesh.instanceMatrix = new THREE.InstancedBufferAttribute(matrices, 16);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
    mesh.count = instances.length;
    mesh.name = 'Gastown heritage facade relief';
    mesh.userData.heritageRelief = true;
    for (const { source, index, matrix } of handles)
      source.handles.push({ mesh, index, matrix });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    const lod = new THREE.LOD();
    lod.position.copy(mesh.boundingSphere!.center);
    mesh.position.copy(lod.position).negate();
    lod.addLevel(mesh, 0);
    lod.addLevel(new THREE.Group(), 900);
    e.landmarks.add(lod);
    yield;
  }
  const identityMaterial = createShopIdentityMaterial(
    document.createElement('canvas'),
  );
  e.extraTextures.add(identityMaterial.map!);
  for (const instances of signBatches.values()) {
    const mesh = createShopPanelBatch(instances, identityMaterial);
    instances.forEach(({ matrix, source }, index) => {
      source?.handles.push({ mesh, index, matrix });
    });
    mesh.computeBoundingSphere();
    e.landmarks.add(mesh);
    yield;
  }
  // Modern entries use the same measured wall and pavement tests. Their opaque
  // shallow back panel covers the body shader's generic ground glazing. There
  // is no old physical shop to hide on these non-heritage edges.
  yield;
  const modernLocations = new Set<string>();
  for (const feature of e.compatibleGraphics ? [] : e.data.buildings.features) {
    if (++featureIndex % 64 === 0) yield;
    const p = feature.properties,
      height = Number(p.height);
    if (replacedBuilding(p) || p.minHeight > 0 || height < 18 || height > 180)
      continue;
    const key = String(p.structureId ?? p.buildingId ?? p.id);
    const foundation = foundations.get(key),
      profile = profiles.get(key);
    if (
      foundation === undefined ||
      !profile ||
      profile.kind === 'heritage-brick'
    )
      continue;
    for (const polygon of rings(feature)) {
      const ring = polygon[0].slice(0, -1).map(project);
      const signedArea = ring.reduce((sum, a, i) => {
        const b = ring[(i + 1) % ring.length];
        return sum + a[0] * b[1] - b[0] * a[1];
      }, 0);
      if (signedArea < 0) ring.reverse();
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i],
          b = ring[(i + 1) % ring.length];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (length < 9 || length > 75) continue;
        const dx = (b[0] - a[0]) / length,
          dz = (b[1] - a[1]) / length;
        const nx = dz,
          nz = -dx;
        // Stable source edge identity: select at most one bay, preferring the
        // center. A blocked/set-back center may have real pavement at a quarter.
        const location = `${Math.round(((a[0] + b[0]) / 2) * 10)},${Math.round(((a[1] + b[1]) / 2) * 10)}`;
        if (modernLocations.has(location)) continue;
        let accepted: { x: number; z: number; threshold: number } | undefined;
        for (const fraction of [0.5, 0.25, 0.75]) {
          const u = length * fraction;
          if (u < 1.8 || u > length - 1.8) continue;
          const x = a[0] + dx * u,
            z = a[1] + dz * u;
          const grades = [-1.625, 0, 1.625].map((offset) => {
            const px = x + dx * offset + nx * 0.55,
              pz = z + dz * offset + nz * 0.55;
            if (e.waterWorld.solidAt(px, pz)) return null;
            return sidewalks.sample(px, pz, e.elevation(px, pz) + 1.18) ?? null;
          });
          const threshold = streetBayThreshold(
            profile,
            height,
            0,
            foundation,
            grades,
          );
          const tipX = x + nx * 1.75,
            tipZ = z + nz * 1.75;
          if (
            threshold === null ||
            e.waterWorld.solidAt(tipX, tipZ) ||
            sidewalks.sample(tipX, tipZ, threshold) === undefined
          )
            continue;
          accepted = { x, z, threshold };
          break;
        }
        if (!accepted) continue;
        const { x, z, threshold } = accepted;
        approaches.push({ x, z, yaw: Math.atan2(nx, nz) });
        modernLocations.add(location);
        sources.push({
          id: sources.length,
          handles: [],
          placement: {
            asset: 'modern-lobby-bay',
            x: x + nx * 0.015,
            y: threshold,
            z: z + nz * 0.015,
            yaw: Math.atan2(nx, nz),
          },
          setDetailed() {
            /* Generic body glazing remains behind the relief. */
          },
        });
      }
    }
  }
  e.data.streetFrontageApproaches = [
    ...new Map(
      approaches.map((approach) => [
        `${approach.x.toFixed(2)}:${approach.z.toFixed(2)}:${approach.yaw.toFixed(3)}`,
        approach,
      ]),
    ).values(),
  ];
  yield;
  // Gastown's steam clock, positioned from its map location. Original clock-face art.
  const [cx, cz] = project([-123.10865, 49.28443]),
    ground = e.elevation(cx, cz) + 1.3,
    g = new THREE.Group();
  g.position.set(cx, ground, cz);
  const add = (geom: THREE.BufferGeometry, color: number, y: number) => {
    const m = new THREE.Mesh(
      geom,
      new THREE.MeshStandardMaterial({
        color,
        metalness: 0.25,
        roughness: 0.52,
      }),
    );
    m.position.y = y;
    m.castShadow = true;
    g.add(m);
    return m;
  };
  add(new THREE.BoxGeometry(1.5, 0.38, 1.5), 0x88877b, 0.19);
  add(new THREE.BoxGeometry(0.96, 3.2, 0.96), 0x284334, 1.98);
  add(new THREE.BoxGeometry(1.24, 0.25, 1.24), 0xb6a673, 3.68);
  add(new THREE.BoxGeometry(1.02, 1.25, 1.02), 0x455743, 4.4);
  add(new THREE.ConeGeometry(0.89, 0.65, 4), 0x3a5745, 5.32);
  add(new THREE.CylinderGeometry(0.07, 0.09, 0.7, 6), 0xb5a772, 5.96);
  const face = document.createElement('canvas');
  face.width = 256;
  face.height = 256;
  const fc = face.getContext('2d')!;
  fc.fillStyle = '#e8e1bd';
  fc.beginPath();
  fc.arc(128, 128, 117, 0, Math.PI * 2);
  fc.fill();
  fc.strokeStyle = '#605d3e';
  fc.lineWidth = 7;
  fc.stroke();
  fc.fillStyle = '#2d3b32';
  fc.font = '22px Georgia';
  fc.textAlign = 'center';
  fc.textBaseline = 'middle';
  for (let i = 1; i <= 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    fc.fillText(String(i), 128 + Math.sin(a) * 88, 128 - Math.cos(a) * 88);
  }
  fc.lineWidth = 6;
  fc.beginPath();
  fc.moveTo(128, 128);
  fc.lineTo(128, 49);
  fc.moveTo(128, 128);
  fc.lineTo(184, 142);
  fc.stroke();
  const tex = new THREE.CanvasTexture(face);
  tex.colorSpace = THREE.SRGBColorSpace;
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(0.85, 0.85),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }),
    );
    m.rotation.y = (i * Math.PI) / 2;
    m.position.set(
      Math.sin((i * Math.PI) / 2) * 0.516,
      4.42,
      Math.cos((i * Math.PI) / 2) * 0.516,
    );
    g.add(m);
  }
  e.landmarks.add(g);
  return e.compatibleGraphics
    ? null
    : new StreetscapeKit(e, sources, loader, identityMaterial);
}

/** Modest original rooftop plant, placed strictly inside each measured footprint. */
export function createRoofDetails(e: CityEngine) {
  for (const _ of roofDetailSteps(e)) {
    /* Synchronous compatibility for geometry audits. */
  }
}
export function* roofDetailSteps(
  e: CityEngine,
): Generator<void, void, unknown> {
  const boxes: {
      x: number;
      y: number;
      z: number;
      w: number;
      h: number;
      d: number;
      seed: number;
    }[] = [],
    highest = new Map<string, Feature>();
  for (const f of e.data.buildings.features) {
    yield;
    if (replacedBuilding(f.properties)) continue;
    const key = String(
      f.properties.structureId ?? f.properties.buildingId ?? f.properties.id,
    );
    const previous = highest.get(key);
    if (!previous || previous.properties.height < f.properties.height)
      highest.set(key, f);
  }
  for (const [key, f] of highest) {
    yield;
    const height = f.properties.height,
      foundation = (e.data.buildingFoundations as Map<string, number>).get(key),
      seed = hashId(key) % 4096;
    if (foundation === undefined) continue;
    if (height < 8 || height > 180) continue;
    for (const p of rings(f)) {
      const poly = p.map((r) => r.map(project)),
        r = poly[0],
        cx = r.reduce((s, p) => s + p[0], 0) / r.length,
        cz = r.reduce((s, p) => s + p[1], 0) / r.length;
      if (
        ![
          [cx - 3, cz - 3],
          [cx + 3, cz - 3],
          [cx + 3, cz + 3],
          [cx - 3, cz + 3],
        ].every((p) => inPolygon(p, poly))
      )
        continue;
      boxes.push({
        x: cx,
        y: foundation + height,
        z: cz,
        w: 2.3 + hash(seed) * 2,
        h: 1.2 + hash(seed + 5) * 1.5,
        d: 2.1 + hash(seed + 7) * 2,
        seed,
      });
    }
  }
  const body = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0x838d8c, roughness: 0.8 }),
      boxes.length,
    ),
    vents = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.5, 0.5, 0.16, 10),
      new THREE.MeshStandardMaterial({ color: 0x384b50, roughness: 0.85 }),
      boxes.length,
    ),
    obj = new THREE.Object3D();
  let attached = false;
  try {
    for (const [i, b] of boxes.entries()) {
      if (i % 64 === 0) yield;
      obj.rotation.set(0, -0.78, 0);
      obj.position.set(b.x, b.y + b.h / 2, b.z);
      obj.scale.set(b.w, b.h, b.d);
      obj.updateMatrix();
      body.setMatrixAt(i, obj.matrix);
      obj.position.y = b.y + b.h + 0.08;
      obj.scale.set(Math.min(b.w, b.d) * 0.65, 1, Math.min(b.w, b.d) * 0.65);
      obj.updateMatrix();
      vents.setMatrixAt(i, obj.matrix);
    }
    body.castShadow = true;
    body.receiveShadow = true;
    e.buildings.add(body, vents);
    attached = true;
  } finally {
    if (!attached) {
      for (const mesh of [body, vents]) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        mesh.dispose();
      }
    }
  }
}
