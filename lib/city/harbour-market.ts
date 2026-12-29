import * as T from 'three';
import type { CityEngine } from './engine';
import { visitorSteps } from './gallery-crowd';
import { advanceFestival, warmFestival } from './festival-steps';
import { makeGroveTree } from './gallery-grove';
import { boothSteps } from './gallery-sides';
import { FestivalLights, randomSequence } from './gallery-tree';

type Floor = (x: number, z: number) => number;
type Uniform = { value: number };
type Site = [number, number, number];

// Local +Z points to Canada Place. The existing tree is at (-2, 17) and
// the stag at (9, 23). The entire lane fits on the land mesh, west of the
// convention podium. Leave both ends open for the walk to the seawall.
const X = 724,
  Z = -367;
const sides = [-1, 1];
const gateway: Site[] = sides.map((s) => [s * 12.5, 10.6, -s * 0.79]);
const huts: Site[] = sides.flatMap((s) =>
  [2.2, -4.8].map((z) => [s * 8.4, z, (-s * Math.PI) / 2] as Site),
);
const masts = sides.flatMap((s) => [6.6, -1.3, -9.2].map((z) => [s * 5.85, z]));
const maples = sides.map((s) => [8 * s, -11.4]);

const signs = [
  ['Gingerbread', 'S P I C E D   B I S C U I T S', 0x9f1c2d],
  ['Fir & Flame', 'B E E S W A X   C A N D L E S', 0x1a594b],
  ['The Cider Mill', 'H O T   S P I C E D   A P P L E', 0x814429],
  ['Paper Stars', 'H A N D M A D E   G I F T S', 0x244469],
  [
    'Christmas Market',
    'J A C K    P O O L E    P L A Z A     •     V A N C O U V E R',
    0x83152a,
  ],
] as const;

// One sheet for the double-sided entrance and four different shop fronts.
function signSheet() {
  if (typeof document === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  signs.forEach(([title, detail, hue], i) => {
    const h = 1024 / signs.length;
    ctx.save();
    ctx.translate(0, i * h);
    ctx.fillStyle = '#' + hue.toString(16);
    ctx.fillRect(0, 0, 1024, h + 1);
    ctx.strokeStyle = '#f6c779';
    ctx.lineWidth = 3;
    ctx.strokeRect(11, 10, 1002, h - 20);
    ctx.fillStyle = '#fff3d2';
    ctx.font = 'bold 113px Georgia,serif';
    ctx.fillText(title, 512, 82, 838);
    ctx.font = 'bold 29px Georgia,serif';
    ctx.fillStyle = '#ffdb92';
    ctx.fillText(detail, 512, 161, 855);
    for (const x of [61, 963]) {
      ctx.beginPath();
      for (let j = 0; j < 16; j++) {
        const r = j % 2 ? 10 : j % 4 ? 22 : 36;
        ctx.lineTo(
          x + r * Math.sin((j * Math.PI) / 8),
          102 + r * Math.cos((j * Math.PI) / 8),
        );
      }
      ctx.fill();
    }
    ctx.restore();
  });
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// Batch by finish and shape across the entire lane. Interior bounce belongs
// to the covered counters only. The roof batch is exposed to accumulation.
class Fixtures {
  transforms: T.Matrix4[] = [];
  tints: number[] = [];
  constructor(
    readonly shape: T.BufferGeometry,
    readonly finish: T.Material,
  ) {}
  add(pose: T.Object3D, parent: T.Matrix4, colour: number) {
    pose.updateMatrix();
    this.transforms.push(new T.Matrix4().multiplyMatrices(parent, pose.matrix));
    this.tints.push(colour);
  }
  mesh() {
    const mesh = new T.InstancedMesh(
      this.shape,
      this.finish,
      this.transforms.length,
    );
    const tint = new T.Color();
    this.transforms.forEach((m, i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, tint.setHex(this.tints[i]));
    });
    mesh.receiveShadow = true;
    return mesh;
  }
}

function makeLane(
  floor: Floor,
  night: Uniform,
  seconds: Uniform,
  screen: Uniform,
) {
  const lane = new T.Group();
  lane.name = 'Harbour • chalet walk';
  const rng = randomSequence(4628);
  const gold = 0xe6ac52,
    cream = 0xffedca,
    oak = 0x974c2c,
    cedar = 0x613721;
  const pine = [0x155441, 0x246249, 0x184636, 0x327253];
  const lamps = new FestivalLights();
  const cords: number[] = [],
    letters: number[] = [],
    uv: number[] = [];
  const satin = new T.MeshStandardMaterial({ roughness: 0.81 });
  const warm = satin.clone(),
    exterior = satin.clone();
  const bounce = { value: 0.16 };
  // Local coordinates survive instancing. Light the timber and wares with
  // a soft falloff from each pair of pendants, without 8 extra point lights.
  satin.onBeforeCompile = warm.onBeforeCompile = (shader) => {
    shader.uniforms.marketLight = bounce;
    shader.vertexShader =
      'varying vec3 marketPosition;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         marketPosition = (instanceMatrix * vec4(position,1.)).xyz;`,
      );
    shader.fragmentShader =
      'uniform float marketLight; varying vec3 marketPosition;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
      #include <emissivemap_fragment>
      vec3 q=marketPosition;
      float along=abs(abs(q.z+1.3)-3.5);
      vec3 d=vec3(abs(q.x)-7.55,q.y-2.,along-1.32);
      float lamp=1.22/(.88+dot(d,d));
      float windowLight=.31*(1.-smoothstep(1.7,2.15,along))
                   * (1.-smoothstep(1.3,1.7,abs(abs(q.x)-8.4)));
      float beam=.42*(1.-smoothstep(.4,1.4,abs(q.z-6.6)));
      float contact=smoothstep(.0,.85,q.y);
      float outside=smoothstep(1.91,2.02,along);
      totalEmissiveRadiance += diffuseColor.rgb*vec3(1.,.67,.35)*marketLight
                 * (lamp+beam+windowLight+.07)*(.38+.62*contact)*(1.-.77*outside);
    `,
      );
  };
  // Warm spill along the eaves. Snow changes the albedo first, keeping the
  // ridge pale while the red roofing is visible on steeper sections.
  exterior.onBeforeCompile = (shader) => {
    shader.uniforms.marketLight = bounce;
    shader.fragmentShader =
      'uniform float marketLight;\n' +
      shader.fragmentShader.replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
       totalEmissiveRadiance += marketLight*diffuseColor.rgb*vec3(.19,.087,.065);`,
      );
  };
  const illuminated = new T.MeshBasicMaterial({ toneMapped: false });
  const box = new T.BoxGeometry(),
    facet = new T.IcosahedronGeometry(1),
    tin = new T.CylinderGeometry(1, 1, 1, 10);
  const boards = new Fixtures(box, satin),
    roof = new Fixtures(box, exterior);
  const counter = new Fixtures(box, warm),
    tins = new Fixtures(tin, warm),
    leaves = new Fixtures(facet, satin),
    wares = new Fixtures(facet, warm);
  const bulbs = new Fixtures(new T.OctahedronGeometry(1), illuminated);
  const trim = new Fixtures(box, illuminated);
  const pose = new T.Object3D(),
    anchor = new T.Object3D(),
    point = new T.Vector3();
  function part(
    batch: Fixtures,
    hex: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h = w,
    d = w,
    roll = 0,
    yaw = 0,
  ) {
    pose.position.set(x, y, z);
    pose.scale.set(w, h, d);
    pose.rotation.set(0, yaw, roll, 'YXZ');
    batch.add(pose, anchor.matrix, hex);
  }
  function light(
    x: number,
    y: number,
    z: number,
    size: number,
    hex = 0xffce6b,
  ) {
    point.set(x, y, z).applyMatrix4(anchor.matrix);
    lamps.add(point.x, point.y, point.z, hex, size, 0.1);
  }
  function board(
    i: number,
    y: number,
    z: number,
    w: number,
    h: number,
    dir = 1,
  ) {
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
      [1, 1],
      [0, 1],
    ]) {
      point
        .set(w * (u - 0.5) * dir, y + h * (v - 0.5), z)
        .applyMatrix4(anchor.matrix);
      letters.push(point.x, point.y, point.z);
      uv.push(u * 0.996 + 0.002, 1 - (i + 0.995 - 0.99 * v) / signs.length);
    }
  }
  function garland(x: number, y: number, z: number, j: number) {
    for (let k = 0; k < 3; k++)
      part(
        leaves,
        pine[(k + j) % 4],
        x + (rng() - 0.5) * 0.14,
        y + (rng() - 0.5) * 0.16,
        z + rng() * 0.084,
        0.176,
        0.064,
        0.074,
        (k - 1) * 0.74 + rng() * 0.34,
      );
    if (j % 3 === 0)
      part(wares, j % 2 ? gold : 0xea152a, x, y - 0.056, z + 0.115, 0.07);
    else light(x, y, z + 0.155, 1.65);
  }
  // Four crossing pairs of faceted points with two smaller lateral fans.
  // The changing silhouette lets the stars read from underneath as well.
  function star(x: number, y: number, z: number, r: number) {
    for (let j = 0; j < 4; j++) {
      const c = j % 2 ? 0xff982e : 0xffe6a7;
      part(
        bulbs,
        c,
        x,
        y,
        z,
        0.26 * r,
        j % 2 ? 0.84 * r : r,
        0.24 * r,
        (j * Math.PI) / 4,
      );
      if (j)
        part(
          bulbs,
          0xffc15c,
          x,
          y,
          z,
          0.23 * r,
          0.67 * r,
          0.28 * r,
          (j * Math.PI) / 4,
          Math.PI / 2,
        );
    }
    light(x, y, z, -r * 20, 0xff9f35);
  }
  // Stock the shelves with iced biscuits, pillar candles, labelled cider
  // bottles and individually tied parcels. Heights vary along each shelf.
  function stock(i: number, x: number, y: number, z: number, j: number) {
    const h = 0.19 + 0.12 * rng(),
      colour = [0x1a6357, 0xc32231, cream, gold, 0x578b90][j % 5];
    if (i === 0 && j % 3 === 1) {
      // Gingerbread village, little icing roofs and a cinnamon chimney.
      part(counter, 0xae5428, x, y + 0.104, z, 0.205, 0.207, 0.172);
      part(counter, 0x59261a, x, y + 0.057, z + 0.086, 0.055, 0.112, 0.012);
      part(
        counter,
        0x914027,
        x + 0.044,
        y + 0.272,
        z - 0.027,
        0.048,
        0.135,
        0.052,
      );
      for (const s of sides) {
        part(
          counter,
          cream,
          x + s * 0.057,
          y + 0.229,
          z,
          0.159,
          0.032,
          0.202,
          -s * 0.52,
        );
        part(
          counter,
          cream,
          x + s * 0.064,
          y + 0.124,
          z + 0.089,
          0.035,
          0.052,
          0.014,
        );
      }
    } else if (i === 0) {
      for (let k = 0; k < 3; k++) {
        part(
          tins,
          k % 2 ? 0xc47632 : 0x9a451e,
          x,
          y + 0.023 + k * 0.046,
          z,
          0.117,
          0.045,
          0.117,
        );
        part(tins, cream, x, y + 0.043 + k * 0.046, z, 0.084, 0.012, 0.084);
      }
      part(wares, 0xbf1933, x, y + 0.157, z, 0.029);
    } else if (i === 1) {
      part(tins, j % 3 ? 0xffd191 : cream, x, y + h * 0.5, z, 0.083, h, 0.083);
      part(tins, gold, x, y + 0.062, z, 0.086, 0.043, 0.086);
      part(bulbs, 0xffe186, x, y + h + 0.036, z, 0.019, 0.054, 0.019);
      light(x, y + h + 0.038, z, -1.8);
    } else if (i === 2) {
      part(
        tins,
        j % 3 ? 0x863d17 : 0x436133,
        x,
        y + h * 0.5,
        z,
        0.076,
        h,
        0.076,
      );
      part(tins, cream, x, y + h * 0.46, z, 0.077, h * 0.56, 0.077);
      part(tins, oak, x, y + h + 0.033, z, 0.035, 0.082, 0.035);
      part(tins, gold, x, y + h + 0.08, z, 0.041, 0.02, 0.041);
    } else {
      part(counter, colour, x, y + h * 0.5, z, 0.237, h, 0.18);
      part(counter, gold, x, y + h * 0.5, z, 0.039, h + 0.005, 0.185);
      part(counter, gold, x, y + h * 0.51, z, 0.239, 0.036, 0.188);
      for (const s of sides)
        part(
          wares,
          0xf6b55f,
          x + 0.038 * s,
          y + h + 0.018,
          z,
          0.052,
          0.026,
          0.03,
          s * 0.38,
        );
    }
  }
  for (const [i, [x, z, angle]] of huts.entries()) {
    const accent = signs[i][2];
    anchor.position.set(x, floor(x, z) - 0.022, z);
    anchor.rotation.y = angle;
    anchor.updateMatrix();
    // Mortised corner posts, lap siding and projecting, pitched eaves.
    for (let k = 0; k < 15; k++) {
      const hue = [0xefdcb8, 0xe0c69e, 0xf9e7c8][k % 3],
        y = 0.073 + k * 0.17;
      part(boards, hue, 0, y, -1.28, 4.05, 0.166, 0.105);
      for (const s of sides)
        part(boards, hue, s * 1.995, y, 0, 0.087, 0.166, 2.48);
      if (k < 6) part(counter, accent, 0, y, 1.22, 4.03, 0.166, 0.12);
      // Front and rear gables rise to the ridge at 3.86 m.
      if (k < 9)
        for (const s of sides)
          part(
            boards,
            k % 2 ? oak : 0xa75e38,
            0,
            2.58 + k * 0.154,
            s * 1.275,
            3.92 - 0.469 * k,
            0.15,
            0.14,
          );
    }
    for (const s of sides) {
      // Shuttered windows are visible on the approach from the street.
      part(boards, cedar, s * 2.046, 1.49, 0, 0.068, 1.036, 0.913);
      part(trim, 0xffbd58, s * 2.083, 1.49, 0, 0.02, 0.895, 0.781);
      part(boards, cedar, s * 2.1, 1.49, 0, 0.025, 0.957, 0.052);
      for (const edge of sides) {
        part(
          boards,
          cedar,
          s * 2.1,
          1.49 + edge * 0.152,
          0,
          0.025,
          0.043,
          0.822,
        );
        part(
          boards,
          accent,
          s * 2.052,
          1.49,
          edge * 0.703,
          0.055,
          1.028,
          0.424,
        );
        for (const offset of sides)
          part(
            boards,
            cedar,
            s * 2.097,
            1.49 + offset * 0.363,
            edge * 0.703,
            0.052,
            0.08,
            0.43,
          );
      }
      part(boards, oak, s * 2.111, 0.956, 0, 0.193, 0.102, 1.105);
      light(s * 2.125, 1.49, 0, -7.5);
      for (let k = 0; k < 9; k++) {
        const pz = (k - 4) * 0.128;
        part(leaves, pine[k % 4], s * 2.185, 1.023, pz, 0.087, 0.081, 0.144);
        if (k % 2) light(s * 2.278, 1.049, pz, 1.43);
        else part(wares, k % 3 ? 0xb71928 : gold, s * 2.245, 1.022, pz, 0.049);
      }
      for (const back of sides)
        part(boards, cedar, s * 1.98, 1.277, back * 1.26, 0.177, 2.62, 0.181);
      part(boards, cream, s * 1.87, 1.61, 1.295, 0.08, 1.31, 0.091);
      part(boards, oak, s * 1.67, 2.22, 1.292, 0.096, 0.87, 0.124, -s * 0.79);
      part(boards, cream, s * 0.95, 0.48, 1.301, 0.061, 2.03, 0.054, -s * 1.15);
      part(roof, 0xa01f25, s * 1.145, 3.114, 0, 2.81, 0.15, 3.34, -s * 0.578);
      for (const face of sides) {
        part(
          boards,
          cream,
          s * 1.16,
          3.078,
          1.687 * face,
          2.795,
          0.181,
          0.119,
          -s * 0.578,
        );
        part(
          boards,
          accent,
          s * 1.16,
          3.05,
          1.753 * face,
          2.79,
          0.067,
          0.028,
          -s * 0.578,
        );
      }
      for (let j = 0; j <= 13; j++) {
        const t = j / 13,
          px = s * (0.06 + t * 2.24),
          py = 3.702 - 1.46 * t;
        part(
          bulbs,
          j % 3 ? 0xffc369 : cream,
          px,
          py,
          1.773,
          0.032,
          0.051,
          0.032,
        );
        light(px, py, 1.803, 1.9);
      }
      part(counter, cedar, s * 1.12, 1.45, -0.98, 0.07, 1.96, 0.38);
      part(tins, cedar, s * 1.32, 2.363, 0.85, 0.024, 0.398, 0.024);
      part(tins, gold, s * 1.32, 2.14, 0.85, 0.15, 0.134, 0.15);
      part(bulbs, cream, s * 1.32, 2.001, 0.85, 0.105, 0.159, 0.105);
      light(s * 1.32, 2.001, 1, -5);
    }
    // A service door and ring of pine on the harbour side of each hut.
    part(boards, cedar, 0, 1.068, -1.345, 1.16, 2.185, 0.09);
    for (let j = -3; j <= 3; j++)
      part(boards, accent, j * 0.14, 1.035, -1.392, 0.136, 2.061, 0.094);
    part(wares, gold, 0.384, 0.947, -1.481, 0.066);
    for (let j = 0; j < 22; j++) {
      const a = (j * Math.PI) / 11,
        px = 0.28 * Math.cos(a),
        py = 1.461 + 0.28 * Math.sin(a);
      part(leaves, pine[j % 4], px, py, -1.475, 0.127, 0.077, 0.101, a + 0.95);
      if (j % 3 === 0)
        part(wares, j % 2 ? gold : 0xc21225, px, py, -1.571, 0.054);
      else light(px, py, -1.602, 1.54);
    }
    star(0, 2.99, -1.487, 0.45);
    for (let j = 0; j <= 22; j++) {
      const px = (j - 11) * 0.169;
      const h = (u: number) => 2.373 - 0.344 * Math.sin(u * 1.65) ** 2;
      light(px, h(px), -1.391, 1.92, j % 3 ? 0xffce6b : cream);
      if (j) {
        point.set(px - 0.169, h(px - 0.169), -1.36).applyMatrix4(anchor.matrix);
        cords.push(point.x, point.y, point.z);
        point.set(px, h(px), -1.36).applyMatrix4(anchor.matrix);
        cords.push(point.x, point.y, point.z);
      }
    }
    part(roof, cedar, 0, 3.878, 0, 0.169, 0.15, 3.43);
    part(counter, cedar, 0, 1.04, 1.251, 4.27, 0.125, 0.64);
    part(counter, gold, 0, 1.04, 1.576, 4.26, 0.036, 0.022);
    part(boards, cream, 0, 0.088, 1.31, 3.93, 0.116, 0.061);
    part(boards, cream, 0, 0.897, 1.31, 3.93, 0.091, 0.061);
    part(counter, 0x5a291a, 0, 1.54, -1.2, 3.63, 1.68, 0.083);
    for (let k = 0; k < 3; k++) {
      const y = 0.866 + k * 0.478;
      part(counter, oak, 0, y, -0.973, 3.45, 0.061, 0.411);
      for (let j = 0; j < 10; j++)
        stock(i, (j - 4.5) * 0.317, y + 0.03, -0.89, j + k);
    }
    for (let j = 0; j < 11; j++) stock(i, (j - 5) * 0.309, 1.106, 1.26, j);
    part(counter, gold, 0, 2.581, 1.54, 2.7, 0.565, 0.126);
    board(i, 2.581, 1.606, 2.647, 0.525);
    for (let j = 0; j <= 22; j++) {
      const px = (j - 11) * 0.17;
      garland(px, 2.963 - 0.226 * px * px, 1.384, j);
    }
    // Small illuminated oculus under the peak.
    for (let j = 0; j < 12; j++) {
      const a = (j * Math.PI) / 6;
      part(
        trim,
        0xffdda0,
        0.189 * Math.cos(a),
        3.277 + 0.189 * Math.sin(a),
        1.409,
        0.041,
        0.105,
        0.04,
        a,
      );
    }
    for (let j = 0; j < 3; j++)
      part(trim, cream, 0, 3.277, 1.405, 0.029, 0.354, 0.04, (j * Math.PI) / 3);
    light(0, 3.277, 1.484, -5.2);
  }
  anchor.matrix.identity();
  // Golden promenade. Small pear bulbs hang from individual sockets along
  // catenaries between the side cables. Keep over 4 m clear under the sign.
  for (const [x, z] of masts) {
    const y = floor(x, z);
    // Keep the cable anchors level even on the falling east side.
    part(boards, cedar, x, (y + 6.19) * 0.5, z, 0.165, 6.23 - y, 0.165);
    part(boards, 0x342e26, x, y + 0.25, z, 0.254, 0.56, 0.254);
    for (const h of [y + 0.536, 5.92, 6.18])
      part(boards, gold, x, h, z, 0.21, 0.067, 0.21);
    part(bulbs, cream, x, 6.32, z, 0.136, 0.206, 0.136);
    light(x, 6.34, z, -5);
    for (let i = 0; i < 108; i++) {
      const a = i * 0.54;
      light(
        x + Math.cos(a) * 0.146,
        y + 0.57 + i * 0.049,
        z + Math.sin(a) * 0.146,
        1.47,
        i % 3 ? 0xffb53e : cream,
      );
    }
    // Two bracket lanterns over the entry. The boxed glass panels sit
    // between brass rails, stepped caps and a small pendant finial.
    if (z > 0) {
      const at = z + 0.576;
      part(boards, cedar, x, 3.58, z + 0.37, 0.12, 0.118, 0.867);
      part(boards, gold, x, 3.58, z + 0.826, 0.148, 0.146, 0.076);
      part(tins, cedar, x, 3.442, at, 0.037, 0.303, 0.037);
      part(trim, 0xffc563, x, 2.977, at, 0.35, 0.525, 0.35);
      for (const s of sides) {
        for (const t of sides)
          part(
            boards,
            cedar,
            x + s * 0.172,
            2.977,
            at + t * 0.172,
            0.043,
            0.578,
            0.043,
          );
        part(boards, cedar, x, 2.977 + s * 0.272, at, 0.475, 0.071, 0.475);
        part(boards, gold, x, 2.977 + s * 0.324, at, 0.389, 0.045, 0.389);
        part(boards, cedar, x, 2.977 + s * 0.373, at, 0.265, 0.072, 0.265);
      }
      part(wares, gold, x, 2.524, at, 0.084, 0.117, 0.084);
      light(x, 2.977, at + 0.181, -11);
      light(x, 2.977, at - 0.181, -11);
    }
  }
  const span = 5.85;
  const wireY = (z: number) =>
    6.04 - 0.24 * Math.sin((Math.PI * (6.6 - z)) / 7.9) ** 2;
  for (const s of sides) {
    const x = s * span;
    for (let i = 0; i < 40; i++) {
      const z = 6.6 - i * 0.395;
      cords.push(x, wireY(z), z, x, wireY(z - 0.395), z - 0.395);
    }
  }
  for (let j = 0; j <= 12; j++) {
    const z = 6.6 - (15.8 * j) / 12;
    const sag = j === 0 ? 0.31 : 0.96 + 0.15 * Math.sin(j * 1.67);
    const y = (x: number) =>
      wireY(z) -
      (sag * (Math.cosh(1) - Math.cosh(x / span))) / (Math.cosh(1) - 1);
    if (j === 0 || j === 6 || j === 12)
      for (const s of sides) {
        const x = s * (j === 0 ? 4.09 : 2.763);
        const top = j === 0 ? 5.255 : y(x);
        cords.push(x, top, z, x, top - 0.759, z);
        star(x, top - 0.779, z, j === 0 ? 0.436 : 0.337);
      }
    for (let k = 0; k < 36; k++) {
      const x = span * (k / 18 - 1),
        end = x + span / 18;
      cords.push(x, y(x), z, end, y(end), z);
      if (!k) continue;
      const h = y(x) - 0.1;
      cords.push(x, h + 0.1, z, x, h, z);
      part(bulbs, k % 4 ? 0xffb837 : cream, x, h, z, 0.032, 0.055, 0.032);
      light(x, h - 0.028, z, 2.33, k % 4 ? 0xffb83e : 0xffefbd);
      if (k % 4 === 0) light(x, h, z, -3.76);
    }
  }
  part(boards, cedar, 0, 5.255, 6.6, 11.83, 0.188, 0.18);
  part(counter, gold, 0, 4.929, 6.6, 5.37, 0.952, 0.27);
  for (const dir of sides) board(4, 4.929, 6.6 + 0.14 * dir, 5.3, 0.882, dir);
  for (let j = 0; j <= 70; j++) {
    const x = (j - 35) * 0.166;
    const edge = Math.max(0, Math.abs(x) - 2.6);
    garland(x, 5.437 - 0.53 * Math.sin(edge * 0.95) ** 2, 6.663, j);
  }
  for (const f of [boards, roof, counter, tins, leaves, wares, bulbs, trim]) {
    const mesh = f.mesh();
    mesh.castShadow = f === boards || f === roof;
    if (f === roof) mesh.name = 'Market roofs';
    lane.add(mesh);
  }
  const wire = new T.BufferGeometry();
  wire.setAttribute('position', new T.Float32BufferAttribute(cords, 3));
  lane.add(
    new T.LineSegments(
      wire,
      new T.LineBasicMaterial({
        color: 0x332619,
        transparent: true,
        opacity: 0.62,
      }),
    ),
    lamps.points(night, seconds, screen),
  );
  const map = signSheet();
  if (map) {
    const panels = new T.BufferGeometry();
    panels.setAttribute('position', new T.Float32BufferAttribute(letters, 3));
    panels.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    const ink = new T.MeshBasicMaterial({ map, toneMapped: false });
    ink.addEventListener('dispose', () => map.dispose());
    lane.add(new T.Mesh(panels, ink));
  }
  lane.userData.updateNight = (n: number) => {
    bounce.value = 0.155 + 0.91 * n;
    illuminated.color.setScalar(1 + 1.05 * n);
  };
  return lane;
}

// Drape contact shadows and pools of amber light over the actual slope in
// one draw. The patches leave both ground detail and snow tracks visible.
function pools(floor: Floor, night: Uniform, snow: Uniform) {
  const position: number[] = [],
    spot: number[] = [],
    index: number[] = [];
  for (const [x, z, a] of [...huts, ...gateway]) {
    const start = position.length / 3;
    for (let j = 0; j <= 8; j++)
      for (let i = 0; i <= 8; i++) {
        const u = (i - 4) * 1.02,
          v = j - 3;
        const px = x + u * Math.cos(a) + v * Math.sin(a),
          pz = z - u * Math.sin(a) + v * Math.cos(a);
        position.push(px, floor(px, pz) + 0.018, pz);
        spot.push(u, v, 0);
        const k = start + 9 * j + i;
        if (i < 8 && j < 8) index.push(k, k + 9, k + 1, k + 1, k + 9, k + 10);
      }
  }
  // The ground is nearly level here. Sample at 1.5 m intervals so the
  // reflected light remains attached across the two slight slope changes.
  const start = position.length / 3;
  for (let j = 0; j <= 20; j++)
    for (let i = 0; i <= 12; i++) {
      const x = (i - 6) * 1.5,
        z = (j - 10) * 1.5 - 1.3;
      position.push(x, floor(x, z) + 0.02, z);
      spot.push(x, z, 1);
      const k = start + 13 * j + i;
      if (i < 12 && j < 20) index.push(k, k + 13, k + 1, k + 1, k + 13, k + 14);
    }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('spot', new T.Float32BufferAttribute(spot, 3));
  geometry.setIndex(index);
  const material = new T.ShaderMaterial({
    uniforms: { night, snow },
    depthWrite: false,
    transparent: true,
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec3 spot;
      varying vec3 source;
      void main(){
        source=spot;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec3 source;
      uniform float night, snow;
      float chalk(vec2 p) {
        vec3 a=fract(p.xyx*vec3(.147,.091,.161));
        a+=dot(a,a.yzx+21.32);
        return fract((a.x+a.y)*a.z);
      }
      float grain(vec2 p){
        vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(chalk(i),chalk(i+vec2(1,0)),f.x),
          mix(chalk(i+vec2(0,1)),chalk(i+vec2(1)),f.x),f.y);
      }
      void main(){
        #include <logdepthbuf_fragment>
        vec2 p=source.xy;
        if(source.z>.5){
          vec2 edge=max(abs(p+vec2(0.,1.3))-vec2(2.8,7.6),0.);
          float wash=1.-smoothstep(0.,6.,length(edge));
          vec2 lantern=vec2(abs(p.x)-5.85,p.y-7.18);
          float pool=.38*exp(-.42*dot(lantern,lantern));
          float flakes=grain(p*2.1)*.54+grain(p*14.)*.24+grain(p*.6)*.22;
          float soft=.088+.041*cos(p.y*1.17)*cos(p.x*.67);
          float scuff=1.-exp(-.21*p.x*p.x);
          float gleam=.52+.87*flakes;
          float ice=snow*smoothstep(.26,.83,flakes+.13*scuff);
          vec3 colour=mix(vec3(1.,.42,.11),vec3(.51,.53,.62),ice*.66);
          gl_FragColor=vec4(colour,night*(pool+soft*wash)*gleam);
        }else{
          float shade=.49*(1.-smoothstep(.0,1.,length(max(abs(p)-vec2(1.9,1.2),0.))));
          vec2 offset=p-vec2(0.,1.45);
          float glow=night*pow(max(0.,1.-dot(vec2(.075,.085),offset*offset)),3.);
          gl_FragColor=vec4(mix(vec3(.008,.015,.035),vec3(1.,.42,.068),glow),max(shade,.34*glow));
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  return new T.Mesh(geometry, material);
}

export function makeHarbourMarket(e: CityEngine) {
  const group = new T.Group();
  group.name = 'Jack Poole Plaza • Christmas Market';
  group.userData.sheltered = true;
  const nav = e.navigation;
  const height = nav?.groundSurface ? nav.groundHeight(X, Z) : 3.9;
  group.position.set(X, height, Z);
  const floor: Floor = (x, z) =>
    nav?.groundSurface
      ? nav.groundHeight(X + x, Z + z) - height
      : -0.003 * x - 0.001 * z - 0.009 * Math.max(x - 3, 0);
  const { night } = e.snowCover,
    seconds = { value: 0 },
    screen = { value: e.renderer.domElement.height };
  const updates: ((n: number, t: number) => void)[] = [];
  const boxes: number[][] = [],
    circles: number[][] = [];
  const addBox = ([x, z, a]: Site, w: number, d: number) =>
    boxes.push([x, z, Math.cos(a), Math.sin(a), w, d]);
  // Keep the centre aisle open and reserve all of the solid footprints on
  // arrival, even if a walker moves faster than the stalls can be drawn.
  for (const site of huts) addBox(site, 2.07, 1.42);
  for (const site of gateway) addBox(site, 2.22, 1.4);
  for (const [x, z] of masts) circles.push([x, z, 0.15]);
  for (const [x, z] of maples) circles.push([x, z, 0.28]);

  let crowd: T.Group | undefined;
  function* build(): Generator<true | void, void> {
    const lane = makeLane(floor, night, seconds, screen);
    group.add(lane, pools(floor, night, e.snowCover.depth));
    e.snowCover.watch(lane.getObjectByName('Market roofs')!);
    yield* warmFestival(e, lane);
    updates.push(lane.userData.updateNight);
    e.renderer.shadowMap.needsUpdate = true;
    for (const site of gateway) {
      yield true;
      const [x, z, a] = site;
      const booth = yield* boothSteps(Math.sign(x));
      booth.name = x < 0 ? 'Harbour • hot chocolate' : 'Harbour • ornaments';
      booth.position.set(x, floor(x, z) - 0.023, z);
      booth.rotation.y = a;
      e.snowCover.watch(booth.getObjectByName('Tensioned canvas')!);
      updates.push(booth.userData.updateNight);
      group.add(booth);
      yield* warmFestival(e, booth);
    }
    e.renderer.shadowMap.needsUpdate = true;
    for (const [i, [x, z]] of maples.entries()) {
      yield true;
      const maple = makeGroveTree(471 + i, night, seconds, screen);
      maple.position.set(x, floor(x, z), z);
      group.add(maple);
    }
    yield true;
    const visitors = yield* visitorSteps('market');
    visitors.userData.setFloor(floor);
    group.add(visitors);
    yield* warmFestival(e, visitors);
    crowd = visitors;
  }
  const stages = build();
  let done = false;
  return {
    group,
    blocked(wx: number, wz: number, r: number) {
      const x = wx - X,
        z = wz - Z;
      if (!group.visible || Math.abs(x) > 16 + r || Math.abs(z) > 15 + r)
        return false;
      for (const [cx, cz, rad] of circles)
        if ((x - cx) ** 2 + (z - cz) ** 2 < (r + rad) ** 2) return true;
      for (const [cx, cz, c, s, w, d] of boxes) {
        const u = Math.max(0, Math.abs((x - cx) * c - (z - cz) * s) - w);
        const v = Math.max(0, Math.abs((x - cx) * s + (z - cz) * c) - d);
        if (u * u + v * v <= r * r) return true;
      }
      return false;
    },
    update(camera: T.Camera) {
      group.visible =
        camera.position.distanceToSquared(group.position) < 175 ** 2;
      if (!group.visible) return;
      seconds.value = performance.now() * 0.001;
      screen.value = e.renderer.domElement.height;
      if (!done) done = advanceFestival(stages);
      if (crowd) {
        crowd.visible =
          camera.position.distanceToSquared(group.position) < 95 ** 2;
        if (crowd.visible)
          crowd.userData.updateNight(night.value, seconds.value);
      }
      for (const update of updates) update(night.value, seconds.value);
    },
    dispose() {
      stages.return();
      done = true;
      crowd = undefined;
      updates.length = boxes.length = circles.length = 0;
      group.removeFromParent();
      const resources = new Set<T.BufferGeometry | T.Material>();
      group.traverse((child) => {
        if (child instanceof T.InstancedMesh) child.dispose();
        if (
          !(
            child instanceof T.Mesh ||
            child instanceof T.Points ||
            child instanceof T.Line
          )
        )
          return;
        resources.add(child.geometry);
        for (const mat of Array.isArray(child.material)
          ? child.material
          : [child.material])
          resources.add(mat);
      });
      for (const item of resources) item.dispose();
      group.clear();
      e.renderer.shadowMap.needsUpdate = true;
    },
  };
}
