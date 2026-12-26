import * as THREE from 'three';
import { ROCKET_CONFIGS, type RocketState } from './rocket-state';

const { clamp, smoothstep: ease, degToRad } = THREE.MathUtils;
export const BAY_PAD = { x: -1720, z: 805, heading: -1.53 };
export const COAST_SECONDS = 10;
export const BOOSTER_CUT = 2.15;
export const BOOSTER_RATE = 0.69;
export const BOOSTER_END = 12;

export function missionTime(s: RocketState) {
  const ignition = ROCKET_CONFIGS[s.kind].ignitionDuration;
  if (s.phase === 'countdown') return -(s.countdown + ignition);
  if (s.phase === 'ignition') return s.phaseElapsed - ignition;
  if (s.phase === 'ready' || s.phase === 'building') return -(5 + ignition);
  return s.flightElapsed + (s.phase === 'space' ? s.phaseElapsed : 0);
}

// A launch is exceptionally quick in gameplay. Stretch only the few moments
// when a fixed pad camera or a lens on the hull needs to see hardware clear.
export function broadcastRate(s: RocketState) {
  if (s.phase !== 'flight') return 1;
  const h = ROCKET_CONFIGS[s.kind].height;
  const lift = 0.24 + 0.76 * ease(s.altitude / h, 0.3, 3.4);
  const sep = s.separation ? s.elapsed - s.separation.time : Infinity;
  return Math.min(lift, 0.47 + 0.53 * ease(sep, 0.7, BOOSTER_CUT));
}

export type BroadcastLens = 'director' | 'track' | 'onboard' | 'wide';
export type BroadcastShot =
  | 'pad'
  | 'engine'
  | 'liftoff'
  | 'track'
  | 'onboard'
  | 'sides'
  | 'staging'
  | 'upper'
  | 'orbit'
  | 'payload';

export function flightShot(s: RocketState, lens: BroadcastLens): BroadcastShot {
  if (lens === 'onboard') return 'onboard';
  if (lens === 'track') return 'track';
  if (lens === 'wide') return 'pad';
  if (s.phase === 'space')
    return s.phaseElapsed >= 1.4 && s.phaseElapsed < 8.4 ? 'payload' : 'orbit';
  if (s.phase === 'ignition' || (s.phase === 'countdown' && s.countdown < 0.95))
    return s.phase === 'ignition' && s.throttle > 0.88 ? 'liftoff' : 'engine';
  if (s.phase !== 'flight') return 'pad';
  const h = ROCKET_CONFIGS[s.kind].height;
  if (s.altitude < h * 2.3) return 'liftoff';
  if (s.flightElapsed < 6.15) return 'onboard';
  if (s.strapSeparation && s.elapsed - s.strapSeparation.time < 3.35)
    return 'sides';
  if (s.strapAttached && s.flightElapsed > 9.3) return 'sides';
  if (s.boosterAttached) return s.flightElapsed > 21.6 ? 'staging' : 'track';
  const age = s.separation ? s.elapsed - s.separation.time : Infinity;
  if (age < BOOSTER_CUT) return 'staging';
  if (s.altitude > 62000 && s.altitude < 76000) return 'engine';
  if (s.altitude >= 76000) return 'orbit';
  return 'upper';
}

/** Operates directly on the gameplay camera. No secondary render or replay.
 * Rigs are expressed in stack dimensions so each vehicle fills the frame. */
export class MissionCamera {
  private target = new THREE.Vector3();
  private delta = new THREE.Vector3();
  private radial = new THREE.Vector3();

  frame(
    camera: THREE.PerspectiveCamera,
    s: RocketState,
    base: THREE.Vector3,
    attitude: THREE.Quaternion,
    lens: BroadcastLens,
    yaw: number,
    pitch: number,
    zoom: number,
  ) {
    const { height: h, radius: r } = ROCKET_CONFIGS[s.kind];
    const shot = flightShot(s, lens);
    const { target, delta, radial } = this;
    const t = s.flightElapsed;
    const age = s.separation ? s.elapsed - s.separation.time : 0;
    const portrait = Math.max(1, 0.86 / camera.aspect);
    const heading = s.support.kind === 'platform' ? BAY_PAD.heading : 0;
    const gain = clamp(zoom, 0.5, 5);
    camera.up.set(0, 1, 0);
    camera.near = 0.025;
    const stack = s.boosterAttached;
    const aim = (fraction: number) => {
      target
        .set(0, h * fraction, 0)
        .applyQuaternion(attitude)
        .add(base);
    };
    const frame = (az: number, el: number, span: number, fov: number) => {
      const distance =
        (h * span * portrait * gain) / (2 * Math.tan(degToRad(fov / 2)));
      delta.setFromSphericalCoords(
        distance,
        Math.PI / 2 - clamp(el + pitch, -1.49, 1.49),
        az + yaw,
      );
      camera.fov = fov;
    };
    switch (shot) {
      case 'pad': {
        const high = ease(s.altitude / h, 0, 3);
        aim(stack ? 0.55 - high * 0.18 : 0.665);
        target.add(
          delta
            .set(-1.72 * r * (1 - high), 0, 0)
            .applyAxisAngle(camera.up, heading),
        );
        const dolly = ease(missionTime(s), -7, -1);
        frame(
          heading + 0.41 - 0.18 * dolly,
          0.115 - 0.16 * dolly - 0.16 * high,
          (1.58 - 0.18 * dolly + 0.63 * high) * (stack ? 1 : 0.58),
          29,
        );
        break;
      }
      case 'engine':
        if (!stack) {
          aim(0.48);
          frame(-2.32 - 0.48 * ease(s.altitude, 62000, 76000), -0.43, 0.48, 43);
          break;
        }
        aim(0.127);
        frame(heading + 0.67, 0.018, 0.405, 28);
        break;
      case 'liftoff': {
        // Optical tracking from deck height. The eye stays planted as the
        // rocket crosses the mast. Increase focal length during the pan.
        const lift = ease(s.altitude / h, 0, 2.3);
        aim(0.54 - 0.23 * lift);
        target.add(
          delta.set(-r * (1 - lift), 0, 0).applyAxisAngle(camera.up, heading),
        );
        const station = h * 4.35 * gain * portrait;
        const elevation = Math.atan2(
          s.origin.y + 0.079 * h - target.y,
          station,
        );
        delta.setFromSphericalCoords(
          station / Math.cos(elevation),
          Math.PI / 2 - clamp(elevation + pitch, -1.49, 1.49),
          heading + 0.28 + yaw,
        );
        camera.fov = THREE.MathUtils.radToDeg(
          2 *
            Math.atan(
              ((0.75 + 0.26 * lift) * h * portrait * gain) / delta.length(),
            ),
        );
        break;
      }
      case 'onboard': {
        // A fixed near-field camera outside the upper hull. The raked view
        // keeps the receding pad, coastline or Earth in the open half.
        const az = (stack ? 0.91 : -1.01) + yaw;
        radial.set(Math.sin(az), 0, Math.cos(az));
        const up = delta.set(0, 1, 0).applyQuaternion(attitude);
        radial.applyQuaternion(attitude);
        camera.position
          .copy(base)
          .addScaledVector(up, h * 0.875)
          .addScaledVector(radial, 1.53 * r);
        target
          .copy(camera.position)
          .addScaledVector(up, -h * 0.53)
          .addScaledVector(radial, h * (0.176 + 0.4 * clamp(pitch, -0.7, 1.1)));
        camera.up.crossVectors(up, radial).normalize().multiplyScalar(-1);
        camera.fov = clamp(69 * gain * Math.min(portrait, 1.3), 40, 104);
        camera.lookAt(target);
        camera.up.set(0, 1, 0);
        return shot;
      }
      case 'track': {
        const up = ease(t, 6, 21);
        aim(stack ? 0.31 : 0.655);
        frame(0.86 - 0.65 * up, -0.64 + 0.42 * up, stack ? 1.77 : 1.04, 11);
        break;
      }
      case 'sides': {
        const release = s.strapSeparation
          ? ease(s.elapsed - s.strapSeparation.time, 0, 3.35)
          : 0;
        // Briefly look down towards downtown, then cut underneath to see
        // all four noses clear the core against open sky.
        if (s.strapAttached && t < 10.92) {
          aim(0.37);
          frame(-1.12 - 0.038 * (t - 9.3), 1.14, 1.12, 28);
          break;
        }
        aim(0.42 - 0.63 * release);
        frame(
          -1.04 - 0.32 * release,
          -0.56 + 0.15 * release,
          1.36 + 2.08 * release,
          32,
        );
        break;
      }
      case 'staging': {
        const pull = ease(age, 0, BOOSTER_CUT);
        aim(0.485 - 0.11 * pull);
        frame(
          1.36 + 0.3 * pull,
          0.038 + 0.21 * pull,
          0.88 + 0.88 * pull + (pull * 23) / h,
          34,
        );
        break;
      }
      case 'upper': {
        const aft = ease(s.altitude, 29000, 63000);
        aim(0.61);
        frame(-1.06 - 1.04 * aft, 0.28 - 0.28 * aft, 1.05 + 0.14 * aft, 35);
        break;
      }
      case 'orbit': {
        const coast = ease(s.altitude, 76000, 105000);
        aim(0.667);
        frame(
          -2.06 + 0.41 * coast,
          0.26 - 0.18 * coast,
          1.24 - 0.38 * coast,
          34,
        );
        break;
      }
      case 'payload': {
        const deploy = ease(s.phaseElapsed, 2.4, 8.4);
        aim(0.725);
        target.x -= r * (0.86 + deploy * 1.98);
        frame(
          -1.07 - 0.1 * deploy,
          -0.08 - 0.39 * deploy,
          0.44 + 0.275 * deploy,
          36,
        );
        break;
      }
    }
    camera.position.copy(target).add(delta);
    camera.near = clamp(delta.length() * 0.008, 0.025, 4);
    if (s.altitude < 8 * h)
      camera.position.y = Math.max(camera.position.y, s.origin.y + 0.028 * h);
    camera.lookAt(target);
    return shot;
  }
}
