/** Pivots and structure keys in the shipped, reconciled Vancouver building survey. */
export const CIVIC_LANDMARK_SITES = {
  'central-library': {
    structure: 'osm-structure-193',
    detailDistance: 440,
    placement: {
      lon: -123.11563,
      lat: 49.27967,
      yaw: Math.PI / 4,
      baseY: 24.5,
    },
  },
  'sun-tower': {
    structure: 'osm-structure-195',
    detailDistance: 330,
    // The corner door meets the rendered Beatty/Pender sidewalk. The reconciled
    // survey base (7.55 m) is the building volume datum below this approach.
    placement: { lon: -123.108442, lat: 49.281042, yaw: 0, baseY: 11.17 },
  },
  'hotel-europe': {
    structure: 'osm-structure-23',
    detailDistance: 150,
    placement: { lon: -123.10345, lat: 49.283405, yaw: 0, baseY: 4.48 },
  },
} as const;

export type CivicLandmarkId = keyof typeof CIVIC_LANDMARK_SITES;
export function isCivicLandmarkId(id: string): id is CivicLandmarkId {
  return Object.hasOwn(CIVIC_LANDMARK_SITES, id);
}
export const CIVIC_LANDMARK_IDS = Object.keys(
  CIVIC_LANDMARK_SITES,
) as CivicLandmarkId[];
export const CIVIC_LANDMARK_STRUCTURES: ReadonlySet<string> = new Set(
  CIVIC_LANDMARK_IDS.map((id) => CIVIC_LANDMARK_SITES[id].structure),
);

// Library Square's low Robson/Hamilton retail wing is recorded separately
// by the City survey. Each part has its own footprint and roof elevation.
export const LIBRARY_RETAIL_PARTS: ReadonlySet<number> = new Set([
  161758, 161759, 161760, 157726,
]);
