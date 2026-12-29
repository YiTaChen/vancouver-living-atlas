import * as T from 'three';
import { finishSteps } from './startup-steps';

const tau = Math.PI * 2;
const palette = [
  0xff0514, 0xff2511, 0x0071ff, 0x1621ff, 0x01efd2, 0x00dd28, 0xf51bfe,
  0x7021ff, 0xffa729, 0xffe999, 0x4c62ff, 0x214aff,
];
const gold = [0xffaf37, 0xffdf84, 0xffd866, 0xfff1b1, 0xfff6d8];
export function randomSequence(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Each light has a sharp filament, soft optical halo and a slow independent
// phase. Surface brightness falls with distance as the LEDs become subpixel.
export class FestivalLights {
  private xyz: Float32Array;
  private rgb: Float32Array;
  private phase: Float32Array;
  private used = 0;
  private colours = new Map<number, T.Color>();
  private random = randomSequence(7143);

  constructor(capacity = 64) {
    this.xyz = new Float32Array(capacity * 3);
    this.rgb = new Float32Array(capacity * 3);
    this.phase = new Float32Array(capacity * 3);
  }

  add(x: number, y: number, z: number, hex: number, size = 1, glitter = 0.26) {
    let colour = this.colours.get(hex);
    if (!colour) {
      colour = new T.Color().setHex(hex);
      this.colours.set(hex, colour);
    }
    const i = this.used;
    if (i === this.xyz.length) {
      const grow = (buffer: Float32Array) => {
        const next = new Float32Array(Math.max(3, 2 * i));
        next.set(buffer);
        return next;
      };
      this.xyz = grow(this.xyz);
      this.rgb = grow(this.rgb);
      this.phase = grow(this.phase);
    }
    this.xyz[i] = x;
    this.xyz[i + 1] = y;
    this.xyz[i + 2] = z;
    this.rgb[i] = colour.r;
    this.rgb[i + 1] = colour.g;
    this.rgb[i + 2] = colour.b;
    this.phase[i] = this.random() * tau;
    this.phase[i + 1] = size;
    this.phase[i + 2] = glitter;
    this.used += 3;
  }
  points(
    night: { value: number },
    seconds: { value: number },
    screen: { value: number },
  ) {
    const g = new T.BufferGeometry();
    g.setAttribute(
      'position',
      new T.BufferAttribute(this.xyz.subarray(0, this.used), 3),
    );
    g.setAttribute(
      'tint',
      new T.BufferAttribute(this.rgb.subarray(0, this.used), 3),
    );
    g.setAttribute(
      'pulse',
      new T.BufferAttribute(this.phase.subarray(0, this.used), 3),
    );
    const mat = new T.ShaderMaterial({
      uniforms: { night, seconds, screen },
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: T.AdditiveBlending,
      vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec3 tint, pulse;
      uniform float night, seconds, screen;
      varying vec3 glow;
      varying float energy;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        float width=screen*projectionMatrix[1][1]*.095*abs(pulse.y)*length(modelMatrix[0].xyz)/max(1.,-p.z);
        if(pulse.y>0.) width=min(width,17.+pulse.y*2.);

        gl_PointSize=clamp(width,2.4,64.);
        float phase=sin(seconds*(1.65+pulse.x*.22)+pulse.x*17.);
        float glint=pow(max(0.,phase),7.);
        glow=pulse.y<0.?-tint:tint;
        energy=min(1.,width/2.4) * mix(.54,1.,night)
            * (1. - pulse.z*.63 + pulse.z*glint*1.9);
        #include <logdepthbuf_vertex>
      }`,
      fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec3 glow;
      varying float energy;
      void main(){
        #include <logdepthbuf_fragment>
        vec2 q=2.*gl_PointCoord-1.;
        float d=dot(q,q);
        float core=exp(-34.*d);
        float corona=exp(-5.8*d);
        gl_FragColor = glow.r < 0.
          ? vec4(-glow,energy*.38*exp(-4.*d))
          : vec4(glow*(1.24+core*.61),energy*(core+.116*corona));
        #include <colorspace_fragment>
      }`,
    });
    const pts = new T.Points(g, mat);
    pts.raycast = () => {};
    pts.renderOrder = 4;
    pts.userData.excludeFromSSAO = true;
    return pts;
  }
}

// A feathery hemlock spray with a central stem, side twigs and fine needles.
// Packed into a cutout so thousands of irregular boughs share one draw.
function tipMap() {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const random = randomSequence(208);
  const line = (
    x: number,
    y: number,
    X: number,
    Y: number,
    w: number,
    colour: string,
  ) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(X, Y);
    ctx.stroke();
  };
  ctx.lineCap = 'round';
  line(127, 255, 128, 12, 5, '#909788');
  for (let i = 0; i < 22; i++)
    for (const d of [-1, 1]) {
      const t = (i + random()) / 22,
        y = 250 - 224 * t,
        dx = d * (26 + 77 * (1 - t)) * (0.75 + 0.25 * random()),
        dy = -28 - 28 * random();
      line(128, y, 128 + dx, y + dy, 2, '#bcc1ac');
      for (let j = 0; j < 18; j++) {
        const a = j / 18,
          x = 128 + dx * a,
          Y = y + dy * a;
        const c = ['#f7fff7', '#a6ae99', '#ccd4c0', '#848d80'][
          Math.floor(random() * 4)
        ];
        line(
          x,
          Y,
          x + d * (4 + 12 * random()),
          Y - (j % 2 ? 1 : -0.4) * (4 + 12 * random()),
          2.6,
          c,
        );
      }
    }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

function* needleShell(random: () => number, main: boolean) {
  const count = main ? 5400 : 1200;
  const pos = new Float32Array(count * 12),
    col = new Float32Array(count * 12),
    uv = new Float32Array(count * 8),
    ix = new Uint16Array(count * 6);
  const tint = new T.Color();
  for (let i = 0; i < count; i++) {
    const t = 1 - Math.sqrt(random()),
      a = i * 2.39996323;
    const c = Math.cos(a),
      s = Math.sin(a),
      width = (0.26 + random() * 0.24) * (1 - 0.66 * t);
    const radius = 6.68 * (1 - t) + 0.09,
      base = 21.83 * t + 0.26,
      depth = 0.38 + random() * 0.43;
    const rise = (random() - 0.4) * 0.77 + t * 0.56,
      roll = (random() - 0.5) * 0.48;
    const offset = i * 4;
    const green = random();
    tint.setRGB(
      0.012 + green * 0.018,
      0.062 + green * 0.122,
      0.032 + green * 0.064,
    );
    for (let j = 0; j < 4; j++) {
      const u = j % 2 ? 1 : -1;
      const v = j >> 1;
      const r = radius - 0.6 + v * (depth + 0.42);
      const x = width * u;
      const index = (offset + j) * 3;
      pos[index] = c * r - s * x;
      pos[index + 1] = base + rise * v + roll * x;
      pos[index + 2] = s * r + c * x;
      uv[(offset + j) * 2] = (u + 1) * 0.5;
      uv[(offset + j) * 2 + 1] = v;
      const k = 0.54 + v * 0.64;
      col[index] = tint.r * k;
      col[index + 1] = tint.g * k;
      col[index + 2] = tint.b * k;
    }
    ix[i * 6] = offset;
    ix[i * 6 + 1] = ix[i * 6 + 4] = offset + 1;
    ix[i * 6 + 2] = ix[i * 6 + 3] = offset + 2;
    ix[i * 6 + 5] = offset + 3;
    if (i % 900 === 899) yield;
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.BufferAttribute(uv, 2));
  g.setAttribute('color', new T.BufferAttribute(col, 3));
  g.setIndex(new T.BufferAttribute(ix, 1));
  g.computeVertexNormals();
  if (main) {
    yield;
    g.computeBoundingSphere();
  }
  return g;
}

// Hexagonal LED rosettes sit above the branches on tangent frames. The
// double outline of the eight-point star stays open against the sky.
function* snowLights(leds: FestivalLights, main: boolean) {
  const xyz: number[] = [],
    indices: number[] = [];
  function frame(a: number, y: number, r: number, scale: number, kind: number) {
    const c = Math.cos(a),
      s = Math.sin(a);
    const project = (x: number, h: number, d: number) => {
      const l = r - h * 0.29 * scale + d;
      return [
        s * l + c * x * scale,
        y + h * scale,
        c * l - s * x * scale,
      ] as const;
    };
    function stroke(x: number, h: number, X: number, H: number) {
      const len = Math.hypot(X - x, H - h),
        w = (kind === 2 ? 0.027 : 0.019) / len;
      const dx = -(H - h) * w,
        dh = (X - x) * w;
      const i = xyz.length / 3;
      for (const [u, v] of [
        [x - dx, h - dh],
        [x + dx, h + dh],
        [X - dx, H - dh],
        [X + dx, H + dh],
      ])
        xyz.push(...project(u, v, 0));
      indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
      const n = Math.ceil((len * scale) / 0.063);
      for (let j = 0; j < n; j++) {
        const q = j / n;
        leds.add(
          ...project(x + (X - x) * q, h + (H - h) * q, 0.025),
          main ? 0xc4edff : 0xffe589,
          main ? 1.22 : 2.8,
          0.04,
        );
      }
    }
    leds.add(
      ...project(0, 0, 0.1),
      main ? 0x8ad7ff : 0xffbb41,
      kind === 2 ? -18 : -10,
      0,
    );
    if (kind === 2) {
      for (const size of [1, 0.72])
        for (let i = 0; i < 16; i++) {
          const angle = (i * tau) / 16,
            next = angle + tau / 16;
          const u = (i % 2 ? 0.38 : i % 4 ? 0.77 : 1) * size,
            v = (i % 2 ? (i % 4 === 1 ? 0.77 : 1) : 0.38) * size;
          stroke(
            Math.sin(angle) * u,
            Math.cos(angle) * u,
            Math.sin(next) * v,
            Math.cos(next) * v,
          );
        }
      return;
    }
    for (let i = 0; i < 6; i++) {
      const b = (i * tau) / 6;
      const arm = (x: number, z: number, X: number, Z: number) =>
        stroke(
          x * Math.cos(b) + z * Math.sin(b),
          z * Math.cos(b) - x * Math.sin(b),
          X * Math.cos(b) + Z * Math.sin(b),
          Z * Math.cos(b) - X * Math.sin(b),
        );
      arm(0, 0, 0, 1);
      for (const d of [-1, 1]) {
        arm(0, 0.59, d * 0.24, 0.81);
        arm(0, 0.37, d * 0.19, 0.54);
        if (kind === 1) {
          arm(0, 1, d * 0.23, 0.6);
          arm(d * 0.23, 0.6, d * 0.42, 0.72);
        } else arm(0, 0.29, d * 0.24, 0.16);
      }
    }
  }
  if (main) {
    for (const [row, count] of [12, 10, 9, 8, 6, 5, 4, 3, 2].entries()) {
      const y = 1.88 + 2.25 * row;
      for (let k = 0; k < count; k++) {
        const a = (tau * (k + 0.48 * (row % 2))) / count + 0.4;
        frame(
          a,
          y,
          6.78 * (1 - (y - 0.25) / 21.83) + 0.44,
          (0.69 + 0.16 * Math.cos(3.1 * k + row)) * (1 - 0.032 * row),
          (row + k) % 2,
        );
        if (k % 6 === 5) yield;
      }
    }
  }
  yield;
  frame(-0.36, 22.39, 0.015, 0.82, 2);
  frame(Math.PI / 2 - 0.36, 22.39, 0.015, 0.82, 2);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  g.setIndex(indices);
  return new T.Mesh(
    g,
    new T.MeshBasicMaterial({
      color: main ? 0xf0fbff : 0xffdf84,
      side: T.DoubleSide,
      toneMapped: false,
    }),
  );
}

export function festivalFir(...args: Parameters<typeof festivalFirSteps>) {
  return finishSteps(festivalFirSteps(...args));
}

// The local seed and light phases advance in their original order. The
// plaza attaches the completed group only after all its parts are ready.
export function* festivalFirSteps(
  main: boolean,
  night: { value: number },
  snow: { value: number },
  seconds: { value: number },
  screen: { value: number },
  neighbourhood = false,
) {
  const group = new T.Group();
  const random = randomSequence(main ? 2126 : 3838);
  const tips = new T.MeshStandardMaterial({
    map: tipMap(),
    alphaTest: 0.245,
    side: T.DoubleSide,
    vertexColors: true,
    roughness: 0.95,
  });
  tips.onBeforeCompile = (shader) => {
    shader.uniforms.dusting = snow;
    shader.fragmentShader =
      'uniform float dusting;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      float snowTip = smoothstep(.36,.985,vMapUv.y) * dusting;
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.6,.74,.83),snowTip*.82);`,
      );
  };
  if (main) yield;
  const core = new T.Mesh(
    new T.ConeGeometry(6.45, 21.75, 48, 14),
    new T.MeshStandardMaterial({ color: 0x0b3529, roughness: 1 }),
  );
  core.position.y = 11.06;
  core.castShadow = true;
  yield;
  group.add(core, new T.Mesh(yield* needleShell(random, main), tips));
  yield;
  const n = main ? 100000 : neighbourhood ? 14400 : 4100;
  // Reserve room for the snowflake frames and double star, too. This is
  // only a capacity hint; changing the design cannot truncate the lights.
  const leds = new FestivalLights(n + (neighbourhood ? 0 : main ? 13000 : 500)),
    colours = main ? palette : gold;
  for (let i = 0; i < n; i++) {
    const t = 1 - Math.sqrt(random()),
      a = tau * random(),
      h = 21.78 * t + 0.27;
    const r =
      6.72 * (1 - t) + 0.03 + random() * 0.47 + 0.067 * Math.sin(h * 5 + a * 4);
    const size = main
      ? (0.38 + 0.89 * random()) * (i % 19 === 0 ? 1.66 : 1)
      : neighbourhood
        ? 1 + 1.44 * random()
        : 3.3;
    leds.add(
      Math.sin(a) * r,
      h,
      Math.cos(a) * r,
      colours[Math.floor(random() * colours.length)],
      size,
    );
    if (i % 5000 === 4999) yield;
  }
  const icons = neighbourhood ? null : yield* snowLights(leds, main);
  if (icons) group.add(icons);
  const points = leds.points(night, seconds, screen);
  if (main) {
    // Avoid leaving the first frustum test to scan the 100k bulbs on the
    // same frame as both the initial geometry upload and shader setup.
    yield;
    points.geometry.computeBoundingSphere();
    yield;
  }
  group.add(points);
  group.userData.updateNight = (n: number) => {
    tips.emissive.setRGB(0.003 * n, 0.011 * n, 0.009 * n);
    icons?.material.color
      .setHex(main ? 0xe1faff : 0xffde87)
      .multiplyScalar(0.5 + n * 1.4);
  };
  return group;
}

// All seven smaller displays retain their own gifts, baubles, scalloped
// swags and topper. Only one can be in close range at a time, so share one
// set of sprays and LEDs and move it between sites.
export function makeNeighbourhoodFir(
  night: { value: number },
  snow: { value: number },
) {
  const screen = { value: 720 },
    seconds = { value: 0 };
  const group = festivalFir(false, night, snow, seconds, screen, true);
  group.name = 'Fir tips and close-up string lights';
  group.scale.set(0.345, 0.358, 0.345);
  group.position.y = 1.18;
  const points = group.children.find((c) => c instanceof T.Points) as T.Points<
    T.BufferGeometry,
    T.ShaderMaterial
  >;
  const tint = points.geometry.getAttribute('tint') as T.BufferAttribute;
  const colour = new T.Color();
  const schemes = [
    [0xffc051, 0xffebb2, 0xff9738, 0xffe897, 0xd62415],
    [0xdaf4ff, 0xc0e5ff, 0x9dacff, 0x6cc8ff, 0xfff7ce],
    [0xffc359, 0xf03a25, 0xff7c48, 0xffffc2, 0x4bc995],
  ];
  return {
    group,
    update(site: T.Group, index: number, pixels: number) {
      if (group.parent !== site) {
        if (group.parent) group.parent.children[0].visible = true;
        site.children[0].visible = false;
        site.add(group);
        const palette = schemes[(index - 1) % schemes.length];
        for (let i = 0; i < tint.count; i++) {
          colour.setHex(palette[i % palette.length]);
          tint.setXYZ(i, colour.r, colour.g, colour.b);
        }
        tint.needsUpdate = true;
      }
      seconds.value = performance.now() * 0.001;
      screen.value = pixels;
      group.userData.updateNight(night.value);
    },
    leave() {
      if (group.parent) group.parent.children[0].visible = true;
      group.removeFromParent();
    },
    dispose() {
      this.leave();
      group.traverse((c) => {
        if (c instanceof T.Points || c instanceof T.Mesh) {
          c.geometry.dispose();
          c.material.map?.dispose();
          c.material.dispose();
        }
      });
    },
  };
}
