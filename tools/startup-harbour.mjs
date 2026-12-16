import * as T from 'three';
import { saveGeometry as encodeGeometry } from './startup-pack.mjs';

// Sample the actual harbour's initial frame, while its clock is stopped.
// No launches, flying craft, changing traffic or collision data are shipped.
export function saveHarbour(
  folder,
  data,
  createHarbour,
  project,
  save = encodeGeometry,
) {
  const parts = [];
  function snapshot(features, routes) {
    const city = {
      scene: new T.Scene(),
      camera: new T.PerspectiveCamera(),
      controls: { target: new T.Vector3() },
      settings: { harbour: true },
      renderer: { domElement: { clientHeight: 800 } },
      waterWorld: { addObstacle() {}, canOccupy: () => false },
      data: {
        'harbour-piers': { features },
        'harbour-sites': { sites: [], illustrativeMoorings: [] },
        'harbour-routes': { routes },
      },
    };
    const harbour = createHarbour(city);
    const actor = harbour.actors[0];
    const model = actor?.model ?? city.data.harbourDockMesh;
    if (
      !model ||
      (actor && (!model.visible || actor.wake.visible || actor.offRoute))
    )
      throw Error('Expected a fixed pier or a berthed cruise ship');
    const bounds = new T.Box3().setFromObject(model);
    const meshes = [];
    model.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const m = mesh.material;
      if (!m.isMeshStandardMaterial || m.map || m.normalMap)
        throw Error('Unsupported harbour material');
      meshes.push({
        geometry: mesh.geometry,
        name: mesh.name || 'Harbour piers',
        userData: {
          receiveShadow: mesh.receiveShadow,
          castShadow: mesh.castShadow,
          material: {
            color: m.color.getHex(),
            emissive: m.emissive.getHex(),
            emissiveIntensity: m.emissiveIntensity,
            vertexColors: m.vertexColors,
            roughness: m.roughness,
            metalness: m.metalness,
            transparent: m.transparent,
            opacity: m.opacity,
            side: m.side,
            depthWrite: m.depthWrite,
          },
        },
      });
    });
    parts.push({
      ...save(folder, actor ? 'harbour-ship' : 'harbour-piers', meshes, {
        quaternion: model.quaternion.toArray(),
      }),
      min: bounds.min.toArray().map(Math.floor),
      max: bounds.max.toArray().map(Math.ceil),
      berth: actor && {
        position: model.position.toArray(),
        length: actor.length,
      },
    });
    city.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      o.material.dispose();
    });
  }

  for (const route of data['harbour-routes'].routes)
    if (route.kind === 'cruise') snapshot([], [route]);
  // Some piers sit in water-only cells with no street owner. Cluster entire
  // GIS features, so a long jetty crossing a cell boundary stays intact.
  const areas = new Map();
  for (const feature of data['harbour-piers'].features) {
    let point = feature.geometry.coordinates;
    while (Array.isArray(point[0])) point = point[0];
    const [x, z] = project(point);
    const key =
      Math.floor((x - 600) / 1800) + ',' + Math.floor((z - 300) / 1800);
    let area = areas.get(key);
    if (!area) areas.set(key, (area = []));
    area.push(feature);
  }
  for (const features of areas.values()) snapshot(features, []);
  return parts;
}
