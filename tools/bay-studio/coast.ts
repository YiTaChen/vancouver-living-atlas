/** A still, procedural night plate for the isolated renderer. No geographic data. */
export function coast(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
) {
  const density = Math.min(devicePixelRatio, 2, 2600 / width);
  const w = (canvas.width = Math.round(width * density)),
    h = (canvas.height = Math.round(height * density));
  const ctx = canvas.getContext('2d')!;
  let seed = 420698;
  function rand() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const distance = Math.max(552, 854 / (w / h));
  const ground = 0.5 + 128 / distance / (2 * Math.tan((43 * Math.PI) / 360));
  const horizon = h * (0.48 + 0.575 * (ground - 0.5));
  function grad(a: number, b: number, stops: string[]) {
    const gradient = ctx.createLinearGradient(0, a, 0, b);
    stops.forEach((s, i) => gradient.addColorStop(i / (stops.length - 1), s));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, a, w, b - a + 1);
  }
  function mark(
    x: number,
    y: number,
    dx: number,
    dy: number,
    c: string,
    a = 1,
  ) {
    ctx.globalAlpha = a;
    ctx.fillStyle = c;
    ctx.fillRect(x, y, dx, dy);
  }
  function halo(x: number, y: number, r: number, c: string, a: number) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
    gradient.addColorStop(0, c);
    gradient.addColorStop(0.28, c + '58');
    gradient.addColorStop(1, c + '00');
    ctx.globalAlpha = a;
    ctx.fillStyle = gradient;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  grad(0, horizon + 5, ['#020514', '#060b20', '#0c1932', '#192e4d', '#344968']);
  function noise() {
    const taps = Array.from({ length: 4096 }, rand);
    return (x: number) => {
      const upper = Math.floor(x),
        q = x - upper;
      return taps[upper & 4095] * (1 - q) + taps[(upper + 1) & 4095] * q - 0.5;
    };
  }
  const tex = noise();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < Math.min(1550, w * 0.91); ++i) {
    const x = w * rand(),
      y = horizon * rand(),
      s = (0.5 + Math.pow(rand(), 6) * 1.22) * density;
    const opacity = (0.13 + 0.58 * rand()) * (1 - y / horizon) * 0.94;
    mark(x, y, s, s, '#cfe0ff', opacity);
    if (s > 1.42 * density) halo(x, y, s * 3, '#c0deff', opacity * 0.42);
  }
  for (let i = 0; i < 62; i++) {
    const x = w * rand(),
      y = horizon * (0.977 - rand() * 0.081);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.18);
    halo(0, 0, w * (0.024 + 0.092 * rand()), '#ffc7aa', rand() * 0.083);
    ctx.restore();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  grad(horizon, h, ['#203551', '#102136', '#09152a', '#050c18', '#020813']);
  // Stacked ridgelines with a softer, distant layer.
  for (let l = 0; l < 3; l++) {
    ctx.beginPath();
    ctx.moveTo(0, horizon + 1);
    for (let x = 0; x <= w; x++) {
      const a = x / w,
        t = l * 224.2,
        height =
          0.018 +
          Math.abs(a - 0.49) * 0.115 +
          tex(t + 5 * a) * 0.059 +
          tex(t + 18 * a) * 0.027 +
          tex(t + 45 * a) * 0.011 +
          tex(t + 130 * a) * 0.007 +
          tex(t + 800 * a) * 0.003;
      ctx.lineTo(x, horizon - Math.max(0.001, height) * h * (1 - 0.38 * l));
    }
    ctx.lineTo(w, horizon + 1);
    ctx.fillStyle = ['#1b2a43', '#121e34', '#0b1424'][l];
    ctx.fill();
  }
  for (let x = 0; x < w; x++) {
    const q = Math.abs(x / w - 0.46),
      b =
        horizon +
        Math.max(
          0.003,
          q * 0.072 + tex((x * 6) / w) * 0.018 + tex((x * 89) / w) * 0.002,
        ) *
          h;
    const edge =
      horizon -
      h * (0.006 + 0.014 * q + tex((x * 45) / w) * 0.003 + rand() * 0.003);
    mark(x, edge, 1, b - edge, '#091222');
    if (rand() < q * 0.24) {
      const bw = (0.002 + rand() * 0.006) * w,
        bh = h * (0.01 + rand() ** 3 * 0.13 * Math.max(0, (q - 0.21) / 0.33));
      mark(x, b - bh, bw, bh, '#080e1c');
      mark(x + bw * 0.18, b - bh - 0.0025 * h, bw * 0.54, 0.003 * h, '#080e1c');
      if (bh > 0.05 * h) mark(x + bw * 0.5, b - bh - 4, 0.8, 1.5, '#ec6858');
      for (let sy = b - bh + 2; sy < b - 2; sy += h * 0.006 + 1)
        for (let sx = x + 1; sx < x + bw - 1; sx += h * 0.003 + 1)
          if (rand() < 0.4)
            mark(
              sx,
              sy,
              1.5,
              1.1,
              rand() > 0.35 ? '#fbd8a6' : '#c4ddff',
              0.18 + rand() * 0.65,
            );
    }
  }
  ctx.globalCompositeOperation = 'lighter';
  // Fine broken glints only in visible water.
  for (let k = 0; k < Math.min(52000, w * 26); ++k) {
    const t = rand() ** 1.42,
      x = w * rand(),
      y = horizon + h * 0.037 + t * (h * 0.963 - horizon);
    const scatter = Math.max(
      0,
      0.55 + tex(y * 1.12 + x * 0.0018) + tex((x / w) * 16 + t * 32) * 0.73,
    );
    mark(
      x,
      y,
      (0.4 + rand() ** 3 * 15) * density * (0.25 + t),
      0.6 + t * density,
      '#5c82b1',
      (0.019 + rand() * 0.091) * scatter * (1.2 - t),
    );
  }
  for (let i = 0; i < w * 0.51; i++) {
    const x = w * rand(),
      q = Math.abs(x / w - 0.46),
      b =
        horizon +
        Math.max(
          0.003,
          q * 0.072 + tex((x * 6) / w) * 0.018 + tex((x * 89) / w) * 0.002,
        ) *
          h;
    if (q < 0.19 && rand() > 0.17) continue;
    const c = rand() < 0.2 ? '#b5daff' : rand() < 0.4 ? '#ffac5c' : '#ffe6bf';
    const hot = rand() ** 6,
      s = density * (0.44 + hot * 1.35);
    mark(x, b - 1 - h * 0.004 * rand(), s, s * 0.87, c, rand() * 0.78 + 0.15);
    halo(x, b - 1, s * 4, c, 0.17 + hot * 0.38);
    if (hot > 0.32)
      for (let n = 0; n < 37; n++) {
        const t = rand() ** 2;
        mark(
          x + (rand() + rand() - 1) * (0.003 + t * 0.009) * w,
          b + t * h * (0.025 + hot * 0.104),
          rand() * s * 2 + 1,
          0.75 * density,
          c,
          (1 - t) * hot * rand() * 0.68,
        );
      }
  }
  // Moored silhouettes and navigation lights.
  for (const [nx, ny, scale] of [
    [0.101, 0.66, 0.52],
    [0.185, 0.593, 0.23],
    [0.78, 0.565, 0.37],
    [0.917, 0.63, 0.73],
    [0.862, 0.706, 0.34],
    [0.068, 0.783, 0.74],
    [0.954, 0.871, 0.53],
    [0.251, 0.528, 0.15],
  ]) {
    const x = w * nx,
      y = horizon + (h - horizon) * ((ny - 0.441) / 0.559),
      s = Math.max((scale * h) / 400, 0.42);
    ctx.globalCompositeOperation = 'source-over';
    mark(x - s * 13, y - s * 2.7, s * 24.5, s * 3, '#020811');
    mark(x - s * 7, y - s * 5, s * 10, s * 3, '#030814');
    mark(x - s * 0.86, y - s * 25, s * 0.84, s * 25, '#070b16');
    ctx.globalCompositeOperation = 'lighter';
    for (const [cx, cy, col] of [
      [0, -24, '#ffd993'],
      [-8, -3, '#f36451'],
      [5, -3, '#ffcd89'],
    ] as const) {
      mark(x + s * cx, y + s * cy, s * 1.14, s * 1.13, col);
      halo(x + s * cx, y + s * cy, s * 4.9, col, 0.68);
      for (let j = 0; j < 20; j++) {
        const f = rand();
        mark(
          x + (cx + rand() * 4 - 2) * s,
          y + f * s * 23,
          s * (1 + rand() * 2),
          0.86,
          col,
          (1 - f) * rand() * 0.7,
        );
      }
    }
  }
  // Low moored pontoons establish the scale of the middle distance.
  for (const offset of [-212, -110, 0, 110, 212]) {
    const x = w * 0.5 + (offset * h) / (distance * 0.79),
      y = h * ground;
    const s = h / (distance * 0.79);
    ctx.globalCompositeOperation = 'source-over';
    mark(x - s * 17, y - s * 2, s * 34, s * 2.5, '#01070f');
    mark(x - s * 9, y - s * 3, s * 18, s, '#060910');
    ctx.globalCompositeOperation = 'lighter';
    for (const f of [-14, -10, 8, 14]) {
      mark(x + s * f, y - s * 1.7, s, s * 0.6, '#ffcc88', 0.92);
      halo(x + s * f, y - s * 1.7, 3 * s, '#ff8146', 0.46);
      for (let i = 0; i < 7; i++)
        mark(
          x + s * (f + rand() * 4 - 2),
          y + s * (1 + rand() * 8),
          s * rand() * 3,
          0.6 * s,
          '#ff9249',
          rand() * 0.35,
        );
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  const vignette = ctx.createRadialGradient(
    w / 2,
    h * 0.48,
    h * 0.18,
    w / 2,
    h * 0.48,
    Math.hypot(w, h) * 0.55,
  );
  vignette.addColorStop(0, '#01041000');
  vignette.addColorStop(1, '#0104108c');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);
}
