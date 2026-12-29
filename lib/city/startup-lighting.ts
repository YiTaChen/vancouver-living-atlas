import * as T from 'three';
import type { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import type { CityEngine } from './engine';

/** Borrow the city's environment for a synchronous draw. Asset ownership stays
 * with the city, including the shadow map, water uniforms and post processing
 * buffers. Background compilation always sees the original scene. */
export class StartupLighting {
  private ao?: SSAOPass;
  private environment?: T.Object3D[];
  private focus = new T.Vector3();
  constructor(
    private city: CityEngine,
    private scene: T.Scene,
    private openingSea: T.Mesh,
  ) {}

  render(time: number, travel?: CityEngine) {
    const { city, scene } = this;
    const camera = travel?.camera ?? city.camera;
    const { renderer, controls, skyEffects, clock } = city;
    if (!this.environment) {
      const waves = city.ensureOcean();
      this.environment = [
        city.sky,
        skyEffects.group,
        city.sun,
        city.sun.target,
        city.ambient,
        city.water,
        waves.patch,
      ];
      city.ensureComposer();
      city.resizeQuality();
      city.updateLighting(true, time);
    }
    city.uniforms.time.value = time / 1000;
    city.tickClock(time);
    skyEffects.update(clock.hour, clock.calendarDay, time, camera);
    city.sailingWaves!.update(travel ?? city);
    const target = travel
      ? this.focus.copy(camera.position).setY(0)
      : controls.target;
    const distance = camera.position.distanceTo(target);
    const detailed =
      !city.compatibleGraphics && city.settings.quality !== 'balanced';
    const shadows = detailed && distance < 4500;
    if (
      shadows !== renderer.shadowMap.enabled ||
      shadows !== city.sun.castShadow
    ) {
      city.sun.castShadow = renderer.shadowMap.enabled = shadows;
      renderer.shadowMap.needsUpdate = shadows;
    }
    if (shadows)
      city.updateShadowFrustum(camera, target, travel?.settings.mode);
    const { renderPass, composer, ssao } = city;
    const ambient = detailed && distance < 3500;
    if (ambient) this.ao ??= city.ensureSSAO(scene, camera);
    if (this.ao) {
      const pass = this.ao;
      pass.enabled = ambient;
      pass.camera = camera;
      pass.kernelRadius = travel ? 2 : 7;
      pass.minDistance = travel ? 0.000002 : 0.00001;
      const uniforms = pass.ssaoMaterial.uniforms;
      uniforms.cameraNear.value = camera.near;
      uniforms.cameraFar.value = camera.far;
      uniforms.cameraProjectionMatrix.value.copy(camera.projectionMatrix);
      uniforms.cameraInverseProjectionMatrix.value.copy(
        camera.projectionMatrixInverse,
      );
    }

    // Keep the overview fallback independent when selection changes or fails.
    const background = scene.background,
      fog = scene.fog;
    const cityAO = ssao?.enabled;
    try {
      this.openingSea.visible = false;
      scene.add(...this.environment);
      scene.environment = city.scene.environment;
      scene.environmentIntensity = city.scene.environmentIntensity;
      scene.background = city.scene.background;
      scene.fog = city.scene.fog;
      if (composer && renderPass) {
        if (ssao) ssao.enabled = false;
        renderPass.scene = scene;
        renderPass.camera = camera;
        composer.render();
      } else renderer.render(scene, camera);
    } finally {
      if (this.ao) this.ao.enabled = false;
      if (ssao && cityAO !== undefined) ssao.enabled = cityAO;
      if (renderPass) {
        renderPass.scene = city.scene;
        renderPass.camera = city.camera;
      }
      city.scene.add(...this.environment);
      scene.background = background;
      scene.fog = fog;
      scene.environment = null;
      this.openingSea.visible = true;
    }
  }

  dispose() {
    if (this.ao) {
      this.city.composer?.removePass(this.ao);
      this.ao.dispose();
    }
    // The next shadow pass must include the rest of the city.
    if (this.environment) this.city.renderer.shadowMap.needsUpdate = true;
  }
}
