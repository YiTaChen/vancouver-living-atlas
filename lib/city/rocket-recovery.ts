import type { RecoveryPhase } from './rocket-snapshot';

// Edited mission time. The two tracking-camera cuts skip the long ballistic
// coast above the landing site. Contact and carriage travel are continuous.
export const RECOVERY_DURATION = 44;
const unit = (n: number) => Math.min(1, Math.max(0, n));
function ease(t: number, start: number, end: number) {
  const f = unit((t - start) / (end - start));
  return f * f * (3 - 2 * f);
}
const mix = (a: number, b: number, f: number) => a + (b - a) * f;

export function recoveryFrame(
  seconds: number,
  initialAltitude: number,
  radius: number,
) {
  const t = Math.min(RECOVERY_DURATION, Math.max(0, seconds));
  const booster = t < 12;
  const inSpace = booster ? t < 3.5 : t < 28;
  const phase: RecoveryPhase = booster
    ? 'booster'
    : t < 18
      ? 'turn'
      : t < 21
        ? 'coast'
        : t < 28
          ? 'entry'
          : t < 32
            ? 'approach'
            : t < 41
              ? 'landing'
              : 'landed';

  // Use the same interface on both passes. Positive gap means that the load
  // pins have yet to settle onto the rails, regardless of the vehicle size.
  const remaining = Math.max(0, (booster ? 10.25 : 41) - t);
  const approach = remaining / (booster ? 6.75 : 9);
  const gap = inSpace
    ? 0
    : radius *
      (0.58 * remaining +
        22 * approach ** 2.65 +
        (booster ? 0 : 115 * Math.max(0, approach - 0.39) ** 2));
  const lateral = inSpace
    ? 0
    : radius *
      ((booster ? 4.6 : 6.8) * ease(remaining, 0.7, 4.9) +
        (booster ? 1.2 : 2.1) * Math.max(0, remaining - 4.9));
  const contact = t - (booster ? 10.25 : 41);
  const load = ease(contact, 0, 0.45) - 0.09 * ease(contact, 0.45, 0.78);
  const arms = inSpace ? 0 : ease(contact, -1.9, -0.12);
  const deorbit = ease(t, 14.5, 14.86) * (1 - ease(t, 17.4, 18));
  const landing =
    ease(t, booster ? 4.4 : 32, booster ? 4.65 : 32.32) *
    (1 - 0.46 * ease(contact, -4, -1)) *
    (1 - ease(contact, -0.13, 0.24));
  const boostback = ease(t, 1.1, 1.4) * (1 - ease(t, 2.7, 3.3));
  const burn = inSpace ? (booster ? boostback : deorbit * 0.64) : landing;
  const plasma = ease(t, 20.9, 23.7) * (1 - ease(t, 25.1, 27.9));
  const jets = booster
    ? 1 - ease(t, 0.8, 1.6)
    : ease(t, 12, 12.4) * (1 - ease(t, 13.9, 14.6)) +
      ease(t, 18, 18.35) * (1 - ease(t, 20, 20.9));
  const smoke = inSpace
    ? 0
    : ease(contact, -3.1, -0.65) * (1 - ease(contact, 0.1, 2.95));
  const flaps = booster ? 0 : ease(t, 18.2, 22) * (1 - 0.9 * ease(t, 32.2, 34));
  // Retrograde burn, heat shield down, then ignite while still horizontal.
  // Carry a little pitch past vertical before arresting the lateral motion.
  const pitch = booster
    ? inSpace
      ? mix(0.32, -1.98, ease(t, 0, 1.42)) - ease(t, 2.4, 3.5) * 0.92
      : -0.12 * ease(remaining, 1.25, 5)
    : (-Math.PI / 2) * ease(t, 12, 14.6) +
      2.42 * ease(t, 18, 21.6) +
      0.68 * ease(t, 22, 29) -
      1.7 * ease(t, 32.13, 34.74) +
      (Math.PI / 2 - 1.4) * ease(t, 34.74, 38.4);
  const bank = inSpace
    ? 0.23 * Math.sin((t - 20) * 0.88) * plasma
    : 0.118 * ease(remaining, 0.9, 3.8) - 0.19 * ease(remaining, 4, 6.5);
  const entry = unit((t - 18) / 10);
  const altitude = inSpace
    ? booster
      ? mix(62000, 73000, ease(t, 0, 3.5))
      : mix(
          Math.max(100000, initialAltitude),
          15000,
          entry * entry * (2 - entry),
        )
    : gap;
  const verticalSpeed = inSpace
    ? booster
      ? 620 * (1 - ease(t, 0, 3.5))
      : -840 * ease(t, 17, 23) * (1 - 0.84 * ease(t, 23, 28))
    : -radius *
      (0.58 +
        (58.3 * approach ** 1.65) / (booster ? 6.75 : 9) +
        (booster ? 0 : (230 * Math.max(0, approach - 0.39)) / 9)) *
      ease(remaining, 0, 0.2);
  const speed = Math.hypot(
    verticalSpeed,
    inSpace
      ? booster
        ? 1710 - 1580 * ease(t, 1, 3.3)
        : 7600 - 7530 * ease(t, 19, 28)
      : 2 * radius * ease(remaining, 0.7, 3.8),
  );
  return {
    time: t,
    progress: t / RECOVERY_DURATION,
    phase,
    booster,
    inSpace,
    pitch,
    bank,
    gap,
    lateral,
    arms,
    load,
    burn,
    plasma,
    jets,
    smoke,
    flaps,
    altitude,
    verticalSpeed,
    speed,
  };
}
