import { writePack } from './startup-pack.mjs';

// Each packet covers the entire map. A start can be picked anywhere, including
// well outside the five suggested locations. The precise world still owns
// route topology, furnished interiors and the final traffic simulation.
export async function saveLaunches(folder, e, source) {
  const { project, rings } = await source('geo');
  const graph = e.data.roadGraph;
  const extra = [
    ...e.data.beachCoast.groundObstacleFootprints,
    ...(e.data.solidWaterFootprints ?? []),
  ];
  const pack = (name, meta) => writePack(folder, 'travel-' + name, meta, []);
  const water = pack('shore', {
    land: e.landPolys,
    regional: e.data['context-land'],
    lakes: e.data.waterSurfaces,
    extra,
  });
  // Footprints and terrain are the same data as the full source loader.
  // Keep one fetch and a single parsed object for each of them.
  const roads = pack('streets', {
    nodes: graph.nodes.map(({ point }) => ({ point })),
    edges: graph.edges.map(({ a, b, classes, names }) => ({
      a,
      b,
      classes,
      names,
    })),
    bridges: e.data.bridgeSurfaces.filter(
      (s) => !s.protectedSurface && !s.triangles,
    ),
    suggestions: e.data.roads.features.filter((f) =>
      /^(WATER|ROBSON) ST$/i.test(f.properties.name),
    ),
  });
  // Reuse footprint coordinates through their source index when possible.
  const key = (p) => JSON.stringify(p);
  const dictionary = new Map();
  let count = 0;
  for (const f of e.data.buildings.features)
    for (const r of rings(f))
      dictionary.set(key(r.map((q) => q.slice(0, -1).map(project))), count++);
  const air = pack('air', {
    volumes: e.data.flightBuildingVolumes.map((v) => {
      const index = dictionary.get(key(v.polygon));
      // Preserve any polygon changed by geometry processing verbatim.
      return [index ?? v.polygon, v.minY, v.maxY];
    }),
    bridges: e.data.flightBridgeVolumes ?? [],
  });
  // Cold-start fallback only. Preserve feature order, inner rings, exact
  // coordinates and minHeight. The flight volume dictionary uses this order.
  const collision = pack('collision', {
    elevation: e.data.elevation,
    buildings: {
      type: 'FeatureCollection',
      features: e.data.buildings.features.map(({ geometry, properties }) => ({
        type: 'Feature',
        geometry,
        properties: { minHeight: properties.minHeight },
      })),
    },
  });
  return { water, roads, air, collision };
}
