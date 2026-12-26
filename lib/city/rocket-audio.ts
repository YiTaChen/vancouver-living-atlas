/**
 * A procedural stereo engine bed. Generate once on a launch gesture and let
 * the audio thread loop the layers at different periods. No simulation-rate
 * sample generation, media requests, autoplay or microphone access.
 */
export const ENGINE_RATE = 48000;
type Track = { left: Float32Array; right: Float32Array };
const stereo = (length: number): Track => ({
  left: new Float32Array(length),
  right: new Float32Array(length),
});
const samples = (seconds: number) => Math.round(seconds * ENGINE_RATE);

/** Deterministic pressure fluctuations, from broad turbulence down to
 * individual pops. Subtracting slower poles rejects DC and subsonic energy. */
function* layer(
  seed: number,
  seconds: number,
  band: 'bass' | 'roar' | 'crackle' | 'strike',
): Generator<void, Track> {
  const loop = band !== 'strike';
  const ramp = loop ? samples(0.14) : 0,
    n = samples(seconds);
  const { left, right } = stereo(n + ramp);
  const pole = (hz: number) => 1 - Math.exp((-2 * Math.PI * hz) / ENGINE_RATE);
  const bass = pole(104),
    dc = pole(31),
    roll = pole(171),
    body = pole(570),
    haze = pole(3800),
    air = pole(980),
    swell = pole(3.4);
  let low = 0,
    steady = 0,
    chest = 0,
    mid = 0,
    high = 0,
    bandpass = 0,
    slow = 0,
    pop = 0;
  const echo = new Float32Array(2048);
  for (let i = 0; i < left.length; i++) {
    // Keep each preparation slice short enough to paint the countdown.
    if (i && (i & 32767) === 0) yield;
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    const x = seed / 2147483648;
    low += bass * (x - low);
    steady += dc * (low - steady);
    chest += roll * (low - steady - chest);
    mid += body * (x - mid);
    high += haze * (x - high);
    bandpass += air * (high - bandpass);
    slow += swell * (x - slow);
    // Short-lived shocks arrive in uneven clusters, with a fast front and a
    // raspy tail. A variable envelope breaks up the unchanging noise floor.
    if (Math.abs(x) > 0.9989) pop = 0.72 + Math.min(0.7, Math.abs(slow) * 45);
    pop *= 0.995;
    const turbulence = 1 + Math.max(-0.38, Math.min(0.39, slow * 33));
    let sample: number, spread: number, ceiling: number;
    if (band === 'bass') {
      sample = chest * 10 * turbulence;
      spread = 0.11;
      ceiling = 0.392;
    } else if (band === 'roar') {
      sample = (mid - low) * 3.25 * turbulence;
      spread = 0.28;
      ceiling = 0.208;
    } else if (band === 'crackle') {
      sample = (high - bandpass) * (0.47 + pop * 3.6) * turbulence;
      spread = 0.41;
      ceiling = 0.124;
    } else {
      const t = i / ENGINE_RATE;
      const attack = Math.min(1, t * 190);
      sample =
        attack *
        (chest * 31 * Math.exp(-4.6 * t) +
          (mid - low) * 13 * Math.exp(-9 * t) +
          (high - bandpass) * 3 * Math.exp(-23 * t));
      spread = 0.24;
      ceiling = 0.181;
    }
    // A shared centre and distinct, short reflections keep low frequencies
    // mono-compatible. Each channel is bounded, including the ignition hit.
    echo[i & 2047] = sample;
    left[i] = ceiling * Math.tanh(sample + spread * echo[(i - 541) & 2047]);
    right[i] = ceiling * Math.tanh(sample + spread * echo[(i - 877) & 2047]);
  }
  // Remove the initial filter transient and blend the extra tail across the
  // loop boundary. The first sample follows the last sample continuously.
  for (let i = 0; i < ramp; i++) {
    const f = i / ramp,
      w = f * f * (3 - 2 * f);
    left[i] = left[i] * w + left[n + i] * (1 - w);
    right[i] = right[i] * w + right[n + i] * (1 - w);
  }
  return { left: left.subarray(0, n), right: right.subarray(0, n) };
}

function* engineBed(): Generator<void, Track[]> {
  return [
    yield* layer(31957, 5.17, 'bass'),
    yield* layer(70823, 4.71, 'roar'),
    yield* layer(12157, 3.83, 'crackle'),
    yield* layer(52371, 1.48, 'strike'),
  ];
}

const attack = [0.057, 0.039, 0.018],
  release = [0.19, 0.129, 0.084];
/** One control law for browser gain automation and fixed-step capture. */
function mixControls() {
  let armed = true;
  const levels = [0, 0, 0],
    times = [0, 0, 0];
  return (power: number, muted = false) => {
    const p = Number.isFinite(power) ? Math.min(1, Math.max(0, power)) : 0;
    const strike = armed && p >= 0.14 && !muted;
    if (p >= 0.14) armed = false;
    else if (p < 0.018 && !muted) armed = true;
    for (let i = 0; i < 3; i++) {
      const gain = muted
        ? 0
        : i === 0
          ? p * (1.34 - 0.34 * p)
          : i === 1
            ? p
            : p * p;
      if (muted) times[i] = 0.006;
      else if (gain !== levels[i] || !times[i])
        times[i] = gain > levels[i] ? attack[i] : release[i];
      levels[i] = gain;
    }
    return { levels, times, strike };
  };
}

/** Reproduce the exact procedural layers and gain targets for an in-game
 * recording. The first power reading corresponds to the first video frame. */
export function renderRocketAudio(power: readonly number[], fps = 24): Track {
  if (!Number.isFinite(fps) || fps <= 0)
    throw new RangeError('Invalid recording rate');
  const bed = engineBed();
  let step = bed.next();
  while (!step.done) step = bed.next();
  const tracks = step.value,
    control = mixControls();
  const mix = stereo(samples(power.length / fps));
  const gains = [0, 0, 0],
    coefficients = [0, 0, 0];
  const onset = tracks[3];
  let offset = onset.left.length;
  let index = 0,
    origin = -1;
  for (let frame = 0; frame < power.length; frame++) {
    const { levels, times, strike } = control(power[frame]);
    if (origin < 0) {
      if (levels[0] === 0) {
        index = samples((frame + 1) / fps);
        continue;
      }
      origin = index;
    }
    if (strike) offset = 0;
    for (let i = 0; i < 3; i++)
      coefficients[i] = 1 - Math.exp(-1 / (ENGINE_RATE * times[i]));
    const until = samples((frame + 1) / fps);
    for (; index < until; index++) {
      let l = 0,
        r = 0;
      if (offset < onset.left.length) {
        l = onset.left[offset];
        r = onset.right[offset++];
      }
      for (let i = 0; i < 3; i++) {
        const track = tracks[i],
          k = (index - origin) % track.left.length;
        l += gains[i] * track.left[k];
        r += gains[i] * track.right[k];
        gains[i] += (levels[i] - gains[i]) * coefficients[i];
      }
      mix.left[index] = l;
      mix.right[index] = r;
    }
  }
  return mix;
}

export class RocketAudio {
  private context: AudioContext | null = null;
  private tracks: AudioBuffer[] = [];
  private gains: GainNode[] = [];
  private loops: AudioBufferSourceNode[] = [];
  private onset: AudioBufferSourceNode | null = null;
  private controls = mixControls();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private power = 0;
  private muted = true;
  private started = false;
  start() {
    try {
      this.context ??= new AudioContext();
      const context = this.context;
      void context.resume().catch(() => {});
      if (this.loops.length || this.timer !== undefined) return;
      // The Web Audio context opens in the user gesture. Spend the first
      // fraction of the silent five-second countdown generating buffers.
      const bed = engineBed();
      const prepare = () => {
        if (this.context !== context) return;
        try {
          const step = bed.next();
          if (!step.done) {
            this.timer = setTimeout(prepare, 0);
            return;
          }
          this.timer = undefined;
          this.connect(context, step.value);
        } catch {
          this.dispose();
        }
      };
      this.timer = setTimeout(prepare, 0);
    } catch {
      this.dispose();
    }
  }
  private connect(context: AudioContext, tracks: Track[]) {
    this.tracks = tracks.map(({ left, right }) => {
      const buffer = context.createBuffer(2, left.length, ENGINE_RATE);
      buffer.getChannelData(0).set(left);
      buffer.getChannelData(1).set(right);
      return buffer;
    });
    for (let i = 0; i < 3; i++) {
      const gain = context.createGain(),
        source = context.createBufferSource();
      gain.gain.value = 0;
      source.buffer = this.tracks[i];
      source.loop = true;
      source.connect(gain).connect(context.destination);
      this.loops.push(source);
      this.gains.push(gain);
    }
    this.apply(this.power, this.muted);
  }

  update(power: number, muted = false) {
    if (this.power === power && this.muted === muted) return;
    this.power = power;
    this.muted = muted;
    this.apply(power, muted);
  }
  private apply(power: number, muted: boolean) {
    const context = this.context;
    if (!context || context.state === 'closed' || !this.loops.length) return;
    const { levels, times, strike } = this.controls(power, muted);
    const now = context.currentTime;
    // Lock the sample origin to combustion, independent of load time or
    // the time spent holding at the pad before the recording starts.
    if (!this.started) {
      if (levels[0] === 0) return;
      for (const source of this.loops) source.start(now);
      this.started = true;
    }
    for (let i = 0; i < 3; i++)
      this.gains[i].gain.setTargetAtTime(levels[i], now, times[i]);
    if (muted || strike) {
      this.onset?.disconnect();
      this.onset = null;
    }
    if (strike) {
      const transient = context.createBufferSource();
      transient.buffer = this.tracks[3];
      transient.connect(context.destination);
      transient.start(now);
      this.onset = transient;
    }
  }
  dispose() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.power = 0;
    this.muted = true;
    this.onset?.disconnect();
    this.onset = null;
    for (const source of this.loops) {
      if (this.started) source.stop();
      source.disconnect();
    }
    for (const gain of this.gains) gain.disconnect();
    this.started = false;
    this.loops = [];
    this.gains = [];
    this.tracks = [];
    const context = this.context;
    this.context = null;
    this.controls = mixControls();
    if (context && context.state !== 'closed')
      void context.close().catch(() => {});
  }
}
