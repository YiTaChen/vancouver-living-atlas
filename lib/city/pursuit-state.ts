/** Only the uninterrupted drive can award a car. Distances are measured in city metres. */
export type ChaseResult =
  | 'active'
  | 'escaped'
  | 'caught'
  | 'wrecked'
  | 'abandoned';
export class PursuitState {
  elapsed = 0;
  stars = 1;
  heat = 100;
  health = 100;
  durability = 100;
  separated = false;
  result: ChaseResult = 'active';
  private lastDamage = 0;

  tick(
    dt: number,
    gap: number,
    officerGap: number,
    damage: number,
    continuous: boolean,
  ) {
    if (this.result !== 'active') return this.result;
    if (!continuous || ![dt, gap, officerGap, damage].every(Number.isFinite)) {
      this.result = 'abandoned';
      return this.result;
    }
    const h = Math.min(0.1, Math.max(0, dt));
    this.elapsed += h;
    const hit = Math.max(0, damage - this.lastDamage);
    this.lastDamage = Math.max(this.lastDamage, damage);
    this.durability = Math.max(0, this.durability - hit * 100);
    const danger = this.elapsed > 4 && officerGap < 2.8;
    this.health = Math.max(0, this.health - hit * 28 - (danger ? 14 * h : 0));
    this.separated = gap > (this.separated ? 27 : 40) && officerGap > 24;
    if (this.separated)
      this.heat = Math.max(0, this.heat - h * (gap > 80 ? 12 : 8));
    else {
      this.heat = Math.min(100, this.heat + 4 * h);
      this.stars = Math.max(
        this.stars,
        this.elapsed >= 46 ? 3 : this.elapsed >= 22 ? 2 : 1,
      );
    }
    if (this.durability <= 0.001) this.result = 'wrecked';
    else if (this.health <= 0.001) this.result = 'caught';
    else if (this.heat <= 0.001) this.result = 'escaped';
    return this.result;
  }
}
export interface SavedCar {
  id: string;
  paint: number;
}
export const GARAGE_KEY = 'vancouver-living-atlas.garage.v1';
export function readGarage(
  value: string | null,
  allowed: readonly string[],
): SavedCar[] {
  try {
    const data = JSON.parse(value || '{}');
    if (data?.v !== 1 || !Array.isArray(data.cars)) return [];
    const cars = new Map<string, SavedCar>();
    for (const item of data.cars)
      if (
        item &&
        allowed.includes(item.id) &&
        Number.isInteger(item.paint) &&
        item.paint >= 0 &&
        item.paint <= 0xffffff
      )
        cars.set(item.id, { id: item.id, paint: item.paint });
    return [...cars.values()];
  } catch {
    return [];
  }
}
