import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { streetLampHead } from './downtown-night-policy';

export function roadPaintMaterial() {
  return new T.MeshStandardMaterial({
    color: 0xd9d8c9,
    roughness: 0.93,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

export function streetLampResources() {
  return {
    pole: mergeGeometries([
      new T.CylinderGeometry(0.07, 0.13, 8, 6).translate(0, 4, 0),
      new T.BoxGeometry(1.9, 0.12, 0.12).translate(-0.8, 7.9, 0),
    ])!,
    cap: new T.BoxGeometry(0.75, 0.12, 0.45),
    poleMaterial: new T.MeshStandardMaterial({
      color: 0x475a59,
      roughness: 0.8,
    }),
    capMaterial: new T.MeshStandardMaterial({
      color: 0xffe0a4,
      emissive: 0xffc571,
      emissiveIntensity: 0.15,
    }),
  };
}

export function streetLampInstances(
  count: number,
  parts = streetLampResources(),
) {
  const lamps = new T.InstancedMesh(parts.pole, parts.poleMaterial, count);
  lamps.name = 'Street lamp poles';
  const lightCaps = new T.InstancedMesh(parts.cap, parts.capMaterial, count);
  return { lamps, lightCaps };
}

export function placeStreetLamp(
  lamps: T.InstancedMesh,
  lightCaps: T.InstancedMesh,
  dummy: T.Object3D,
  index: number,
  x: number,
  y: number,
  z: number,
  yaw: number,
) {
  dummy.position.set(x, y, z);
  dummy.rotation.set(0, yaw, 0);
  dummy.updateMatrix();
  lamps.setMatrixAt(index, dummy.matrix);
  const head = streetLampHead(x, z, yaw, y);
  dummy.position.set(head.x, head.y, head.z);
  dummy.updateMatrix();
  lightCaps.setMatrixAt(index, dummy.matrix);
  return head;
}
