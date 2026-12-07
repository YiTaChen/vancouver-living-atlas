import * as THREE from 'three';
import profile from './coal-harbour-horizon.json';
import { project } from './geo';

const [x, z] = project(profile.anchor);

/** A one-dimensional angular profile from the mapped Coal Harbour launch,
 * sampled linearly across north. Terrain and rooflines have separate channels
 * because a local building's apparent bearing changes faster than a mountain's.
 */
export function makeCoalHarbourHorizon() {
  const bytes = new Uint8Array(profile.terrainRoofs);
  const texture = new THREE.DataTexture(
    bytes,
    bytes.length / 2,
    1,
    THREE.RGFormat,
  );
  texture.name = 'Coal Harbour mapped horizon';
  texture.wrapS = THREE.RepeatWrapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export const coalHarbourReflectionShader = `
  uniform sampler2D uCoalHarbourHorizon;
  vec2 reflectedCoast(vec3 world, vec3 ray) {
    vec2 fromLaunch = world.xz - vec2(${x.toFixed(3)}, ${z.toFixed(3)});
    float rangeSq = dot(fromLaunch, fromLaunch);
    if (rangeSq >= 2250000.0 || ray.y >= .6 || cameraPosition.y >= 650.0) return vec2(0.0);
    float bearing = atan(ray.x, -ray.z) / 6.2831853;
    vec2 heights = texture2D(uCoalHarbourHorizon, vec2(bearing, .5)).rg * ${profile.maxSine};
    // A rough surface blurs the boundary of the distant reflected silhouette.
    vec2 feather = .012 + heights * .06;
    vec2 coverage = smoothstep(vec2(.002), vec2(.009), heights) *
                    (1.0 - smoothstep(heights - feather, heights + feather, vec2(ray.y)));
    vec2 local = 1.0 - smoothstep(vec2(250000.0, 10000.0), vec2(2250000.0, 211600.0), vec2(rangeSq));
    return coverage * local * (1.0 - smoothstep(350.0, 650.0, cameraPosition.y));
  }
`;
