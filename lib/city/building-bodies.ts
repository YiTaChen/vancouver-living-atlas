import * as THREE from 'three';
import type { CityEngine } from './engine';
import { rings, project } from './geo';
import { replacedBuilding } from './replaced-buildings';
import { FacadeDetails } from './facade-details';
import { TowerRelief } from './tower-relief';
import {
  harbourTowerForPart,
  harbourTowerGlazing,
  type HarbourTower,
} from './coal-harbour-tower-sources';
import { installArchitectureSurface } from './architecture-material';
import {
  createSkyTrainGuidewayUniforms,
  SKYTRAIN_GUIDEWAY_UNIFORMS_GLSL,
  SKYTRAIN_GUIDEWAY_CONDITION_GLSL,
} from './skytrain-guideway-clearance';
import { selectFlatRoofFinish } from './building-surface-palette';
import {
  getCityMaterialLibrary,
  installCityMaterialLibrary,
} from './material-library';
import {
  planPitchedRoof,
  pitchedRoofTriangles,
  roofFrame,
  type PitchedRoof,
} from './building-roof';
import {
  createProfile,
  facadeTemplates,
  fitBays,
  groundGlazing,
  structureKey,
  summarizeStructures,
  type Part,
  type Profile,
} from './facade-profile';

/** One measured body and one shared facade definition per source structure.
 * All added patterns are representative architecture; source footprints/heights
 * are retained. Parts above a podium keep the same metre-based floor phase. */
export function createBuildingBodies(e: CityEngine) {
  const parts: Part[] = [];
  const prepared: {
    key: string;
    polygon: [number, number][][];
    center: [number, number];
    h: number;
    min: number;
    sourceRoof: unknown;
    sourceDataset: unknown;
    source: object;
    hasSourceHeight: boolean;
    tower?: HarbourTower;
  }[] = [];
  for (const f of e.data.buildings.features) {
    const p = f.properties,
      h = Math.max(2, Number(p.height ?? p.hgt_agl ?? 8)),
      min = Math.max(0, Number(p.minHeight) || 0);
    if (!Number.isFinite(h) || h > 350 || min >= h || replacedBuilding(p))
      continue;
    for (const raw of rings(f)) {
      const polygon = raw.map((r) => r.slice(0, -1).map(project)),
        ring = polygon[0];
      if (ring.length < 3) continue;
      const center: [number, number] = [
        ring.reduce((n, q) => n + q[0], 0) / ring.length,
        ring.reduce((n, q) => n + q[1], 0) / ring.length,
      ];
      const area =
        Math.abs(
          ring.reduce((n, a, i) => {
            const b = ring[(i + 1) % ring.length];
            return n + a[0] * b[1] - b[0] * a[1];
          }, 0),
        ) / 2;
      const key = structureKey(
        p,
        ring
          .map((q) => q.map((n) => n.toFixed(3)).join(','))
          .sort()
          .join(';'),
      );
      parts.push({
        structureId: key,
        heightM: h,
        minHeightM: min,
        footprintAreaM2: area,
        center,
      });
      prepared.push({
        key,
        polygon,
        center,
        h,
        min,
        tower: harbourTowerForPart(p),
        sourceRoof: p.roof,
        sourceDataset: p.source,
        source: p,
        hasSourceHeight: Number.isFinite(Number(p.height ?? p.hgt_agl)),
      });
    }
  }
  const firstByKey = new Map<string, (typeof prepared)[number]>();
  for (const part of prepared)
    if (!firstByKey.has(part.key)) firstByKey.set(part.key, part);
  const structures = summarizeStructures(parts),
    profiles = new Map<string, Profile>(),
    foundations = new Map<string, number>();
  for (const [key, structure] of structures) {
    profiles.set(key, createProfile(structure));
    // Keep the previous foundation datum. Choosing a larger podium for style
    // classification must not lift or lower an existing compound building.
    const first = firstByKey.get(key)!;
    foundations.set(key, e.elevation(...first.center) - 0.4);
  }
  const partCounts = new Map<string, number>();
  for (const part of prepared)
    partCounts.set(part.key, (partCounts.get(part.key) ?? 0) + 1);
  const buildingRoofs = new Map<string, PitchedRoof>();
  for (const part of prepared) {
    if (!part.hasSourceHeight) continue;
    const roof = planPitchedRoof(
      part.polygon,
      part.h,
      part.min,
      part.sourceRoof,
      part.sourceDataset,
      partCounts.get(part.key)!,
    );
    if (roof) buildingRoofs.set(part.key, roof);
  }
  e.data.buildingRoofs = buildingRoofs;
  e.data.flightBuildingVolumes = prepared.map(({ key, polygon, h, min }) => ({
    polygon,
    minY: foundations.get(key)! + min,
    maxY: foundations.get(key)! + h,
  }));
  e.data.buildingProfiles = profiles;
  e.data.buildingFoundations = foundations;
  const positions: number[] = [],
    normals: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    styles: number[] = [],
    layouts: number[] = [],
    tops: number[] = [],
    seeds: number[] = [],
    roofFinishes: number[] = [],
    baseWindows: number[] = [];
  // Vertex spans permit bounded, reversible launch damage without unbatching the city.
  const rocketParts: {
    key: string;
    /** Same stable source identity as the mission collision polygon. */
    polygon: number[][][];
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
    center: [number, number];
    minY: number;
    maxY: number;
    start: number;
    count: number;
  }[] = [];
  for (const { key, polygon, h, min, center, tower } of prepared) {
    const start = positions.length / 3;
    // Normalize the projected copy before choosing facade edges and roof phase.
    // Source feature coordinates remain untouched.
    for (const ring of polygon) {
      const area = ring.reduce((s, p, i) => {
        const q = ring[(i + 1) % ring.length];
        return s + p[0] * q[1] - q[0] * p[1];
      }, 0);
      if (area < 0) ring.reverse();
    }
    const generic = profiles.get(key)!,
      profile = tower
        ? {
            ...facadeTemplates[4],
            wallColor: harbourTowerGlazing[tower],
            seed: generic.seed,
          }
        : generic,
      roofFinish = selectFlatRoofFinish(profile.kind, profile.seed),
      ground = foundations.get(key)!,
      color = new THREE.Color(profile.wallColor),
      roof = buildingRoofs.get(key),
      wallTop = roof?.eaveHeight ?? h,
      frame = roofFrame(polygon[0]),
      roofLayout: [number, number, number, number] = [
        ...frame.axis,
        ...frame.origin,
      ];
    const vertex = (
      x: number,
      y: number,
      z: number,
      nx: number,
      ny: number,
      nz: number,
      u: number,
      v: number,
      layout: readonly [number, number, number, number],
      baseWindow: readonly [number, number] = [0, 0],
    ) => {
      positions.push(x, y, z);
      normals.push(nx, ny, nz);
      const shade = ny > 0.5 ? 0.82 : 1;
      colors.push(color.r * shade, color.g * shade, color.b * shade);
      uv.push(u, v);
      styles.push(profile.styleIndex + (tower ? 0.25 : 0));
      seeds.push(profile.seed);
      roofFinishes.push(roofFinish);
      layouts.push(...layout);
      tops.push(wallTop);
      baseWindows.push(...baseWindow);
    };
    for (const ring of polygon) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i],
          b = ring[(i + 1) % ring.length],
          dx = b[0] - a[0],
          dz = b[1] - a[1],
          length = Math.hypot(dx, dz);
        if (length < 0.01) continue;
        const grid = fitBays(profile, length),
          nx = dz / length,
          nz = -dx / length,
          grades = [0, 0.25, 0.5, 0.75, 1].map(
            (t) =>
              e.data.roadRelief(
                a[0] + dx * t + nx * 0.5,
                a[1] + dz * t + nz * 0.5,
              ) + 1.18,
          ),
          doorBottom = Math.max(...grades) - ground + 0.02,
          baseWindow = groundGlazing(
            profile,
            { minHeightM: min, heightM: wallTop },
            ground,
            grades,
          );
        for (const [x, y, z, u, v] of [
          [a[0], ground + min, a[1], 0, min],
          [b[0], ground + wallTop, b[1], length, wallTop],
          [b[0], ground + min, b[1], length, min],
          [a[0], ground + min, a[1], 0, min],
          [a[0], ground + wallTop, a[1], 0, wallTop],
          [b[0], ground + wallTop, b[1], length, wallTop],
        ])
          vertex(
            x,
            y,
            z,
            nx,
            0,
            nz,
            u,
            v,
            [grid.pitchM, grid.originM, grid.count, min],
            // A representative opaque domestic door panel on one deterministic
            // long wall; it does not create an entrance or alter collision.
            profile.kind === 'domestic-cladding' &&
              min === 0 &&
              i === frame.edge &&
              grid.count > 0 &&
              doorBottom >= 0 &&
              doorBottom + 2.25 < wallTop &&
              Math.max(...grades) - Math.min(...grades) < 0.18
              ? [
                  grid.originM +
                    (Math.floor(grid.count / 2) + 0.5) * grid.pitchM,
                  -1 - doorBottom,
                ]
              : baseWindow,
          );
      }
    }
    if (roof) {
      for (const triangle of pitchedRoofTriangles(roof, ground)) {
        const [a, , b] = triangle.vertices;
        const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
        const grid = fitBays(profile, length);
        for (const [x, y, z] of triangle.vertices) {
          const u = length > 0 ? Math.hypot(x - a[0], z - a[2]) : 0;
          vertex(
            x,
            y,
            z,
            ...triangle.normal,
            triangle.roof ? -1 : u,
            triangle.roof ? -2 : y - ground,
            triangle.roof
              ? roofLayout
              : [grid.pitchM, grid.originM, grid.count, min],
          );
        }
      }
    } else {
      const shapes = polygon.map((r) => r.map((p) => new THREE.Vector2(...p))),
        flat = shapes.flat();
      for (const t of THREE.ShapeUtils.triangulateShape(
        shapes[0],
        shapes.slice(1),
      ))
        for (const i of [t[0], t[2], t[1]])
          vertex(flat[i].x, ground + h, flat[i].y, 0, 1, 0, -1, -1, roofLayout);
    }
    const damageBounds = {
      minX: Infinity,
      maxX: -Infinity,
      minZ: Infinity,
      maxZ: -Infinity,
    };
    for (const [x, z] of polygon[0]) {
      damageBounds.minX = Math.min(damageBounds.minX, x);
      damageBounds.maxX = Math.max(damageBounds.maxX, x);
      damageBounds.minZ = Math.min(damageBounds.minZ, z);
      damageBounds.maxZ = Math.max(damageBounds.maxZ, z);
    }
    rocketParts.push({
      key,
      polygon,
      bounds: damageBounds,
      center,
      minY: ground + min,
      maxY: ground + h,
      start,
      count: positions.length / 3 - start,
    });
  }
  const materialLibrary = getCityMaterialLibrary(e);
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.8,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  material.onBeforeCompile = (s) => {
    s.uniforms.uNight = e.uniforms.night;
    s.uniforms.uSkyTrainReplacement = e.uniforms.skyTrainReplacement ?? {
      value: new THREE.Vector4(-1, 0, 0, 0),
    };
    const guideway = createSkyTrainGuidewayUniforms();
    s.uniforms.uSkyTrainGuidewayFrame =
      e.uniforms.skyTrainGuidewayFrame ?? guideway.skyTrainGuidewayFrame;
    s.uniforms.uSkyTrainGuidewayBounds =
      e.uniforms.skyTrainGuidewayBounds ?? guideway.skyTrainGuidewayBounds;
    s.uniforms.uSkyTrainGuidewayHeight =
      e.uniforms.skyTrainGuidewayHeight ?? guideway.skyTrainGuidewayHeight;
    s.uniforms.uPattern = {
      value: facadeTemplates.map(
        (p) =>
          new THREE.Vector4(
            p.storeyM,
            p.groundStoreyM,
            p.wallRoughness,
            p.glassRoughness,
          ),
      ),
    };
    s.uniforms.uPaneBounds = {
      value: facadeTemplates.map((p) => new THREE.Vector4(...p.pane)),
    };
    s.uniforms.uBrickWeights = {
      value: facadeTemplates.map((p) => p.brickNormalScale),
    };
    s.vertexShader =
      `attribute float aStyle; attribute float aSeed; attribute float aRoofFinish; attribute vec4 aLayout; attribute float aTop; attribute vec2 aBaseWindow;
      varying vec4 vFacade; varying vec4 vLayout; varying float vTop; varying float vRoofFinish; varying vec2 vBaseWindow;\n` +
      s.vertexShader;
    s.vertexShader = s.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvFacade=vec4(uv,aStyle,aSeed);vLayout=aLayout;vTop=aTop;vRoofFinish=aRoofFinish;vBaseWindow=aBaseWindow;',
    );
    s.fragmentShader =
      `uniform float uNight;
      uniform vec4 uSkyTrainReplacement;
      ${SKYTRAIN_GUIDEWAY_UNIFORMS_GLSL}
      uniform vec4 uPattern[${facadeTemplates.length}]; uniform vec4 uPaneBounds[${facadeTemplates.length}]; uniform float uBrickWeights[${facadeTemplates.length}];
      varying vec4 vFacade; varying vec4 vLayout; varying float vTop; varying float vRoofFinish; varying vec2 vBaseWindow;\n` +
      s.fragmentShader;
    s.fragmentShader = s.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      // Replace only the duplicate source station shell while its passenger
      // model is active. Seed and finite world radius jointly retain all
      // neighboring buildings and the ordinary city view outside this service.
      if(uSkyTrainReplacement.w>0.0 && abs(vFacade.w-uSkyTrainReplacement.x)<.1
        && distance(vArchitectureWorld.xz,uSkyTrainReplacement.yz)<uSkyTrainReplacement.w) discard;
      // Preserve the street and upper tower around the elevated guideway.
      // This finite station-frame opening affects only its identified GIS body.
      if(${SKYTRAIN_GUIDEWAY_CONDITION_GLSL}) discard;
      float facadePane=0.0, facadeLit=0.0, facadeNormal=0.0;
      vec3 architectureGlassReflection=vec3(0.0);
      vec3 facadeLamp=vec3(0.0);
      int facadeStyle=int(clamp(floor(vFacade.z+.5),0.0,${facadeTemplates.length - 1}.0));
      vec4 pattern=uPattern[facadeStyle], bounds=uPaneBounds[facadeStyle];
      // Original metre-scale PBR surfaces share one atlas with street details.
      // Keep the existing pane layout and geographic body; only surfacing changes.
      float citySlot=facadeStyle==0?0.0:(facadeStyle==1?1.0:(facadeStyle==5?3.0:2.0));
      vec2 cityMetres=vFacade.xy;
      if(vFacade.x<0.0){
        citySlot=vFacade.y< -1.5?4.0:7.0;
        cityMetres=vec2(dot(vArchitectureWorld.xz,vLayout.xy),dot(vArchitectureWorld.xz,vec2(-vLayout.y,vLayout.x)))-vLayout.zw;
      }
      CitySurface cityFinish=citySurface(citySlot,cityMetres);
      if(vFacade.x>=0.0){
        vec2 cell=vec2((vFacade.x-vLayout.y)/vLayout.x,(vFacade.y-pattern.y)/pattern.x);
        vec2 grid=fract(cell), aa=max(fwidth(cell)*.8,vec2(.003));
        vec2 cellId=floor(cell);
        float bottom=pattern.y+(cellId.y+bounds.z)*pattern.x;
        float top=pattern.y+(cellId.y+bounds.w)*pattern.x;
        float valid=step(0.0,cellId.x)*step(cellId.x,vLayout.z-1.0)*step(0.0,cellId.y)*step(vLayout.w-.001,bottom)*step(top,vTop+.001);
        facadePane=(smoothstep(bounds.x-aa.x,bounds.x+aa.x,grid.x)-smoothstep(bounds.y-aa.x,bounds.y+aa.x,grid.x))
          *(smoothstep(bounds.z-aa.y,bounds.z+aa.y,grid.y)-smoothstep(bounds.w-aa.y,bounds.w+aa.y,grid.y))*valid;
        float groundAA=max(fwidth(vFacade.y)*.8,.008);
        float lowerPane=(smoothstep(.08-aa.x,.08+aa.x,grid.x)-smoothstep(.92-aa.x,.92+aa.x,grid.x))
          *(smoothstep(vBaseWindow.x-groundAA,vBaseWindow.x+groundAA,vFacade.y)-smoothstep(vBaseWindow.y-groundAA,vBaseWindow.y+groundAA,vFacade.y))
          *step(.1,vBaseWindow.y-vBaseWindow.x)*step(0.0,cellId.x)*step(cellId.x,vLayout.z-1.0);
        // Blend towards the actual glazed area as bays approach a pixel.
        // Take derivatives before fract() so each edge has the same footprint.
        float bayDetail=1.0-smoothstep(.14,.64,max(aa.x,aa.y));
        float glazedArea=(bounds.y-bounds.x)*(bounds.w-bounds.z);
        facadePane=max(mix(valid*glazedArea,facadePane,bayDetail),lowerPane);
        if(facadeStyle==5 && vBaseWindow.y<-.5){
          float entryBay=floor((vBaseWindow.x-vLayout.y)/vLayout.x);
          facadePane*=1.0-step(abs(cellId.x-entryBay),.1)*step(abs(cellId.y),.1);
        }
        // Interpolating even a constant large integer can introduce small
        // rounding errors. Quantize before hashing to avoid flickering rooms.
        float buildingSeed=floor(vFacade.w+.5);
        vec2 orientation=floor(vArchitectureNormal.xz*11.0+.5);
        float variation=architectureHash(cellId+buildingSeed+orientation);
        // The representative building palette owns both hue and reflectance.
        // Authored maps provide variation around their catalogue mean, so the
        // finish is applied once instead of replacing every wall's brightness.
        vec3 wall=diffuseColor.rgb*cityFinish.color/max(uCityAverageColor[int(citySlot)],vec3(.025));
        wall*=mix(.94,1.06,mod(buildingSeed,29.0)/28.0);
        // Keep the mapped Coal Harbour tower tints in the final glass, even
        // on quality tiers where the near-field physical frames are absent.
        vec3 glazingTint=(vFacade.z-float(facadeStyle))>.1
          ? clamp(diffuseColor.rgb*1.65+vec3(.28),vec3(.55),vec3(1.13))
          : mix(vec3(.71,.93,.95),vec3(.87,.93,1.06),mod(buildingSeed,7.0)/6.0);
        facadeNormal=uBrickWeights[facadeStyle]*(1.0-facadePane);
      }
    `,
    );
    s.fragmentShader = s.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
      roughnessFactor=mix(cityFinish.roughness,pattern.w,facadePane);`,
    );
    s.fragmentShader = s.fragmentShader.replace(
      '#include <metalnessmap_fragment>',
      `#include <metalnessmap_fragment>
      metalnessFactor=mix(cityFinish.metalness,.18,facadePane);`,
    );
    s.fragmentShader = s.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `
      normal=citySurfaceNormal(cityFinish,-vViewPosition,normal,.72*(1.0-facadePane));`,
    );
    s.fragmentShader = s.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      totalEmissiveRadiance+=facadeLamp*facadeLit;`,
    );
    installArchitectureSurface(s, e.uniforms);
    installCityMaterialLibrary(s, materialLibrary);
  };
  material.customProgramCacheKey = () =>
    'atlas-city-bodies-pbr-v4-station-replacement-guideway-street-pilot-v1-harbour-towers-glazing-v2';
  const geometry = e.geometry(positions, normals, colors, uv);
  geometry.setAttribute('aStyle', new THREE.Float32BufferAttribute(styles, 1));
  geometry.setAttribute(
    'aRoofFinish',
    new THREE.Float32BufferAttribute(roofFinishes, 1),
  );
  geometry.setAttribute(
    'aLayout',
    new THREE.Float32BufferAttribute(layouts, 4),
  );
  geometry.setAttribute('aTop', new THREE.Float32BufferAttribute(tops, 1));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  geometry.setAttribute(
    'aBaseWindow',
    new THREE.Float32BufferAttribute(baseWindows, 2),
  );
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Measured building bodies with shared facade profiles';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  e.buildings.add(mesh);
  e.data.rocketBuildingParts = rocketParts;
  e.data.rocketBuildingMesh = mesh;
  e.stats.buildings = prepared.length;
  const relief = e.compatibleGraphics
    ? undefined
    : new TowerRelief(prepared, profiles, foundations, e.uniforms.night);
  if (relief) mesh.add(relief.root);
  e.facadeDetails = new FacadeDetails(e, foundations, relief);
}
