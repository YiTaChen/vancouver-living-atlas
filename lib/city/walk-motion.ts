import { safeTouchAxis } from './touch-input';

// Camera forward is +Z at zero yaw. Its right vector points along -X.
export const WALK_TURN_RATE = 2.1;

export function walkMotion(
  yaw: number,
  forwardInput: number,
  rightInput: number,
  turn: number,
  speed: number,
  dt: number,
) {
  const forward = safeTouchAxis(forwardInput);
  const right = safeTouchAxis(rightInput);
  const halfTurn = turn * WALK_TURN_RATE * dt * 0.5;
  const mid = yaw + halfTurn;
  // Integrate the whole turning arc, not just the last heading of a slow frame.
  // Only trim the outer edge of the input circle so light stick pressure works.
  const distance =
    (speed * dt * (halfTurn ? Math.sin(halfTurn) / halfTurn : 1)) /
    Math.max(1, Math.hypot(forward, right));
  const sin = Math.sin(mid);
  const cos = Math.cos(mid);
  return {
    yaw: yaw + 2 * halfTurn,
    dx: (sin * forward - cos * right) * distance,
    dz: (cos * forward + sin * right) * distance,
  };
}

// The body follows accepted travel. Its animation must never steer the camera.
export function walkBodyYaw(
  current: number,
  viewYaw: number,
  dx: number,
  dz: number,
  dt: number,
) {
  const moving = dx * dx + dz * dz > 1e-8;
  const target = moving ? Math.atan2(dx, dz) : viewYaw;
  if (dt <= 0) return target;
  const difference = target - current;
  const shortest = Math.atan2(Math.sin(difference), Math.cos(difference));
  return current + shortest * (1 - Math.exp(-dt * (moving ? 23 : 12)));
}
