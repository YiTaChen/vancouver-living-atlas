export const BURSTS = [
  'peony',
  'willow',
  'ring',
  'palm',
  'heart',
  'diadem',
] as const;
export type Burst = (typeof BURSTS)[number];
export type Show = {
  duration: number;
  elapsed: number;
  palette: number;
  order: Burst[];
  seed: number;
};

/** A single drawing per local night, even if the time slider crosses midnight repeatedly.
 * Once launched, the show advances exclusively on foreground seconds. */
export class EventSchedule {
  show: Show | null = null;
  private night = -Infinity;
  private remaining = Infinity;
  private lastPalette = -1;
  private lastOpening: Burst | undefined;
  constructor(private random: () => number = Math.random) {}
  start(day: number, hour: number) {
    if ((hour < 20.5 && hour >= 5.5) || this.show) return false;
    this.night = Math.max(this.night, day - (hour < 5.5 ? 1 : 0));
    this.remaining = Infinity;
    const order = Array.from(BURSTS);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    if (order[0] === this.lastOpening)
      [order[0], order[1]] = [order[1], order[0]];
    this.lastOpening = order[0];
    this.lastPalette =
      (this.lastPalette + 1 + Math.floor(this.random() * 4)) % 5;
    this.show = {
      duration: 42 + this.random() * 23,
      elapsed: 0,
      palette: this.lastPalette,
      order,
      seed: Math.floor(this.random() * 0xffffffff),
    };
    return true;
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
