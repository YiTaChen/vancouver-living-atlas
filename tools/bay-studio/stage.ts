import * as THREE from 'three';
import type { BayFireworks } from '../../lib/city/bay-fireworks';
import { BARGE_LENGTH, BARGE_WIDTH, BARGE_YAW } from '../../lib/city/bay-stage';
import { FestivalStage } from '../../lib/city/bay-stage-view';

/** The studio is centred at the display instead of using world coordinates.
 * Keep the game's stage yaw so imported scores and the deck always align. */
export function createStudioStage(scene: THREE.Scene) {
  const festival = new FestivalStage();
  festival.root.position.set(0, 0, 0);

  // The coast plate has no depth. Clip the underwater part of the hull while
  // leaving the illustrated bay visible right up to the steel waterline.
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(BARGE_LENGTH + 6, BARGE_WIDTH + 6),
    new THREE.MeshBasicMaterial({ colorWrite: false }),
  );
  sea.rotation.order = 'YXZ';
  sea.rotation.set(-Math.PI / 2, BARGE_YAW, 0);
  sea.position.y = 0.1;
  sea.renderOrder = -1;

  const sky = new THREE.HemisphereLight(0xb9d3ff, 0x70859c, 0.94);
  const key = new THREE.DirectionalLight(0xffe5bf, 0.72);
  key.position.set(3, 5, -1);
  scene.add(festival.root, sea, sky, key);

  return {
    update(fx: BayFireworks) {
      festival.update(fx, 1, fx.show.elapsed);
    },
    dispose() {
      scene.remove(festival.root, sea, sky, key);
      festival.dispose();
      sea.geometry.dispose();
      sea.material.dispose();
    },
  };
}
