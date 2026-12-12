import * as THREE from 'three';
import { BARGE_LENGTH, BARGE_WIDTH, DECK_Y, PAD_X, PAD_Y } from './bay-stage';

type Vec = [number, number, number];

/** Transform a handful of reusable primitives straight into two static,
 * indexed batches. Positions stay in deck space even in the standalone view. */
class Finish {
  private positions: number[] = [];
  private normals: number[] = [];
  private colours: number[] = [];
  private uvs: number[] = [];
  private indices: number[] = [];
  private p = new THREE.Vector3();
  private n = new THREE.Vector3();
  private color = new THREE.Color();
  private model = new THREE.Object3D();
  private normal = new THREE.Matrix3();

  add(
    source: THREE.BufferGeometry,
    colour: number,
    at: Vec,
    size: Vec = [1, 1, 1],
    turn: Vec = [0, 0, 0],
  ) {
    const { position, normal } = source.attributes;
    const offset = this.positions.length / 3;
    if (source.index) {
      for (let i = 0; i < source.index.count; i++)
        this.indices.push(offset + source.index.getX(i));
    } else {
      for (let i = 0; i < position.count; i++) this.indices.push(offset + i);
    }
    this.model.position.set(...at);
    this.model.scale.set(...size);
    this.model.rotation.set(...turn);
    this.model.updateMatrix();
    this.normal.getNormalMatrix(this.model.matrix);
    const { p, n } = this;
    this.color.setHex(colour);
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(this.model.matrix);
      n.fromBufferAttribute(normal, i).applyNormalMatrix(this.normal);
      this.positions.push(p.x, p.y, p.z);
      this.normals.push(n.x, n.y, n.z);
      this.colours.push(this.color.r, this.color.g, this.color.b);
      // Face projection keeps the paint grain at the same scale on long
      // and short parts. Mipmaps filter it down from the distant beach.
      this.uvs.push(
        (Math.abs(n.x) > 0.7 ? p.z : p.x) * 0.4,
        (Math.abs(n.y) > 0.7 ? p.z : p.y) * 0.4,
      );
    }
  }

  finish() {
    const g = new THREE.BufferGeometry();
    g.setIndex(this.indices);
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(this.positions, 3),
    );
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colours, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    return g;
  }
}

function paintGrain() {
  const size = 64,
    data = new Uint8Array(size * size * 4);
  let seed = 7439;
  for (let i = 0; i < data.length; i += 4) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const grain = 173 + (seed >>> 26);
    data[i] = data[i + 1] = data[i + 2] = grain;
    data[i + 3] = 255;
  }
  const map = new THREE.DataTexture(data, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

/** A pair of low work scows with a joint at x=0. Dimensions are approximate.
 * All show marks are decorative scenery shared with the animated effects. */
export function createFestivalBarge() {
  const root = new THREE.Group();
  root.name = 'English Bay • linked festival scows';
  const half = BARGE_LENGTH / 2,
    edge = BARGE_WIDTH / 2,
    deck = DECK_Y;
  const paint = new Finish(),
    lit = new Finish();
  const cube = new THREE.BoxGeometry(),
    post = new THREE.CylinderGeometry(1, 1, 1, 8);
  const tyre = new THREE.TorusGeometry(0.46, 0.145, 5, 12);
  const lights: number[] = [],
    hues: number[] = [];
  const warm = 0xffd189,
    iron = 0x354652,
    steel = 0x92a0a4,
    rubber = 0x151a20,
    ivory = 0xf1e8ce,
    yellow = 0xffb139;
  function box(colour: number, at: Vec, size: Vec) {
    paint.add(cube, colour, at, size);
  }
  function pole(colour: number, at: Vec, r: number, h: number) {
    paint.add(post, colour, at, [r, h, r]);
  }
  function lamp(at: Vec, colour: number) {
    lit.add(cube, colour, at, [0.32, 0.25, 0.32]);
    lights.push(...at);
    new THREE.Color(colour).toArray(hues, hues.length);
  }

  // Clipped steel corners, bevelled rubbing edges and a worn boot stripe.
  const length = half - 0.44,
    width = edge - 0.18,
    cut = 1.04;
  const profile = new THREE.Shape();
  profile.moveTo(0, -width);
  profile.lineTo(length - cut, -width);
  profile.lineTo(length, -width + cut);
  profile.lineTo(length, width - cut);
  profile.lineTo(length - cut, width);
  profile.lineTo(0, width);
  profile.closePath();
  const hull = new THREE.ExtrudeGeometry(profile, {
    depth: 1,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.09,
    bevelSegments: 1,
  }).rotateX(-Math.PI / 2);
  for (const sign of [-1, 1]) {
    const end = sign * (half - 1.7);
    const x = sign * half * 0.5;
    const turn: Vec = [0, sign > 0 ? 0 : Math.PI, 0];
    paint.add(hull, 0x222e37, [sign * 0.23, -1.06, 0], [1, 1.93, 1], turn);
    paint.add(hull, 0x8e432e, [sign * 0.23, 0.28, 0], [1, 0.35, 1], turn);
    paint.add(
      hull,
      sign > 0 ? 0x334858 : 0x394c58,
      [sign * 0.23, 0.62, 0],
      [1, deck - 0.73, 1],
      turn,
    );
    box(steel, [x, deck - 0.086, 0], [half - 2.8, 0.12, 2 * width - 0.6]);
    // Staggered weathering across the deck and two narrow walkways.
    for (let i = 0; i < 20; i++) {
      box(
        [0xb69870, 0xad906c, 0xb89c78, 0xb79a72][(i * 7) % 4],
        [sign * (1.5 + ((i + 0.5) * (half - 3)) / 20), deck - 0.034, 0],
        [(half - 3) / 20 - 0.017, 0.068, 11.28],
      );
    }
    for (const side of [-1, 1]) {
      const z = side * edge;
      box(iron, [x, deck - 0.055, side * 6.41], [half - 3, 0.11, 1.47]);
      box(yellow, [x, deck + 0.008, side * 5.76], [half - 3, 0.025, 0.1]);
      box(rubber, [x, 1.24, z], [half - 2.8, 0.19, 0.16]);
      box(steel, [x, deck - 0.11, z], [half - 2.8, 0.21, 0.17]);
      box(ivory, [x, deck + 0.035, z], [half - 2.8, 0.09, 0.19]);
      box(iron, [x, deck + 0.19, side * 5.58], [half - 3, 0.38, 0.12]);
      for (const u of [3.6, 15, 27, 39, 51, 57]) {
        const fx = sign * u;
        paint.add(tyre, rubber, [fx, 1.28, z + side * 0.19]);
        for (const dir of [-1, 1])
          paint.add(
            cube,
            steel,
            [fx + dir * 0.22, 2.04, z + side * 0.212],
            [0.046, 0.69, 0.05],
            [0, 0, dir * 0.22],
          );
      }
      for (const u of [6, 18, 30, 42, 54]) {
        const px = sign * u,
          pz = side * 7.18;
        box(iron, [px, deck + 0.42, pz], [0.21, 0.84, 0.21]);
        box(yellow, [px, deck + 0.71, pz], [0.39, 0.14, 0.39]);
        lamp([px, deck + 0.95, pz], warm);
        box(iron, [px, deck + 1.12, pz], [0.41, 0.09, 0.41]);
      }
      for (const u of [2, 31, 58]) {
        const mx = sign * u,
          mz = side * 6.13;
        box(iron, [mx, deck + 0.08, mz], [1.43, 0.16, 0.62]);
        for (const dir of [-1, 1]) {
          pole(iron, [mx + dir * 0.38, deck + 0.39, mz], 0.18, 0.54);
          pole(yellow, [mx + dir * 0.38, deck + 0.68, mz], 0.235, 0.095);
        }
      }
      box(iron, [end, deck + 0.39, side * 6.36], [0.28, 0.78, 0.28]);
      lamp([end, deck + 0.95, side * 6.36], 0xff5d32);
      box(yellow, [end, 1.75, z], [0.82, 0.55, 0.12]);
    }
    box(ivory, [sign * (half - 0.12), deck - 0.12, 0], [0.18, 0.21, 12.62]);
    box(steel, [sign * 0.5, deck - 0.09, 0], [0.82, 0.17, 13.9]);
  }
  for (const side of [-1, 1]) {
    box(iron, [0, deck + 0.046, side * 4.65], [3.45, 0.1, 1.4]);
    box(yellow, [0, deck + 0.1, side * 5.26], [3.45, 0.024, 0.12]);
  }
  // Match the visual origin plane, including the centre over the link.
  for (const x of PAD_X) {
    const height = PAD_Y - deck;
    box(iron, [x, deck + height * 0.5, 0], [5.9, height, 4.65]);
    box(rubber, [x, PAD_Y - 0.075, 0], [6.08, 0.15, 4.77]);
    for (const side of [-1, 1]) {
      box(steel, [x, PAD_Y - 0.22, side * 2.34], [5.9, 0.08, 0.09]);
      for (const offset of [-2.65, 2.65]) {
        box(
          yellow,
          [x + offset, PAD_Y - 0.42, side * 2.345],
          [0.22, 0.34, 0.06],
        );
      }
    }
  }

  // Offset deckhouse, warm windows, roof trim, vents, handrails and mast.
  const cabin = -(half - 5.5),
    mast = cabin - 1.5;
  box(iron, [cabin, deck + 0.19, -2], [7.32, 0.38, 5.32]);
  box(ivory, [cabin, deck + 1.71, -2], [7, 2.92, 5]);
  box(iron, [cabin, deck + 3.16, -2], [7.54, 0.24, 5.46]);
  box(ivory, [cabin, deck + 3.3, -2], [7.62, 0.12, 5.52]);
  for (const side of [-1, 1]) {
    const z = -2 + side * 2.53;
    for (const dx of [-2.42, -0.96, 0.5]) {
      box(iron, [cabin + dx, deck + 1.91, z], [1.36, 1.44, 0.1]);
      lit.add(
        cube,
        0xffc877,
        [cabin + dx, deck + 1.91, z + side * 0.061],
        [1.12, 1.18, 0.038],
      );
      box(
        iron,
        [cabin + dx, deck + 1.91, z + side * 0.09],
        [0.055, 1.24, 0.04],
      );
    }
    box(steel, [cabin + 2.25, deck + 1.4, z], [1.4, 2.38, 0.14]);
    box(iron, [cabin + 2.25, deck + 1.91, z + side * 0.089], [1, 0.91, 0.05]);
    box(iron, [cabin + side * 3.51, deck + 1.88, -2], [0.14, 1.32, 3.33]);
    for (const dz of [-1, 1])
      lit.add(
        cube,
        warm,
        [cabin + side * 3.59, deck + 1.88, -2 + dz * 0.79],
        [0.05, 1.1, 1.42],
      );
    box(steel, [cabin + 1.64, deck + 3.7, -2 + side * 1.1], [1.67, 0.71, 1.4]);
    for (let j = 0; j < 4; j++)
      box(
        iron,
        [cabin + 1.65, deck + 3.53 + j * 0.12, -2 + side * 1.81],
        [1.36, 0.07, 0.05],
      );
    for (const dx of [-3, 0, 3])
      pole(iron, [cabin + dx, deck + 3.78, -2 + side * 2.32], 0.047, 0.92);
    box(
      steel,
      [cabin + 0, deck + 4.24, -2 + side * 2.32],
      [6.05, 0.085, 0.085],
    );
  }
  pole(steel, [mast, deck + 5.05, -2], 0.106, 3.42);
  box(iron, [mast, deck + 5.9, -2], [2.3, 0.12, 0.13]);
  lamp([mast, deck + 6.9, -2], 0xffedc2);
  for (const g of [cube, post, tyre, hull]) g.dispose();

  const grain = paintGrain();
  const body = new THREE.Mesh(
    paint.finish(),
    new THREE.MeshStandardMaterial({
      map: grain,
      vertexColors: true,
      roughness: 0.77,
      metalness: 0.12,
    }),
  );
  body.name = 'English Bay • steel hulls and festival deck';
  const practicals = new THREE.Mesh(
    lit.finish(),
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      toneMapped: false,
    }),
  );
  practicals.name = 'English Bay • lit cabin and deck lamps';
  const bulbs = new THREE.BufferGeometry();
  bulbs.setAttribute('position', new THREE.Float32BufferAttribute(lights, 3));
  bulbs.setAttribute('color', new THREE.Float32BufferAttribute(hues, 3));
  const bloom = new THREE.Points(
    bulbs,
    new THREE.ShaderMaterial({
      vertexColors: true,
      depthWrite: false,
      transparent: true,
      blending: THREE.AdditiveBlending,
      vertexShader: `
      varying vec3 tint;
      void main(){
        vec4 eye=modelViewMatrix*vec4(position,1.);
        tint=color*(1.-smoothstep(1200.,2900.,-eye.z));
        gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp(3800./max(1.,-eye.z),4.,48.);
      }`,
      fragmentShader: `
      varying vec3 tint;
      void main(){
        vec2 uv=gl_PointCoord-.5;
        float d=dot(uv,uv);
        gl_FragColor=vec4(tint,exp(-d*150.)+.28*exp(-d*16.));
      }`,
    }),
  );
  bloom.name = 'English Bay • marker halos';
  bloom.renderOrder = 6;
  root.add(body, practicals, bloom);
  root.traverse((o) => {
    o.userData.appearanceOnly = true;
    o.raycast = () => {};
  });
  let disposed = false;
  return {
    root,
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      for (const mesh of [body, practicals, bloom]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      grain.dispose();
    },
  };
}
