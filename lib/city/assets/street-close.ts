import * as THREE from 'three';
import { buildStreetBody, buildStreetWheel } from './street-car';
import { streetCar, type StreetCarId } from '../street-car-specs';

/** One contiguous buffer per shader attribute. Copy the tyre directly into
 * each corner so the worker never needs four temporary transformed clones.
 * The neutral paint mask leaves colour selection to the existing instance. */
export function buildCloseCar(id: StreetCarId) {
  const spec = streetCar(id);
  const body = buildStreetBody(spec, 'player', 0xffffff);
  const wheel = buildStreetWheel(spec);
  try {
    const bodyCount = body.attributes.position.count;
    const wheelCount = wheel.attributes.position.count;
    const count = bodyCount + 4 * wheelCount;
    const attribute = (key: string) => {
      const array = new Float32Array(count * 3);
      array.set(body.attributes[key].array);
      for (let i = 0; i < 4; i++)
        array.set(
          wheel.attributes[key].array,
          (bodyCount + i * wheelCount) * 3,
        );
      return array;
    };
    const position = attribute('position');
    const trafficWheel = new Float32Array(count * 4);
    const shell = body.index!.array;
    const tyre = wheel.index!.array;
    const Index = count > 65535 ? Uint32Array : Uint16Array;
    const index = new Index(shell.length + 4 * tyre.length);
    index.set(shell);
    for (let corner = 0; corner < 4; corner++) {
      const start = bodyCount + corner * wheelCount;
      const x = (corner < 2 ? -1 : 1) * spec.track;
      const z = spec.axleOffset + (corner % 2 ? 1 : -1) * spec.axle;
      for (let v = start; v < start + wheelCount; v++) {
        position[3 * v] += x;
        position[3 * v + 1] += spec.radius;
        position[3 * v + 2] += z;
        trafficWheel[4 * v] = x;
        trafficWheel[4 * v + 1] = spec.radius;
        trafficWheel[4 * v + 2] = z;
        trafficWheel[4 * v + 3] = spec.radius;
      }
      const at = shell.length + corner * tyre.length;
      for (let i = 0; i < tyre.length; i++) index[at + i] = start + tyre[i];
    }
    return {
      position,
      trafficWheel,
      index,
      normal: attribute('normal'),
      color: attribute('color'),
      fleetFinish: attribute('fleetFinish'),
    };
  } finally {
    body.dispose();
    wheel.dispose();
  }
}
export type CloseCar = ReturnType<typeof buildCloseCar>;

/** Reuse the received buffers directly. The fleet supplies the instance data. */
export function closeGeometry(packet: CloseCar) {
  const geometry = new THREE.BufferGeometry();
  for (const key of [
    'position',
    'normal',
    'color',
    'fleetFinish',
    'trafficWheel',
  ] as const)
    geometry.setAttribute(
      key,
      new THREE.BufferAttribute(packet[key], key === 'trafficWheel' ? 4 : 3),
    );
  geometry.setIndex(new THREE.BufferAttribute(packet.index, 1));
  return geometry;
}
