import * as THREE from 'three';
import type { CityEngine } from './engine';
import type { createRocketModel } from './assets/rocket';
import type { RocketSpace } from './rocket-space';
import type { RocketState } from './rocket-state';
import { RocketRecoveryModel } from './rocket-recovery-model';
import { recoveryFrame } from './rocket-recovery';

const up = new THREE.Vector3(0, 1, 0);
const { smoothstep, lerp, degToRad } = THREE.MathUtils;
const spaceScale = 1e-5;
const heading = -1.53;

/** The original stack remains owned by RocketController, including the
 * separated booster. Replay the earlier catch before following the orbiter.
 * No cloned city, render target, second stack or extra city light. */
export class RocketReturn {
  readonly hardware: RocketRecoveryModel;
  frame: ReturnType<typeof recoveryFrame>;
  private center = new THREE.Vector3();
  private offset = new THREE.Vector3();
  private target = new THREE.Vector3();
  private attitude = new THREE.Euler();

  constructor(
    private city: CityEngine,
    private space: RocketSpace,
    private rocket: ReturnType<typeof createRocketModel>,
    private state: RocketState,
  ) {
    const hardware = (this.hardware = new RocketRecoveryModel(state.kind));
    const { group, booster, upper, strapOns } = rocket;
    rocket.fire(0, 0);
    group.visible = true;
    booster.position.set(0, 0, 0);
    booster.quaternion.identity();
    for (const side of strapOns) side.visible = false;
    booster.add(hardware.booster);
    hardware.bind(upper);
    // Fictional sea platform off English Bay, with downtown beyond the tower.
    const x = -1720,
      z = 805;
    hardware.ship.position.set(
      x,
      (city.waterWorld?.at(x, z)?.level ?? 0) + 3,
      z,
    );
    hardware.ship.rotation.y = heading;
    city.scene.add(hardware.ship);
    this.frame = recoveryFrame(0, state.altitude, rocket.radius);
    this.update(0);
  }

  update(dt: number) {
    const { city, rocket, hardware, space, state } = this;
    const r = rocket.radius,
      h = rocket.height;
    const f = (this.frame = recoveryFrame(
      this.frame.time + dt,
      state.altitude,
      r,
    ));
    const { inSpace, time, booster } = f;
    const { group, light } = rocket;
    const scene = inSpace ? space.scene : city.scene;
    if (group.parent !== scene) {
      scene.add(group);
      city.renderer.shadowMap.needsUpdate = true;
    }
    rocket.booster.visible = booster;
    rocket.upper.visible = !booster;
    hardware.ship.visible = !inSpace;
    group.scale.setScalar(inSpace ? spaceScale : 1);
    group.rotation.copy(
      this.attitude.set(f.pitch, inSpace ? 0 : heading, f.bank, 'YZX'),
    );
    light.visible = !inSpace && f.burn > 0;
    light.position.set(0, (booster ? 0 : h * 0.418) - 0.65 * r, 0);
    light.intensity = f.burn * 16 * r * r;
    const { season } = city;
    hardware.update({
      ...f,
      snow: season?.snow ? season.accumulation / 100 : 0,
      night: city.uniforms?.night.value ?? 0,
    });
    const centerY = (booster ? 0.23 : 0.704) * h;
    const camera = inSpace ? space.camera : city.camera;
    const aspect = city.camera.aspect;
    const portrait = Math.max(1, 0.91 / aspect);
    if (inSpace) {
      space.update(f.altitude, state.elapsed + time, aspect, false);
      this.center.set(0, 0, 0);
      this.target.copy(this.center);
      // Look across the limb of the Earth. Pass below the vehicle as its
      // heat shield rotates down, then match the coastal tracking shot.
      const arc = booster ? 0.46 - 0.21 * time : -0.58 + 0.062 * (time - 12);
      const elevation = booster
        ? 0.32
        : 0.31 -
          0.52 * smoothstep(time, 18, 25) +
          0.47 * smoothstep(time, 25, 28);
      this.offset
        .set(Math.cos(arc), elevation, Math.sin(arc))
        .normalize()
        .multiplyScalar(h * (booster ? 1.07 : 1.21) * spaceScale * portrait);
      camera.fov = 42;
      camera.near = 0.000001;
    } else {
      // The local origin is the rail centre. Pivot around the stage's centre
      // of mass, never the bottom of the now-separated stack.
      const pin = booster ? hardware.boosterLugY : hardware.lugY;
      const y = hardware.catchY - f.load * hardware.stroke + f.gap;
      this.center.set(f.lateral, y + centerY - pin, 0.24 * f.lateral);
      const settle = smoothstep(time, booster ? 6.4 : 35, booster ? 10.3 : 41);
      const closeUp =
        smoothstep(time, 37.7, 40.85) * (1 - smoothstep(time, 41.5, 44));
      this.target.copy(this.center);
      this.target.x -= settle * r * (1.6 - closeUp * 0.82);
      this.target.y +=
        lerp(-0.9, booster ? -0.44 : 0.58, settle) * r + closeUp * r * 0.29;
      // A higher first-stage camera lets the deck and outwash read clearly.
      // The ship's catch is seen from below, like the ground tracking footage.
      const arc = booster
        ? 1.15 - 0.054 * (time - 3.5)
        : 0.37 + 0.047 * (time - 28);
      const elevation = booster
        ? 0.46 - 0.26 * settle
        : 0.26 -
          0.49 * smoothstep(time, 29, 34) +
          0.4 * smoothstep(time, 41, 44);
      const span = booster
        ? 17 + 3 * settle
        : 16 + 3 * f.burn - 1.3 * closeUp + 6 * smoothstep(time, 41, 44);
      camera.fov = 38;
      camera.near = 0.18;
      camera.far = 120000;
      this.offset
        .set(Math.cos(arc), elevation, Math.sin(arc))
        .normalize()
        .multiplyScalar(
          (r * span * portrait) / (2 * Math.tan(degToRad(camera.fov / 2))),
        )
        .applyAxisAngle(up, heading);
      this.center.applyAxisAngle(up, heading).add(hardware.ship.position);
      this.target.applyAxisAngle(up, heading).add(hardware.ship.position);
      city.controls.target.copy(this.target);
    }
    group.position
      .set(0, -centerY * group.scale.y, 0)
      .applyQuaternion(group.quaternion)
      .add(this.center);
    camera.position.copy(this.target).add(this.offset);
    camera.up.copy(up);
    camera.lookAt(this.target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return f;
  }

  dispose() {
    this.hardware.dispose();
    this.rocket.light.visible = false;
  }
}
