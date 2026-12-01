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
  'fairmont-hotel': {
    structure: 'osm-structure-44',
    detailDistance: 400,
    placement: { lon: -123.1209972, lat: 49.283815, yaw: -0.77, baseY: 29.53 },
  },
  'art-gallery': {
    structure: 'osm-structure-215',
    detailDistance: 230,
    placement: {
      lon: -123.1204275,
      lat: 49.2829196,
      yaw: 0.7853981633974483,
      baseY: 31.06,
    },
  },
  'holy-rosary': {
    structure: 'osm-structure-527',
    detailDistance: 210,
    placement: { lon: -123.114551, lat: 49.281919, yaw: -0.77, baseY: 31.8 },
  },
  butterfly: {
    structure: 'osm-structure-537',
    detailDistance: 400,
    placement: { lon: -123.12656, lat: 49.28185, yaw: 0, baseY: 40.8 },
  },
  qube: {
    structure: 'osm-structure-212',
    detailDistance: 220,
    placement: {
      lon: -123.12750575,
      lat: 49.28900415,
      yaw: 0.775,
      baseY: 19.89,
    },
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

// Additional parts that the City surveyed separately from the main structures.
export const CIVIC_SURVEY_PARTS: ReadonlySet<number> = new Set([
  // Library Square’s stepped Robson/Hamilton retail wing.
  161758, 161759, 161760, 157726,
  // Holy Rosary’s aisles and its shorter Dunsmuir tower. Other parts with
  // the same City building ID belong to adjacent buildings.
  161020, 161019, 161575,
  // Enclosed link between the former courthouse and its annex.
  160438,
]);
