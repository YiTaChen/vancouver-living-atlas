import type { Burst } from '../../lib/city/city-events-state';
export const labels: Record<Burst, [string, string]> = {
  peony: ['牡丹', '#ff8989'],
  willow: ['垂柳', '#ffd079'],
  ring: ['光環', '#73e8ed'],
  palm: ['棕櫚', '#87e3ba'],
  heart: ['愛心', '#fa86af'],
  diadem: ['雙層花冠', '#c7adff'],
  chrysanthemum: ['菊花', '#83c4ff'],
  brocade: ['金錦冠', '#fdd27e'],
  strobe: ['閃星', '#d2eafa'],
  horsetail: ['馬尾', '#fc9f69'],
  crossette: ['十字分裂', '#bda3fa'],
  fan: ['扇形', '#ff8c8c'],
  comet: ['彗星', '#88caff'],
  mine: ['地湧花束', '#f5d896'],
};
export const paths = {
  play: 'M7 4L20 12L7 20Z',
  pause: 'M6 4H10V20H6ZM14 4H18V20H14Z',
  loop: 'M3 10V9Q3 5 7 5H20L17 2M20 5L17 8M21 14V15Q21 19 17 19H4L7 22M4 19L7 16',
  restart: 'M3 5V10H8M3 10A9 9 0 1 1 4 17',
  fullscreen: 'M3 9V3H9M15 3H21V9M3 15V21H9M15 21H21V15',
  normal: 'M3 9H9V3M15 3V9H21M3 15H9V21M15 21V15H21',
  shuffle:
    'M3 18H6C10 18 14 6 18 6H21L18 3M21 6L18 9M3 6H6Q8 6 10 9M14 15Q16 18 18 18H21L18 15M21 18L18 21',
  save: 'M12 3V15M7 10L12 15L17 10 M4 15V20H20V15',
  restore: 'M12 16V3L7 8M12 3L17 8M4 15V20H20V15',
};
export function icon(id: keyof typeof paths, size = 18) {
  return (
    '<svg aria-hidden="true" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="' +
    (id === 'play' || id === 'pause' ? 'currentColor' : 'none') +
    '" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    paths[id] +
    '"/></svg>'
  );
}
export function illustration(kind: Burst, logo = false) {
  let paths = '';
  const ink = logo ? '#f6d9a1' : labels[kind][1];
  const circle = (x: number, y: number, r = 1, a = 1, c = ink) =>
    (paths +=
      '<circle cx="' +
      x +
      '" cy="' +
      y +
      '" r="' +
      r +
      '" opacity="' +
      a +
      '" fill="' +
      c +
      '"/>');
  const stroke = (s: string, width = 1.5, a = 1, c = ink) =>
    (paths +=
      '<path d="' +
      s +
      '" stroke="' +
      c +
      '" opacity="' +
      a +
      '" stroke-width="' +
      width +
      '" stroke-linecap="round" fill="none"/>');
  const spoke = (i: number, n: number, r: number, t = 0) => [
    Math.cos((2 * Math.PI * i) / n + t) * r,
    Math.sin((2 * Math.PI * i) / n + t) * r,
  ];
  if (kind === 'heart') {
    for (let i = 0; i < 30; i++) {
      const t = (2 * Math.PI * i) / 30;
      circle(
        16 * Math.sin(t) ** 3,
        -13 * Math.cos(t) +
          5 * Math.cos(2 * t) +
          2 * Math.cos(3 * t) +
          Math.cos(4 * t) -
          2,
        1.4,
      );
    }
  } else if (
    kind === 'peony' ||
    kind === 'ring' ||
    kind === 'diadem' ||
    kind === 'brocade' ||
    kind === 'chrysanthemum'
  ) {
    for (let i = 0; i < 24; i++) {
      const [x, y] = spoke(i, 24, kind === 'ring' ? 16 : i % 2 ? 18 : 14);
      if (kind !== 'ring') {
        if (kind === 'brocade')
          stroke(
            'M' +
              x * 0.18 +
              ' ' +
              y * 0.17 +
              ' Q' +
              x * 0.69 +
              ' ' +
              (y * 0.42 - 6) +
              ' ' +
              x +
              ' ' +
              (y * 0.81 + 3),
            1.25,
            0.95,
          );
        else
          stroke(
            'M' + x * 0.24 + ' ' + y * 0.24 + ' L' + x * 0.79 + ' ' + y * 0.79,
            kind === 'peony' ? 0.9 : 1.44,
            i % 2 ? 0.95 : 0.58,
          );
        if (kind === 'diadem' || kind === 'peony')
          circle(
            x * 0.54,
            y * 0.54,
            1,
            i % 2 ? 1 : 0.64,
            kind === 'diadem' ? '#ffe797' : ink,
          );
      }
      if (kind !== 'brocade' && (!logo || i % 3 === 0))
        circle(x, y, kind === 'ring' || kind === 'peony' ? 1.4 : 1.05);
    }
    if (kind !== 'ring') circle(0, 0, 1.75, 1, '#fff4db');
  } else if (kind === 'palm' || kind === 'willow' || kind === 'horsetail') {
    const count = kind === 'willow' ? 17 : 9;
    for (let i = 0; i < count; i++) {
      const a = (i / (count - 1)) * 2 - 1;
      const x = 16 * a,
        r = kind === 'horsetail' ? 9 : 14;
      const y = (i % 3) * -3 + 17 - Math.abs(a) * (kind === 'palm' ? 13 : 7);
      const base = kind === 'horsetail' ? -16 : -5;
      stroke(
        'M0 ' +
          base +
          ' Q' +
          x * 0.69 +
          ' ' +
          (base - r + Math.abs(a) * 4) +
          ' ' +
          x +
          ' ' +
          y,
        kind === 'willow' ? 1.1 : 1.65,
        0.7 + (i % 3) * 0.15,
      );
      circle(x, y, 1.24);
    }
    if (kind === 'palm') stroke('M0 -4 Q-3 0 1 19', 1.6, 1, '#fff2b8');
  } else if (kind === 'strobe' || kind === 'crossette') {
    for (let i = 0; i < 12; i++) {
      const [x, y] = spoke(i, 12, i % 2 ? 15 : 8, 0.26);
      const r = kind === 'strobe' ? (i % 4) + 1.1 : 3;
      stroke(
        'M' +
          (x - r) +
          ' ' +
          y +
          'h' +
          r * 2 +
          ' M' +
          x +
          ' ' +
          (y - r) +
          'v' +
          r * 2,
        1.6,
        i % 3 ? 0.95 : 0.72,
      );
      if (kind === 'crossette') stroke('M0 0 L' + x + ' ' + y, 0.84, 0.6);
    }
    circle(0, 0, 2, 1, 'white');
  } else if (kind === 'comet') {
    for (let i = 0; i < 3; i++) {
      const x = i * 8 - 10,
        y = i === 1 ? 17 : 12;
      stroke(
        'M' +
          x +
          ' ' +
          y +
          ' Q' +
          (x - 1) +
          ' ' +
          (y - 8) +
          ' ' +
          (x + 7) +
          ' ' +
          (-y + 1),
        1.45,
      );
      circle(x + 7, -y, 2.1);
    }
  } else {
    const count = kind === 'fan' ? 11 : 19;
    for (let i = 0; i < count; i++) {
      const a = (i / (count - 1)) * 2 - 1,
        y = -16 + (kind === 'fan' ? 15 * Math.abs(a) ** 2 : (i % 4) * 3.9);
      stroke(
        'M' + a * 3 + ' 17 L' + a * 17 + ' ' + y,
        1.25,
        i % 2 ? 0.68 : 0.91,
      );
      circle(a * 17, y, 1.3);
    }
  }
  return '<svg aria-hidden="true" viewBox="-21 -21 42 42">' + paths + '</svg>';
}
