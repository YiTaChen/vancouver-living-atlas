import type { CityEngine } from './engine';
import { DOWNTOWN_NIGHT_BOUNDS } from './downtown-night-policy';
import { stanleyNightBounds } from './stanley-night-lighting';
import { NightStreetLighting } from './night-street-lighting';

const owners = new WeakMap<CityEngine, StartupStreetLighting>();

/** The city and the overview share some road and landmark materials. Keep
 * exactly one wrapper per material when the full lighting owner takes over. */
export function districtLighting(city: CityEngine) {
  return city.traffic?.streetLighting ?? owners.get(city)?.lighting;
}

export function adoptDistrictLights(
  city: CityEngine,
  target: NightStreetLighting,
) {
  owners.get(city)?.handoff(target);
}

type Patch = {
  field: number;
  left: number;
  top: number;
  width: number;
  height: number;
  heights: number[];
  pixels: string;
};

export class StartupStreetLighting {
  private current?: NightStreetLighting;
  private live = false;
  private installed = new Set<string>();

  constructor(private city: CityEngine) {
    owners.set(city, this);
  }

  get lighting() {
    if (!this.current) {
      const blank = { lamps: [], allowed: () => false };
      this.current = new NightStreetLighting({
        ...blank,
        bounds: DOWNTOWN_NIGHT_BOUNDS,
        park: { ...blank, bounds: stanleyNightBounds() },
      });
      this.update();
    }
    return this.current;
  }

  install(file: string, patches: Patch[] = []) {
    if (this.live || this.installed.has(file) || !patches.length) return;
    const fields = this.lighting.receiverFields;
    for (const {
      field,
      left,
      top,
      width,
      height,
      heights,
      pixels,
    } of patches) {
      const light = fields[field];
      const size = light?.texture.image.width;
      if (
        !light ||
        ![field, left, top, width, height].every(Number.isSafeInteger) ||
        left < 0 ||
        top < 0 ||
        width <= 0 ||
        height <= 0 ||
        left + width > size ||
        top + height > size ||
        !Array.isArray(heights) ||
        heights.length !== 2 ||
        !heights.every(Number.isFinite) ||
        heights[1] <= 0 ||
        typeof pixels !== 'string' ||
        pixels.length !== 4 * Math.ceil((4 * width * height) / 3)
      )
        throw Error('Invalid district light field');
      const data = atob(pixels);
      if (data.length !== 4 * width * height)
        throw Error('Incomplete district light field');
      const image = light.texture.image.data;
      if (!image) throw Error('Missing district light texture');
      let cursor = 0;
      for (let row = 0; row < height; row++) {
        const start = 4 * ((top + row) * size + left);
        for (let i = 0; i < 4 * width; i++)
          image[start + i] = data.charCodeAt(cursor++);
      }
      light.uniforms.uAtlasNightHeights.value.fromArray(heights);
      light.texture.needsUpdate = true;
    }
    this.installed.add(file);
  }

  update() {
    if (!this.live && this.current)
      this.current.update(this.city.clock.hour, this.city.uniforms.night.value);
  }

  handoff(target: NightStreetLighting) {
    this.current?.handoff(target);
    this.current = target;
    this.live = true;
    this.installed.clear();
  }

  dispose() {
    if (!this.live) this.current?.dispose();
    this.installed.clear();
    owners.delete(this.city);
  }
}
