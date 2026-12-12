import * as THREE from 'three';
import {
  buildStreetBody,
  buildStreetWheel,
  applyStreetFinish,
} from './assets/street-car';

import { streetCar, type StreetCarId } from './street-car-specs';
export {
  streetCar,
  STREET_FLEET,
  type StreetCarId,
  type StreetCarSpec,
} from './street-car-specs';

/** A player owns mutable geometry for damage and four independently posed wheels.
 * The NPC batch is built from the same profiles but never shares dent buffers. */
export function makeStreetCar(id: StreetCarId, paint = streetCar(id).paint) {
  const spec = streetCar(id);
  const group = new THREE.Group();
  group.name = 'Atlas ' + spec.name;
  group.userData.streetCar = id;
  group.userData.paint = paint;
  group.userData.originalProceduralGeometry = true;
  const material = applyStreetFinish(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.32,
      metalness: 0.32,
    }),
  );
  material.name = 'Atlas street car finish';
  const shell = new THREE.Mesh(
    buildStreetBody(spec, 'player', paint),
    material,
  );
  shell.name = spec.name + ' body';
  shell.receiveShadow = true;
  group.add(shell);
  const wheels: THREE.Mesh[] = [];
  const tyre = buildStreetWheel(spec);
  for (const side of [-1, 1])
    for (const end of [-1, 1]) {
      const wheel = new THREE.Mesh(tyre, material);
      wheel.name = end === 1 ? 'Front wheel' : 'Rear wheel';
      wheel.position.set(
        side * spec.track,
        spec.radius,
        spec.axleOffset + end * spec.axle,
      );
      wheel.rotation.order = 'YXZ';
      wheel.receiveShadow = true;
      group.add(wheel);
      wheels.push(wheel);
    }
  let disposed = false;
  return {
    group,
    update(distance: number, steering: number) {
      if (disposed || !Number.isFinite(distance) || !Number.isFinite(steering))
        return;
      for (const wheel of wheels) {
        wheel.rotation.y =
          wheel.position.z > 0
            ? THREE.MathUtils.clamp(steering, -1, 1) * 0.42
            : 0;
        wheel.rotation.x = distance / spec.radius;
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      shell.geometry.dispose();
      tyre.dispose();
      material.dispose();
      group.clear();
    },
  };
}
