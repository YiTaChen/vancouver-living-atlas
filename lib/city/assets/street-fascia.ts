import {
  streetLights,
  type StreetCarId,
  type StreetCarSpec,
} from '../street-car-specs';
import {
  type P,
  type Finish,
  type Panels,
  paint,
  rubber,
  trim,
  metal,
  satin,
  glass,
  head,
  rear,
  orange,
  cream,
  gold,
  blue,
  dark,
  mix,
  steps,
} from './street-panels';

// Stations run left to right as seen from outside either end. Heights and
// relief are in metres. Sweep the inlays along the same crown as the metal.
type Station = [u: number, low: number, high: number];
type EndSurface = (u: number, y: number, d?: number) => P;
const cavity: Finish = [0x080e15, 0.69, 0.07];
const garnet: Finish = [0x770e21, 0.15, 0.24];
const ruby: Finish = [0xff3641, 0.16, 0.1];
const ice: Finish = [0xb7def9, 0.12, 0.37];
const graphite: Finish = [0x36434d, 0.27, 0.58];
const reflector: Finish = [0x728b9e, 0.14, 0.69];
const amber: Finish = [0xb9430c, 0.17, 0.21];
const ink: Finish = [0x125087, 0.37, 0.13];
const both = [-1, 1];

// Inboard and outboard edge, sweep, lens thickness and tip taper. The same
// signature is carried into the two low-poly traffic levels.
const optics: Record<StreetCarId, [number, number, number, number, number]> = {
  hatch: [0.47, 0.875, 0.012, 0.156, 0.85],
  coupe: [0.355, 0.93, 0.083, 0.103, 0.76],
  wagon: [0.418, 0.918, 0.043, 0.141, 0.87],
  pickup: [0.535, 0.917, 0.005, 0.208, 1],
  van: [0.44, 0.91, 0.071, 0.159, 1.16],
  sport: [0.43, 0.928, 0.094, 0.092, 0.89],
  rally: [0.467, 0.912, 0.041, 0.148, 0.8],
  suv: [0.516, 0.877, 0, 0.215, 1],
  taxi: [0.396, 0.89, 0.022, 0.15, 0.92],
  muscle: [0.431, 0.914, 0, 0.174, 1],
  camper: [0.514, 0.87, 0, 0.196, 1],
  sedan: [0.406, 0.924, 0.046, 0.121, 0.74],
  patrol: [0.421, 0.914, 0.023, 0.138, 0.96],
};

// A route number for each fictional Atlas plate. No external graphics.
const plates: Record<StreetCarId, number> = {
  hatch: 283614,
  coupe: 642897,
  wagon: 835401,
  pickup: 716029,
  van: 946517,
  sport: 542683,
  rally: 390176,
  suv: 814065,
  taxi: 278410,
  muscle: 720498,
  camper: 623194,
  sedan: 530649,
  patrol: 104692,
};

export function fascia(
  p: Panels,
  spec: StreetCarSpec,
  end: number,
  detail: 'player' | 'near' | 'mid',
  face: EndSurface,
  top: number,
  bottom: number,
) {
  const { id } = spec;
  const front = end > 0;
  const y = (front ? streetLights(spec).head : streetLights(spec).tail)[1];
  const radius = spec.width * 0.46;
  const [insetU, edgeU, rise, thickness, taper] = optics[id];
  const inside = front && id === 'sport' ? 0.272 : insetU;
  const outside = front ? Math.min(0.934, edgeU + 0.029) : edgeU;
  const size = front ? thickness * 1.28 : thickness;
  const player = detail === 'player',
    mid = detail === 'mid';
  const performance = id === 'sport' || id === 'coupe';
  const truck = id === 'pickup' || id === 'suv';
  const retro = id === 'camper' || id === 'muscle';
  const round = front && (retro || id === 'suv');
  const tall = !front && (truck || id === 'van' || id === 'camper');
  const low = bottom + (truck ? 0.175 : 0.151);
  const light = front ? head : ruby;

  const point = (u: number, h: number, d: number) =>
    face(u, Math.min(h, top - 0.025), d);

  // Paired rails permit inclined graphics, sloped louvres and triangular
  // duct shoulders without relying on transparent textures or decal sorting.
  function sweep(
    f: Finish,
    stations: Station[],
    d: number,
    side = 1,
    highD = d,
  ) {
    for (let i = 1; i < stations.length; i++) {
      const [u0, b0, t0] = stations[i - 1],
        [u1, b1, t1] = stations[i];
      const spans = player
        ? Math.max(1, Math.ceil(Math.abs(u1 - u0) / 0.128))
        : 1;
      // The front and rear both roll away from the valance. Long chords
      // otherwise cut through the sheet metal at the top of the grille.
      const rows = player
        ? Math.max(1, Math.ceil(Math.max(t1 - b1, t0 - b0) / 0.074))
        : 1;
      const rail = (t: number, v: number) =>
        point(
          side * mix(u0, u1, t),
          mix(mix(b0, b1, t), mix(t0, t1, t), v),
          mix(d, highD, v),
        );
      if (spans === 1 && rows === 1) {
        if (side > 0) p.face(f, rail(0, 0), rail(1, 0), rail(1, 1), rail(0, 1));
        else p.face(f, rail(1, 0), rail(0, 0), rail(0, 1), rail(1, 1));
      } else p.patch(f, steps(spans), steps(rows), rail, [0, 0, end]);
    }
  }
  function strip(
    f: Finish,
    a: number,
    b: number,
    h: number,
    thickness: number,
    d: number,
    side = 1,
    slope = 0,
  ) {
    const r = thickness / 2;
    sweep(
      f,
      [
        [a, h - r, h + r],
        [b, h + slope - r, h + slope + r],
      ],
      d,
      side,
    );
  }
  function panel(
    a: number,
    b: number,
    bottomY: number,
    topY: number,
    corner = 0.025,
  ): Station[] {
    const c = Math.min(corner, (topY - bottomY) * 0.45, (b - a) * 0.38);
    const arc = (t: number): Station => {
      const angle = (t * Math.PI) / 2;
      return [
        a + c * (1 - Math.cos(angle)),
        bottomY + c * (1 - Math.sin(angle)),
        topY - c * (1 - Math.sin(angle)),
      ];
    };
    const left = steps(3).map(arc);
    return [
      ...left,
      ...left
        .slice()
        .reverse()
        .map(([u, l, h]): Station => [a + b - u, l, h]),
    ];
  }

  // NPCs retain the lamp silhouette, lit edge and two-tone bumper without the
  // individual projector cups and engraved trim used in a close-up view.
  if (!player) {
    const stage = front && id !== 'hatch' && id !== 'camper' && id !== 'sport';
    if (front && id !== 'camper') {
      const span = id === 'hatch' || id === 'van' ? 0.679 : 0.46;
      sweep(
        cavity,
        [
          [-span, low - 0.048, low + 0.105],
          [0, low - 0.081, low + 0.123],
          [span, low - 0.048, low + 0.105],
        ],
        0.033,
      );
    }
    if (front && id === 'camper')
      sweep(
        cream,
        [
          [-0.91, y + 0.022, y + 0.081],
          [0, y - 0.123, y + 0.081],
          [0.91, y + 0.022, y + 0.081],
        ],
        0.012,
      );
    if (stage || (!front && !tall))
      sweep(
        dark,
        [
          [-0.486, y - (front ? 0.126 : 0.058), y + 0.051],
          [0, y - (front ? 0.208 : 0.091), y + 0.05],
          [0.486, y - (front ? 0.126 : 0.058), y + 0.051],
        ],
        0.012,
      );
    sweep(
      retro ? metal : trim,
      [
        [-0.9, bottom + 0.04, low + 0.008],
        [0, bottom + 0.015, low + 0.042],
        [0.9, bottom + 0.04, low + 0.008],
      ],
      0.021,
    );
    for (const side of both) {
      const a = tall ? 0.626 : inside,
        b = tall ? 0.895 : outside,
        c = (a + b) / 2;
      const dy = tall ? 0 : rise,
        high = tall ? 0.087 : Math.min(0.078, size * 0.47);
      const foot = tall ? y - 0.224 : y - size * 0.52;
      sweep(
        dark,
        [
          [a, Math.min(foot + 0.014, y + high - dy - 0.051), y + high - dy],
          [c, foot, y + high],
          [b, foot + 0.028, y + high],
        ],
        0.018,
        side,
      );
      if (round || tall) {
        const w = (b - a) * 0.41;
        sweep(
          light,
          [
            [c - w, foot + 0.052, y + high - 0.054],
            [c, foot + 0.017, y + high - 0.01],
            [c + w, foot + 0.052, y + high - 0.054],
          ],
          0.027,
          side,
        );
      } else {
        sweep(
          light,
          [
            [a + 0.02, y - 0.036 - dy * 0.65, y + 0.011 - dy * 0.65],
            [b - 0.03, y - 0.023 + dy * 0.36, y + 0.022 + dy * 0.36],
          ],
          0.026,
          side,
        );
      }
      if (front && id === 'rally') {
        for (const i of [1, 3])
          strip(
            i === 1 ? gold : head,
            0.109 * i - 0.079,
            0.109 * i + 0.079,
            y - 0.026,
            0.13,
            0.044,
            side,
          );
      }
      if (mid) continue;
      if (front && id === 'sport') {
        for (let i = 0; i < 3; i++)
          strip(
            head,
            0.438 + 0.13 * i,
            0.54 + 0.13 * i,
            y - 0.079 + 0.028 * i,
            0.032,
            0.042,
            side,
            0.067,
          );
      }
      if (front && id === 'patrol') {
        strip(trim, 0.333, 0.394, (y + low) / 2, y - low + 0.065, 0.048, side);
        strip(
          side > 0 ? rear : blue,
          0.151,
          0.277,
          y - 0.031,
          0.039,
          0.042,
          side,
        );
      }
      if (front && id === 'suv') {
        for (const u of [0.093, 0.271])
          strip(paint, u - 0.024, u + 0.024, y - 0.071, 0.267, 0.034, side);
      }
      if (
        !front &&
        (id === 'coupe' || id === 'hatch' || id === 'sport' || id === 'sedan')
      )
        strip(ruby, 0, inside + 0.026, y - 0.019, 0.021, 0.029, side, 0.021);
      strip(
        front ? orange : cream,
        b - 0.073,
        b - 0.021,
        y - 0.031,
        0.034,
        0.036,
        side,
      );
      if (tall)
        strip(orange, a + 0.026, b - 0.025, y - 0.105, 0.03, 0.036, side);
      else
        strip(
          front ? ice : rear,
          a + 0.012,
          b - 0.029,
          y + 0.035 - dy,
          0.018,
          0.037,
          side,
          dy,
        );
      if (front && !retro) {
        const a = id === 'hatch' || id === 'van' ? 0.742 : 0.514;
        const t = performance ? y - 0.133 : low + 0.192;
        sweep(
          cavity,
          [
            [a, bottom + 0.067, t - 0.069],
            [(a + 0.911) * 0.5, bottom + 0.075, t - 0.017],
            [0.911, bottom + 0.133, t],
          ],
          0.031,
          side,
        );
        strip(
          id === 'rally' ? gold : satin,
          a + 0.028,
          0.855,
          low + 0.012,
          0.019,
          0.038,
          side,
          0.011,
        );
      } else if (!front) {
        strip(rear, 0.586, 0.821, low + 0.039, 0.024, 0.032, side);
        if (performance || id === 'muscle')
          strip(satin, 0.488, 0.693, bottom + 0.064, 0.05, 0.035, side);
      }
    }
    if (!front || !mid)
      sweep(
        cream,
        [
          [-0.182, low - 0.045, low + 0.063],
          [0, low - 0.045, low + 0.063],
          [0.182, low - 0.045, low + 0.063],
        ],
        0.041,
      );
    if (!mid && stage && id !== 'rally' && id !== 'suv') {
      for (const h of [-0.043, 0.021])
        sweep(
          satin,
          [
            [-0.34, y + h, y + h + 0.012],
            [0, y + h, y + h + 0.012],
            [0.34, y + h, y + h + 0.012],
          ],
          0.023,
        );
      strip(metal, -0.046, 0.046, y, 0.046, 0.03);
    }
    return;
  }

  // A faceted return around each pocket catches highlights on the exposed
  // shoulders. Two nested profiles make the centre sit behind the lip.
  function inset(stations: Station[], dx: number, dy: number) {
    const [start] = stations[0],
      [finish] = stations[stations.length - 1];
    const scale = (finish - start - 2 * dx) / (finish - start);
    return stations.map(([u, b, t]): Station => {
      const insetY = Math.min(dy, (t - b) * 0.39);
      return [start + dx + (u - start) * scale, b + insetY, t - insetY];
    });
  }
  function bevel(
    f: Finish,
    outer: Station[],
    inner: Station[],
    base: number,
    crown: number,
    side = 1,
  ) {
    const ring = (profile: Station[], d: number) => {
      const bottomEdge: P[] = [],
        topEdge: P[] = [];
      for (let i = 1; i < profile.length; i++) {
        const [a, l, h] = profile[i - 1],
          [b, r, k] = profile[i];
        // Equal subdivision counts for both contours, including the bends.
        const n = Math.ceil((outer[i][0] - outer[i - 1][0]) / 0.128);
        for (let j = i === 1 ? 0 : 1; j <= n; j++) {
          const u = side * mix(a, b, j / n);
          bottomEdge.push(point(u, mix(l, r, j / n), d));
          topEdge.push(point(u, mix(h, k, j / n), d));
        }
      }
      const result = bottomEdge.concat(topEdge.reverse());
      return side === 1 ? result : result.reverse();
    };
    p.loft(f, ring(outer, base), ring(inner, crown));
  }
  function recess(
    shape: Station[],
    side = 1,
    border: Finish = trim,
    back: Finish = cavity,
    lip = 0.021,
    depth = 0.009,
  ) {
    // Quadratic corner cuts soften the angular crease at a duct shoulder.
    if (shape.length <= 5)
      shape = shape.flatMap((station, i) => {
        if (!i || i === shape.length - 1) return [station];
        return [-1, 1].map(
          (dir) =>
            station.map((v, j) => mix(v, shape[i + dir][j], 0.178)) as Station,
        );
      });
    const rim = inset(shape, 0.014, 0.009),
      inner = inset(rim, 0.015, 0.011);
    bevel(border, shape, rim, 0.005, lip, side);
    bevel(trim, rim, inner, lip, depth, side);
    sweep(back, inner, depth, side);
  }
  // Rings are ordered counterclockwise, including on the rear. Each ring's
  // y radius is metric, so paired circular optics stay round on narrow cars.
  function oval(
    u: number,
    h: number,
    rx: number,
    ry: number,
    d: number,
    n = 16,
  ): P[] {
    return Array.from({ length: n }, (_, i) => {
      const t = (i * 2 * Math.PI) / n;
      return point(u + (rx * Math.cos(t)) / radius, h + ry * Math.sin(t), d);
    });
  }
  function disc(
    f: Finish,
    u: number,
    h: number,
    rx: number,
    ry: number,
    d: number,
    n = 14,
  ) {
    const ring = oval(u, h, rx, ry, d, n);
    const center = point(u, h, d + 0.001);
    for (let i = 0; i < n; i++) p.face(f, ring[i], ring[(i + 1) % n], center);
  }
  function projector(
    u: number,
    h: number,
    r: number,
    color: Finish,
    hood: Finish = metal,
    d = 0.033,
    halo = false,
  ) {
    const n = r > 0.056 ? 20 : 12;
    const ring = (factor: number, z: number) =>
      oval(u, h, r * factor, r * factor, z, n);
    const a = ring(1, 0.008),
      b = ring(0.92, d - 0.004),
      c = ring(0.78, d),
      e = ring(0.665, d - 0.008);
    p.loft(rubber, a, b);
    p.loft(hood, b, c);
    p.loft(halo ? color : reflector, c, e);
    const lens = ring(0.515, d - 0.001);
    p.loft(halo ? glass : color, e, lens);
    disc(halo ? reflector : color, u, h, r * 0.517, r * 0.517, d, n);
    disc(head, u - r * 0.135, h + r * 0.139, r * 0.225, r * 0.17, d + 0.004, 9);
  }

  function lens(side: number) {
    if (round) {
      if (id === 'muscle') {
        for (const u of [0.566, 0.773])
          projector(u * side, y, 0.083, cream, metal, 0.037);
        strip(orange, 0.654, 0.775, y - 0.158, 0.027, 0.023, side);
      } else {
        const camper = id === 'camper';
        projector(
          0.679 * side,
          y - 0.026,
          0.114,
          camper ? cream : head,
          camper ? metal : satin,
          0.044,
          !camper,
        );
        if (camper) {
          disc(amber, 0.832 * side, y - 0.074, 0.027, 0.046, 0.026);
          disc(orange, 0.832 * side, y - 0.069, 0.021, 0.033, 0.031);
        } else {
          strip(ice, 0.569, 0.789, y - 0.026, 0.017, 0.05, side);
          strip(orange, 0.846, 0.878, y - 0.026, 0.104, 0.027, side);
        }
      }
      return;
    }
    if (tall) {
      const camper = id === 'camper',
        van = id === 'van';
      const a = van ? 0.725 : camper ? 0.614 : 0.592,
        b = van ? 0.903 : camper ? 0.828 : 0.87;
      const h = y - (camper ? 0.221 : van ? 0.31 : 0.24);
      recess(
        panel(a, b, h, y + 0.092, 0.04),
        side,
        camper ? metal : trim,
        garnet,
      );
      if (camper) {
        projector(side * 0.721, y - 0.005, 0.068, rear, metal, 0.037);
        projector(side * 0.721, h + 0.076, 0.056, orange, metal, 0.033);
      } else if (id === 'suv') {
        sweep(
          ruby,
          [
            [a + 0.041, h + 0.06, y + 0.025],
            [a + 0.122, h + 0.04, y + 0.052],
            [b - 0.04, h + 0.069, y + 0.052],
          ],
          0.024,
          side,
        );
        strip(garnet, a + 0.097, b - 0.04, y - 0.082, 0.158, 0.027, side);
        strip(cream, a + 0.116, b - 0.04, y - 0.107, 0.046, 0.031, side);
      } else {
        const bars = van ? 5 : 3,
          span = (y + 0.044 - h - 0.042) / bars;
        for (let i = 0; i < bars; i++) {
          const at = h + 0.042 + (i + 0.5) * span;
          strip(
            i === 1 ? cream : i === bars - 1 ? orange : rear,
            a + 0.034,
            b - 0.034,
            at,
            span - 0.01,
            0.024,
            side,
          );
          strip(
            i === 1 ? ice : i === bars - 1 ? cream : ruby,
            a + 0.041,
            b - 0.041,
            at + span * 0.18,
            0.012,
            0.029,
            side,
          );
        }
        if (!van) {
          strip(ruby, b - 0.067, b - 0.036, y - 0.071, 0.238, 0.033, side);
          strip(ruby, a + 0.044, b - 0.042, y + 0.053, 0.02, 0.033, side);
        }
      }
      return;
    }
    const a = inside,
      b = outside,
      s = rise,
      r = size * 0.5;
    const body: Station[] =
      front && id === 'sport'
        ? [
            [0.259, y - 0.096, y - 0.073],
            [0.443, y - 0.122, y - 0.006],
            [0.733, y - 0.076, y + 0.082],
            [0.894, y - 0.008, y + 0.091],
            [0.934, y + 0.017, y + 0.081],
          ]
        : [
            [a, y - r * 0.79 - s * 0.58, y + r * 0.44 - s * 0.68],
            [a + 0.065, y - r - s * 0.46, y + r * 0.85 - s * 0.46],
            [
              b - 0.086,
              y - r * taper + s * 0.34,
              y + Math.min(0.082, r + s * 0.49),
            ],
            [
              b,
              y - r * 0.52 * taper + s * 0.28,
              y + Math.min(0.072, r * 0.8 + s * 0.37),
            ],
          ];
    recess(
      body,
      side,
      retro ? metal : id === 'sedan' ? satin : trim,
      front ? glass : garnet,
      0.023,
      0.012,
    );
    if (!front) {
      if (id === 'sport' || id === 'rally' || id === 'muscle') {
        const n = id === 'sport' ? 3 : id === 'rally' ? 4 : 3,
          step = (b - a - 0.076) / n;
        for (let i = 0; i < n; i++) {
          const u = a + 0.031 + step * i,
            tilt = id === 'sport' ? 0.065 : id === 'rally' ? 0.029 : 0.009;
          const center = y + s * ((u + step / 2 - a) / (b - a) - 0.5);
          const span = r * (id === 'muscle' ? 0.73 : 0.6);
          const left = u + 0.017,
            right = u + step * 0.84;
          p.quad(
            ruby,
            point(side * left, center - span, 0.027),
            point(side * right, center - span, 0.027),
            point(side * (right + tilt), center + span, 0.027),
            point(side * (left + tilt), center + span, 0.027),
            [0, 0, end],
          );
        }
      } else if (id === 'hatch') {
        for (const u of [0.587, 0.753]) {
          const edge = panel(u - 0.066, u + 0.066, y - 0.047, y + 0.049, 0.024);
          bevel(ruby, edge, inset(edge, 0.019, 0.016), 0.021, 0.027, side);
        }
      } else {
        const band = id === 'taxi' ? 0.046 : 0.024;
        strip(
          ruby,
          a + 0.027,
          b - 0.048,
          y + 0.032 - s * 0.64,
          band,
          0.028,
          side,
          s * 0.93,
        );
        strip(
          rear,
          a + 0.069,
          b - 0.035,
          y - 0.021 - s * 0.52,
          0.02,
          0.026,
          side,
          s * 0.77,
        );
        strip(
          id === 'patrol' ? rear : ruby,
          b - 0.105,
          b - 0.052,
          y - 0.001 + s * 0.25,
          0.068,
          0.031,
          side,
        );
      }
      if (id !== 'sport' && id !== 'muscle')
        strip(
          cream,
          a + 0.081,
          a + 0.155,
          y - 0.021 - s * 0.44,
          0.016,
          0.034,
          side,
        );
      if (id === 'wagon') {
        sweep(
          garnet,
          [
            [0.759, y - 0.14, y - 0.025],
            [0.864, y - 0.129, y + 0.012],
            [0.9, y - 0.102, y + 0.043],
          ],
          0.023,
          side,
        );
        strip(ruby, 0.818, 0.865, y - 0.057, 0.122, 0.033, side, 0.014);
      }
      return;
    }
    if (id === 'sport') {
      sweep(
        ice,
        [
          [0.322, y - 0.083, y - 0.069],
          [0.583, y - 0.019, y + 0.003],
          [0.775, y + 0.043, y + 0.062],
          [0.897, y + 0.048, y + 0.072],
        ],
        0.029,
        side,
      );
      for (let i = 0; i < 3; i++) {
        const u = 0.423 + i * 0.136,
          h = y - 0.094 + i * 0.031;
        sweep(
          head,
          [
            [u, h, h + 0.009],
            [u + 0.049, h + 0.003, h + 0.036],
            [u + 0.139, h + 0.054, h + 0.077],
            [u + 0.157, h + 0.068, h + 0.077],
          ],
          0.033,
          side,
        );
      }
    } else if (id === 'hatch') {
      const box = panel(0.518, 0.826, y - 0.051, y + 0.05, 0.033);
      bevel(head, box, inset(box, 0.021, 0.016), 0.028, 0.032, side);
      for (let i = 0; i < 3; i++)
        strip(ice, 0.581 + i * 0.066, 0.627 + i * 0.066, y, 0.035, 0.028, side);
    } else if (id === 'pickup') {
      for (const offset of [-0.041, 0.026])
        strip(head, 0.603, 0.794, y + offset, 0.041, 0.027, side);
      strip(ice, 0.623, 0.864, y + 0.062, 0.022, 0.031, side);
      strip(ice, 0.815, 0.857, y - 0.018, 0.151, 0.033, side);
      strip(ice, 0.62, 0.854, y - 0.084, 0.021, 0.032, side);
    } else {
      const single = id === 'van' || id === 'rally';
      const r = performance ? 0.042 : id === 'sedan' ? 0.052 : 0.056;
      for (const u of single ? [0.659] : [0.573, 0.714]) {
        const h = y + s * ((u - a) / (b - a) - 0.5) - 0.004;
        projector(side * u, h, r, head, reflector, 0.031, id === 'sedan');
      }
      if (single) strip(ice, 0.745, 0.81, y + 0.013, 0.064, 0.025, side, 0.01);
      const edge = id === 'wagon' || id === 'rally' ? gold : ice;
      const brow = y + Math.min(0.047, size * 0.318) - s * 0.51;
      strip(edge, a + 0.041, b - 0.106, brow, 0.015, 0.038, side, s * 0.87);
      strip(
        head,
        b - 0.106,
        b - 0.048,
        brow + s * 0.87,
        0.015,
        0.038,
        side,
        -0.028,
      );
      if (id === 'sedan' || id === 'patrol' || id === 'coupe')
        strip(
          head,
          a + 0.076,
          b - 0.135,
          y - r * 0.93 - s * 0.5,
          0.012,
          0.036,
          side,
          s * 0.72,
        );
      if (id === 'wagon')
        strip(head, 0.486, 0.548, y - 0.01, 0.074, 0.034, side, 0.018);
    }
    strip(
      orange,
      b - 0.071,
      b - 0.035,
      y + s * 0.23 - 0.004,
      0.028,
      0.039,
      side,
      0.011,
    );
  }

  function badge(at: number, d: number) {
    // Polished cut jewel in a charcoal annulus.
    const outline = (scale: number, z: number): P[] => [
      point(-0.061 * scale, at, z),
      point(0, at - 0.036 * scale, z),
      point(0.061 * scale, at, z),
      point(0, at + 0.036 * scale, z),
    ];
    p.loft(satin, outline(1.19, d - 0.012), outline(1, d));
    p.loft(metal, outline(1, d), outline(0.71, d + 0.005));
    p.cap(id === 'hatch' ? blue : dark, outline(0.71, d + 0.005));
    p.cap(cream, outline(0.27, d + 0.008));
  }

  function grille() {
    if (id === 'hatch') {
      sweep(
        cream,
        [
          [-0.509, y - 0.017, y + 0.005],
          [0, y - 0.029, y - 0.004],
          [0.509, y - 0.017, y + 0.005],
        ],
        0.015,
      );
      badge(y - 0.011, 0.029);
      return;
    }
    if (id === 'camper') {
      sweep(
        cream,
        [
          [-0.932, y + 0.027, top - 0.026],
          [-0.41, y - 0.045, top - 0.026],
          [0, y - 0.172, top - 0.026],
          [0.41, y - 0.045, top - 0.026],
          [0.932, y + 0.027, top - 0.026],
        ],
        0.008,
      );
      for (const side of both)
        strip(orange, 0.038, 0.483, y - 0.192, 0.018, 0.016, side, 0.132);
      badge(y - 0.082, 0.027);
      return;
    }
    if (id === 'sport') {
      badge(y - 0.019, 0.021);
      return;
    }
    if (id === 'muscle') {
      recess(panel(-0.931, 0.931, y - 0.117, y + 0.096, 0.072), 1, metal);
      for (let i = 0; i < 6; i++)
        strip(trim, -0.445, 0.445, y - 0.072 + i * 0.027, 0.011, 0.017);
      badge(y, 0.029);
      return;
    }
    if (id === 'suv') {
      for (let i = -2; i <= 2; i++) {
        const a = i * 0.183;
        recess(
          panel(a - 0.071, a + 0.071, y - 0.197, y + 0.066, 0.043),
          1,
          satin,
        );
        for (let j = 0; j < 4; j++)
          strip(trim, a - 0.04, a + 0.04, y - 0.133 + j * 0.045, 0.012, 0.017);
      }
      return;
    }
    const w = inside + (id === 'rally' ? 0 : 0.016);
    const shoulder =
      y -
      (id === 'pickup'
        ? 0.282
        : id === 'rally'
          ? 0.225
          : id === 'van'
            ? 0.299
            : id === 'coupe'
              ? 0.199
              : id === 'sedan'
                ? 0.242
                : 0.215);
    const roof = y + (id === 'pickup' ? 0.075 : 0.066);
    const base = w * (id === 'coupe' ? 0.72 : id === 'sedan' ? 0.879 : 0.92);
    const border =
      id === 'patrol' || id === 'rally' ? dark : id === 'van' ? satin : metal;
    const shape: Station[] = [
      [-w, shoulder + 0.071, roof - 0.034],
      [-base, shoulder + 0.017, roof - 0.016],
      [0, shoulder, roof],
      [base, shoulder + 0.017, roof - 0.016],
      [w, shoulder + 0.071, roof - 0.034],
    ];
    recess(shape, 1, border);
    if (id === 'sedan' || id === 'wagon' || id === 'coupe') {
      // Splayed blades with a bright edge and a shadowed return.
      const n = id === 'sedan' ? 7 : 6;
      for (const side of both)
        for (let i = 0; i < n; i++) {
          const u = (i + 0.52) / n,
            left = u * (base - 0.026),
            right = u * (w - 0.052);
          const h = shoulder + 0.023 + 0.015 * u,
            t = roof - 0.024 - 0.016 * u;
          const q = (x: number, b: number, d: number) => point(side * x, b, d);
          p.quad(
            id === 'wagon' ? satin : metal,
            q(left - 0.006, h, 0.022),
            q(left + 0.005, h, 0.022),
            q(right + 0.005, t, 0.022),
            q(right - 0.006, t, 0.022),
            [0, 0, end],
          );
          p.quad(
            trim,
            q(left + 0.005, h, 0.022),
            q(left + 0.021, h, 0.011),
            q(right + 0.021, t, 0.011),
            q(right + 0.005, t, 0.022),
            [0, 0, end],
          );
        }
    } else {
      const count = id === 'pickup' ? 3 : id === 'patrol' ? 3 : 4;
      const thickness = id === 'pickup' ? 0.036 : id === 'taxi' ? 0.014 : 0.018;
      for (let i = 0; i < count; i++) {
        const t = (i + 0.53) / count;
        const u = mix(base - 0.028, w - 0.05, t),
          h = mix(shoulder + 0.02, roof - 0.021, t);
        const slope = mix(0.013, -0.013, t);
        const f = id === 'pickup' ? satin : id === 'taxi' ? metal : trim;
        sweep(
          f,
          [
            [-u, h + slope, h + slope + thickness],
            [0, h, h + thickness],
            [u, h + slope, h + slope + thickness],
          ],
          0.016,
          1,
          0.023,
        );
      }
    }
    if (id === 'pickup') {
      for (const u of [-0.167, 0, 0.167])
        strip(orange, u - 0.03, u + 0.03, y + 0.044, 0.017, 0.029);
    }
    if (id === 'rally') {
      // Deep amber inner and cool outer lamps share a bent mounting rail.
      strip(satin, -0.426, 0.426, y - 0.068, 0.029, 0.029);
      for (const side of both)
        for (const i of [1, 3])
          projector(
            side * i * 0.11,
            y - 0.021,
            0.084,
            i === 1 ? gold : head,
            dark,
            0.065,
          );
    } else {
      badge((roof + shoulder) / 2, 0.038);
    }
    if (id === 'patrol') {
      for (const side of both) {
        for (const h of [y - 0.03, low + 0.071]) {
          strip(cavity, 0.145, 0.299, h, 0.062, 0.039, side);
          for (let i = 0; i < 4; i++)
            strip(
              side < 0 ? blue : ruby,
              0.157 + 0.034 * i,
              0.183 + 0.034 * i,
              h,
              0.034,
              0.047,
              side,
            );
        }
        const upper = panel(0.327, 0.391, low - 0.093, y + 0.047, 0.021);
        bevel(rubber, upper, inset(upper, 0.011, 0.013), 0.008, 0.069, side);
        sweep(trim, inset(upper, 0.011, 0.013), 0.069, side);
      }
      sweep(
        dark,
        [
          [-0.806, low + 0.02, low + 0.047],
          [-0.36, low - 0.039, low + 0.018],
          [0.36, low - 0.039, low + 0.018],
          [0.806, low + 0.02, low + 0.047],
        ],
        0.068,
        1,
        0.073,
      );
    }
  }

  function bumper() {
    const base = bottom + 0.012;
    const outside = truck ? 0.925 : 0.891;
    const lift = truck ? 0.139 : retro ? 0.088 : performance ? 0.043 : 0.062;
    const finish = retro
      ? metal
      : truck
        ? satin
        : id === 'hatch'
          ? paint
          : trim;
    const shape: Station[] = [
      [-outside, base + 0.053, base + lift + 0.054],
      [-0.683, base + 0.017, base + lift + 0.026],
      [-0.352, base, base + lift],
      [0.352, base, base + lift],
      [0.683, base + 0.017, base + lift + 0.026],
      [outside, base + 0.053, base + lift + 0.054],
    ];
    const lip = inset(shape, 0.014, 0.011);
    bevel(finish, shape, lip, 0.006, truck ? 0.064 : 0.047);
    sweep(finish, lip, truck ? 0.064 : 0.047, 1, truck ? 0.059 : 0.043);
    if (retro || truck) {
      const edge = shape.map(
        ([u, b]): Station => [
          u * 0.967,
          b + lift * 0.49,
          b + lift * 0.49 + 0.018,
        ],
      );
      sweep(rubber, edge, truck ? 0.067 : 0.05);
      for (const side of both)
        strip(
          dark,
          0.477,
          0.563,
          base + lift * 0.62,
          lift * 1.13,
          truck ? 0.071 : 0.055,
          side,
          0.006,
        );
    } else if (performance) {
      for (const side of both)
        strip(
          id === 'sport' ? paint : metal,
          0.383,
          0.832,
          base + 0.012,
          0.009,
          0.051,
          side,
          0.034,
        );
    }
  }

  function inlets() {
    if (id === 'camper') {
      for (const side of both)
        for (let i = 0; i < 4; i++)
          strip(
            trim,
            0.257,
            0.491,
            low - 0.024 + i * 0.033,
            0.016,
            0.013,
            side,
            0.023,
          );
      return;
    }
    const ductWidth =
      id === 'hatch'
        ? 0.664
        : truck
          ? 0.544
          : id === 'van'
            ? 0.717
            : performance
              ? 0.47
              : 0.501;
    const foot = bottom + (truck ? 0.113 : 0.058);
    const crest =
      id === 'sport'
        ? y - 0.162
        : id === 'coupe'
          ? y - 0.238
          : id === 'van'
            ? y - 0.335
            : id === 'hatch'
              ? y - 0.212
              : truck
                ? y - 0.322
                : id === 'muscle'
                  ? y - 0.245
                  : y - 0.279;
    const a = ductWidth,
      b = a * (id === 'coupe' ? 0.66 : performance ? 0.72 : 0.885);
    const bar: Station[] = [
      [-a, foot + 0.047, crest - 0.036],
      [-b, foot, crest - 0.006],
      [0, foot + 0.009, crest],
      [b, foot, crest - 0.006],
      [a, foot + 0.047, crest - 0.036],
    ];
    recess(bar, 1, id === 'rally' ? gold : trim);
    for (const side of both) {
      for (let i = 0; i < 5; i++) {
        const h = foot + 0.037 + (i * (crest - foot - 0.079)) / 4;
        sweep(
          graphite,
          [
            [0.12, h, h + 0.014],
            [b - 0.038, h - 0.002, h + 0.012],
          ],
          0.012,
          side,
          0.019,
        );
      }
      if (id === 'van' || id === 'hatch') {
        const c = id === 'van' ? 0.828 : 0.795;
        recess(
          panel(c - 0.093, c + 0.093, low - 0.045, crest + 0.037, 0.045),
          side,
        );
        strip(
          ice,
          c - 0.021,
          c + 0.021,
          (low + crest) / 2,
          crest - low - 0.046,
          0.032,
          side,
        );
      } else if (truck || id === 'rally') {
        const fogY = low + (truck ? 0.087 : 0.022);
        recess(panel(0.619, 0.873, fogY - 0.08, fogY + 0.08, 0.038), side);
        projector(
          side * 0.74,
          fogY,
          0.051,
          id === 'rally' ? cream : gold,
          reflector,
          0.038,
        );
        if (truck) strip(orange, 0.771, 0.836, low + 0.194, 0.035, 0.023, side);
      } else if (id === 'muscle') {
        strip(cream, 0.558, 0.719, low + 0.009, 0.046, 0.023, side);
      } else {
        const u = a + 0.034,
          t = y - (performance ? 0.112 : 0.164);
        const duct: Station[] = [
          [u, bottom + 0.096, t - (performance ? 0.166 : 0.081)],
          [u + 0.088, bottom + 0.077, t - (performance ? 0.123 : 0.042)],
          [0.835, bottom + 0.109, t],
          [0.928, bottom + 0.166, t - 0.011],
        ];
        recess(duct, side, performance ? dark : satin);
        for (const i of [0, 1, 2]) {
          const span = performance ? 0.049 : 0.054;
          const h = bottom + 0.114 + i * span;
          strip(
            i === 2 && !performance ? head : reflector,
            u + 0.041,
            0.836,
            h,
            0.021,
            0.028,
            side,
            performance ? 0.079 : 0.033,
          );
        }
      }
    }
  }

  function exhaust(u: number, h: number, rx: number, ry: number) {
    const tip = (size: number, d: number) =>
      oval(u, h, rx * size, ry * size, d, 16);
    const a = tip(1, 0.019),
      b = tip(0.957, 0.068),
      c = tip(0.783, 0.071),
      e = tip(0.699, 0.053);
    p.loft(satin, a, b);
    p.loft(metal, b, c);
    p.loft(rubber, c, e);
    disc(cavity, u, h, 0.706 * rx, 0.706 * ry, 0.053);
  }

  function tail() {
    if (
      id === 'muscle' ||
      id === 'sport' ||
      id === 'patrol' ||
      id === 'hatch'
    ) {
      const t = id === 'sport' ? 0.081 : 0.103;
      recess(
        panel(-0.924, 0.924, y - t, y + t, 0.04),
        1,
        retro ? metal : trim,
        dark,
        0.012,
        0.007,
      );
    }
    if (id === 'sedan' || id === 'coupe' || id === 'hatch' || id === 'sport') {
      const w = inside + 0.065,
        dip = id === 'coupe' ? 0.054 : 0.014;
      const ribbon: Station[] = [
        [-w, y - 0.015, y + 0.009],
        [0, y - 0.015 - dip, y + 0.009 - dip],
        [w, y - 0.015, y + 0.009],
      ];
      sweep(garnet, ribbon, 0.019);
      sweep(ruby, inset(ribbon, 0.004, 0.006), 0.022);
      if (id === 'sedan') strip(metal, -0.671, 0.671, y - 0.099, 0.014, 0.019);
    }
    if (id === 'van') {
      strip(trim, -0.008, 0.008, (top + low) / 2, top - low - 0.052, 0.021);
      for (const side of both)
        strip(dark, 0.061, 0.237, y - 0.087, 0.051, 0.03, side);
    } else if (id === 'pickup') {
      for (const side of both)
        strip(trim, 0.563, 0.577, y - 0.09, 0.383, 0.019, side);
      recess(panel(-0.174, 0.174, y - 0.087, y + 0.012, 0.022));
      const handle = point(0, y - 0.026, 0.026);
      p.box(satin, ...handle, 0.208, 0.026, 0.025);
    } else if (id === 'camper') {
      for (const side of both)
        for (let i = 0; i < 5; i++) {
          const h = y - 0.187 + i * 0.039;
          sweep(
            trim,
            [
              [0.142, h, h + 0.018],
              [0.461, h + 0.018, h + 0.036],
            ],
            0.021,
            side,
            0.008,
          );
        }
    } else if (id !== 'suv') {
      badge(y - (id === 'sedan' ? 0.046 : 0.019), 0.032);
    }
    const outlet =
      performance || id === 'muscle' || id === 'rally' || id === 'sedan';
    const h = bottom + (performance ? 0.089 : 0.114);
    if (outlet || id === 'hatch' || id === 'patrol') {
      sweep(
        dark,
        [
          [-0.874, h - 0.028, h + 0.032],
          [-0.621, bottom + 0.025, h + 0.091],
          [-0.32, bottom + 0.014, h + 0.074],
          [0.32, bottom + 0.014, h + 0.074],
          [0.621, bottom + 0.025, h + 0.091],
          [0.874, h - 0.028, h + 0.032],
        ],
        0.023,
      );
    }
    for (const side of both) {
      if (!tall)
        strip(rear, 0.657, 0.867, low + 0.088, 0.023, 0.026, side, 0.019);
      if (performance) {
        for (const at of [0.245, 0.377, 0.516]) {
          if (id === 'coupe' && at > 0.5) continue;
          const fin = panel(
            at - 0.019,
            at + 0.019,
            bottom + 0.014,
            h + 0.062,
            0.008,
          );
          bevel(trim, fin, inset(fin, 0.013, 0.013), 0.019, 0.072, side);
          sweep(satin, inset(fin, 0.013, 0.013), 0.072, side);
        }
      }
      if (id === 'sport') exhaust(side * 0.1, h + 0.009, 0.066, 0.051);
      else if (id === 'coupe' || id === 'muscle')
        exhaust(side * 0.621, h, id === 'coupe' ? 0.104 : 0.063, 0.047);
      else if (id === 'rally' && side > 0) exhaust(0.636, h, 0.082, 0.063);
      else if (id === 'sedan') {
        const opening: Station[] = [
          [0.488, h - 0.023, h + 0.021],
          [0.523, h - 0.039, h + 0.031],
          [0.722, h - 0.024, h + 0.045],
          [0.759, h + 0.002, h + 0.034],
        ];
        bevel(metal, opening, inset(opening, 0.019, 0.011), 0.031, 0.052, side);
        sweep(cavity, inset(opening, 0.019, 0.011), 0.052, side);
      }
      if (id === 'patrol') {
        strip(
          side > 0 ? blue : rear,
          0.193,
          0.331,
          y - 0.016,
          0.044,
          0.029,
          side,
        );
      }
    }
  }

  // A shallow convex return across the painted valance gives it the change
  // in highlight of a pressed panel. Fade the shoulder back into the shell at
  // each end and curl the outer corners up into the lamp housings.
  function shoulder() {
    const start = bottom + (truck ? 0.171 : 0.177),
      span = 0.122,
      width = tall ? 0.56 : 0.916,
      crest = 0.014;
    p.patch(
      paint,
      steps(28, -1, 1),
      steps(6),
      (u, v) => {
        const lip = Math.sin(Math.PI * v) ** 2;
        const sweep = 0.048;
        const arc = Math.abs(u) ** 2.1;
        const h = start + arc * sweep + v * (span - 0.029 * arc);
        return point(u * width, h, 0.005 + crest * lip * (1 - u ** 6));
      },
      [0, 0, end],
      (_, t) => 0.73 + 0.27 * t,
    );
  }

  function registration() {
    // Leave the split door and rear-mounted spare unobstructed.
    const center = !front && id === 'van' ? -0.312 : 0;
    const h = front
      ? low + (id === 'patrol' ? 0.125 : truck ? 0.079 : 0.027)
      : bottom + (id === 'suv' ? 0.215 : performance ? 0.279 : 0.308);
    const w = 0.157 / radius;
    const border = panel(
      center - w - 0.022,
      center + w + 0.022,
      h - 0.087,
      h + 0.087,
      0.017,
    );
    const back = inset(border, 0.019, 0.011);
    bevel(trim, border, back, 0.012, 0.055);
    sweep(cream, back, 0.055);
    strip(ink, center - w + 0.01, center + w - 0.01, h + 0.052, 0.011, 0.059);
    strip(
      blue,
      center - w + 0.013,
      center + w - 0.013,
      h - 0.056,
      0.009,
      0.059,
    );
    const digits = plates[id].toString();
    const masks = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];
    for (let i = 0; i < digits.length; i++) {
      const code = masks[Number(digits[i])];
      const x =
        center + ((i - 2.5) * 0.043 + (i >= 3 ? 0.008 : -0.008)) / radius;
      const r = 0.0135 / radius;
      for (const [flag, cy] of [
        [1, 0.031],
        [64, 0],
        [8, -0.031],
      ]) {
        if (code & flag) strip(ink, x - r, x + r, h + cy, 0.008, 0.061);
      }
      for (const [flag, side, vertical] of [
        [2, 1, 1],
        [4, 1, -1],
        [16, -1, -1],
        [32, -1, 1],
      ]) {
        const u = x + side * r;
        if (code & flag)
          strip(ink, u - 0.004, u + 0.004, h + vertical * 0.0155, 0.03, 0.061);
      }
    }
    for (const sign of both)
      disc(
        satin,
        center + (sign * 0.124) / radius,
        h + 0.06,
        0.004,
        0.004,
        0.063,
        6,
      );
    strip(ink, center - 0.009, center + 0.009, h, 0.007, 0.062);
  }

  if (!front && !retro && id !== 'van') shoulder();
  bumper();
  if (front) {
    inlets();
    grille();
  } else tail();
  for (const side of both) lens(side);
  registration();
}
