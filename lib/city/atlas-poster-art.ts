/** Original screen-print illustrations for the Atlas house campaigns.
 * Draw in a 600 × 504 artboard, keeping the focus inside the lower 4/5
 * for both vertical lightboxes and cropped horizontal car cards. */
type C = CanvasRenderingContext2D;
type Palette = readonly [string, string, string, string, string];
export type Illustration = (ctx: C, palette: Palette) => void;
const cream = '#fff6db';
function path(c: C, d: string, color: string, stroke = 0) {
  const p = new Path2D(d);
  if (stroke) {
    c.strokeStyle = color;
    c.lineWidth = stroke;
    c.stroke(p);
  } else {
    c.fillStyle = color;
    c.fill(p);
  }
}
function circle(c: C, x: number, y: number, r: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}
function rng(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function spark(c: C, x: number, y: number, r: number, tint = cream) {
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  path(c, 'M0 -1L.18 -.18L.77 0L.18 .18L0 1L-.18 .18L-.77 0L-.18 -.18Z', tint);
  c.restore();
}
function flakes(c: C, count: number, seed = 94) {
  const random = rng(seed);
  for (let i = 0; i < count; i++) {
    const x = random() * 600,
      y = 24 + random() * 464;
    if (i % 11 === 1) spark(c, x, y, 5 + random() * 9);
    else circle(c, x, y, 1 + random() * 3, i % 2 ? '#fffef4ab' : '#ffffff62');
  }
}
function ranges(c: C, ink: string, snow: string) {
  path(
    c,
    'M-30 322L39 253 68 266 165 149 192 171 225 134 321 240 367 219 410 255 479 171 490 182 507 160 635 302V550H-30Z',
    ink,
  );
  path(
    c,
    'M72 262L165 149L192 171L225 134L318 237L253 194L263 214L224 170L192 234L189 195L156 220L161 181Z M415 248L479 171L490 182L507 160L604 266L517 197L521 215L496 195L474 224L479 194Z',
    snow,
  );
}
function skyline(c: C, base: number, ink: string, light: string) {
  const random = rng(112);
  for (let x = -8; x < 600;) {
    const w = 14 + Math.floor(random() * 26),
      y = base - 32 - Math.floor(random() * 104);
    c.fillStyle = ink;
    c.fillRect(x, y, w, base - y);
    c.fillRect(x + 4, y - 6, w * 0.5, 8);
    if (w > 33) c.fillRect(x + 8, y - 23, 2, 21);
    c.fillStyle = light;
    for (let j = y + 8; j < base - 4; j += 12)
      for (let i = x + 5; i < x + w - 3; i += 9)
        if (random() > 0.57) c.fillRect(i, j, 4, 5);
    x += w + 3;
  }
  c.fillStyle = ink;
  c.fillRect(-5, base - 10, 615, 560 - base);
  path(
    c,
    'M439 206H447L452 360H434Z M411 194H475L461 216H425Z M431 178H456L469 192H418Z M441 150H445V186H441Z',
    ink,
  );
  path(c, 'M412 197H474L468 204H418Z', light);
}
function wheels(c: C, y: number, ink: string, metal: string) {
  for (const x of [156, 458]) {
    circle(c, x, y, 49, '#0b0e1a');
    circle(c, x, y, 34, metal);
    circle(c, x, y, 31, ink);
    c.save();
    c.translate(x, y);
    for (let i = 0; i < 10; i++) {
      c.rotate(Math.PI / 5);
      path(c, 'M-3 0L2 0L9 31H4Z', metal);
    }
    circle(c, 0, 0, 8, metal);
    circle(c, 0, 0, 4, ink);
    c.restore();
  }
}
function coupe(c: C, electric: boolean, ink: string) {
  const paint = electric ? '#e8fffd' : '#ee3029',
    shade = electric ? '#86a1da' : '#9e1439';
  c.save();
  c.translate(0, -1);
  path(c, 'M33 418L574 392L614 471L0 478Z', ink);
  path(
    c,
    'M43 405L59 355L88 336L188 316Q245 257 312 258Q361 258 423 311L527 335L552 361L564 405L543 426H56Z',
    paint,
  );
  path(c, 'M51 385L214 379L433 337L365 396L549 383L557 420L49 427Z', shade);
  path(c, 'M205 317Q261 263 310 266Q356 269 403 312Z', ink);
  path(c, 'M243 298Q300 245 371 292L338 287L255 307Z', '#84bbe7');
  path(c, 'M312 266L327 317H315L305 266Z', paint);
  path(c, 'M57 357L112 341L214 330L396 327L330 337L152 350L82 366Z', cream);
  path(
    c,
    'M208 414L362 397L416 362L379 417Z M516 364L550 358L555 370L511 374Z',
    ink,
  );
  path(c, 'M460 329L524 338L547 359L486 348Z', cream);
  path(c, 'M53 370L96 358L88 371L48 384Z', electric ? '#ff394e' : '#ffcf6d');
  path(c, 'M351 343H376', ink, 4);
  if (!electric)
    path(c, 'M31 323L125 319L116 328L71 330L80 344H63L55 330H31Z', ink);
  wheels(c, 409, ink, electric ? '#9df5f2' : '#ffce92');
  c.restore();
}
export const roadster: Illustration = (c, [, , paper, accent, ink]) => {
  circle(c, 385, 212, 164, accent);
  for (let j = 0; j < 9; j++) {
    c.fillStyle = '#ff7548';
    c.fillRect(185, 165 + 17 * j, 380, j + 1);
  }
  skyline(c, 369, '#502445', '#ed7862');
  path(c, 'M-10 365L643 248V531H-10Z', ink);
  for (let i = 0; i < 8; i++)
    path(
      c,
      'M-30 ' + (342 + i * 32) + 'L650 ' + (245 + i * 31),
      i % 3 ? '#b62c43' : paper,
      i % 2 ? 3 : 7,
    );
  c.save();
  c.translate(-13, 75);
  c.scale(0.94, 0.94);
  c.rotate(-0.16);
  coupe(c, false, ink);
  c.restore();
};
export const tesla: Illustration = (c, [, , paper, accent, ink]) => {
  path(c, 'M0 372L385 42L317 175L532 38L362 241L426 222L238 450Z', accent);
  path(c, 'M0 392L324 117L219 269L369 192L197 465Z', paper);
  skyline(c, 404, ink, '#968fe8');
  for (let j = 0; j < 6; j++)
    path(
      c,
      'M-2 ' + (313 + j * 38) + 'L620 ' + (295 + j * 38),
      j % 2 ? '#7e67bb' : accent,
      j % 2 ? 2 : 4,
    );
  coupe(c, true, ink);
};
function water(c: C, y: number, ink: string, ripple: string) {
  c.fillStyle = ink;
  c.fillRect(-2, y, 612, 550 - y);
  const r = rng(29);
  c.fillStyle = ripple;
  for (let i = 0; i < 66; i++)
    c.fillRect(r() * 600, y + r() * (514 - y), 8 + r() * 89, 1 + r() * 4);
}
export const flight: Illustration = (c, [, , paper, accent, ink]) => {
  circle(c, 433, 169, 136, accent);
  ranges(c, '#44849a', paper);
  skyline(c, 391, '#145271', '#599ca2');
  water(c, 389, ink, '#44aabd');
  path(c, 'M-15 315L129 406L0 349Z M-5 284L149 411L0 317Z', '#8fd1cf');
  c.save();
  c.translate(-43, 86);
  c.rotate(-0.23);
  path(
    c,
    'M65 202L122 197L325 207L425 209Q513 203 521 235L516 253L389 276L306 268L102 228Z',
    paper,
  );
  path(c, 'M106 226L486 240L519 230L514 251L370 268L296 259Z', '#e24929');
  path(
    c,
    'M110 219L61 114L105 116L190 211Z M282 198L156 114L191 114L421 198Z',
    accent,
  );
  path(
    c,
    'M78 148H134L164 183H95Z M298 201L464 215L522 201L577 166L570 158Z',
    '#ed5625',
  );
  path(
    c,
    'M219 209L249 210V229H219Z M259 210H289V230H259Z M300 210H328V230H300Z M341 208H366V232H341Z M375 208L419 210L450 233H375Z',
    ink,
  );
  path(c, 'M138 184H456L447 204H144Z M97 205L30 219H176L201 211Z', paper);
  path(
    c,
    'M172 192H448M521 243L540 241M337 265L289 320M335 265L408 320M456 260L408 320M306 239L228 189',
    ink,
    6,
  );
  path(c, 'M211 318H486L513 309Q506 337 462 340H247Z', paper);
  path(c, 'M217 331L479 332L483 341L240 346Z M533 167L537 305', ink, 6);
  circle(c, 533, 241, 10, accent);
  c.restore();
};
export const gallery: Illustration = (c, [, , paper, accent, ink]) => {
  circle(c, 385, 180, 129, '#d2eee2');
  flakes(c, 83);
  skyline(c, 415, '#115069', '#a0dcca');
  c.fillStyle = '#c4754b';
  c.fillRect(0, 309, 602, 162);
  path(c, 'M-4 314L111 238L232 314Z M332 314L465 238L612 314Z', '#f89a55');
  path(c, 'M-4 314L111 238L232 314M332 314L465 238L612 314', paper, 11);
  c.fillStyle = ink;
  c.fillRect(0, 340, 602, 115);
  for (let x = 9; x < 600; x += 42) {
    c.fillStyle = '#ffbf6f';
    c.fillRect(x, 316, 14, 140);
    c.fillStyle = '#ffedb4';
    c.fillRect(x, 316, 5, 140);
    c.fillRect(x - 5, 322, 24, 7);
  }
  path(c, 'M-10 454Q392 427 615 459V530H-10Z', paper);
  for (let i = 0; i <= 9; i++) {
    const r = 38 + i * 14,
      y = 46 + i * 38;
    path(
      c,
      `M300 ${y - 4}L${298 - r} ${y + 78}Q300 ${y + 96} ${302 + r} ${y + 78}Z`,
      i % 2 ? ink : '#084445',
    );
    for (let j = -i - 2; j <= i + 2; j++) {
      const u = j / (i + 2),
        x = 300 + u * r * 0.87,
        py = y + 72 - 15 * u * u;
      circle(c, x, py, 6, j % 4 === 0 ? '#ff672b' : accent);
      if (j % 3 === 0) circle(c, x - 6, py - 15, 5, '#eb3a39');
      if ((j + i) % 5 === 0) spark(c, x, py, 13);
    }
  }
  spark(c, 300, 54, 46, accent);
  spark(c, 300, 54, 25, paper);
  for (let i = 0; i < 7; i++) {
    const x = 134 + i * 48,
      y = 425 + (i % 3) * 9;
    c.fillStyle = i % 2 ? '#df3541' : '#ab283e';
    c.fillRect(x, y, 43, 40);
    c.fillStyle = accent;
    c.fillRect(x + 17, y, 7, 40);
    c.fillRect(x - 3, y, 49, 6);
  }
  flakes(c, 65, 378);
};
export const santa: Illustration = (c, [, , paper, accent, ink]) => {
  circle(c, 356, 212, 177, accent);
  circle(c, 356, 212, 167, paper);
  skyline(c, 469, ink, '#df5545');
  for (let x = -45; x < 690; x += 145) {
    c.fillStyle = ink;
    c.fillRect(x, 398, 145, 140);
    path(c, `M${x} 399l72 -63 73 63Z`, ink);
    path(c, `M${x} 399l72 -63 73 63`, paper, 10);
    for (let i = 0; i < 3; i++) {
      c.fillStyle = accent;
      c.fillRect(x + 22 + i * 39, 416, 22, 26);
      c.fillStyle = ink;
      c.fillRect(x + 32 + i * 39, 415, 2, 30);
    }
  }
  c.save();
  c.translate(-21, 142);
  c.rotate(-0.29);
  path(c, 'M73 186Q221 210 370 177T531 178', ink, 4);
  for (let i = 0; i < 3; i++) {
    c.save();
    c.translate(265 + i * 107, 158 - i * 4);
    c.scale(0.93, 0.93);
    path(
      c,
      'M-48 -8L-25 2Q-2 -5 19 -1L34 -28L45 -36L65 -26L47 -17L38 13L63 27L78 21L68 34L32 24L13 15L-12 19L-43 37L-60 27L-47 28L-29 10Z',
      ink,
    );
    path(
      c,
      'M42 -27L22 -52L23 -68M28 -45L9 -46L2 -60M41 -33L40 -52L51 -65M41 -51L34 -64',
      ink,
      5,
    );
    circle(c, 63, -26, 5, '#eb3c2e');
    c.restore();
  }
  path(
    c,
    'M27 161H119L131 183L173 174L187 151Q213 139 212 162L185 218H77Z',
    ink,
  );
  path(c, 'M40 236H189Q224 236 225 213M80 233V214M163 233V214', ink, 7);
  circle(c, 78, 145, 34, '#e34834');
  path(c, 'M96 168L110 128Q134 111 149 139L154 162L176 170H106Z', '#c52339');
  circle(c, 134, 113, 22, ink);
  circle(c, 142, 123, 14, paper);
  path(c, 'M101 99L119 71L152 99Z', '#bf2431');
  circle(c, 117, 71, 7, paper);
  c.restore();
  flakes(c, 106, 16);
};
export const rocket: Illustration = (c, [, , paper, accent, ink]) => {
  flakes(c, 111);
  circle(c, 125, 212, 78, '#4c9ce4');
  circle(c, 103, 190, 70, '#9bdbfa');
  path(c, 'M-55 276L295 108L223 151L-17 268Z', paper);
  c.save();
  c.translate(354, 236);
  c.rotate(0.44);
  path(c, 'M-57 58L-174 474H193L54 58Z', '#db4534');
  path(c, 'M-44 54L-81 463H80L41 53Z', accent);
  path(c, 'M-25 75L0 365L25 75Z', paper);
  for (const x of [-54, 54]) {
    path(c, `M${x - 13} 75V-13l13 -27 13 27V75Z`, '#b2cae6');
    c.fillStyle = ink;
    c.fillRect(x - 14, 59, 28, 22);
  }
  path(c, 'M-36 60V-72Q-32 -139 0 -175Q30 -137 36 -72V60Z', paper);
  path(c, 'M0 -175Q30 -137 36 -72V60H12V-52Z', '#98b4d4');
  path(c, 'M-36 -58H36V-41H-36Z M-36 12H36L43 64H-43Z', ink);
  circle(c, 0, -94, 19, ink);
  circle(c, 0, -94, 12, '#79c9df');
  c.restore();
  const r = rng(73);
  for (let i = 0; i < 22; i++)
    circle(
      c,
      r() * 620,
      506 - r() * 52,
      27 + r() * 60,
      i % 3 ? '#ffe4b4' : accent,
    );
  for (let i = 0; i < 19; i++)
    circle(c, r() * 650, 543 - r() * 56, 24 + r() * 44, ink);
};
export const harbour: Illustration = (c, [, , , accent, ink]) => {
  const paper = cream;
  circle(c, 395, 188, 135, accent);
  ranges(c, '#cd6557', '#ffdec1');
  skyline(c, 366, ink, '#598295');
  circle(c, 413, 325, 81, '#78b7bb');
  for (let y = 258; y < 392; y += 23) {
    const half = Math.sqrt(81 * 81 - (y - 325) ** 2);
    path(c, `M${413 - half} ${y}H${413 + half}`, paper, 3);
    for (let j = -2; j < 3; j++)
      if (Math.abs(j * 30) < half - 12)
        path(c, `M${413 + j * 30 - 15} ${y}l15 -23 15 23`, paper, 2);
  }
  water(c, 355, '#006d84', '#75c3bd');
  path(c, 'M51 460L193 407L536 416L258 483Z', paper);
  path(c, 'M114 405L511 380Q491 421 429 438L201 443Z', ink);
  path(
    c,
    'M130 399L248 370L286 307H394L440 377L514 378L491 403L160 417Z',
    paper,
  );
  path(c, 'M274 368L299 320H385L419 366Z M253 317H413V306H253Z', ink);
  path(c, 'M357 305V270M335 303V317L340 369', paper, 7);
  path(c, 'M125 405L506 386L493 396L141 417Z', '#e84e3d');
  for (let x = 251; x < 420; x += 30) circle(c, x, 382, 6, ink);
};
export const rail: Illustration = (c, [, , paper, accent, ink]) => {
  circle(c, 368, 187, 141, accent);
  ranges(c, '#22748a', paper);
  skyline(c, 430, ink, '#3f8793');
  path(c, 'M-40 375L635 428V489L-20 389Z', '#6295a2');
  path(c, 'M-50 374L633 412L635 428L-30 386Z', paper);
  path(c, 'M92 382L311 393L302 176L82 285L-8 334V377Z', '#b9d2d2');
  path(c, 'M0 342L307 213V318L0 364Z M0 371L312 336V350L0 379Z', ink);
  for (let i = 0; i < 7; i++) {
    const x = 297 * 0.74 ** i;
    path(c, `M${x} ${336 - x * 0.45}V381`, i % 2 ? ink : paper, i % 2 ? 3 : 7);
  }
  path(
    c,
    'M291 178Q310 139 411 143Q503 146 514 180L531 340L494 406L304 393L276 368Z',
    paper,
  );
  path(c, 'M305 180Q410 157 495 186L508 290Q413 309 290 286Z', ink);
  path(
    c,
    'M323 193L380 182L311 268Z M405 183L453 184L365 284L323 284Z',
    '#366272',
  );
  path(c, 'M279 310Q403 326 529 307L529 367L499 400H304L277 368Z', '#0064a8');
  path(c, 'M280 337Q409 351 529 336', accent, 12);
  circle(c, 312, 341, 14, paper);
  circle(c, 496, 341, 14, paper);
  path(c, 'M316 407L496 413L479 429L323 425Z', ink);
};
