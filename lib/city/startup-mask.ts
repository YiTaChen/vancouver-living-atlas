import * as T from 'three';
import type { District } from './startup-cache';

// The bake uses centres at multiples of 600 m and up to 127 complete
// building owners. A 1 KiB nearest-filter table avoids a per-fragment scan.
export const districtShader = `
uniform sampler2D districtMask;
vec2 districtAt(vec2 p) {
  vec2 cell = floor((p + 300.)/600.) + 8.;
  if(any(lessThan(cell,vec2(0.))) || any(greaterThanEqual(cell,vec2(16.)))) return vec2(0.);
  return texture2D(districtMask,(cell+.5)/16.).rg;
}
`;
export class DistrictMask {
  private data = new Uint8Array(16 * 16 * 4);
  readonly texture = new T.DataTexture(this.data, 16, 16);
  constructor(private districts: District[]) {
    this.texture.needsUpdate = true;
  }
  update(regions: District[], streets: District[]) {
    this.data.fill(0);
    const index = (d: District) => 4 * (8 + d.x / 600 + 16 * (8 + d.z / 600));
    for (const d of regions) this.data[index(d)] = 255;
    for (const d of streets) {
      this.data[index(d) + 1] = 255;
      this.data[(this.districts.indexOf(d) + 1) * 4 + 2] = 255;
    }
    this.texture.needsUpdate = true;
  }
}
