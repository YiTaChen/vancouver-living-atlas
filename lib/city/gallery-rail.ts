import * as T from 'three';
import { FestivalLights, randomSequence } from './gallery-tree';

type Uniform = { value: number };
const radius = 7.44,
  count = 18,
  step = (Math.PI * 2) / count;

// Two original screen-print designs share a texture. Mirror the landscape on
// every third panel, keeping six wordmarks legible from around the square.
function bannerMap() {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 352;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const dye = ctx.createLinearGradient(0, 0, 0, 352);
  dye.addColorStop(0, '#9a0a25');
  dye.addColorStop(0.13, '#d81530');
  dye.addColorStop(0.76, '#b40b27');
  dye.addColorStop(1, '#8d1021');
  ctx.fillStyle = dye;
  ctx.fillRect(0, 0, 2048, 352);
  const random = randomSequence(1903);
  const pine = (x: number, y: number, h: number, ink: string) => {
    ctx.fillStyle = ink;
    ctx.fillRect(x - 0.039 * h, y - 0.21 * h, 0.078 * h, 0.21 * h);
    ctx.beginPath();
    ctx.moveTo(x, y - h);
    for (const s of [1, -1]) {
      for (const [u, v] of [
        [0.166, 0.64],
        [0.091, 0.665],
        [0.23, 0.424],
        [0.132, 0.448],
        [0.285, 0.158],
      ]) {
        ctx.lineTo(x + u * h * s, y - v * h);
      }
      ctx.lineTo(x, y - 0.18 * h);
      ctx.moveTo(x, y - h);
    }
    ctx.fill();
  };
  const white = '#fff8ec';
  for (const offset of [0, 1024]) {
    ctx.save();
    ctx.translate(offset, 0);
    ctx.beginPath();
    ctx.rect(0, 0, 1024, 352);
    ctx.clip();
    // Screened pines behind an unbroken bank of snow.
    for (let i = 0; i < 22; i++) {
      const height = (offset ? 106 : 40) * (1 + random());
      pine(i * 49, 320, height, '#df3646');
    }
    for (let i = 0; i < 74; i++) {
      const x = random() * 1024,
        y = 31 + random() * 233;
      if (!offset && x > 145 && x < 879 && y > 74 && y < 255) continue;
      ctx.fillStyle = i % 4 ? '#f39189' : white;
      ctx.beginPath();
      ctx.arc(x, y, 1 + random() * 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = white;
    ctx.beginPath();
    ctx.moveTo(0, 297);
    ctx.bezierCurveTo(233, 248, 433, 343, 703, 295);
    ctx.bezierCurveTo(870, 264, 945, 307, 1024, 297);
    ctx.lineTo(1024, 352);
    ctx.lineTo(0, 352);
    ctx.fill();
    if (!offset) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 136px Georgia, serif';
      ctx.fillText('Vancouver', 512, 170, 693);
      for (const x of [95, 929]) pine(x, 309, 207, white);
    } else {
      for (const [x, h] of [
        [55, 106],
        [169, 235],
        [261, 156],
        [381, 95],
        [477, 169],
        [579, 119],
        [719, 232],
        [839, 130],
        [968, 93],
      ])
        pine(x, 321, h, white);
    }
    for (const x of [172, 501, 831]) {
      ctx.save();
      ctx.translate(x, offset ? 54 : 71);
      ctx.fillStyle = '#ffde9e';
      ctx.beginPath();
      for (let j = 0; j < 8; j++) {
        const a = (j * Math.PI) / 4,
          r = j % 2 ? 4 : 16;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = '#83162d';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 5]);
    ctx.strokeRect(9, 9, 1006, 334);
    ctx.restore();
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

/** Each bay is a straight rail between two measured feet. The cloth and
 * light strings follow those exact endpoints, including crossfall. */
export function makeRail(
  night: Uniform,
  seconds: Uniform,
  screen: Uniform,
  floor: (x: number, z: number) => number = (_x, z) => -0.023 * z,
) {
  const group = new T.Group();
  group.name = 'Gallery • tree barricade';
  const xyz: number[] = [],
    uv: number[] = [],
    ix: number[] = [];
  const lights = new FestivalLights();
  const transforms: T.Matrix4[] = [],
    colors: T.Color[] = [];
  const up = new T.Vector3(0, 1, 0);
  function tube(a: T.Vector3, b: T.Vector3, r: number, tint: number) {
    const axis = b.clone().sub(a);
    transforms.push(
      new T.Matrix4().compose(
        a.clone().lerp(b, 0.5),
        new T.Quaternion().setFromUnitVectors(up, axis.clone().normalize()),
        new T.Vector3(r, axis.length(), r),
      ),
    );
    colors.push(new T.Color(tint));
  }
  const base = (a: number, r: number) => {
    const x = r * Math.sin(a),
      z = r * Math.cos(a);
    return new T.Vector3(x, floor(x, z), z);
  };
  const posts = Array.from({ length: count }, (_, i) =>
    base((i - 0.5) * step, radius),
  );
  const steel = 0x89959f;
  for (let i = 0; i < count; i++) {
    const start = posts[i],
      end = posts[(i + 1) % count];
    const a = i * step;
    const normal = new T.Vector3(Math.sin(a), 0, Math.cos(a));
    const point = (t: number, height: number, out = 0) => {
      const p = start.clone().lerp(end, t).addScaledVector(normal, out);
      p.y += height;
      return p;
    };
    const foot = (d: number, h: number) => {
      const p = base(a - step / 2, radius + d);
      p.y += h;
      return p;
    };
    const post = (h: number) => point(0, h);
    tube(foot(-0.245, 0.033), foot(0.245, 0.033), 0.032, steel);
    for (const s of [-1, 1]) {
      const p = foot(0.23 * s, 0);
      tube(p, p.clone().addScaledVector(up, 0.053), 0.051, 0x343b43);
    }
    tube(post(0.026), post(0.16), 0.047, 0x53606a);
    tube(post(0.11), post(1.108), 0.029, steel);
    tube(post(1.08), post(1.126), 0.036, 0xd3dce3);
    for (const h of [0.141, 1.061]) {
      tube(point(0, h), point(1, h), 0.021, steel);
      for (const t of [0.034, 0.966])
        tube(point(t, h - 0.048), point(t, h + 0.047), 0.014, 0x56616b);
    }

    // Gentle tension folds between the cable ties. Leave a narrow reveal
    // along each upright and a clear strip of visible pavement underneath.
    const cuts = 28,
      rows = 6;
    for (let u = 0; u <= cuts; u++)
      for (let v = 0; v <= rows; v++) {
        const t = u / cuts,
          s = v / rows;
        const sag = Math.sin(t * Math.PI);
        const crease =
          0.009 * Math.sin(t * 51 + s * 3) + 0.006 * Math.sin(t * 23 - s * 4);
        const p = point(
          0.018 + 0.964 * t,
          0.177 + 0.848 * s - 0.021 * sag,
          sag * (0.033 * Math.sin(s * Math.PI) + crease) + 0.006,
        );
        const index = xyz.length / 3;
        xyz.push(p.x, p.y, p.z);
        const x = i % 3 === 2 ? 1 - t : t;
        uv.push((i % 3 ? 0.5 : 0) + 0.001 + 0.498 * x, 0.002 + 0.996 * s);
        if (u && v) {
          const prev = index - rows - 1;
          ix.push(prev - 1, index - 1, prev, prev, index - 1, index);
        }
      }
    const cable = (t: number) =>
      point(t, 1.092 - 0.083 * Math.sin(Math.PI * t), 0.043);
    for (let j = 0; j < 16; j++) {
      tube(cable(j / 16), cable((j + 1) / 16), 0.0065, 0x33413e);
      const p = cable((j + 0.5) / 16);
      lights.add(
        p.x + 0.016 * normal.x,
        p.y,
        p.z + 0.016 * normal.z,
        j % 3 ? 0xffc461 : 0xffecc8,
        1.3,
        0.08,
      );
    }
  }

  const hardware = new T.InstancedMesh(
    new T.CylinderGeometry(1, 1, 1, 8),
    new T.MeshStandardMaterial({ roughness: 0.52, metalness: 0.34 }),
    transforms.length,
  );
  transforms.forEach((matrix, i) => {
    hardware.setMatrixAt(i, matrix);
    hardware.setColorAt(i, colors[i]);
  });
  hardware.name = 'Galvanized rails, stanchions and festoon cable';
  hardware.receiveShadow = true;
  const fabric = new T.BufferGeometry();
  fabric.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  fabric.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  fabric.setIndex(ix);
  fabric.computeVertexNormals();
  const map = bannerMap();
  const paint = new T.MeshStandardMaterial({
    color: map ? 0xffffff : 0xb90d25,
    map,
    side: T.DoubleSide,
    roughness: 0.94,
  });
  paint.onBeforeCompile = (shader) => {
    shader.uniforms.railNight = night;
    shader.fragmentShader =
      'uniform float railNight;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
      #include <emissivemap_fragment>
      totalEmissiveRadiance += railNight*diffuseColor.rgb*vec3(.39,.31,.24);
    `,
      );
  };
  const panels = new T.Mesh(fabric, paint);
  panels.name = 'Vancouver tree lighting • printed scrim';
  panels.castShadow = panels.receiveShadow = true;
  hardware.raycast = panels.raycast = () => {};
  group.add(hardware, panels, lights.points(night, seconds, screen));
  return group;
}
