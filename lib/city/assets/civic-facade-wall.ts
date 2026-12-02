import { ShapeUtils, Vector2 } from 'three';
import { FacadeSurface, type Point2, type Point3 } from './facade-surface';

// Walk the footprint counterclockwise in X/Z. Positive depth is outside the wall.
export class CivicFacadeWall {
  readonly length: number;
  readonly normal: Point3;
  private readonly along: Point2;

  constructor(
    readonly mesh: FacadeSurface,
    private readonly start: Point2,
    end: Point2,
  ) {
    const x = end[0] - start[0],
      z = end[1] - start[1];
    this.length = Math.hypot(x, z);
    this.along = [x / this.length, z / this.length];
    this.normal = [this.along[1], 0, -this.along[0]];
  }

  point(u: number, y: number, depth = 0): Point3 {
    return [
      this.start[0] + this.along[0] * u + this.normal[0] * depth,
      y,
      this.start[1] + this.along[1] * u + this.normal[2] * depth,
    ];
  }

  panel(
    l: number,
    r: number,
    bottom: number,
    top: number,
    color: number,
    depth = 0,
  ) {
    this.mesh.quad(
      this.point(l, bottom, depth),
      this.point(r, bottom, depth),
      this.point(r, top, depth),
      this.point(l, top, depth),
      color,
      this.normal,
    );
  }

  // A projecting rectangular solid drawn without its hidden back.
  relief(
    l: number,
    r: number,
    low: number,
    high: number,
    depth: number,
    color: number,
    back = 0,
  ) {
    const p = (u: number, y: number, d: number) => this.point(u, y, d);
    const a = p(l, low, back),
      b = p(r, low, back),
      c = p(r, high, back),
      d = p(l, high, back);
    const e = p(l, low, depth),
      f = p(r, low, depth),
      g = p(r, high, depth),
      h = p(l, high, depth);
    const along: Point3 = [this.along[0], 0, this.along[1]];
    this.panel(l, r, low, high, color, depth);
    this.mesh.quad(d, c, g, h, color, [0, 1, 0]);
    this.mesh.quad(e, f, b, a, color, [0, -1, 0]);
    this.mesh.quad(a, d, h, e, color, [-along[0], 0, -along[2]]);
    this.mesh.quad(b, f, g, c, color, along);
  }

  stroke(a: Point2, b: Point2, width: number, color: number, depth: number) {
    const x = b[0] - a[0],
      y = b[1] - a[1];
    const n = width / (2 * Math.hypot(x, y));
    this.mesh.quad(
      this.point(a[0] - y * n, a[1] + x * n, depth),
      this.point(a[0] + y * n, a[1] - x * n, depth),
      this.point(b[0] + y * n, b[1] - x * n, depth),
      this.point(b[0] - y * n, b[1] + x * n, depth),
      color,
      this.normal,
    );
  }

  // Original block lettering used on the two heritage hotel signs. Right on
  // the sign is decreasing u when facing the exterior from the pavement.
  text(
    text: string,
    center: number,
    bottom: number,
    height: number,
    color: number,
    depth: number,
  ) {
    const width = height * 0.58,
      advance = height * 0.75;
    const left = center + (advance * (text.length - 1) + width) / 2;
    for (const [i, letter] of [...text].entries()) {
      for (const path of glyphs[letter] ?? []) {
        const points = path
          .split(' ')
          .map(
            (pair) =>
              [
                left - i * advance - (width * Number(pair[0])) / 4,
                bottom + (height * Number(pair[1])) / 6,
              ] as Point2,
          );
        for (let j = 1; j < points.length; j++)
          this.stroke(points[j - 1], points[j], height * 0.11, color, depth);
      }
    }
  }
}

const glyphs: Record<string, string[]> = {
  A: ['00 26 40', '12 32'],
  E: ['46 06 00 40', '03 33'],
  G: ['45 36 16 05 01 10 40 43 23'],
  H: ['00 06', '40 46', '03 43'],
  I: ['06 46', '26 20', '00 40'],
  L: ['06 00 40'],
  O: ['10 01 05 16 36 45 41 30 10'],
  R: ['00 06 36 45 44 33 03', '23 40'],
  S: ['45 36 16 05 04 13 33 42 41 30 10 01'],
  T: ['06 46', '26 20'],
  V: ['06 20 46'],
  Y: ['06 23 46', '23 20'],
};

export function civicRoof(
  mesh: FacadeSurface,
  ring: readonly Point2[],
  y: number,
  color: number,
) {
  const vertices = ring.map(([x, z]) => new Vector2(x, z));
  for (const ids of ShapeUtils.triangulateShape(vertices, [])) {
    const points = ids.map((i) => [ring[i][0], y, ring[i][1]] as Point3);
    mesh.triangle(points[0], points[1], points[2], color, [0, 1, 0]);
  }
}
