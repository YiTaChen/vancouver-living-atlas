import type { Vector4 } from 'three';
import type { FlightState } from './flight-state';
import type { WaterWorld } from './water-world';

/** Only the ocean shader uses this approximation. Keep lake and beach starts
 * from casting an image into the sea plane underneath the mapped surface. */
export function updateFloatplaneReflection(
  pose: Vector4,
  state: FlightState | null | undefined,
  water: WaterWorld | undefined,
) {
  pose.w = -1;
  if (state?.kind !== 'seaplane' || state.phase === 'crashed' || state.y > 9)
    return;
  if (water?.at(state.x, state.z)?.id === 'sea')
    pose.set(state.x, state.z, state.yaw, state.y);
}

// Intersect the reflected ray with the three main underside heights (metres).
// This runs in the existing ocean draw, and only for water near a low aircraft.
export const floatplaneReflectionShader = `
  uniform vec4 uFloatplanePose;
  vec3 reflectFloatplane(vec3 sky, vec3 world, vec3 ray) {
    if (uFloatplanePose.w < 0.0 || ray.y <= 0.015) return sky;
    vec2 delta = world.xz - uFloatplanePose.xy;
    float rangeSq = dot(delta, delta);
    if (rangeSq > 3025.0) return sky;
    float c = cos(uFloatplanePose.z), s = sin(uFloatplanePose.z);
    mat2 local = mat2(c, -s, s, c);
    vec2 origin = local * delta;
    vec2 slope = local * ray.xz / ray.y;
    float keel = uFloatplanePose.w - world.y;
    vec2 floats = origin + slope * max(0.0, keel + 0.26);
    vec2 belly = origin + slope * max(0.0, keel + 1.65);
    vec2 wing = origin + slope * max(0.0, keel + 3.15);
    float floatsMask = 1.0 - smoothstep(0.78, 1.12, length(vec2((abs(floats.x) - 1.48) / 0.47, (floats.y + 0.42) / 3.34)));
    float bodyMask = 1.0 - smoothstep(0.84, 1.10, length(vec2(belly.x / 0.94, belly.y / 4.45)));
    float wingHalfChord = mix(1.1, 0.55, smoothstep(2.5, 7.6, abs(wing.x)));
    vec2 wingEdge = abs(vec2(wing.x, wing.y + 0.5)) - vec2(7.5, wingHalfChord);
    float wingMask = 1.0 - smoothstep(-0.12, 0.18, max(wingEdge.x, wingEdge.y));
    float coverage = max(floatsMask, max(bodyMask, wingMask)) *
      (1.0 - smoothstep(1225.0, 3025.0, rangeSq)) *
      (1.0 - smoothstep(5.0, 9.0, keel));
    return mix(sky, sky * vec3(0.17, 0.24, 0.27), coverage * 0.89);
  }
`;
