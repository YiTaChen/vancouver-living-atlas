import * as T from 'three';
import type { CityEngine } from './engine';
import { hash } from './geo';
import { districtAt, nearestStreet, type District } from './festival-districts';

type Pin = {
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  road: string;
  district: District;
  intensity: number;
  offset: number;
  id: number;
};
type Run = { a: Pin; b: Pin; gateway: boolean };
const pearl = 0xffedbd,
  honey = 0xffb74b,
  ruby = 0xff1625;
const colours: Record<District, number[]> = {
  gastown: [pearl, honey, 0xffcb78, ruby],
  robson: [0xfff6de, pearl, 0x75e4ff, 0x32ffbc],
  yaletown: [pearl, 0xfffaf8, ruby, 0xff5154],
  waterfront: [0xe1fbff, 0x7fceff, 0x39ffd8, pearl],
  chinatown: [honey, ruby, 0xff550e, 0xffd777],
  westend: [0xd5caff, 0xa16aff, 0xff65dd, 0x6cdcff],
  granville: [0xffedb1, 0xff8b3d, 0xff1a64, 0x55bbff],
  island: [honey, pearl, 0xff6217, 0xff9022],
  downtown: [pearl, honey, 0xffd473, 0xff6342],
  residential: [pearl, honey, ruby, 0x62ce84],
  park: [pearl, honey, pearl, honey],
};

// Match spans along the same curb, never diagonally between intersecting
// roads. High transverse decorations terminate on their own opposite mast.
export function linkLamps(poles: T.InstancedMesh) {
  const m = poles.instanceMatrix.array;
  const streets = new Map<string, Pin[]>();
  const pins: Pin[] = [];
  for (let j = 0; j < poles.count * 16; j += 16) {
    if (!m[j + 5]) continue;
    const x = m[j + 12],
      z = m[j + 14],
      road = nearestStreet(x, z);
    if (!road || road.distance > 14 || road.intensity < 0.54) continue;
    const pin = {
      x,
      y: m[j + 13],
      z,
      dx: -m[j + 2],
      dz: m[j],
      road: road.name,
      district: districtAt(x, z),
      intensity: road.intensity,
      offset: road.distance,
      id: j / 16,
    };
    pins.push(pin);
    const list = streets.get(road.name);
    if (list) list.push(pin);
    else streets.set(road.name, [pin]);
  }
  const runs: Run[] = [];
  for (const street of streets.values()) {
    const arches: Pin[] = [];
    for (const a of street) {
      const seed = hash(Math.floor(a.x * 19) + Math.floor(a.z * 13));
      if (a.intensity < 0.85 && seed > a.intensity * 0.72) continue;
      let best: Pin | undefined;
      let len = 60;
      for (const b of street) {
        const u = b.x - a.x,
          v = b.z - a.z;
        const d = u * a.dx + v * a.dz;
        if (
          d > 24 &&
          d < len &&
          Math.abs(u * a.dz - v * a.dx) < 1.8 &&
          b.dx * a.dx + b.dz * a.dz > 0.989 &&
          Math.abs(a.y - b.y) < 5
        ) {
          best = b;
          len = d;
        }
      }
      if (best) runs.push({ a, b: best, gateway: false });
      if (
        a.intensity < 0.86 ||
        a.offset < 4 ||
        a.offset > 11.5 ||
        Math.abs(
          a.dx * nearestStreet(a.x, a.z)!.dx +
            a.dz * nearestStreet(a.x, a.z)!.dz,
        ) < 0.98 ||
        arches.some(
          (p) =>
            (a.x - p.x) ** 2 + (a.z - p.z) ** 2 <
            (a.intensity > 0.95 ? 72 : 138) ** 2,
        )
      )
        continue;
      const width = a.offset * 2 + 0.75;
      const x = a.x - width * a.dz,
        z = a.z + width * a.dx;
      const opposite = nearestStreet(x, z);
      if (
        !opposite ||
        opposite.name !== a.road ||
        Math.abs(opposite.distance - a.offset) > 1.3
      )
        continue;
      arches.push(a);
      runs.push({ a, b: { ...a, x, z }, gateway: true });
    }
  }
  return { pins, runs };
}

// Two reusable dynamic buffers for every festoon, drop and star in view.
// Vertices are written only on a change of the visible set.
export function makeCanopy(e: CityEngine) {
  const group = new T.Group();
  group.name = 'Seasonal catenaries';
  group.userData.sheltered = true;
  const poles = e.traffic!.lampPoles;
  const lightGeo = new T.BufferGeometry(),
    wireGeo = new T.BufferGeometry();
  const capacity = 20000;
  const bulb = new T.BufferAttribute(
    new Float32Array(capacity * 3),
    3,
  ).setUsage(T.DynamicDrawUsage);
  const tint = new T.BufferAttribute(
    new Float32Array(capacity * 4),
    4,
  ).setUsage(T.DynamicDrawUsage);
  const wire = new T.BufferAttribute(
    new Float32Array(capacity * 3),
    3,
  ).setUsage(T.DynamicDrawUsage);
  lightGeo.setAttribute('position', bulb);
  lightGeo.setAttribute('tint', tint);
  wireGeo.setAttribute('position', wire);
  const night = e.snowCover.night;
  const seconds = { value: 0 },
    screen = { value: 0 };
  const mat = new T.ShaderMaterial({
    uniforms: { seconds, screen, night },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec4 tint;
      uniform float seconds,screen,night;
      varying vec4 radiance;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        float dist=length(p.xyz);
        float w=screen*projectionMatrix[1][1]*.172*tint.w/max(-p.z,2.);
        gl_PointSize=clamp(w,3.2,32.);
        float flash=max(0.,sin(dot(position.xz,vec2(.315,1.43))+seconds*1.57));
        radiance=vec4(tint.rgb,(.48+.52*night)*min(1.,w/2.5)*
          (1.-smoothstep(95.,142.,dist))*(.84+.55*pow(flash,6.)));
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec4 radiance;
      void main(){
        #include <logdepthbuf_fragment>
        vec2 p=2.*gl_PointCoord-1.;
        float d=dot(p,p);
        float hot=exp(-22.*d);
        gl_FragColor=vec4(radiance.rgb*1.3+hot*.22,radiance.a*(hot+.18*exp(-4.*d)));
        #include <colorspace_fragment>
      }
    `,
  });
  const cable = new T.LineBasicMaterial({
    color: 0x39291e,
    transparent: true,
    opacity: 0.53,
    depthWrite: false,
  });
  const lights = new T.Points(lightGeo, mat),
    ropes = new T.LineSegments(wireGeo, cable);
  const mast = new T.InstancedMesh(
    new T.CylinderGeometry(0.057, 0.086, 7.66, 8),
    new T.MeshStandardMaterial({ color: 0x433932, roughness: 0.55 }),
    16,
  );
  const foot = new T.InstancedMesh(
    new T.CylinderGeometry(0.126, 0.23, 0.58, 8),
    mast.material,
    16,
  );
  for (const node of [lights, ropes, mast, foot]) {
    node.frustumCulled = false;
    node.raycast = () => {};
    node.userData.excludeFromSSAO = true;
    group.add(node);
  }
  lights.renderOrder = 4;
  const c = new T.Color(),
    matrix = new T.Matrix4();
  let bulbs = 0,
    lines = 0,
    poleCount = -1,
    revision = -1;
  let layout: ReturnType<typeof linkLamps>;
  const last = new T.Vector3(Infinity, Infinity, Infinity);
  const visible = new Set<Run>();
  const anchors = new Map<Run, number | null>();
  const supports: Pin[] = [];
  function add(x: number, y: number, z: number, col: number, size: number) {
    if (bulbs >= capacity) return;
    c.setHex(col);
    bulb.setXYZ(bulbs, x, y, z);
    tint.setXYZW(bulbs++, c.r, c.g, c.b, size);
  }
  function segment(
    x: number,
    y: number,
    z: number,
    u: number,
    h: number,
    v: number,
  ) {
    if (lines + 2 > capacity) return;
    wire.setXYZ(lines++, x, y, z);
    wire.setXYZ(lines++, u, h, v);
  }
  function festoon({ a, b, gateway }: Run) {
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    const palette = colours[a.district];
    const seed = hash(a.x + 71 * a.z);
    const n = Math.ceil(len / (gateway ? 0.235 : 0.325));
    const h = gateway ? 7.59 : 6.85;
    const sag = gateway ? 0.76 : 1.72 + seed * 0.52;
    const alt =
      a.district === 'yaletown' ||
      a.district === 'chinatown' ||
      a.district === 'westend';
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        q = 4 * t * (1 - t),
        s = (i + 1) / n;
      const x = a.x + t * dx,
        z = a.z + t * dz,
        y = a.y + h + (b.y - a.y) * t - q * sag;
      if (i < n)
        segment(
          x,
          y,
          z,
          x + dx / n,
          a.y + h + (b.y - a.y) * s - 4 * s * (1 - s) * sag,
          z + dz / n,
        );
      const accent = i % (alt ? 3 : 9) === 0;
      add(
        x,
        y,
        z,
        palette[(accent ? 2 : 0) + (i % 2)],
        i % 4 === 0 ? 1.42 : 0.86,
      );
      if (gateway) {
        add(x, y + 0.55 * q, z, palette[0], 0.8);
        if (i % 3 === 0) {
          const drops = Math.ceil(hash(i + a.z) * 4);
          for (let j = 1; j <= drops; j++)
            add(x, y - j * 0.085, z, palette[1], 0.52);
        }
      }
    }
    // Narrow rays alternating with an inner star. Keep 5 metres of
    // clearance under the centre pendant on a level crossing.
    const count = gateway ? 3 : 5;
    for (let i = 1; i <= count; i++) {
      const t = i / (count + 1),
        x = a.x + t * dx,
        z = a.z + t * dz;
      const y = a.y + h + (b.y - a.y) * t - 4 * t * (1 - t) * sag;
      const hero = gateway && i === 2;
      const r = hero ? 0.71 : gateway ? 0.34 : 0.22;
      const cy = y - r - (hero ? 0.19 : 0.3 + 0.22 * hash(i + a.z));
      segment(x, y, z, x, cy + r, z);
      const tips =
        a.district === 'robson' || a.district === 'waterfront' ? 8 : 5;
      const colour = hero ? palette[0] : palette[i % 3 === 0 ? 2 : 1];
      for (let k = 0; k < tips * 2; k++) {
        const a1 = (k * Math.PI) / tips,
          a2 = ((k + 1) * Math.PI) / tips;
        const r1 = k % 2 ? r * 0.43 : r,
          r2 = k % 2 ? r : r * 0.43;
        const u = Math.sin(a1) * r1,
          v = Math.cos(a1) * r1;
        const du = Math.sin(a2) * r2 - u,
          dv = Math.cos(a2) * r2 - v;
        const steps = hero ? 9 : 4;
        for (let j = 0; j < steps; j++) {
          const along = (u + (du * j) / steps) / len;
          add(
            x + dx * along,
            cy + v + (dv * j) / steps,
            z + dz * along,
            colour,
            hero ? 0.91 : 0.61,
          );
        }
      }
      add(x, cy, z, palette[0], hero ? 3.5 : 1.65);
    }
  }
  function update(camera: T.Camera) {
    group.visible = e.roads.visible && poles.visible;
    if (!group.visible) return;
    screen.value = e.renderer.domElement.height;
    seconds.value = performance.now() * 0.001;
    const pos = camera.position;
    if (
      revision !== poles.instanceMatrix.version ||
      poleCount !== poles.count
    ) {
      poleCount = poles.count;
      revision = poles.instanceMatrix.version;
      layout = linkLamps(poles);
      visible.clear();
      anchors.clear();
      supports.length = 0;
      last.setScalar(Infinity);
    }
    if (last.distanceToSquared(pos) < 7 ** 2) return;
    last.copy(pos);
    const near: Run[] = [];
    for (const run of layout.runs) {
      const { a, b, gateway } = run;
      if (
        Math.abs(a.x - pos.x) > 190 ||
        Math.abs(a.z - pos.z) > 190 ||
        ((a.x + b.x) / 2 - pos.x) ** 2 + ((a.z + b.z) / 2 - pos.z) ** 2 >
          167 ** 2
      )
        continue;
      if (gateway) {
        if (!anchors.has(run)) {
          const nav = e.navigation!;
          const y = nav.clearGround(b.x, b.z, 'walk')
            ? nav.groundHeight(b.x, b.z)
            : null;
          anchors.set(run, y !== null && Math.abs(y - a.y) < 1.25 ? y : null);
        }
        const height = anchors.get(run);
        if (height == null) continue;
        b.y = height;
      }
      near.push(run);
    }
    if (
      near.length > 0 &&
      near.length === visible.size &&
      near.every((x) => visible.has(x))
    )
      return;
    bulbs = lines = 0;
    supports.length = 0;
    visible.clear();
    near.sort(
      (a, b) =>
        (a.a.x - pos.x) ** 2 +
        (a.a.z - pos.z) ** 2 -
        ((b.a.x - pos.x) ** 2 + (b.a.z - pos.z) ** 2),
    );
    for (const run of near) {
      visible.add(run);
      if (bulbs > capacity - 860) continue;
      if (run.gateway) {
        if (supports.length >= 16) continue;
        const { x, y, z } = run.b;
        mast.setMatrixAt(
          supports.length,
          matrix.makeTranslation(x, y + 3.78, z),
        );
        foot.setMatrixAt(
          supports.length,
          matrix.makeTranslation(x, y + 0.27, z),
        );
        supports.push(run.b);
      }
      festoon(run);
    }
    mast.count = foot.count = supports.length;
    mast.visible = foot.visible = supports.length > 0;
    if (mast.visible)
      mast.instanceMatrix.needsUpdate = foot.instanceMatrix.needsUpdate = true;
    lightGeo.setDrawRange(0, bulbs);
    wireGeo.setDrawRange(0, lines);
    // Empty streets only retire last frame's draw ranges. A zero-length
    // update range would upload the entire backing array in WebGL 2.
    lights.visible = ropes.visible = bulbs > 0;
    if (!bulbs) return;
    for (const attr of [wire, bulb, tint]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, (attr === wire ? lines : bulbs) * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
  return {
    group,
    update,
    blocked(x: number, z: number, r: number) {
      return (
        group.visible &&
        supports.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < (r + 0.17) ** 2)
      );
    },
    dispose() {
      group.removeFromParent();
      for (const m of [mast, foot]) {
        m.dispose();
        m.geometry.dispose();
      }
      mast.material.dispose();
      mat.dispose();
      cable.dispose();
      lightGeo.dispose();
      wireGeo.dispose();
    },
  };
}
