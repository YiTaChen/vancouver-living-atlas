import * as THREE from 'three';

// Downtown, Stanley Park and the beaches fit inside this local metre grid.
// Keep separate red and green channels so layer visibility remains reversible.
export const GROUND_GRID = { x: -2816, z: -3360, span: 5632 };
type Block = { polygon: number[][][]; maxY?: number };
type Crown = { x: number; z: number; h: number; conifer: boolean };

/** Soft sky occlusion for street-level receivers, including Balanced (which
 * skips the depth and shadow passes). Rasterize the existing GIS polygons once
 * using even/odd scanlines so courtyards and concave corners stay open. */
export function makeGroundOcclusion(
  blocks: Block[],
  trees: Crown[],
  size: number,
  elevation = false,
) {
  const grid = GROUND_GRID,
    step = grid.span / size;
  // Desktop can also sample the height and identity of the topmost building.
  // Store premultiplied height in B: division by R recovers sharp rooflines
  // even on filtered perimeter texels. No second scan or texture unit.
  const channels = elevation ? 4 : 2;
  const pixels = new Uint8Array(size * size * channels);
  const crossings: number[] = [];
  const order = (a: number, b: number) => a - b;
  const start = (v: number, origin: number) =>
    Math.max(0, Math.min(size, Math.ceil((v - origin) / step - 0.5)));
  let id = 0;
  for (const { polygon, maxY } of blocks) {
    const top = Math.min(255, Math.max(0, Math.round((maxY ?? 0) * 0.8)));
    id = (id + 103) % 251;
    const shell = polygon[0];
    if (!shell || shell.length < 3) continue;
    let min = Infinity,
      max = -Infinity;
    for (const p of shell) {
      min = Math.min(min, p[1]);
      max = Math.max(max, p[1]);
    }
    const stop = start(max, grid.z);
    for (let j = start(min, grid.z); j < stop; j++) {
      const y = grid.z + (j + 0.5) * step;
      crossings.length = 0;
      for (const ring of polygon) {
        let a = ring[ring.length - 1];
        for (const b of ring) {
          if (a[1] > y !== b[1] > y)
            crossings.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
          a = b;
        }
      }
      crossings.sort(order);
      for (let k = 1; k < crossings.length; k += 2) {
        const end = start(crossings[k], grid.x);
        for (let i = start(crossings[k - 1], grid.x); i < end; i++) {
          const offset = channels * (j * size + i);
          pixels[offset] = 255;
          if (elevation && top > pixels[offset + 2]) {
            pixels[offset + 2] = top;
            pixels[offset + 3] = id;
          }
        }
      }
    }
  }
  // A filtered crown footprint, not a solid circle the size of the tree.
  for (const t of trees) {
    const x = (t.x - grid.x) / step - 0.5,
      z = (t.z - grid.z) / step - 0.5;
    const r = Math.max(
      1.15,
      Math.min(11, t.h * (t.conifer ? 0.29 : 0.42)) / step,
    );
    const right = Math.min(size - 1, x + r),
      bottom = Math.min(size - 1, z + r);
    for (let j = Math.max(0, Math.ceil(z - r)); j <= bottom; j++)
      for (let i = Math.max(0, Math.ceil(x - r)); i <= right; i++) {
        const q = 1 - ((i - x) ** 2 + (j - z) ** 2) / (r * r);
        if (q <= 0) continue;
        const offset = channels * (j * size + i) + 1;
        pixels[offset] = Math.max(pixels[offset], Math.round(255 * q));
      }
  }
  const tex = new THREE.DataTexture(
    pixels,
    size,
    size,
    elevation ? THREE.RGBAFormat : THREE.RGFormat,
  );
  tex.name = 'Street sky occlusion';
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export const groundOcclusionGLSL = `
  // Two footprint sizes give soft contact and broad sky loss under a canopy.
  // Only diffuse light is attenuated. Preserve street lights and wet glints.
  vec2 wxUV = (wxPos.xz - vec2(${GROUND_GRID.x}.0, ${GROUND_GRID.z}.0)) / ${GROUND_GRID.span}.0;
  vec2 wxNear = texture2D(uGroundCover, wxUV).rg * uCoverLayers;
  vec2 wxFar = textureLod(uGroundCover, wxUV, 1.6).rg * uCoverLayers;
  // Balanced has no sun depth map. A short offset gives the occlusion
  // a down-sun edge. Detailed rendering keeps its real cast shadows.
  vec2 wxCast = textureLod(uGroundCover, wxUV+uCoverSun.xy, .55).rg * uCoverLayers;
  float wxBorder = max(abs(wxUV.x-.5),abs(wxUV.y-.5));
  float wxShade = min(0.60, dot(wxNear, vec2(.32,.39)) + dot(wxFar,vec2(.31,.12)) + dot(wxCast,vec2(.33,.27))*uCoverSun.z);
  wxShade=min(.76, wxShade+.24*smoothstep(.48,.95,wxNear.y));
  wxShade *= ((1.0-smoothstep(.49,.50,wxBorder))*(1.0-smoothstep(1700.0,3300.0,wxRange)))*(1.0-.5*wxNight);
  diffuseColor.rgb *= 1.0-wxShade*vec3(1.0, .93, .80);
`;
