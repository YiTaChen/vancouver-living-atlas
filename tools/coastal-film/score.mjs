// "First Crossing" • original cue for Vancouver Living Atlas.
// Run node score.mjs [optional-output.wav]. No samples or dependencies.
// Two bars of 6/8 per shot, 375 ms per eighth note. All times below are
// score time. The city clock can move independently.
import { writeFileSync } from 'node:fs';

const rate = 48000;
const beat = 0.375;
const length = rate * 36;
const left = new Float32Array(length);
const right = new Float32Array(length);
const sendL = new Float32Array(length);
const sendR = new Float32Array(length);
const tau = 2 * Math.PI;
const sample = (s) => Math.round(s * rate);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const hz = (key) => {
  const [letter, accidental, octave] = key.match(/[A-G]|#|[0-9]/g);
  const sharp = accidental === '#';
  const n =
    { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[letter] +
    (sharp ? 1 : 0) +
    12 * (1 + Number(sharp ? octave : accidental));
  return 440 * 2 ** ((n - 69) / 12);
};
let seed = 0x76ac252c;
function rand() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const noise = () => rand() * 2 - 1;
const coeff = (f) => 1 - Math.exp((-tau * f) / rate);
const lpan = (p) => Math.sqrt((1 - p) * 0.5);
const rpan = (p) => Math.sqrt((1 + p) * 0.5);
function add(i, l, r, send) {
  left[i] += l;
  right[i] += r;
  sendL[i] += l * send;
  sendR[i] += r * send;
}

// A soft hammer excites two or three slightly different piano strings.
// Higher bending modes lead the fundamental in pitch and decay more quickly.
// The modes are damped individually, then leave a thinner soundboard tail.
const partials = [
  0, 1, 0.61, 0.38, 0.21, 0.116, 0.081, 0.05, 0.029, 0.022, 0.018, 0.015, 0.013,
  0.01, 0.008, 0.005,
];
function felt(start, key, duration, velocity) {
  const f = hz(key);
  const pitch = Math.log2(f / 261.626);
  const brightness = clamp(0.35 + velocity * 0.78, 0.4, 1);
  const startSample = sample(start);
  const end = Math.min(length - startSample, sample(duration + 1.75));
  const l = new Float32Array(end),
    r = new Float32Array(end);
  const stiffness = 0.000105 * 2 ** (0.82 * pitch) + 0.000038;
  const strings = f < 170 ? 2 : 3;
  const detune = 1.46 + rand() * 0.9;
  const tone = velocity ** 1.34 * (0.62 - 0.08 * pitch);
  const pan = clamp(-0.07 + 0.18 * pitch + noise() * 0.036, -0.46, 0.34);
  const strike = 0.113 + noise() * 0.008;
  for (let h = 1; h < partials.length && h * f < 10200; h++) {
    const mode = f * h * Math.sqrt((1 + stiffness * h * h) / (1 + stiffness));
    const hammer = Math.abs(Math.sin(h * strike * Math.PI));
    const harmonic =
      partials[h] *
      (0.46 + hammer) *
      (h === 1 ? 1.24 : 1) *
      brightness ** ((h - 1) * 0.54);
    const decay =
      (0.99 + 0.021 * h * h + 0.21 * h ** 0.66) * 2 ** (0.45 * pitch);
    const natural = Math.exp(-decay / rate);
    const damp = Math.exp(-(7.9 + 0.45 * h) / rate);
    const limit = Math.min(end, Math.round((7.5 * rate) / decay));
    const phase = noise() * 0.32 + h * 0.15;
    for (let n = 0; n < strings; n++) {
      const offset = (n - (strings - 1) / 2) * detune + noise() * 0.22;
      const step = (tau * mode * 2 ** (offset / 1200)) / rate;
      const twoCos = 2 * Math.cos(step);
      const initial = phase + noise() * 0.12;
      let y0 = Math.sin(initial - step),
        y1 = Math.sin(initial);
      let amp = (harmonic * tone * (0.94 + rand() * 0.12)) / strings;
      const p = pan + (n - 1) * 0.145;
      const aL = lpan(p),
        aR = rpan(p);
      const hold = sample(duration + 0.025 * noise());
      // A second-order sine resonator avoids trig calls for every sample.
      for (let j = 0; j < limit; j++) {
        const val = y1 * amp;
        const y2 = twoCos * y1 - y0;
        y0 = y1;
        y1 = y2;
        amp *= j < hold ? natural : damp;
        l[j] += val * aL;
        r[j] += val * aR;
      }
    }
  }
  let silk = 0,
    wood = 0,
    body = 0;
  const air = coeff(3200),
    board = coeff(685),
    bodyCut = coeff(130);
  const attack = sample(0.012 - 0.002 * pitch);
  const touch = sample(0.15);
  const thrum = sample(0.078);
  for (let j = 0; j < end; j++) {
    const a = clamp(j / attack);
    const env = a * a * (3 - 2 * a);
    let sound = 0;
    if (j < touch) {
      silk += air * (noise() - silk);
      wood += board * (silk - wood);
      body += bodyCut * (wood - body);
      const t = j / rate;
      const tick = Math.exp(-t * 76) * (1 - Math.exp(-t * 1200));
      const knock = Math.exp(-t * 38) * (1 - Math.exp(-t * 370));
      sound =
        tone *
        (0.18 * tick * (silk - wood) +
          0.55 * knock * (wood - body) +
          0.054 *
            Math.sin(tau * (111 + f * 0.045) * t) *
            knock *
            clamp(1 - j / thrum));
    }
    add(
      j + startSample,
      l[j] * env + sound * lpan(pan),
      r[j] * env + sound * rpan(pan),
      0.59,
    );
  }
}

// A broken fifth and a suspended second answer the rising E–F# figure.
// The third phrase leans early, its reprise is late and reaches the octave.
const piano = [
  [
    [0.13, 'D3', 7, 0.37],
    [0.5, 'A3', 6, 0.31],
    [0.82, 'A4', 5, 0.69],
    [2.85, 'E5', 4, 0.55],
    [4.04, 'F#5', 5, 0.77],
    [7.78, 'E5', 3, 0.5],
    [9.01, 'C#5', 4, 0.44],
  ],
  [
    [0.04, 'C#3', 6, 0.38],
    [0.2, 'B4', 6, 0.61],
    [1.81, 'A3', 5, 0.3],
    [3.25, 'C#5', 4, 0.5],
    [4.78, 'A4', 5, 0.6],
    [8.19, 'E4', 4, 0.39],
    [10.04, 'F#4', 4, 0.46],
  ],
  [
    [0.09, 'B2', 7, 0.43],
    [0.42, 'D5', 6, 0.67],
    [1.8, 'F#3', 6, 0.3],
    [2.83, 'E5', 4, 0.51],
    [4.04, 'F#5', 5, 0.72],
    [6.23, 'A3', 5, 0.36],
    [8.27, 'C#5', 3, 0.47],
    [9.69, 'D5', 6, 0.66],
  ],
  [
    [0.04, 'G2', 8, 0.42],
    [0.27, 'B4', 7, 0.63],
    [2.97, 'D3', 5, 0.31],
    [4.21, 'D5', 4, 0.53],
    [6.01, 'F#4', 5, 0.4],
    [7.18, 'A4', 5, 0.57],
    [10.35, 'G4', 3, 0.4],
  ],
  [
    [0.12, 'A2', 6, 0.45],
    [0.34, 'D3', 7, 0.39],
    [0.71, 'A4', 4, 0.7],
    [2.13, 'E5', 4, 0.49],
    [3.42, 'F#5', 5, 0.71],
    [5.91, 'A5', 4, 0.69],
    [6.3, 'E4', 3, 0.32],
    [8.05, 'F#5', 4, 0.57],
    [9.47, 'E5', 5, 0.61],
  ],
  [
    [0.06, 'E3', 8, 0.41],
    [0.28, 'B4', 5, 0.59],
    [2.18, 'D5', 5, 0.61],
    [3.1, 'G3', 5, 0.31],
    [5.17, 'F#5', 5, 0.58],
    [7.84, 'E5', 4, 0.57],
    [9.12, 'B4', 5, 0.45],
  ],
  [
    [0.03, 'G2', 5, 0.38],
    [0.48, 'A4', 4, 0.51],
    [2.95, 'D5', 4, 0.47],
    [4.1, 'E5', 5, 0.56],
    [6.01, 'A2', 5, 0.36],
    [7.37, 'E3', 4, 0.3],
    [9.05, 'C#5', 6, 0.45],
  ],
  [
    [0.08, 'D3', 7, 0.4],
    [0.38, 'A3', 6, 0.28],
    [0.67, 'F#4', 6, 0.49],
    [1.2, 'D5', 6, 0.58],
    [3.02, 'E4', 4, 0.31],
    [4.46, 'A4', 4, 0.28],
  ],
];
piano.forEach((bar, shot) => {
  for (const [at, key, dur, vel] of bar)
    felt((shot * 12 + at) * beat + 0.012 * noise(), key, dur * beat, vel);
});

// Three gentle, independently played bow colours. Wavetables carry relatively
// few upper partials so the piano and the open air above the skyline stay clear.
const waveSize = 4096;
function bowTable(harmonics) {
  const table = new Float32Array(waveSize + 1);
  for (const [h, a] of harmonics.entries()) {
    const phase = noise() * Math.PI;
    for (let i = 0; i < waveSize; i++)
      table[i] += a * Math.sin(phase + ((h + 1) * tau * i) / waveSize);
  }
  table[waveSize] = table[0];
  return table;
}
const strings = [
  bowTable([
    1, 0.35, 0.25, 0.23, 0.19, 0.11, 0.04, 0.075, 0.052, 0.03, 0.027, 0.018,
  ]),
  bowTable([0.98, 0.48, 0.19, 0.14, 0.092, 0.06, 0.063, 0.042, 0.03, 0.02]),
  bowTable([1, 0.24, 0.18, 0.1, 0.079, 0.032, 0.015, 0.011]),
];
function arco(start, duration, key, level, part, attack, release) {
  const table = strings[part],
    f = hz(key);
  const players = part === 0 ? 3 : 5;
  const spread = part === 0 ? 0.18 : 0.68;
  for (let voice = 0; voice < players; voice++) {
    const first = sample(start + rand() * 0.17);
    const n = Math.min(length - first, sample(duration + release));
    const pos = (voice / (players - 1) - 0.5) * 2;
    const tuning = pos * (part ? 5.7 : 3.1) + noise() * 1.3;
    const pan = clamp(pos * spread + noise() * 0.115, -0.95, 0.95);
    const g = (level * (1 + noise() * 0.11)) / Math.sqrt(players);
    const gl = lpan(pan) * g,
      gr = rpan(pan) * g;
    const step = (f * 2 ** (tuning / 1200) * waveSize) / rate;
    let phase = rand() * waveSize;
    const vibRate = tau * (4.5 + 0.88 * rand());
    const vib0 = rand() * tau;
    const bowRate = tau * (0.14 + 0.12 * rand());
    let bow = 0,
      res = 0,
      lp = 0,
      ulp = 0;
    const tone = coeff(Math.min(3900, 545 + 3 * f));
    const coarse = coeff(1800),
      fine = coeff(6200);
    const vibrato = part === 0 ? 0.0014 : 0.0035;
    for (let j = 0; j < n; j++) {
      const t = j / rate;
      const weight = clamp(t / attack) * clamp(1 - (t - duration) / release);
      const envelope = weight * weight * (3 - 2 * weight);
      const sway = Math.sin(t * bowRate + vib0);
      const bend =
        vibrato *
        (0.69 + 0.27 * sway) *
        Math.sin(vib0 + t * vibRate + 0.53 * sway);
      phase += step * (1 + bend + 0.0011 * sway);
      if (phase >= waveSize) phase -= waveSize;
      const i = phase | 0;
      const source = table[i] + (phase - i) * (table[i + 1] - table[i]);
      bow += fine * (noise() - bow);
      res += coarse * (bow - res);
      lp += tone * (source - lp);
      ulp += tone * (lp - ulp);
      const signal =
        (ulp + 0.028 * (bow - res)) * envelope * (0.88 + 0.12 * sway);
      add(first + j, signal * gl, signal * gr, 0.74);
    }
  }
}

// Long common tones straddle cuts. The low voices settle slightly ahead of the
// upper octave. The last three seconds are given to the room.
const bass = ['D2', 'C#2', 'B1', 'G2', 'F#2', 'E2', 'G2', 'D2'];
const voicings = [
  ['A2', 'F#3', 'A3', 'E4'],
  ['A2', 'E3', 'B3', 'C#4'],
  ['F#2', 'D3', 'A3', 'E4'],
  ['D3', 'B3', 'D4', 'F#4'],
  ['A2', 'E3', 'A3', 'D4'],
  ['B2', 'G3', 'D4', 'F#4'],
  ['D3', 'A3', 'B3', 'F#4'],
  ['A2', 'F#3', 'A3', 'E4'],
];
const intensity = [0.54, 0.69, 0.88, 0.83, 1, 0.9, 0.81, 0.54];
for (let i = 0; i < 8; i++) {
  const start = i * 4.5,
    k = intensity[i];
  const end = i === 6 ? 2.25 : i === 7 ? 2.17 : 4.5;
  const lead = i === 0 ? 0 : 0.47;
  arco(start - lead, end + lead - 0.53, bass[i], 0.126 * k, 0, 0.9, 1.36);
  voicings[i].forEach((key, v) => {
    const early = i === 0 ? 0 : 0.43 - 0.07 * v;
    const duration = i === 6 && v < 3 ? 2.25 : i === 7 ? 2.42 : 4.5;
    arco(
      start - early,
      duration + early - 0.64,
      key,
      [0.076, 0.071, 0.062, 0.046][v] * k,
      v < 2 ? 1 : 2,
      1.05 + 0.14 * v,
      1.63,
    );
  });
}
arco(28.88, 1.96, 'A2', 0.093, 0, 0.91, 1.1);
arco(28.91, 1.91, 'E3', 0.066, 1, 0.86, 1.08);
arco(29.1, 1.76, 'C#4', 0.052, 2, 0.95, 1.0);
for (const [time, n, key, level] of [
  [5.0, 4.0, 'E5', 0.015],
  [8.4, 3.2, 'F#5', 0.022],
  [11.1, 3.7, 'D5', 0.032],
  [14.2, 3.5, 'B4', 0.035],
  [16.8, 3.0, 'C#5', 0.033],
  [19.4, 2.9, 'D5', 0.037],
  [21.6, 3.2, 'B4', 0.035],
  [24.2, 4.4, 'A4', 0.031],
  [28.4, 3.1, 'E5', 0.022],
  [30.4, 2.3, 'D5', 0.018],
])
  arco(time, n, key, level, 2, 1.74, 1.41);

// A muted low pulse and a soft wood body, with no hard kick transient.
function pulse(start, key, level) {
  const first = sample(start);
  const f = hz(key);
  for (let i = 0; i < Math.min(length - first, rate * 1.44); i++) {
    const t = i / rate;
    const phase = tau * (f * t + 0.31 * (1 - Math.exp(-t * 19)));
    const env = (1 - Math.exp(-t * 34)) * Math.exp(-t * 5.0);
    const v =
      (Math.sin(phase) +
        0.3 * Math.sin(2 * phase + 0.14) +
        0.13 * Math.sin(3 * phase + 0.4) * Math.exp(-t * 12)) *
      env *
      level;
    add(i + first, v, v, 0.22);
  }
}
for (let i = 1; i < 7; i++) {
  const pattern =
    i === 1
      ? [
          [0, 0.69],
          [6, 0.39],
        ]
      : i === 6
        ? [
            [0, 0.69],
            [6, 0.57],
          ]
        : [
            [0, 1],
            [3, 0.44],
            [6, 0.75],
            [8.95, 0.32],
            [10.45, 0.19],
          ];
  for (const [pos, amp] of pattern)
    pulse(
      i * 4.5 + pos * beat + 0.019 + noise() * 0.008,
      i === 6 && pos >= 6 ? 'A2' : bass[i],
      amp * 0.151 * intensity[i],
    );
}

// Distant harbour wind. Two independent filtered air streams with a slow
// crosswind and a small swell approaching each transition.
function breeze() {
  const c1 = coeff(148),
    c2 = coeff(615),
    c3 = coeff(2800),
    c4 = coeff(5400);
  for (let channel = 0; channel < 2; channel++) {
    let a = 0,
      b = 0,
      c = 0,
      d = 0;
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const swell = Math.sin((t * tau) / 4.5 + 1.72);
      const drift =
        Math.sin(t * 0.79 + channel * 1.83) + 0.6 * Math.sin(t * 0.309 + 2.15);
      d += c4 * (noise() - d);
      c += c3 * (d - c);
      b += c2 * (c - b);
      a += c1 * (b - a);
      const wash =
        ((b - a) * 0.061 + (c - b) * 0.016 + (d - c) * 0.0038) *
        (0.68 + drift * 0.16 + swell * 0.13);
      add(i, channel ? wash * 0.16 : wash, channel ? wash : wash * 0.16, 0.24);
    }
  }
}
breeze();

// A stereo early-reflection field opens into eight mutually coupled delay
// lines. The orthogonal feedback mix conserves energy before length-dependent
// decay and absorption of upper partials. Only the send enters the network.
function room() {
  const taps = [1553, 2029, 2467, 2819, 3037, 3559, 3823, 4231];
  const lines = taps.map((n) => new Float32Array(n));
  const g = taps.map((n) => 10 ** ((-3 * n) / (rate * 3.35)));
  const cursor = new Int32Array(8);
  const fb = new Float64Array(8);
  let lowL = 0,
    lowR = 0,
    earlyL = 0,
    earlyR = 0,
    echoL = 0,
    echoR = 0;
  const high = coeff(5250),
    low = coeff(115),
    damp = coeff(4150),
    delay = coeff(1200);
  const echoOne = sample(beat * 1.51),
    echoTwo = sample(beat * 2.98);
  for (let i = 0; i < length; i++) {
    const l = sendL[i],
      r = sendR[i];
    earlyL +=
      high *
      ((sendL[i - 715] || 0) * 0.31 +
        (sendR[i - 1319] || 0) * 0.21 -
        (sendL[i - 2217] || 0) * 0.14 +
        (sendR[i - 3389] || 0) * 0.095 -
        earlyL);
    earlyR +=
      high *
      ((sendR[i - 857] || 0) * 0.3 +
        (sendL[i - 1643] || 0) * 0.2 -
        (sendR[i - 2093] || 0) * 0.13 +
        (sendL[i - 3543] || 0) * 0.105 -
        earlyR);
    echoL +=
      delay *
      ((sendR[i - echoOne] || 0) * 0.112 +
        (sendL[i - echoTwo] || 0) * 0.057 -
        echoL);
    echoR +=
      delay *
      ((sendL[i - echoOne - 345] || 0) * 0.105 +
        (sendR[i - echoTwo - 389] || 0) * 0.063 -
        echoR);
    const x = l + earlyL + echoL,
      y = r + earlyR + echoR;
    lowL += low * (x - lowL);
    lowR += low * (y - lowR);
    let sum = 0;
    for (let k = 0; k < 8; k++) {
      const v = lines[k][cursor[k]];
      fb[k] += damp * (v - fb[k]);
      sum += fb[k];
    }
    const a = (x - 0.8 * lowL) * 0.25,
      b = (y - 0.8 * lowR) * 0.25;
    for (let k = 0; k < 8; k++) {
      lines[k][cursor[k]] =
        g[k] * (0.25 * sum - fb[k]) + (k & 1 ? a : b) * (k & 2 ? -1 : 1);
      if (++cursor[k] === taps[k]) cursor[k] = 0;
    }
    left[i] += earlyL + echoL + 0.53 * (fb[0] - fb[1] + fb[4] - fb[6]);
    right[i] += earlyR + echoR + 0.53 * (fb[3] - fb[2] + fb[5] - fb[7]);
  }
}
room();

// Gentle bus compression, low-cut and a continuous room fade at both ends.
const dc = coeff(29),
  attack = coeff(8),
  release = coeff(0.75);
let env = 0,
  bassL = 0,
  bassR = 0,
  peak = 0,
  energy = 0;
for (let i = 0; i < length; i++) {
  bassL += dc * (left[i] - bassL);
  bassR += dc * (right[i] - bassR);
  const l = left[i] - bassL,
    r = right[i] - bassR;
  const v = Math.max(Math.abs(l), Math.abs(r));
  env += (v > env ? attack : release) * (v - env);
  const fade = clamp(i / sample(0.21)) * clamp((length - 1 - i) / sample(2.87));
  const gain =
    (fade * fade * (3 - 2 * fade)) / Math.pow(1 + (env / 0.246) ** 3, 0.16);
  left[i] = l * gain;
  right[i] = r * gain;
  energy += left[i] ** 2 + right[i] ** 2;
  peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
}
const rms = Math.sqrt(energy / (2 * length));
const gain = Math.min(0.805 / peak, 0.106 / rms);
const bytes = length * 4;
const wav = Buffer.alloc(44 + bytes);
wav.write('RIFF', 0);
wav.writeUInt32LE(36 + bytes, 4);
wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(2, 22);
wav.writeUInt32LE(rate, 24);
wav.writeUInt32LE(rate * 4, 28);
wav.writeUInt16LE(4, 32);
wav.writeUInt16LE(16, 34);
wav.write('data', 36);
wav.writeUInt32LE(bytes, 40);
for (let i = 0; i < length; i++) {
  const dither = clamp(i / 256) * clamp((length - 1 - i) / 256);
  wav.writeInt16LE(
    Math.round(left[i] * gain * 32767 + (rand() - rand()) * dither),
    44 + i * 4,
  );
  wav.writeInt16LE(
    Math.round(right[i] * gain * 32767 + (rand() - rand()) * dither),
    46 + i * 4,
  );
}
if (!Number.isFinite(gain) || peak < 0.001)
  throw new Error('Invalid audio signal');
writeFileSync(process.argv[2] ?? new URL('score.wav', import.meta.url), wav);
const db = (x) => (20 * Math.log10(x)).toFixed(2);
console.log(
  'First Crossing •',
  length / rate,
  's •',
  rate,
  'Hz • PCM 16 stereo • peak',
  db(peak * gain),
  'dBFS • RMS',
  db(rms * gain),
  'dBFS',
);
