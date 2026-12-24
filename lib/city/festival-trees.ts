import * as T from 'three';
import type { CityEngine } from './engine';
import type { DetailedTrees } from './detailed-trees';
import { districtAt, festivalIntensity } from './festival-districts';
import { hash } from './geo';
import { TreeSelection } from './tree-selection';

type StreetTree = DetailedTrees['trees'][number];
type District = ReturnType<typeof districtAt>;
const tau = Math.PI * 2;
const capacity = 72;

// The first two colours are interleaved warm whites. Accent bulbs occur in
// short runs rather than colouring the entire trunk a single flat hue.
const palettes: Record<District, [number, number, number]> = {
  gastown: [0xff841a, 0xffce65, 0xffad29],
  robson: [0xffdb89, 0xfff1d2, 0xffe4b0],
  yaletown: [0xffb466, 0xffe1b6, 0xff1c24],
  waterfront: [0xaddfff, 0xf6ffff, 0x50ccff],
  chinatown: [0xff7515, 0xffc043, 0xff241b],
  westend: [0xad57e6, 0xffdfff, 0x8125d5],
  granville: [0xfcb07d, 0xffe6bb, 0xfa5293],
  island: [0xffc668, 0xffeab7, 0x5be1c1],
  park: [0xffb255, 0xffe5a6, 0xffbe75],
  downtown: [0xffc757, 0xffe4a2, 0xfff9eb],
  residential: [0xffb960, 0xffeab8, 0xeb543a],
};

const positioning = `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 tree, axes;
  attribute vec3 pulse;
  uniform float range;
  varying float fade;
  void place(){
    vec2 r = pulse.z < 0. ? axes.zw : axes.xy;
    vec3 q = position;
    q.xz = mat2(r.x,-r.y,r.y,r.x)*q.xz;
    vec3 p = tree.xyz + q * tree.w;
    gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
    float d = distance(cameraPosition,p);
    fade = 1.-smoothstep(range*.57,range,d);
  }
`;

function materials(e: CityEngine) {
  const uniforms = {
    night: e.snowCover.night,
    seconds: { value: 0 },
    screen: { value: 0 },
    range: { value: 115 },
  };
  const bulbs = new T.ShaderMaterial({
    uniforms,
    depthWrite: false,
    transparent: true,
    toneMapped: false,
    // Opaque centres read against snow in daylight. Only the soft halo adds
    // light, so dense wraps retain their individual filaments at night.
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    vertexShader:
      positioning +
      `
      attribute vec3 warm, white, accent;
      uniform float night, seconds, screen;
      varying vec3 glow;
      varying float energy;
      void main(){
        place();
        float scale=screen*projectionMatrix[1][1]/max(1.,gl_Position.w);
        float projected=.5*scale*tree.w;
        float width=scale*min(.12,.009*tree.w)*abs(pulse.z);
        gl_PointSize=clamp(width,2.25,31.);
        float phase=seconds*(1.35+pulse.x*.86)+pulse.x*92.+tree.x;
        float flash=pow(max(0.,sin(phase)),8.);
        glow = pulse.y<.72 ? mix(warm,white,pulse.x) : accent;
        energy=min(width/2.25,1.)*(.77+.18*night+flash*.78)
               *mix(.62,1.,smoothstep(48.,155.,projected));
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec3 glow;
      varying float energy, fade;
      uniform float night;
      void main(){
        #include <logdepthbuf_fragment>
        vec2 delta=2.*gl_PointCoord-1.;
        float radius=dot(delta,delta);
        float core=exp(-29.*radius);
        float corona=exp(-5.*radius);
        float coverage=fade*energy;
        gl_FragColor=vec4(glow, min(1.,core*coverage));
        #include <colorspace_fragment>
        gl_FragColor.rgb*=coverage*(core*1.34+corona*(.085+.10*night));
      }`,
  });
  const cable = new T.ShaderMaterial({
    uniforms,
    depthWrite: false,
    transparent: true,
    toneMapped: false,
    vertexShader:
      positioning +
      `
      void main(){
        place();
        fade*=1.-smoothstep(6.,23.,gl_Position.w);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying float fade;
      void main(){
        #include <logdepthbuf_fragment>
        gl_FragColor=vec4(.021,.017,.011,.68*fade);
        #include <colorspace_fragment>
      }`,
  });
  const wood = new T.MeshStandardMaterial({ color: 0x49312a, roughness: 0.96 });
  e.snowCover.coat?.(wood, 'outdoor');
  return { uniforms, bulbs, cable, wood };
}

// A template lives in the same unit-height frame as the source asset. The
// normal translation is just enough to seat each lens outside the bark.
class Strand {
  xyz: number[] = [];
  pulse: number[] = [];
  links: number[] = [];
  private previous = -1;
  tips: T.Vector3[] = [];

  start() {
    this.previous = -1;
  }
  add(v: T.Vector3, trunk = false) {
    const i = this.xyz.length / 3;
    this.xyz.push(v.x, v.y, v.z);
    this.pulse.push(
      hash(i + 31),
      hash(Math.floor(i / 5) + 819),
      (trunk ? -1 : 1) * (0.83 + 0.73 * hash(i + 410)),
    );
    if (this.previous >= 0) this.links.push(this.previous, i);
    this.previous = i;
  }
}

// Detailed procedural bark and the Blender maple/alder use adjacent pairs
// of triangles per side, with a UV seam once per ring. Follow those rings,
// so each helix bends with the actual branch even as its diameter changes.
function wrapBark(g: T.BufferGeometry) {
  const bulbs = new Strand();
  const { position, uv } = g.attributes;
  const index = g.index;
  const vertex = (i: number) => (index ? index.getX(i) : i);
  const count = index?.count ?? position.count;
  const lo = new T.Vector3(),
    hi = new T.Vector3(),
    centre = new T.Vector3();
  const lens = new T.Vector3(),
    outward = new T.Vector3();
  let theta = 0;
  for (let i = 0; i + 5 < count;) {
    const start = vertex(i);
    const baseV = uv.getY(start);
    let sides = 0;
    const ring0 = [],
      ring1 = [];
    while (
      i + 5 < count &&
      uv.getY(vertex(i)) === baseV &&
      uv.getY(vertex(i + 1)) === baseV &&
      uv.getX(vertex(i + 1)) > uv.getX(vertex(i)) &&
      (!sides || uv.getX(vertex(i)) > 0)
    ) {
      ring0.push(new T.Vector3().fromBufferAttribute(position, vertex(i)));
      ring1.push(
        new T.Vector3().fromBufferAttribute(
          position,
          vertex(i + (index ? 5 : 2)),
        ),
      );
      sides++;
      i += 6;
    }
    if (!sides) {
      i += 6; // end caps
      continue;
    }
    if (sides < 3) continue;
    lo.setScalar(0);
    hi.setScalar(0);
    for (let j = 0; j < sides; j++) {
      lo.add(ring0[j]);
      hi.add(ring1[j]);
    }
    lo.divideScalar(sides);
    hi.divideScalar(sides);
    if (baseV === (index ? 1 : 0)) {
      bulbs.start();
      theta = hash(start);
    }
    if (
      hi.y > 0.48 &&
      hi.distanceTo(ring1[0]) < 0.003 &&
      !bulbs.tips.some((v) => v.distanceToSquared(hi) < 0.003)
    )
      bulbs.tips.push(hi.clone());
    if (hi.y < 0.08 || lo.y > 0.79) continue;
    const radius = lo.distanceTo(ring0[0]);
    const len = hi.distanceTo(lo);
    const trunk = radius > 0.012;
    const turns = len / (trunk ? 0.013 : 0.026);
    const steps = Math.ceil(
      Math.hypot(len, turns * tau * radius) / (trunk ? 0.008 : 0.012),
    );
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) / steps;
      const f = ((theta + turns * t) % 1) * sides;
      const a = Math.floor(f),
        b = (a + 1) % sides;
      // Use the original two triangles on each twisted face.
      const u = f - a;
      if (index ? u > t : u + t < 1) {
        if (index)
          lens
            .copy(ring0[a])
            .multiplyScalar(1 - u)
            .addScaledVector(ring0[b], u - t)
            .addScaledVector(ring1[b], t);
        else
          lens
            .copy(ring0[a])
            .multiplyScalar(1 - u - t)
            .addScaledVector(ring0[b], u)
            .addScaledVector(ring1[a], t);
      } else {
        if (index)
          lens
            .copy(ring0[a])
            .multiplyScalar(1 - t)
            .addScaledVector(ring1[a], t - u)
            .addScaledVector(ring1[b], u);
        else
          lens
            .copy(ring1[b])
            .multiplyScalar(u + t - 1)
            .addScaledVector(ring1[a], 1 - u)
            .addScaledVector(ring0[b], 1 - t);
      }
      if (lens.y < 0.024 || lens.y > 0.78) continue;
      centre.lerpVectors(lo, hi, t);
      lens.addScaledVector(
        outward.subVectors(lens, centre).normalize(),
        0.00135,
      );
      bulbs.add(lens);
    }
    theta += turns;
  }
  return bulbs;
}

// Balanced trees use a five-sided taper and solid crowns. Run lights
// beneath the exposed boughs, with support points on real canopy vertices.
function wrapSimple(crown: T.BufferGeometry, conifer: boolean) {
  const bulbs = new Strand();
  const p = new T.Vector3();
  const top = conifer ? 0.36 : 0.54;
  for (let i = 0; i < Math.ceil(((top - 0.025) / 0.019) * 10); i++) {
    const y = 0.025 + (0.019 * i) / 10;
    const r = 0.065 * (0.2 - (0.07 * (y + 0.01)) / 0.64) + 0.0016;
    const a = (tau * Math.floor(i / 2)) / 5,
      b = a + tau / 5;
    p.set(Math.sin(a), 0, Math.cos(a));
    if (i % 2)
      p.add(new T.Vector3(Math.sin(b), 0, Math.cos(b))).multiplyScalar(0.5);
    p.multiplyScalar(r).y = y;
    bulbs.add(p, true);
  }
  if (!conifer) return bulbs;
  // Trace upward from alternating crotches to the actual outermost
  // points of the crown. Forks end at different heights and azimuths;
  // a few strings climb into the foliage and emerge outside its rim.
  const xyz = crown.attributes.position;
  function tip(a: number, down: number) {
    const result = new T.Vector3();
    let best = -Infinity;
    for (let j = 0; j < xyz.count; j++) {
      p.fromBufferAttribute(xyz, j);
      const score = p.x * Math.cos(a) + p.z * Math.sin(a) - p.y * down;
      if (score > best) {
        best = score;
        result.copy(p);
      }
    }
    return result;
  }
  function limb(start: T.Vector3, end: T.Vector3, curl: number, fork: boolean) {
    const delta = end.clone().sub(start);
    const len = delta.length();
    const n = Math.ceil(len / (fork ? 0.012 : 0.009));
    const tangent = new T.Vector3(delta.z, 0, -delta.x).normalize();
    const up = new T.Vector3().crossVectors(tangent, delta).normalize();
    const middle = start
      .clone()
      .lerp(end, 0.69)
      .addScaledVector(tangent, curl * len);
    middle.y -= len * 0.29;
    const curve = new T.QuadraticBezierCurve3(start, middle, end);
    bulbs.start();
    for (let j = 0; j <= n; j++) {
      const t = j / n;
      const radius = (fork ? 0.0025 : 0.005) * (1 - t);
      const theta = (tau * len * t) / 0.042;
      curve.getPoint(t, p);
      p.addScaledVector(tangent, radius * Math.sin(theta));
      p.addScaledVector(up, radius * Math.cos(theta));
      bulbs.add(p);
    }
    return curve.getPoint(0.51);
  }
  for (let i = 0; i < 5; i++) {
    const a = 2.399963 * i + 0.3;
    const height = 0.195 + hash(i + 67) * 0.069;
    const start = new T.Vector3(0, height, 0);
    const end = tip(a, 0.07 + 0.44 * hash(i + 84));
    const sign = i % 2 ? -1 : 1;
    const split = limb(start, end, sign * 0.18, false);
    const second = tip(a + sign * 0.8, 0.68 + 0.61 * hash(i + 17));
    if (second.distanceTo(end) > 0.033) limb(split, second, -sign * 0.13, true);
  }
  return bulbs;
}

// Bounded branching scaffold in the source's local coordinates. Low-detail
// trees end in a straight bole. Detailed trees already have leaders, so grow
// only the fine sprays from their measured bark tips.
function bareCrown(strand: Strand, detail: boolean) {
  const xyz: number[] = [],
    ix: number[] = [];
  const p = new T.Vector3(),
    u = new T.Vector3(),
    v = new T.Vector3(),
    axis = new T.Vector3();
  let seed = 417;
  const random = () => hash(seed++);
  function limb(
    from: T.Vector3,
    angle: number,
    width: number,
    rise: number,
    order: number,
  ) {
    const steps = [5, 3, 2][order],
      sides = order === 0 ? 5 : 3;
    const radius = [0.0076, 0.0033, 0.00147][order];
    const path = [from];
    const curl = (random() - 0.5) * 0.98;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const a = angle + curl * t + (random() - 0.5) * 0.4;
      const r = (width * (1.54 - t)) / steps;
      const last = path[i - 1];
      const next = new T.Vector3(
        last.x + r * Math.cos(a),
        last.y + (rise * (0.62 + 0.58 * t) * (0.75 + random() * 0.42)) / steps,
        last.z + r * Math.sin(a),
      );
      const reach = Math.hypot(next.x, next.z);
      if (reach > 0.282) {
        next.x *= 0.282 / reach;
        next.z *= 0.282 / reach;
      }
      next.y = Math.min(next.y, 0.98);
      path.push(next);
    }
    strand.start();
    let phase = random() * tau;
    u.set(1, 0, 0);
    for (let i = 0; i < path.length; i++) {
      const node = path[i];
      axis
        .subVectors(path[Math.min(steps, i + 1)], path[Math.max(0, i - 1)])
        .normalize();
      if (Math.abs(axis.dot(u)) > 0.95) u.set(0, 0, 1);
      v.crossVectors(axis, u).normalize();
      u.crossVectors(v, axis);
      const r = radius * (1 - (0.79 * i) / steps);
      const start = xyz.length / 3;
      for (let j = 0; j < sides; j++) {
        const a = (j * tau) / sides;
        p.copy(node)
          .addScaledVector(u, r * Math.cos(a))
          .addScaledVector(v, r * Math.sin(a));
        xyz.push(p.x, p.y, p.z);
        if (i) {
          const a = start + j,
            b = start + ((j + 1) % sides);
          ix.push(a - sides, b - sides, a, b - sides, b, a);
        }
      }
      if (!i || order === 2) continue;
      const last = path[i - 1],
        len = last.distanceTo(node);
      const count = Math.ceil(len / (order ? 0.019 : 0.011));
      for (let j = 0; j < count; j++) {
        phase += (tau * len) / (0.04 * count);
        p.lerpVectors(last, node, (j + 0.5) / count)
          .addScaledVector(u, (r + 0.0013) * Math.cos(phase))
          .addScaledVector(v, (r + 0.0013) * Math.sin(phase));
        strand.add(p);
      }
    }
    if (order >= 2) return;
    for (let i = 0; i < 3; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const base = path[steps - 2 + i];
      if (base.y > 0.961) continue;
      const size = order ? 0.072 : 0.132;
      limb(
        base,
        angle + side * (0.51 + random() * 1.33),
        size * (0.65 + 0.62 * random()),
        Math.min(0.98 - base.y, size * (0.95 + random())),
        order + 1,
      );
    }
  }
  if (detail) {
    for (const tip of strand.tips.slice(0, 17)) {
      const a = Math.atan2(tip.z, tip.x);
      if (tip.y > 0.94) continue;
      for (const side of [-1, 1])
        limb(
          tip,
          a + side * (0.55 + random()),
          0.058 + random() * 0.041,
          Math.min(0.96 - tip.y, 0.088 + random() * 0.124),
          1,
        );
    }
  } else {
    for (let i = 0; i < 10; i++) {
      const start = 0.27 + 0.039 * i;
      const a = i * 2.39996 + random() * 0.5;
      limb(
        new T.Vector3(0, Math.min(start, 0.61), 0),
        a,
        i === 9 ? 0.046 : 0.206 - random() * 0.054,
        0.27 + random() * 0.1,
        0,
      );
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}

function batch(
  g: T.BufferGeometry,
  detail: boolean,
  conifer: boolean,
  mats: ReturnType<typeof materials>,
  group: T.Group,
) {
  const strands = detail ? wrapBark(g) : wrapSimple(g, conifer);
  const barkBulbs = strands.xyz.length / 3;
  const wood = conifer
    ? undefined
    : new T.InstancedMesh(bareCrown(strands, detail), mats.wood, capacity);
  const xyz = new T.Float32BufferAttribute(strands.xyz, 3);
  const pulse = new T.Float32BufferAttribute(strands.pulse, 3);
  const attr = (size: number) =>
    new T.InstancedBufferAttribute(
      new Float32Array(size * capacity),
      size,
    ).setUsage(T.DynamicDrawUsage);
  const tree = attr(4),
    axes = attr(4);
  const warm = attr(3),
    white = attr(3),
    accent = attr(3);
  const lamps = new T.InstancedBufferGeometry(),
    lines = new T.InstancedBufferGeometry();
  for (const geo of [lamps, lines]) {
    geo.setAttribute('position', xyz);
    geo.setAttribute('pulse', pulse);
    geo.setAttribute('tree', tree);
    geo.setAttribute('axes', axes);
    geo.instanceCount = 0;
  }
  lamps.userData.barkBulbs = barkBulbs;
  lamps.setAttribute('warm', warm);
  lamps.setAttribute('white', white);
  lamps.setAttribute('accent', accent);
  lines.setIndex(strands.links);
  const bulbs = new T.Points(lamps, mats.bulbs);
  const wire = new T.LineSegments(lines, mats.cable);
  for (const item of [bulbs, wire]) {
    item.name =
      (item === bulbs ? 'Fairy lights • ' : 'Cables • ') +
      (g.name || 'street tree');
    item.userData.excludeFromSSAO = true;
    item.frustumCulled = false;
    item.raycast = () => {};
    item.visible = false;
    group.add(item);
  }
  bulbs.renderOrder = 4;
  const pose = new T.Matrix4();
  if (wood) {
    wood.name = 'Winter branches';
    wood.raycast = () => {};
    wood.visible = false;
    wood.instanceMatrix.setUsage(T.DynamicDrawUsage);
    group.add(wood);
  }
  const tint = new T.Color();
  return {
    reset() {
      lamps.instanceCount = 0;
    },
    add(t: StreetTree, district: District) {
      const i = lamps.instanceCount++;
      tree.setXYZW(i, t.x, t.y, t.z, t.h);
      const a = hash(t.seed) * Math.PI;
      if (wood) {
        pose
          .makeRotationY(a)
          .scale(new T.Vector3(t.h, t.h, t.h))
          .setPosition(t.x, t.y, t.z);
        wood.setMatrixAt(i, pose);
      }
      const trunk = t.slots?.[1]?.matrix.elements;
      const b = trunk ? Math.atan2(trunk[8], trunk[10]) : a;
      axes.setXYZW(i, Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b));
      const palette = palettes[district];
      for (const [j, attribute] of [warm, white, accent].entries()) {
        tint.setHex(palette[j]);
        attribute.setXYZ(i, tint.r, tint.g, tint.b);
      }
    },
    commit() {
      lines.instanceCount = lamps.instanceCount;
      if (wood) {
        wood.count = lamps.instanceCount;
        wood.visible = wood.count > 0;
        if (wood.visible) {
          wood.instanceMatrix.needsUpdate = true;
          wood.computeBoundingSphere();
        }
      }
      bulbs.visible = wire.visible = lamps.instanceCount > 0;
      if (bulbs.visible)
        for (const a of [tree, axes, warm, white, accent]) a.needsUpdate = true;
    },
    dispose() {
      wood?.geometry.dispose();
      wood?.dispose();
      lamps.dispose();
      lines.dispose();
    },
  };
}

// The engine swaps individual trees between the base canopy, procedural
// trunks and imported Blender assets. Use the exact active pool's geometry;
// instance translations use the GPU's float32 coordinates.
function activeBark(e: CityEngine) {
  const result = new Map<
    string,
    { geometry: T.BufferGeometry; foliage?: T.InstancedMesh; index: number }
  >();
  function add(mesh: T.InstancedMesh, foliage?: T.InstancedMesh) {
    const a = mesh.instanceMatrix.array;
    for (let i = 0; i < mesh.count; i++)
      result.set(a[i * 16 + 12] + ',' + a[i * 16 + 14], {
        geometry: mesh.geometry,
        foliage,
        index: i,
      });
  }
  for (const p of e.detailedTrees?.pools ?? []) add(p.trunk, p.foliage);
  const mature = e.vegetation.getObjectByName(
    'Blender mature trees: source-preserving near pool',
  );
  if (mature?.visible)
    mature.children.forEach((m, i) => {
      const foliage = mature.children[i + 1];
      if (i % 2 === 0 && m instanceof T.InstancedMesh)
        add(m, foliage instanceof T.InstancedMesh ? foliage : undefined);
    });
  return result;
}

export function makeStreetTrees(e: CityEngine) {
  const group = new T.Group();
  group.name = 'Street trees • Christmas lights';
  group.userData.sheltered = true;
  const mats = materials(e);
  const lit: StreetTree[] = [];
  const batches = new Map<string, ReturnType<typeof batch>>();
  const last = new T.Vector3(Infinity, Infinity, Infinity);
  let source: StreetTree[] | undefined;
  let grid: TreeSelection<StreetTree> | undefined;
  let hidden: DetailedTrees['hidden'] | undefined;
  let bark: ReturnType<typeof activeBark> | undefined;
  let revision = -1;
  let disposed = false;
  const districts = new WeakMap<StreetTree, District | null>();

  // The forest recycles its near pools and also zeroes damaged objects.
  // Retain the exact original float32 matrix and identify our own zero
  // scale by its preserved translation. Never replay a retired pool slot.
  type Mask = {
    mesh: T.InstancedMesh;
    index: number;
    original: T.Matrix4;
    marker: T.Matrix4;
    ordinal: number;
  };
  const masks = new Map<StreetTree, Mask>();
  const matrix = new T.Matrix4();
  const dirty = new Set<T.InstancedMesh>();
  function restore(t: StreetTree, mask: Mask) {
    const { mesh, index, original, marker, ordinal } = mask;
    masks.delete(t);
    if (index >= mesh.count || e.vehicleImpacts?.isBroken('tree:' + ordinal))
      return;
    if (mesh === t.slots?.[0]?.mesh && e.detailedTrees?.hidden.has(t)) return;
    mesh.getMatrixAt(index, matrix);
    if (!matrix.equals(marker)) return;
    mesh.setMatrixAt(index, original);
    dirty.add(mesh);
  }
  function conceal(
    t: StreetTree,
    ordinal: number,
    mesh: T.InstancedMesh,
    index: number,
  ) {
    if (!(mesh instanceof T.InstancedMesh) || index >= mesh.count) return false;
    mesh.getMatrixAt(index, matrix);
    const old = masks.get(t);
    if (
      old &&
      old.mesh === mesh &&
      old.index === index &&
      old.marker.equals(matrix)
    )
      return true;
    if (old) restore(t, old);
    mesh.getMatrixAt(index, matrix);
    const a = matrix.elements;
    if (
      a[5] !== Math.fround(t.h) ||
      a[12] !== Math.fround(t.x) ||
      a[14] !== Math.fround(t.z)
    )
      return false;
    const marker = new T.Matrix4()
      .makeScale(0, 0, 0)
      .setPosition(a[12], a[13], a[14]);
    masks.set(t, { mesh, index, ordinal, marker, original: matrix.clone() });
    mesh.setMatrixAt(index, marker);
    dirty.add(mesh);
    return true;
  }
  function flush() {
    if (!dirty.size) return;
    for (const m of dirty) m.instanceMatrix.needsUpdate = true;
    dirty.clear();
    if (e.renderer.shadowMap) e.renderer.shadowMap.needsUpdate = true;
  }
  function suspend() {
    for (const [t, mask] of masks) restore(t, mask);
    flush();
    group.visible = false;
    lit.length = 0;
    last.setScalar(Infinity);
  }
  function style(t: StreetTree) {
    if (districts.has(t)) return districts.get(t);
    const district = districtAt(t.x, t.z);
    const retail = festivalIntensity(t.x, t.z);
    const probability =
      district === 'park'
        ? 0.008
        : district === 'residential'
          ? 0.043
          : district === 'gastown' || district === 'robson'
            ? 0.35
            : 0.115;
    const selected =
      hash(t.seed + 4628) < probability + (1 - probability) * retail
        ? district
        : null;
    districts.set(t, selected);
    return selected;
  }

  function update(camera: T.Camera) {
    const forest = e.detailedTrees;
    group.visible = false;
    if (
      disposed ||
      !e.settings.trees ||
      !forest?.trees.length ||
      !e.vegetation.visible
    ) {
      suspend();
      return;
    }
    const pos = camera.position;
    const budget = e.settings.quality === 'balanced' ? 44 : capacity;
    const range = budget === capacity ? 126 : 100;
    mats.uniforms.seconds.value = performance.now() * 0.001;
    mats.uniforms.screen.value = e.renderer.domElement.height;
    group.visible = true;
    if (source !== forest.trees) {
      source = forest.trees;
      grid = new TreeSelection(source);
      last.setScalar(Infinity);
    }
    const impacts = e.vehicleImpacts;
    const nextRevision = impacts?.revision ?? 0;
    if (
      hidden === forest.hidden &&
      revision === nextRevision &&
      range === mats.uniforms.range.value &&
      last.distanceToSquared(pos) < 6 * 6
    )
      return;
    if (hidden !== forest.hidden) {
      hidden = forest.hidden;
      bark = hidden.size ? activeBark(e) : undefined;
    }
    last.copy(pos);
    revision = nextRevision;
    mats.uniforms.range.value = range;
    for (const b of batches.values()) b.reset();
    lit.length = 0;
    for (const { t, ordinal } of grid!.nearest(
      pos.x,
      pos.y,
      pos.z,
      range + 12,
      capacity * 6,
    )) {
      // The retained forest includes generated park trees. A municipal
      // seed is its original index in the public-tree survey.
      if (
        !Number.isInteger(t.seed) ||
        !e.data.trees?.trees?.[t.seed] ||
        impacts?.isBroken('tree:' + ordinal)
      )
        continue;
      const district = style(t);
      if (!district) continue;
      const detail = hidden.has(t);
      const current = detail
        ? bark?.get(Math.fround(t.x) + ',' + Math.fround(t.z))
        : undefined;
      const slot = t.slots?.[0];
      const g = detail ? current?.geometry : slot?.mesh.geometry;
      if (!g) continue;
      const key = t.conifer ? 'evergreen/' + g.uuid : g.uuid;
      let item = batches.get(key);
      if (!item) {
        item = batch(g, detail, t.conifer, mats, group);
        batches.set(key, item);
      }
      if (!t.conifer) {
        const leaves = detail ? current?.foliage : slot?.mesh;
        const index = detail ? current?.index : slot?.index;
        if (
          !leaves ||
          index === undefined ||
          !conceal(t, ordinal, leaves, index)
        )
          continue;
      }
      item.add(t, district);
      lit.push(t);
      if (lit.length >= budget) break;
    }
    for (const [t, mask] of masks) if (!lit.includes(t)) restore(t, mask);
    flush();
    for (const b of batches.values()) b.commit();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    suspend();
    for (const b of batches.values()) b.dispose();
    batches.clear();
    mats.bulbs.dispose();
    mats.cable.dispose();
    mats.wood.dispose();
    grid = source = hidden = bark = undefined;
    group.clear();
    group.removeFromParent();
  }
  return { group, lit, update, suspend, dispose };
}
