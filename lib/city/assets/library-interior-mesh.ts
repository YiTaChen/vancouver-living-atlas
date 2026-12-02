import * as THREE from 'three';

let jacketMaterial: THREE.MeshLambertMaterial | undefined;
const sheetWidth = 1024,
  rowPixels = 40,
  jacketRows = 8;

function bookJacketMaterial() {
  if (jacketMaterial) return jacketMaterial;
  // Eight original shelf runs share one texture. One horizontal texel represents 5 mm at the binding.
  const height = rowPixels * jacketRows,
    pixels = new Uint8Array(sheetWidth * height * 4);
  const palette = [
    0x4d5968, 0x3c6665, 0x3b484d, 0x75829c, 0x8d434c, 0xad6260, 0xd69b65,
    0xe6d6a8, 0xc7c7b2, 0xe7e4d3, 0x344e64, 0x4a5a42, 0x84998a, 0xb3834e,
    0x5f5261, 0x668593, 0x6c5a4c,
  ];
  let seed = 71893;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let row = 0; row < jacketRows; row++) {
    let x = 0;
    while (x < sheetWidth) {
      const faceOut = rand() < 0.013,
        width = faceOut
          ? 28 + Math.floor(rand() * 11)
          : 4 + Math.floor(rand() * 8);
      const bookHeight = 23 + Math.floor(rand() * 12),
        base = palette[Math.floor(rand() * palette.length)];
      const red = (base >> 16) & 255,
        green = (base >> 8) & 255,
        blue = base & 255;
      const titleY = 8 + Math.floor(rand() * 10),
        ink = red + green + blue > 480 ? 57 : 214;
      const label = rand() < 0.71,
        lean = rand() < 0.08 ? Math.round(rand() * 6) - 3 : 0;
      for (let y = 0; y < bookHeight; y++) {
        const offset = Math.round((lean * y) / bookHeight);
        for (let col = 0; col < width; col++) {
          const xp = x + col + offset;
          if (xp < 0 || xp >= sheetWidth) continue;
          const k = ((row * rowPixels + y + 1) * sheetWidth + xp) * 4;
          const edge =
            col === 0 ? 0.65 : col === width - 1 ? 0.81 : col === 1 ? 1.09 : 1;
          const title =
            col > 0 &&
            col < width - 1 &&
            ((faceOut && y >= titleY && y <= titleY + 5 && (col + y) % 5 < 3) ||
              (!faceOut &&
                (col === Math.floor(width * 0.5) ||
                  col === Math.floor(width * 0.5) + 1) &&
                y > titleY &&
                y < titleY + 9 &&
                (y + col) % 4 !== 0));
          const sticker =
            label && y >= 2 && y <= 4 && col > 0 && col < width - 1;
          const highlight =
            (y === bookHeight - 1 ? 11 : 0) +
            (faceOut && y > 14 && y < 22 && col > 5 && col < width - 4
              ? (col + y) % 6
              : 0);
          pixels[k] = sticker
            ? 210
            : title
              ? ink
              : Math.min(255, red * edge + highlight);
          pixels[k + 1] = sticker
            ? 207
            : title
              ? ink
              : Math.min(255, green * edge + highlight);
          pixels[k + 2] = sticker
            ? 188
            : title
              ? ink - 5
              : Math.min(255, blue * edge + highlight);
          pixels[k + 3] = 255;
        }
      }
      x += width + (rand() < 0.038 ? 4 + Math.floor(rand() * 15) : 0);
    }
  }
  const map = new THREE.DataTexture(pixels, sheetWidth, height);
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.wrapS = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;
  const material = new THREE.MeshLambertMaterial({
    map,
    alphaTest: 0.4,
    emissive: 0x242321,
  });
  material.addEventListener('dispose', () => {
    if (jacketMaterial === material) jacketMaterial = undefined;
  });
  jacketMaterial = material;
  return material;
}

/** Accumulate straight-sided furniture and architecture directly into one indexed vertex-colour mesh. */
export class LibraryMesh {
  private positions: number[] = [];
  private colours: number[] = [];
  private indices: number[] = [];
  private jacketPositions: number[] = [];
  private jacketUV: number[] = [];
  private jacketIndices: number[] = [];
  private palette = new Map<number, THREE.Color>();

  quad(a: number[], b: number[], c: number[], d: number[], colour: number) {
    let tint = this.palette.get(colour);
    if (!tint) this.palette.set(colour, (tint = new THREE.Color(colour)));
    const n = this.positions.length / 3;
    for (const p of [a, b, c, d]) {
      this.positions.push(p[0], p[1], p[2]);
      this.colours.push(tint.r, tint.g, tint.b);
    }
    this.indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }

  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    colour: number,
  ) {
    const l = x - w / 2,
      r = x + w / 2,
      b = y - h / 2,
      t = y + h / 2,
      n = z - d / 2,
      f = z + d / 2;
    this.quad([l, b, f], [r, b, f], [r, t, f], [l, t, f], colour);
    this.quad([r, b, n], [l, b, n], [l, t, n], [r, t, n], colour);
    this.quad([r, b, f], [r, b, n], [r, t, n], [r, t, f], colour);
    this.quad([l, b, n], [l, b, f], [l, t, f], [l, t, n], colour);
    this.quad([l, t, f], [r, t, f], [r, t, n], [l, t, n], colour);
    this.quad([l, b, n], [r, b, n], [r, b, f], [l, b, f], colour);
  }

  // Vertical posts and leaf crowns. Specifying a smaller top radius tapers the section.
  cylinder(
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    colour: number,
    sides = 12,
    top = r,
    cap = true,
  ) {
    const topCentre = [x, y + h, z];
    for (let i = 0; i < sides; i++) {
      const a = (i * Math.PI * 2) / sides,
        b = ((i + 1) * Math.PI * 2) / sides;
      const p = [x + r * Math.cos(a), y, z + r * Math.sin(a)];
      const q = [x + r * Math.cos(b), y, z + r * Math.sin(b)];
      const u = [x + top * Math.cos(a), y + h, z + top * Math.sin(a)];
      const v = [x + top * Math.cos(b), y + h, z + top * Math.sin(b)];
      this.quad(q, p, u, v, colour);
      if (cap) {
        const n = this.positions.length / 3,
          tint = this.palette.get(colour)!;
        for (const k of [topCentre, v, u]) {
          this.positions.push(k[0], k[1], k[2]);
          this.colours.push(tint.r, tint.g, tint.b);
        }
        this.indices.push(n, n + 1, n + 2);
      }
    }
  }

  /** Rail along a flight of steps. Thickness is measured in Y and the sides are parallel to Z. */
  sloped(
    x: number,
    z0: number,
    z1: number,
    y0: number,
    y1: number,
    w: number,
    h: number,
    colour: number,
  ) {
    const l = x - w / 2,
      r = x + w / 2;
    this.quad(
      [l, y0, z0],
      [r, y0, z0],
      [r, y0 + h, z0],
      [l, y0 + h, z0],
      colour,
    );
    this.quad(
      [r, y1, z1],
      [l, y1, z1],
      [l, y1 + h, z1],
      [r, y1 + h, z1],
      colour,
    );
    this.quad(
      [l, y0 + h, z0],
      [r, y0 + h, z0],
      [r, y1 + h, z1],
      [l, y1 + h, z1],
      colour,
    );
    this.quad([r, y0, z0], [l, y0, z0], [l, y1, z1], [r, y1, z1], colour);
    this.quad(
      [r, y0, z0],
      [r, y1, z1],
      [r, y1 + h, z1],
      [r, y0 + h, z0],
      colour,
    );
    this.quad(
      [l, y1, z1],
      [l, y0, z0],
      [l, y0 + h, z0],
      [l, y1 + h, z1],
      colour,
    );
  }

  bookFront(
    start: [number, number],
    end: [number, number],
    bottom: number,
    height: number,
    u: number,
    variant: number,
  ) {
    const [x0, z0] = start,
      [x1, z1] = end,
      n = this.jacketPositions.length / 3;
    this.jacketPositions.push(
      x0,
      bottom,
      z0,
      x1,
      bottom,
      z1,
      x1,
      bottom + height,
      z1,
      x0,
      bottom + height,
      z0,
    );
    const endU = u + Math.hypot(x1 - x0, z1 - z0) / 5.12;
    const low = (variant + 0.0125) / jacketRows,
      high = (variant + 0.975) / jacketRows;
    this.jacketUV.push(u, low, endU, low, endU, high, u, high);
    this.jacketIndices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }

  finish(name: string) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(this.positions, 3),
    );
    geometry.setAttribute(
      'color',
      new THREE.Float32BufferAttribute(this.colours, 3),
    );
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    // Fixtures are softly illuminated inside throughout the day, just as a working library is.
    const material = new THREE.MeshLambertMaterial({
      vertexColors: true,
      emissive: 0x242321,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    if (this.jacketIndices.length) {
      const faces = new THREE.BufferGeometry();
      faces.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(this.jacketPositions, 3),
      );
      faces.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute(this.jacketUV, 2),
      );
      faces.setIndex(this.jacketIndices);
      faces.computeVertexNormals();
      faces.computeBoundingSphere();
      const bindings = new THREE.Mesh(faces, bookJacketMaterial());
      bindings.name = 'Library bindings, spine labels and display jackets';
      bindings.userData.cameraCollision = false;
      mesh.add(bindings);
    }
    return mesh;
  }
}
