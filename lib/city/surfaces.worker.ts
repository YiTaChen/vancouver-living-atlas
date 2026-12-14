import { unpackGeometry, type Packet } from './startup-surfaces';

// Normals and bounds of one downtown packet can outlast several frames.
// Send plain typed arrays, keeping the WebGL resources on the main thread.
self.onmessage = ({ data }: { data: { id: number; packet: Packet } }) => {
  const transfer: ArrayBuffer[] = [];
  const items = Array.from(
    unpackGeometry(data.packet),
    ({ geometry, name, userData }) => {
      const attributes = Object.entries(geometry.attributes).map(([key, a]) => {
        transfer.push(a.array.buffer as ArrayBuffer);
        return { key, array: a.array, itemSize: a.itemSize };
      });
      const box = geometry.boundingBox!,
        sphere = geometry.boundingSphere!;
      return {
        name,
        userData,
        attributes,
        min: box.min.toArray(),
        max: box.max.toArray(),
        centre: sphere.center.toArray(),
        radius: sphere.radius,
      };
    },
  );
  self.postMessage({ id: data.id, items }, { transfer });
};
