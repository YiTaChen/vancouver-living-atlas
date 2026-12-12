export const BURSTS = [
  'peony',
  'willow',
  'ring',
  'palm',
  'heart',
  'diadem',
  'chrysanthemum',
  'brocade',
  'strobe',
  'horsetail',
  'crossette',
  'fan',
  'comet',
  'mine',
] as const;
export type Burst = (typeof BURSTS)[number];
export const PROGRAMMES = ['random', 'bay', 'phoenix', 'gold'] as const;
export type Programme = (typeof PROGRAMMES)[number];
export type Show = {
  programme: Programme;
  duration: number;
  elapsed: number;
  palette: number;
  order: Burst[];
  effects?: Burst[];
  seed: number;
};

export const PROGRAMME_BYTES = 16 * 1024;
const bursts = (value: unknown): value is Burst[] =>
  Array.isArray(value) &&
  value.length <= 14 &&
  value.every((id) => BURSTS.includes(id));

/** Copy just the bounded v1 fields used for playback. Repeated effects are
 * intentional, whereas the underlying order must be a full permutation. */
function freshShow(value: Record<string, unknown>): Show | null {
  const { order, effects, seed, palette, duration } = value;
  const programme = PROGRAMMES.find((id) => id === value.programme);
  if (
    !programme ||
    !bursts(order) ||
    order.length !== BURSTS.length ||
    new Set(order).size !== BURSTS.length ||
    !bursts(effects) ||
    typeof seed !== 'number' ||
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 0xffffffff ||
    typeof palette !== 'number' ||
    !Number.isInteger(palette) ||
    palette < 0 ||
    palette > 4 ||
    typeof duration !== 'number' ||
    !Number.isFinite(duration) ||
    duration < 42 ||
    duration > 65
  )
    return null;
  return {
    programme,
    duration,
    palette,
    seed,
    elapsed: 0,
    order: order.slice(),
    effects: effects.slice(),
  };
}

export function parseProgramme(text: string): Show | null {
  if (
    text.length > PROGRAMME_BYTES ||
    new TextEncoder().encode(text).byteLength > PROGRAMME_BYTES
  )
    return null;
  try {
    const value = JSON.parse(text) as Record<string, unknown> | null;
    return value?.version === 1 ? freshShow(value) : null;
  } catch {
    return null;
  }
}

// The named shows always open with their signature motif. No random draw
// or prior performance affects a replay, including its colour and timing.
const programmes = {
  bay: { seed: 0x45424159, palette: 0, opening: 'peony' },
  phoenix: { seed: 0x50484e58, palette: 1, opening: 'chrysanthemum' },
  gold: { seed: 0x474f4c44, palette: 2, opening: 'brocade' },
} as const satisfies Record<
  Exclude<Programme, 'random'>,
  { seed: number; palette: number; opening: Burst }
>;

/** A single drawing per local night, even if the time slider crosses midnight repeatedly.
 * Once launched, the show advances exclusively on foreground seconds. */
export class EventSchedule {
  show: Show | null = null;
  private night = -Infinity;
  private remaining = Infinity;
  private lastPalette = -1;
  private lastOpening: Burst | undefined;
  constructor(private random: () => number = Math.random) {}
  start(day: number, hour: number, programme: Programme = 'random') {
    if (this.show) return false;
    return this.replay(day, hour, programme);
  }
  /** Only an explicit audience request can replace a running performance. */
  replay(day: number, hour: number, programme: Programme | Show) {
    if (hour < 20.5 && hour >= 5.5) return false;
    if (typeof programme !== 'string') {
      const imported = freshShow({
        ...programme,
        effects: programme.effects ?? [],
      });
      if (!imported) return false;
      this.show = imported;
    } else if (programme !== 'random') {
      const { seed, palette, opening } = programmes[programme];
      this.show = {
        programme,
        duration: 54,
        elapsed: 0,
        palette,
        order: [opening, ...BURSTS.filter((burst) => burst !== opening)],
        seed,
      };
    } else {
      this.show = this.randomShow();
    }
    this.night = Math.max(this.night, day - (hour < 5.5 ? 1 : 0));
    this.remaining = Infinity;
    this.lastOpening = this.show.order[0];
    this.lastPalette = this.show.palette;
    return true;
  }
  private randomShow(): Show {
    const order = Array.from(BURSTS);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    if (order[0] === this.lastOpening)
      [order[0], order[1]] = [order[1], order[0]];
    const palette = (this.lastPalette + 1 + Math.floor(this.random() * 4)) % 5;
    return {
      programme: 'random',
      duration: 42 + this.random() * 23,
      elapsed: 0,
      palette,
      order,
      seed: Math.floor(this.random() * 0xffffffff),
    };
  }
  update(dt: number, day: number, hour: number) {
    const elapsed = Math.max(0, Number.isFinite(dt) ? dt : 0);
    if (this.show) {
      this.show.elapsed += elapsed;
      if (this.show.elapsed >= this.show.duration) this.show = null;
      return;
    }
    if (hour >= 5.5 && hour < 20.5) return;
    const night = day - (hour < 5.5 ? 1 : 0);
    if (night < this.night) return;
    if (night !== this.night) {
      this.night = night;
      this.remaining = this.random() < 0.72 ? 4 + this.random() * 24 : Infinity;
    }
    this.remaining -= elapsed;
    if (this.remaining <= 0) this.start(day, hour);
  }
}
