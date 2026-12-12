import * as THREE from 'three';
import { fitBays, type Profile } from './facade-profile';
import { inPolygon } from './geo';

type Source = {
  key: string;
  polygon: [number, number][][];
  h: number;
  min: number;
  center: [number, number];
  tower?: unknown;
  source: object;
};
type Volume = {
  part: Source;
  ground: number;
  height: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
};
type Edge = {
  x: number;
  z: number;
  ux: number;
  uz: number;
};
type Run = {
  x: number;
  y: number;
  z: number;
  ux: number;
  uz: number;
  width: number;
  height: number;
  depth: number;
  tint: number;
  lit: boolean;
};
type District = {
  decks: Run[];
  primary: Run[];
  fine: Run[];
  bounds: THREE.Box3;
};
type Batch = {
  mesh: THREE.InstancedMesh;
  bounds: THREE.Box3;
  main: number;
  full: number;
};
const silver = [0xd5d6d1, 0xe0ddd1, 0xc2cccc, 0xd9d3c4, 0xcdcec7];
const trim = [0x59686e, 0x596262, 0x56585c, 0x8f7761, 0x46555c];
const glass = [0x769b97, 0x779aaf, 0x637985, 0x939d95, 0x8b7966];

/** Test the whole projected run in wall space. Point probes alone can miss
 * very narrow setbacks on the adjoining City survey parts. */
function overlaps(
  edge: Edge,
  from: number,
  to: number,
  depth: number,
  volume: Volume,
) {
  const { x, z, ux, uz } = edge;
  const ring = volume.part.polygon[0];
  const dx = x + ux * (from + to) * 0.5 + uz * depth * 0.5;
  const dz = z + uz * (from + to) * 0.5 - ux * depth * 0.5;
  if (inPolygon([dx, dz], volume.part.polygon)) return true;
  const a = ring[ring.length - 1];
  let u = (a[0] - x) * ux + (a[1] - z) * uz,
    v = (a[0] - x) * uz - (a[1] - z) * ux;
  for (const b of ring) {
    const nextU = (b[0] - x) * ux + (b[1] - z) * uz,
      nextV = (b[0] - x) * uz - (b[1] - z) * ux;
    if (
      Math.max(v, nextV) > 0.025 &&
      Math.min(v, nextV) < depth &&
      Math.max(u, nextU) > from &&
      Math.min(u, nextU) < to
    ) {
      // Clip the segment at the outside face and the back of the projection.
      const slope = Math.abs(nextV - v) < 1e-9 ? 0 : (nextU - u) / (nextV - v);
      const lo = u + (Math.max(0.025, Math.min(v, nextV)) - v) * slope;
      const hi = u + (Math.min(depth, Math.max(v, nextV)) - v) * slope;
      if (
        Math.abs(nextV - v) < 1e-9 ||
        (Math.max(lo, hi) > from && Math.min(lo, hi) < to)
      )
        return true;
    }
    u = nextU;
    v = nextV;
  }
  return false;
}

function buildFaces(
  part: Volume,
  neighbours: Volume[],
  profile: Profile,
  cell: District,
) {
  const {
    ground,
    part: { polygon, min, h },
  } = part;
  const ring = polygon[0],
    seed = profile.seed;
  const light = silver[seed % silver.length],
    dark = trim[(seed >> 3) % trim.length];
  const residential =
    profile.balconies ||
    (profile.styleIndex === 2 ? seed % 5 === 0 : seed % 7 === 2);
  const row = profile.storeyM,
    datum = profile.groundStoreyM;
  const cap = seed % 4 === 0 ? 0.78 : 0.47;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length],
      dx = b[0] - a[0],
      dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (length < 2.4 || length > 132) continue;
    // Exterior rings have already been normalized by createBuildingBodies.
    const ux = dx / length,
      uz = dz / length,
      edge = { x: a[0], z: a[1], ux, uz };
    const clearFrom = (from: number, to: number, depth: number) => {
      let y = min;
      for (const other of neighbours) {
        if (other.height <= ground + y) continue;
        if (overlaps(edge, from, to, depth, other))
          y = other.height - ground + 0.2;
      }
      return y;
    };
    const add = (
      list: Run[],
      from: number,
      to: number,
      low: number,
      high: number,
      depth: number,
      tint: number,
      lit = false,
    ) => {
      if (to - from < 0.065 || high - low < 0.065) return;
      const u = (from + to) * 0.5,
        v = depth * 0.5 - 0.035;
      list.push({
        x: a[0] + ux * u + uz * v,
        z: a[1] + uz * u - ux * v,
        y: ground + (low + high) * 0.5,
        ux,
        uz,
        width: to - from,
        height: high - low,
        depth,
        tint,
        lit,
      });
    };
    // Project the eaves outward but keep the measured roof and its HVAC clear.
    const copingDepth = seed % 3 === 0 ? 0.96 : 0.57;
    const stop = clearFrom(0.025, length - 0.025, copingDepth);
    if (stop < h - cap - 0.32) {
      add(
        cell.primary,
        0.025,
        length - 0.025,
        h - cap,
        h - 0.024,
        copingDepth,
        light,
        h >= 52 && seed % 5 === 1,
      );
      add(
        cell.fine,
        0.065,
        length - 0.065,
        h - cap - 0.32,
        h - cap,
        0.38,
        dark,
      );
    }
    if (length < 5.6 || h - min < 9) continue;
    const grid = fitBays(profile, length);
    const pitch = grid.pitchM,
      count = grid.count;
    const bay = (n: number) => grid.originM + n * pitch;
    const key = seed + i * 7;
    const edgeTerrace =
      residential && count >= 2 && (key % 4 !== 0 || length > 19);
    // Project across whole bays, with alternating corner / centre stacks
    // and taller, terraced penthouses. No rails extend into a higher setback.
    if (edgeTerrace) {
      const bays = Math.min(count, seed % 4 === 1 ? 5 : seed % 4 === 3 ? 3 : 2);
      const first =
        key % 3 === 0
          ? Math.floor((count - bays) * 0.5)
          : key % 3 === 1
            ? count - bays
            : 0;
      const starts =
        first === 0 && count >= bays * 2 + 2 ? [0, count - bays] : [first];
      for (const start of starts) {
        const low = bay(start) + 0.08,
          high = bay(start + bays) - 0.08;
        const depth = 1.46 + 0.14 * (seed % 4);
        const floor = clearFrom(low, high, depth + 0.18);
        const begin = Math.max(2, Math.ceil((floor + 0.15 - datum) / row));
        const end = Math.floor((h - 2.35 - datum) / row);
        for (let j = begin; j <= end; j++) {
          const y = datum + j * row;
          const stepped =
            seed % 4 === 1 && j % 6 >= 3 && bays > 2 ? 0.25 * pitch : 0;
          add(
            cell.decks,
            low + stepped,
            high - stepped,
            y - 0.13,
            y + 1.1,
            depth + (j === end ? 0.18 : 0),
            glass[seed % glass.length],
          );
        }
      }
    }
    const stride = 2 + (seed % 3);
    const accented = seed % 4 === 0 || profile.styleIndex === 2;
    const spineTint = seed % 3 === 0 ? dark : light;
    // Recessed service bands between groups of office floors. The surveyed
    // vertical phase is shared with the wall shader, including above podiums.
    if (!edgeTerrace) {
      const start = Math.max(
        1,
        Math.ceil((Math.max(stop, min) + 0.25 - datum) / row),
      );
      const every = seed % 5 === 1 ? 2 : seed % 5 === 3 ? 4 : 6;
      for (let j = start; j * row + datum < h - 1; j++) {
        if (j % every !== 0) continue;
        const y = datum + j * row;
        add(
          every >= 4 ? cell.primary : cell.fine,
          0.08,
          length - 0.08,
          y - 0.16,
          y + 0.13,
          0.45,
          accented ? light : spineTint,
        );
      }
    }
    for (let j = 0; j <= count; j++) {
      const corner = j === 0 || j === count;
      if (!corner && (edgeTerrace || j % stride !== 0)) continue;
      if (corner && length < 8 && key % 2 === 0) continue;
      const width = corner
        ? accented
          ? 0.69
          : 0.42
        : profile.styleIndex === 4
          ? 0.22
          : 0.37;
      const centre = corner
        ? j === 0
          ? 0.06 + width * 0.5
          : length - 0.06 - width * 0.5
        : bay(j);
      const left = centre - width * 0.5,
        right = centre + width * 0.5,
        depth = corner ? 0.55 : 0.34;
      const low = Math.max(clearFrom(left, right, depth) + 0.06, datum + row);
      const top = h - cap - 0.34;
      if (top - low < 4.8) continue;
      add(
        corner ? cell.primary : cell.fine,
        left,
        right,
        low,
        top,
        depth,
        corner ? spineTint : light,
      );
    }
  }
}

// Five-sided tray. The top is the walking surface just above the projecting
// slab. Side returns and the front continue upwards as opaque smoked glass.
// Keeping the top at slab height also gives normal/depth passes real recesses.
function moduleGeometry(deck: boolean) {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const { position, normal, uv } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    if (deck && normal.getY(i) > 0.5) position.setY(i, -0.34);
    uv.setX(i, deck ? 1 : 0);
  }
  // Sides and front first, then soffit and floor. The back is inside the
  // wall. Distant batches omit horizontal faces when these are sub-pixel.
  const indices = Array.from(g.index!.array);
  g.setIndex([
    ...indices.slice(0, 12),
    ...indices.slice(24, 30),
    ...indices.slice(12, 24),
  ]);
  g.clearGroups();
  g.setDrawRange(0, 30);
  return g;
}

function finish(night: THREE.IUniform<number>) {
  const m = new THREE.MeshStandardMaterial({
    roughness: 0.46,
    metalness: 0.18,
    side: THREE.DoubleSide,
  });
  m.name = 'Anodized tower trim and smoked terrace glass';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTerraceNight = night;
    const vars = 'varying vec4 vTerrace;\nvarying vec3 vTrimNormal;\n';
    shader.vertexShader =
      'attribute float aCove;\n' +
      vars +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
       vTerrace=vec4(position+.5,uv.x-aCove);
       vTrimNormal=normal;
       #ifdef USE_INSTANCING
       vTerrace.x*=max(1.,floor(length(instanceMatrix[0].xyz)/1.44+.5));
       #endif`,
      );
    shader.fragmentShader =
      'uniform float uTerraceNight;\n' +
      vars +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
      float glassFace=0.;
      vec3 coveLight=vec3(0.);
      float face=abs(vTrimNormal.z);
      float depthLight=.55+.45*smoothstep(.0,.78,vTerrace.z);
      if(vTerrace.w>.5) {
        float h=vTerrace.y, footprint=max(.002,fwidth(h));
        float u=mix(vTerrace.z,vTerrace.x,face);
        float seam=min(fract(u),1.-fract(u));
        float post=1.-smoothstep(.006,.023+fwidth(u)*.38,seam);
        post*=1.-smoothstep(.16,.54,fwidth(u));
        float top=smoothstep(.937-footprint*.55,.965+footprint*.55,h);
        float slab=1.-smoothstep(.14-footprint*.42,.185+footprint*.42,h);
        if(abs(vTrimNormal.y)>.5) slab=1.;
        glassFace=(1.-slab)*(1.-max(top,post));
        float reflectance=1.-abs(dot(normalize(vViewPosition),normalize(vNormal)));
        float edgeTint=.05+reflectance*reflectance*.19;
        float sheet=1.-.095*mod(floor(u),2.)*(1.-smoothstep(.15,.75,fwidth(u)));
        vec3 pane=diffuseColor.rgb*(.59+.69*h)*depthLight*sheet;
        pane+=vec3(.49,.67,.77)*edgeTint;
        vec3 metal=mix(vec3(.16,.20,.22),vec3(.85,.86,.83),top);
        vec3 concrete=vec3(.69,.693,.65)*depthLight*(vTrimNormal.y<-.5?.49:1.);
        diffuseColor.rgb=mix(mix(pane,metal,max(top,post)),concrete,slab);
      }else{
        float edge=smoothstep(.82,1.,vTerrace.z);
        float h=vTerrace.y;
        diffuseColor.rgb*=mix(.62,1.,edge)*depthLight;
        if(vTerrace.w<-.5){
          float strip=1.-smoothstep(.055,.125+.6*fwidth(h),abs(h-.32));
          coveLight=vec3(1.,.63,.33)*(.085+.82*strip)*uTerraceNight*depthLight;
        }
      }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.21,glassFace);',
        )
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=coveLight;',
        );
  };
  m.customProgramCacheKey = () => 'atlas-balcony-return-v1';
  return m;
}

/** Profiled trim for ordinary high rises. A district uses at most two draws.
 * Small details occupy the tail of the instance buffer. Distance changes
 * only change counts, never rebuild matrices or re-upload the entire city. */
export class TowerRelief {
  readonly root = new THREE.Group();
  private readonly material: THREE.MeshStandardMaterial;
  private disposed = false;
  private readonly batches: Batch[] = [];
  private readonly owned = new WeakSet<object>();
  constructor(
    parts: Source[],
    profiles: Map<string, Profile>,
    foundations: Map<string, number>,
    night: THREE.IUniform<number> = { value: 0 },
  ) {
    this.material = finish(night);
    this.root.name = 'Downtown • terrace returns, fins and crowns';
    const volumes: Volume[] = [];
    for (const part of parts) {
      if (part.h < 7) continue;
      const ground = foundations.get(part.key)!;
      let x0 = Infinity,
        x1 = -Infinity,
        z0 = Infinity,
        z1 = -Infinity;
      for (const [x, z] of part.polygon[0]) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      volumes.push({ part, ground, height: ground + part.h, x0, x1, z0, z1 });
    }
    // Query adjacent survey parts locally rather than scanning every block
    // for every tower. The margin includes the deepest penthouse overhang.
    const index = new Map<number, Volume[]>();
    const visit = (v: Volume, margin: number, fn: (k: number) => void) => {
      const x1 = Math.floor((v.x1 + margin) / 96),
        z1 = Math.floor((v.z1 + margin) / 96);
      for (let x = Math.floor((v.x0 - margin) / 96); x <= x1; x++)
        for (let z = Math.floor((v.z0 - margin) / 96); z <= z1; z++)
          fn(x * 65536 + z);
    };
    for (const v of volumes)
      visit(v, 2.3, (key) => {
        const bucket = index.get(key);
        if (bucket) bucket.push(v);
        else index.set(key, [v]);
      });
    const cells = new Map<string, District>();
    const neighbours = new Set<Volume>();
    for (const v of volumes) {
      const { part } = v,
        profile = profiles.get(part.key)!;
      if (
        part.tower ||
        // Main St uses a finite, shader-cut opening for the Expo guideway.
        part.key === '133436' ||
        part.h < 25 ||
        part.h - part.min < 3 ||
        profile.styleIndex < 2 ||
        profile.styleIndex > 4
      )
        continue;
      const id = part.center.map((n) => Math.floor(n / 480)).join(',');
      let cell = cells.get(id);
      if (!cell) {
        cell = { decks: [], primary: [], fine: [], bounds: new THREE.Box3() };
        cells.set(id, cell);
      }
      neighbours.clear();
      visit(v, 0, (k) => {
        for (const w of index.get(k) ?? [])
          if (
            w.x0 < v.x1 + 2.3 &&
            w.x1 > v.x0 - 2.3 &&
            w.z0 < v.z1 + 2.3 &&
            w.z1 > v.z0 - 2.3 &&
            w.height > v.ground + part.min
          )
            neighbours.add(w);
      });
      const before = cell.decks.length + cell.primary.length + cell.fine.length;
      buildFaces(v, [...neighbours], profile, cell);
      if (cell.decks.length + cell.primary.length + cell.fine.length !== before)
        this.owned.add(part.source);
      cell.bounds.expandByPoint(
        new THREE.Vector3(v.x0 - 2.3, v.ground, v.z0 - 2.3),
      );
      cell.bounds.expandByPoint(
        new THREE.Vector3(v.x1 + 2.3, v.height, v.z1 + 2.3),
      );
    }
    const matrix = new THREE.Matrix4(),
      color = new THREE.Color();
    const batch = (
      runs: Run[],
      main: number,
      deck: boolean,
      bounds: THREE.Box3,
    ) => {
      if (!runs.length) return;
      const g = moduleGeometry(deck);
      const cove = new Uint8Array(runs.length);
      g.setAttribute('aCove', new THREE.InstancedBufferAttribute(cove, 1));
      const mesh = new THREE.InstancedMesh(g, this.material, runs.length);
      mesh.name = deck ? 'Cantilevered terraces' : 'Vertical blades and coping';
      mesh.userData.appearanceOnly = true;
      mesh.receiveShadow = true;
      mesh.raycast = () => {};
      runs.forEach(
        ({ x, y, z, width: w, height: h, depth: d, ux, uz, tint, lit }, i) => {
          cove[i] = Number(lit);
          matrix.set(
            -ux * w,
            0,
            uz * d,
            x,
            0,
            h,
            0,
            y,
            -uz * w,
            0,
            -ux * d,
            z,
            0,
            0,
            0,
            1,
          );
          mesh.setMatrixAt(i, matrix);
          mesh.setColorAt(i, color.setHex(tint));
        },
      );
      mesh.boundingBox = bounds.clone();
      mesh.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
      this.root.add(mesh);
      this.batches.push({ mesh, bounds, main, full: runs.length });
    };
    for (const { decks, primary, fine, bounds } of cells.values()) {
      batch(decks, decks.length, true, bounds);
      batch(primary.concat(fine), primary.length, false, bounds);
    }
  }
  replaces(source: object) {
    return this.owned.has(source);
  }
  update(eye: THREE.Vector3, quality: string, visible: boolean) {
    this.root.visible = visible;
    if (!visible) return;
    const near = quality === 'ultra' ? 1200 : quality === 'high' ? 890 : 640;
    const far = quality === 'ultra' ? 2200 : quality === 'high' ? 1770 : 1280;
    for (const { mesh, bounds, main, full } of this.batches) {
      const d = bounds.distanceToPoint(eye);
      const close = d < near + (mesh.geometry.drawRange.count === 30 ? 50 : 0);
      mesh.count = close ? full : main;
      mesh.geometry.setDrawRange(0, close ? 30 : 18);
      mesh.visible = mesh.count > 0 && d < far + (mesh.visible ? 72 : 0);
    }
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.root.removeFromParent();
    for (const { mesh } of this.batches) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.root.clear();
    this.batches.length = 0;
    this.material.dispose();
  }
}
