// Identify source *parts*, since City buildingId 153074 includes other buildings
// on the same block as 1650 Bayshore. The OSM keys group one named tower each.
export type HarbourTower =
  | 'carina'
  | 'callisto'
  | 'bayshore'
  | 'one'
  | 'two'
  | 'three'
  | 'cardero'
  | 'melville';

const structures: ReadonlyMap<string, HarbourTower> = new Map([
  ['osm-structure-75', 'one'],
  ['osm-structure-76', 'two'],
  ['osm-structure-77', 'three'],
  ['osm-structure-507', 'cardero'],
  ['osm-structure-74', 'melville'],
]);

// The address point at each residence falls inside its main measured body.
const cityParts: ReadonlyMap<string, HarbourTower> = new Map([
  ['153074/158753', 'bayshore'],
  ['153074/160287', 'bayshore'],
  ['153074/160288', 'bayshore'],
  ['152520/165151', 'carina'],
  ['152520/165152', 'carina'],
  ['152616/160622', 'callisto'],
  ['152616/160623', 'callisto'],
]);

export function harbourTowerForPart(p: {
  structureId?: string | number;
  buildingId?: string | number;
  id?: string | number;
}): HarbourTower | undefined {
  if (p.structureId !== undefined) return structures.get(String(p.structureId));
  return cityParts.get(String(p.buildingId) + '/' + String(p.id));
}

export const harbourTowerGlazing: Record<HarbourTower, number> = {
  carina: 0x93b4c6,
  callisto: 0x8dabb8,
  bayshore: 0xb8c6bc,
  one: 0x96b9c7,
  two: 0xb9ceca,
  three: 0x78b8bb,
  cardero: 0x9fb3bf,
  melville: 0x99afc4,
};
