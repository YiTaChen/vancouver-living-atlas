/** Pivots and structure keys in the shipped, reconciled Vancouver building survey. */
export const CIVIC_LANDMARK_SITES = {
  'central-library': {
    structure: 'osm-structure-193',
    placement: {
      lon: -123.11563,
      lat: 49.27967,
      yaw: Math.PI / 4,
      baseY: 24.5,
    },
  },
  'sun-tower': {
    structure: 'osm-structure-195',
    placement: { lon: -123.108442, lat: 49.281042, yaw: 0, baseY: 7.55 },
  },
  'hotel-europe': {
    structure: 'osm-structure-23',
    placement: { lon: -123.10345, lat: 49.283405, yaw: 0, baseY: 4.48 },
  },
} as const;

export type CivicLandmarkId = keyof typeof CIVIC_LANDMARK_SITES;
export const CIVIC_LANDMARK_IDS = Object.keys(
  CIVIC_LANDMARK_SITES,
) as CivicLandmarkId[];
export const CIVIC_LANDMARK_STRUCTURES: ReadonlySet<string> = new Set(
  CIVIC_LANDMARK_IDS.map((id) => CIVIC_LANDMARK_SITES[id].structure),
);
