import * as THREE from 'three';

// Cells count from the lower left in shader UV space. Everything is baked
// once, including reflections on the floor and the falloff from each lamp.
const W = 320,
  H = 240;
const signs = [
  ['L A R C H', 'COFFEE   /   ROASTERY'],
  ['T I D E L I N E', 'BOOKS   &   PRINT'],
  ['M I L L S T O N E', 'BAKERY'],
  ['F O R M', 'LIGHTING   /   OBJECTS'],
  ['E L M   &   C O', 'CLOTHING'],
  ['K I T S', 'BOTANICAL STUDIO'],
  ['C E D A R', 'WINE   /   BAR'],
  ['N O R T H  L I N E', 'FINE ART'],
];
type Ink = string | CanvasGradient;
type XY = [number, number];
function drawRoom(c: CanvasRenderingContext2D, id: number) {
  let seed = 97 + id * 131;
  const r = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const shop = id >= 8,
    office = id >= 4 && !shop;
  const wall = [
    '#b9a88c',
    '#918371',
    '#cbbca6',
    '#878783',
    '#c6c3bc',
    '#989490',
    '#acaa98',
    '#b6aaa0',
    '#77503b',
    '#3f4941',
    '#c29b75',
    '#a6a09a',
    '#514e45',
    '#646855',
    '#572b23',
    '#a7a59d',
  ][id];
  const lamp = office && id % 2 ? '#ecfaff' : '#fff0cf';
  const rect = (
    x: number,
    y: number,
    w: number,
    h: number,
    colour: Ink,
    round = 0,
  ) => {
    c.fillStyle = colour;
    if (!round) {
      c.fillRect(x, y, w, h);
      return;
    }
    c.beginPath();
    c.roundRect(x, y, w, h, round);
    c.fill();
  };
  const line = (a: XY, b: XY, width: number, colour: Ink) => {
    c.beginPath();
    c.moveTo(...a);
    c.lineTo(...b);
    c.strokeStyle = colour;
    c.lineWidth = width;
    c.stroke();
  };
  function path(p: XY[], colour: Ink) {
    c.beginPath();
    c.moveTo(...p[0]);
    for (let j = 1; j < p.length; j++) c.lineTo(...p[j]);
    c.closePath();
    c.fillStyle = colour;
    c.fill();
  }
  function gradient(
    x: number,
    y: number,
    w: number,
    h: number,
    ...colors: string[]
  ) {
    const g = c.createLinearGradient(x, y, x + w, y + h);
    colors.forEach((col, i) => g.addColorStop(i / (colors.length - 1), col));
    return g;
  }
  const vertical = (y: number, h: number, ...colors: string[]) =>
    gradient(0, y, 0, h, ...colors);
  function halo(
    x: number,
    y: number,
    w: number,
    h: number,
    tone: string,
    alpha: number,
  ) {
    c.save();
    c.translate(x, y);
    c.scale(w, h);
    c.globalAlpha = alpha;
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, tone);
    g.addColorStop(1, tone + '00');
    rect(-1, -1, 2, 2, g);
    c.restore();
  }
  function oval(
    x: number,
    y: number,
    w: number,
    h: number,
    col: Ink,
    angle = 0,
  ) {
    c.beginPath();
    c.ellipse(x, y, w, h, angle, 0, Math.PI * 2);
    c.fillStyle = col;
    c.fill();
  }
  const vx = 120 + r() * 80,
    vy = 104 + r() * 26;
  const proj = (x: number, y: number, f: number): XY => [
    vx + (x - vx) * f,
    vy + (y - vy) * f,
  ];
  const depth = (p: XY, f: number) => proj(p[0], p[1], f);
  const k = shop ? 0.57 : office ? 0.47 : 0.61;
  const [left, top] = proj(0, -20, k);
  const [right, bottom] = proj(W, 260, k);
  const w = right - left;
  // Perspective recess, opposing highlights, joint lines and ceiling coves.
  rect(0, 0, W, H, wall);
  path(
    [
      [0, -20],
      [left, top],
      [left, bottom],
      [0, 260],
    ],
    gradient(0, 0, left, 0, '#1a1818', '#645344', '#393332'),
  );
  path(
    [
      [right, top],
      [W, -20],
      [W, 260],
      [right, bottom],
    ],
    gradient(right, 0, W - right, 0, '#413936', '#685a4f', '#131310'),
  );
  path(
    [
      [0, -20],
      [W, -20],
      [right, top],
      [left, top],
    ],
    vertical(0, top, '#0b1015', '#655f59', '#312a26'),
  );
  path(
    [
      [0, 260],
      [left, bottom],
      [right, bottom],
      [W, 260],
    ],
    vertical(bottom, H - bottom, '#251e19', '#806953', '#3d3530', '#161616'),
  );
  for (let i = 0; i < W; i += 27) {
    line(proj(i, 260, 1), proj(i, 260, k), 0.74, '#2018138a');
    if (office) line(proj(i, -20, 1), proj(i, -20, k), 0.65, '#181512a0');
  }
  for (let i = 0; i < 5; i++) {
    const f = k + (i * (1 - k)) / 5;
    line(proj(0, 260, f), proj(W, 260, f), 0.86, '#2018137d');
    line(proj(0, -20, f), proj(W, -20, f), 0.9, '#18171895');
    for (const x of [0, W])
      line(proj(x, -20, f), proj(x, 260, f), i === 0 ? 3 : 0.68, '#21191485');
  }
  for (const x of [36, 153, 279]) {
    line(proj(x, -20, k), proj(x, -20, 1), office ? 0.8 : 3, '#171719');
    for (const f of [k + 0.06, k + 0.18]) {
      const [xx, yy] = proj(x, -20, f);
      if (yy < 2) continue;
      const radius = office ? 13 : 4;
      rect(xx - radius, yy - 2, radius * 2, 3.4, lamp, 0.8);
      halo(xx, yy, 25, 10, lamp, 0.53);
    }
  }
  rect(
    left,
    top,
    w,
    bottom - top,
    vertical(top, bottom - top, '#180f10af', '#0000', '#110f0e43', '#111216b0'),
  );
  for (const x of [left + 21, left + w * 0.51, right - 21]) {
    halo(x, top + 22, 46, 63, lamp, 0.51);
    halo(x, bottom + 6, 19, 51, lamp, 0.14);
  }
  rect(left, bottom - 5, w, 6, '#161413');
  // Slatted returns and bronze trims catch small slivers of the cove light.
  if (shop || id === 2) {
    for (const x of [0, W])
      for (let j = 0; j < 14; j++) {
        const f = k + (j * (0.95 - k)) / 14;
        const v = proj(x, -20, f),
          u = proj(x, 260, f);
        line(v, u, 1.25, '#21181083');
        line([v[0] + 1, v[1]], [u[0] + 1, u[1]], 0.73, '#fbe0ae32');
      }
  }
  if (!office) {
    const y = shop ? 224 : 216;
    path(
      [
        [45, y],
        [275, y],
        [244, y - 19],
        [70, y - 19],
      ],
      vertical(y - 19, 19, '#2d221a70', '#44393684'),
    );
    line([49, y - 2], [271, y - 2], 1.35, '#b49c6e64');
  }
  function box(
    x: number,
    y: number,
    b: number,
    h: number,
    d: number,
    tone: Ink,
    topTone: Ink = '#bd9c78',
  ) {
    const a: XY = [x, y],
      end: XY = [x + b, y];
    const f = 1 - d;
    const side = vx < x ? a : end;
    const low: XY = [side[0], y + h];
    path([side, low, depth(low, f), depth(side, f)], '#34261f');
    path([a, end, depth(end, f), depth(a, f)], topTone);
    rect(x, y, b, h, tone);
    rect(x, y, b, h, vertical(y, h, '#ffedc920', '#0000', '#0d0b0d69'));
    rect(x, y, b, 1, '#fff0cf63');
  }
  function pendant(x: number, y: number, size: number, style = 0) {
    line([x, 1], [x, y], 0.85, '#13171a');
    rect(x - 1.8, y - 4, 3.6, 5, '#201b19');
    if (style === 0)
      oval(
        x,
        y + size * 0.41,
        size * 0.68,
        size * 0.75,
        vertical(y, size, lamp, '#dfb074'),
      );
    else {
      path(
        [
          [x - size, y + size * 0.7],
          [x - size * 0.35, y],
          [x + size * 0.35, y],
          [x + size, y + size * 0.7],
        ],
        gradient(x - size, 0, 2 * size, 0, '#1e1918', '#6e5b41', '#1e1918'),
      );
      oval(x, y + size * 0.7, size, 1.65, lamp);
    }
    halo(x, y + size * 0.6, size * 2.3, size * 2.1, lamp, 0.47);
    halo(x, 213, size * 0.86, 45, '#ffda9e', 0.24);
  }
  function plant(x: number, y: number, size: number) {
    const foot = y - size * 0.23;
    halo(x, y, size * 0.32, 4, '#090905', 0.93);
    for (let i = 0; i < 32; i++) {
      const t = r() * 6.28;
      const dx = Math.cos(t) * r() * size * 0.28;
      const dy = (0.14 + r() * 0.66) * size;
      line([x, foot], [x + dx, foot - dy], 0.74, '#374031');
      oval(
        x + dx,
        foot - dy,
        (0.052 + r() * 0.049) * size,
        size * 0.029,
        ['#6a7946', '#383e28', '#192719', '#394733', '#84915d'][i % 5],
        t * 0.31 + dx * 0.061,
      );
    }
    const span = size * 0.118;
    path(
      [
        [x - span, foot],
        [x + span, foot],
        [x + span * 0.78, y],
        [x - span * 0.78, y],
      ],
      gradient(x - span, foot, span * 2, 0, '#594e43', '#b9a892', '#302c29'),
    );
    oval(x, foot, span, 1.6, '#242323');
  }
  function shelf(
    x: number,
    y: number,
    b: number,
    h: number,
    rows: number,
    goods: 'books' | 'bottles' | 'cups' | 'bread',
  ) {
    rect(x - 2, y - 2, b + 4, h + 4, '#2b211e');
    const dy = h / rows;
    for (let j = 0; j < rows; j++) {
      const low = y + (j + 1) * dy;
      rect(
        x,
        low - dy,
        b,
        dy - 2,
        vertical(low - dy, dy, '#be8752', '#795338', '#2f231e'),
      );
      rect(x, low - dy, b, 1.3, '#f7dfa6');
      halo(x + b * 0.5, low - dy + 1, b * 0.63, dy * 0.7, '#ffe7ae', 0.4);
      for (let i = x + 2; i < x + b - 6;) {
        let advance = 5 + r() * 4;
        if (r() > 0.13) {
          const hh = dy * (0.48 + r() * 0.3);
          if (goods === 'bottles') {
            const ink = ['#241b12', '#281314', '#273026'][Math.floor(r() * 3)];
            rect(i, low - hh, 4, hh - 2, ink, 1.2);
            rect(i + 1, low - hh - 3, 1.8, 5, ink);
            rect(i + 0.5, low - hh + hh * 0.26, 3.2, hh * 0.28, '#eedab3');
            rect(i + 0.6, low - hh, 1, hh * 0.28, '#ffffff6c');
          } else if (goods === 'books') {
            advance = 2 + r() * 4;
            rect(
              i,
              low - hh,
              advance - 0.1,
              hh - 2,
              [
                '#312d29',
                '#ede4cd',
                '#7b2e23',
                '#9b7352',
                '#324448',
                '#a69271',
              ][Math.floor(r() * 6)],
            );
            rect(i + 0.3, low - hh + 2, advance - 0.9, 0.65, '#f5dfbb');
          } else if (goods === 'bread') {
            advance = 10 + r() * 5;
            oval(
              i + 3,
              low - 6,
              advance * 0.46,
              4,
              vertical(low - 10, 8, '#f2c07e', '#be7632', '#74391e'),
              -0.26,
            );
            for (let slash = 0; slash < 3; slash++)
              line(
                [i + slash * 3, low - 6],
                [i + slash * 3 - 2, low - 8],
                1,
                '#ffe3b58c',
              );
          } else {
            const a = advance * 0.72;
            rect(
              i,
              low - hh * 0.71,
              a,
              hh * 0.71 - 2,
              gradient(i, 0, a, 0, '#e2d7bd', '#6c584b'),
              1.2,
            );
            oval(i + a * 0.5, low - hh * 0.71, a * 0.5, 0.9, '#5d4840');
          }
        }
        i += advance;
      }
      rect(x - 1, low - 2, b + 2, 1.1, '#967359');
    }
  }
  function art(x: number, y: number, b: number, h: number, i: number) {
    rect(x + 1, y + 2, b, h, '#130d0a68');
    rect(x, y, b, h, '#302927');
    rect(x + 1, y + 1, b - 2, h - 2, '#dbcdb7');
    const colors = [
      ['#446577', '#819699', '#e1d6c7', '#253d43'],
      ['#ccaa89', '#905237', '#643329', '#322327'],
    ][i % 2];
    rect(x + 4, y + 4, b - 8, h - 8, vertical(y, h, colors[0], colors[2]));
    for (let j = 0; j < 3; j++) {
      let q = h * (0.32 + j * 0.14);
      const points: XY[] = [[x + 4, y + h - 4]];
      for (let p = 0; p < 24; p++) {
        q = Math.max(h * 0.23, Math.min(h * 0.72, q + (r() - 0.5) * h * 0.13));
        points.push([x + 4 + (p * (b - 8)) / 23, y + q]);
      }
      path([...points, [x + b - 4, y + h - 4]], colors[j + 1]);
    }
    halo(x + b * 0.51, y, b * 0.67, h * 1.2, lamp, 0.33);
  }
  function table(x: number, y: number, b: number, chairs = true) {
    halo(x + b * 0.5, y + 39, b * 0.75, 10, '#080606', 0.79);
    for (const dx of [4, b - 6]) rect(x + dx, y + 3, 2.7, 35, '#251e1a');
    box(x, y, b, 4, 0.14, '#573e2c', '#d4b383');
    if (chairs)
      for (const dx of [9, b - 27]) {
        rect(x + dx, y + 4, 18, 17, '#40322b', 2);
        rect(x + dx + 1, y + 4, 16, 1, '#a68163');
        for (const leg of [1, 16])
          rect(x + dx + leg, y + 19, 1.65, 21, '#1f1c1a');
      }
  }
  function sofa(x: number, y: number, b: number) {
    halo(x + b * 0.5, y + 33, b * 0.8, 15, '#090606', 0.8);
    rect(x, y, b, 31, vertical(y, 31, '#e3d5b7', '#756254', '#1f1916'), 5);
    for (let j = 0; j < 3; j++) {
      const bw = (b - 13) / 3;
      rect(
        x + 6 + j * bw,
        y - 3,
        bw - 1,
        22,
        vertical(y, 20, '#e2d4be', '#a4917d', '#786453'),
        2.6,
      );
      rect(
        x + 6 + j * bw,
        y + 18,
        bw - 1,
        8,
        vertical(y + 18, 8, '#e3d6bf', '#897b6c'),
        2.7,
      );
    }
    for (const a of [x, x + b - 9])
      rect(a, y + 5, 9, 24, vertical(y + 4, 24, '#e6dcc2', '#776654'), 2);
    for (const dx of [17, b - 22]) {
      c.save();
      c.translate(x + dx, y + 13);
      c.rotate(dx === 17 ? 0.23 : -0.24);
      rect(-8, -10, 16, 16, vertical(-10, 16, '#a78c63', '#493829'), 3);
      c.restore();
    }
  }
  if (shop) {
    const [name, description] = signs[id - 8];
    // Back-lit wall letters, kept clear of the facade's own glazing divisions.
    const mid = (left + right) * 0.5;
    const baseline = top + 31;
    rect(
      left + 2,
      top + 2,
      w - 4,
      45,
      vertical(top + 2, 45, '#11090746', '#130f0e0a'),
    );
    halo(mid, baseline, w * 0.45, 33, lamp, 0.3);
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.font = id % 2 === 0 ? 'bold 17px Georgia' : '600 16px Helvetica, Arial';
    c.fillStyle = '#1f140eac';
    c.fillText(name, mid + 1, baseline + 2, w - 16);
    c.fillStyle = lamp;
    c.fillText(name, mid, baseline, w - 16);
    c.font = '600 7px Helvetica, Arial';
    c.fillText(description, mid, baseline + 12, w - 20);
    const sy = top + 51;
    if (id === 11 || id === 14) {
      for (let i = 0; i < 3; i++)
        pendant(left + 16 + 12 * i, 65 + i * 10, 4 + i * 1.9);
    }
    if (id === 9 || id === 12) {
      const fx = right + 15;
      path(
        [
          [fx - 10, 102],
          [fx + 10, 87],
          [fx + 10, 165],
          [fx - 10, 159],
        ],
        vertical(89, 70, '#ae8664', '#f7ca9f', '#503722'),
      );
      for (let n = 0; n < 5; n++)
        line([fx - 9, 123 + n * 3], [fx + 7, 117 + n * 3], 1, '#51341aa3');
    }
    if (id === 8 || id === 14) {
      shelf(left + 8, sy, w * 0.31, 62, 3, id === 14 ? 'bottles' : 'cups');
      shelf(
        right - w * 0.31 - 8,
        sy,
        w * 0.31,
        62,
        3,
        id === 14 ? 'bottles' : 'cups',
      );
      rect(mid - 24, sy, 48, 38, '#21231f');
      for (let j = 0; j < 8; j++) {
        rect(mid - 20, sy + 5 + j * 4, 15 + r() * 14, 0.68, '#fcf2df99');
        rect(mid + 15, sy + 5 + j * 4, 4, 0.7, '#c8b69c');
      }
    }
    if (id === 9 || id === 10)
      for (let i = 0; i < 3; i++)
        shelf(
          left + 6 + (i * (w - 6)) / 3,
          sy,
          (w - 16) / 3 - 2,
          80,
          4,
          id === 9 ? 'books' : 'bread',
        );
    if (id === 11) {
      const x = mid - 46;
      shelf(x - 22, sy, 51, 58, 2, 'cups');
      for (let i = 0; i < 3; i++)
        pendant(mid - 8 + i * 33, 103 + (i % 2) * 24, 11 + i * 2, i % 2);
      box(153, 157, 74, 36, 0.14, '#9b8366', '#f8d6a2');
      halo(188, 148, 55, 32, lamp, 0.36);
    }
    if (id === 15) {
      for (let i = 0; i < 3; i++) art(left + 10 + i * 55, sy, 46, 61, i + id);
      box(100, 167, 103, 25, 0.19, '#af9471');
      for (let i = 0; i < 3; i++) {
        const xx = 115 + i * 35;
        oval(xx, 149, 8, 10, '#392819');
        rect(xx - 3, 134, 6, 8, '#362b27');
        halo(xx + 3, 142, 10, 16, '#e4bd83', 0.38);
      }
    }
    if (id === 12) {
      for (let j = 0; j < 2; j++) {
        const start = left + 9 + j * 89;
        line([start, sy], [start + 75, sy], 2, '#352e2c');
        for (let i = 0; i < 7; i++) {
          const x = start + i * 10;
          line([x + 4, sy], [x + 4, sy + 8], 0.94, '#32251e');
          const hem = sy + 50 + r() * 14;
          const a = [
            '#be9374',
            '#b5aa97',
            '#4d453c',
            '#22252b',
            '#ddc9ae',
            '#77716c',
            '#5d3c31',
          ][i];
          path(
            [
              [x - 4, sy + 10],
              [x + 4, sy + 5],
              [x + 12, sy + 10],
              [x + 13, hem],
              [x - 5, hem],
            ],
            gradient(x - 4, 0, 17, 0, '#32291f', a, a, '#2e2723'),
          );
        }
      }
    }
    if (id === 13) {
      box(53, 169, 213, 20, 0.16, '#52392d');
      for (let j = 0; j < 6; j++) plant(68 + 35 * j, 159, 42 + r() * 25);
      for (let j = 0; j < 7; j++) plant(54 + 32 * j, 208, 44 + r() * 39);
    } else if (id <= 10 || id === 14) {
      const start = id === 10 ? 56 : 96;
      halo(169, 204, 130, 13, '#080706', 0.95);
      box(
        start,
        154,
        162,
        46,
        0.12,
        gradient(start, 0, 162, 0, '#37251d', '#926949', '#4a3226'),
        '#ead5ad',
      );
      for (let i = 0; i < 31; i++) {
        rect(start + 3 + i * 5, 158, 1.7, 37, '#2d201c73');
        rect(start + 5 + i * 5, 158, 0.7, 37, '#fee6b541');
      }
      rect(start, 155, 162, 1.6, '#ffe6b9');
      halo(start + 81, 156, 102, 7, '#ffbb66', 0.39);
      if (id === 8 || id === 14) {
        box(start + 18, 133, 31, 17, 0.06, '#171c20', '#928677');
        rect(start + 20, 136, 27, 2, '#a48b71');
        for (let i = 0; i < 5; i++)
          rect(start + 21 + i * 5, 128, 4, 5, '#c4bfae');
        // Glassware, trays and card terminal on the bar.
        for (let n = 0; n < 6; n++) {
          const bx = start + 64 + n * 8;
          rect(
            bx,
            141,
            5,
            9,
            gradient(bx, 0, 5, 0, '#fffdfaa3', '#d6c5a04b', '#eee0cec9'),
          );
          rect(bx, 142, 5, 0.6, lamp);
        }
        box(start + 129, 140, 16, 10, 0.04, '#262729', '#90816b');
        rect(start + 131, 141, 12, 7, '#63818b');
        table(30, 177, 48);
        table(240, 178, 52);
      } else {
        shelf(start + 64, 158, 88, 36, 2, id === 10 ? 'bread' : 'books');
        table(222, 165, 65, false);
        for (let i = 0; i < 5; i++)
          rect(227, 160 - i * 2, 16, 2, i % 2 ? '#8b4632' : '#e6dbbf');
      }
    } else {
      table(88, 184, 119, false);
      if (id === 12) {
        sofa(228, 158, 62);
      }
      for (let j = 0; j < 3; j++)
        box(
          99 + j * 26,
          169 - j * 4,
          19,
          10 + j * 4,
          0.08,
          j === 1 ? '#b98656' : '#695442',
        );
    }
    if (id !== 13) plant(id % 2 ? 265 : 56, 210, id === 15 ? 119 : 87);
    for (let i = 0; i < 2; i++)
      pendant(i ? right + 14 : left - 14, 55 + r() * 16, 7 + r() * 6, id % 2);
  } else if (office) {
    // Glazed meeting room with an adjoining corridor.
    rect(
      left + 4,
      top + 7,
      w - 8,
      bottom - top - 13,
      vertical(top, 104, '#585456', '#b2b4a9', '#646768'),
    );
    for (let i = 0; i < 8; i++) {
      const x = left + 5 + (i * (w - 9)) / 8;
      rect(x, top + 9, 2.1, bottom - top - 14, '#323032');
      if ((i + id) % 3 !== 0)
        rect(x + 3, top + 10, 11, 39 + r() * 31, '#eee5d925');
    }
    if (id === 5 || id === 7) {
      for (let i = 0; i < 3; i++) {
        const x = left + 17 + i * 43;
        rect(x, top + 35, 34, 45, '#33363a');
        rect(x + 2, top + 37, 30, 41, '#cecbc1');
        for (let j = 0; j < 13; j++)
          rect(x + 5, top + 43 + j * 2, 12 + r() * 11, 0.63, '#434749');
      }
    }
    if (id % 2 === 0) {
      rect(left + 34, top + 31, w - 68, 39, '#25282b');
      rect(left + 36, top + 33, w - 72, 35, '#2e343b');
      halo(vx, top + 43, 42, 27, '#bdd2e5', 0.24);
    }
    for (const x of [left - 16, right + 23]) {
      line([x, 5], [x, 48], 1, '#372f2a');
      rect(x - 22, 46, 44, 4, '#313538');
      rect(x - 20, 49, 40, 2, lamp);
      halo(x, 49, 57, 29, lamp, 0.47);
    }
    for (let j = 0; j < 2; j++) {
      const x = j ? 171 : 38,
        y = j ? 164 : 158;
      table(x, y, 109, false);
      for (const xx of [x + 11, x + 59]) {
        rect(xx + 12, y - 26, 4, 19, '#303233');
        box(xx, y - 34, 33, 20, 0.035, '#25292b', '#74777c');
        rect(
          xx + 2,
          y - 32,
          29,
          16,
          id === 5 || id === 6 ? '#464e56' : '#1b1c1e',
        );
        if (id === 5) {
          rect(xx + 2, y - 32, 29, 3, '#94b3c0');
          for (let i = 0; i < 5; i++)
            rect(xx + 3, y - 28 + 2 * i, 10 + r() * 13, 0.7, '#b4cad064');
        }
        const cx = xx + 9;
        rect(cx + 8, y + 15, 2, 22, '#26292b');
        line([cx - 2, y + 41], [cx + 8, y + 36], 2, '#161a1c');
        line([cx + 22, y + 41], [cx + 8, y + 36], 2, '#161a1c');
        rect(
          cx - 3,
          y - 6,
          24,
          29,
          vertical(y - 6, 29, '#444547', '#101215'),
          4,
        );
        rect(cx - 2, y - 5, 22, 1, '#778089');
      }
    }
    plant(id % 2 ? 43 : 267, 212, 113);
    if (id === 7)
      for (let i = 0; i < 10; i++)
        rect(
          0,
          7 + i * 6,
          W,
          4,
          vertical(7 + i * 6, 4, '#e3e4d9', '#5e625945'),
        );
  } else {
    if (id !== 2) shelf(left + 11, top + 21, 42, 105, 5, 'books');
    art(left + 67, top + 32, 71, 53, id);
    if (id === 2) {
      art(left + 9, top + 28, 46, 69, 1);
      table(74, 160, 162);
      plant(135, 154, 38);
      pendant(157, 81, 13, 1);
      for (const x of [105, 177]) {
        oval(x, 156, 12, 2, '#faf2dc');
        rect(x + 10, 143, 4, 12, '#eee9d699');
      }
    } else {
      sofa(id === 3 ? 102 : 78, 151, 133);
      table(id === 3 ? 104 : 81, 190, 94, false);
      rect(112, 182, 21, 4, '#e1d3bc');
      rect(109, 185, 21, 3, '#71463d');
    }
    if (id % 2) pendant(116, 58, 16, 1);
    else {
      line([231, 109], [231, 191], 2, '#3b332c');
      oval(231, 191, 9, 1.7, '#211c1b');
      path(
        [
          [221, 102],
          [241, 102],
          [247, 123],
          [215, 123],
        ],
        gradient(216, 0, 31, 0, '#bea26b', '#fff4ca', '#cabe91'),
      );
      halo(231, 114, 52, 66, lamp, 0.53);
      halo(226, 136, 42, 72, '#ffbd67', 0.2);
    }
    plant(id === 3 ? 249 : 60, 211, 114);
    const drape = (x: number, b: number) => {
      for (let i = 0; i < b;) {
        const dx = 9 + r() * 11;
        rect(
          x + i,
          -2,
          dx + 1,
          222 + r() * 14,
          gradient(x + i, 0, dx, 0, '#423c33', '#8e8679', '#d6cdbc', '#746959'),
        );
        i += dx - 1;
      }
    };
    drape(-3, [21, 49, 29, 75][id]);
    drape([269, 213, 277, 239][id], 107);
  }
  // Preserve a little indirect sky colour through the unlit front opening.
  if (id === 0 || id === 1 || id === 3) {
    const bx = id === 3 ? 139 : 151;
    oval(bx, 183, 6, 4, '#c9b796');
    for (let i = -2; i <= 2; i++)
      line([bx, 182], [bx + i * 4, 170 + r() * 6], 1, '#465339');
  }
  rect(
    0,
    0,
    W,
    H,
    gradient(
      0,
      0,
      W,
      0,
      '#070809c1',
      '#0a080912',
      '#f6e7cf06',
      '#0d0f1217',
      '#0a0b0cbe',
    ),
  );
  rect(
    0,
    0,
    W,
    H,
    vertical(0, H, '#0a08088a', '#211b1300', '#01030502', '#03050772'),
  );
  if (id === 3 || id === 4 || id === 6)
    rect(0, 0, W, H, id === 4 ? '#0b1826b5' : '#07121b83');
}

export function makeRoomAtlas(): THREE.Texture {
  const canvas =
    typeof document === 'undefined' ? null : document.createElement?.('canvas');
  if (canvas) {
    canvas.width = 4 * W;
    canvas.height = 4 * H;
    const c = canvas.getContext?.('2d', { willReadFrequently: true });
    if (c && typeof c.roundRect === 'function') {
      for (let i = 0; i < 16; i++) {
        c.save();
        c.translate((i % 4) * W, (3 - Math.floor(i / 4)) * H);
        c.beginPath();
        c.rect(0, 0, W, H);
        c.clip();
        drawRoom(c, i);
        c.restore();
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.flipY = true;
      texture.name = 'West Coast rooms and retail';
      return texture;
    }
  }
  const texture = new THREE.DataTexture(
    new Uint8Array([65, 68, 70, 255]),
    1,
    1,
  );
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = true;
  texture.needsUpdate = true;
  return texture;
}
