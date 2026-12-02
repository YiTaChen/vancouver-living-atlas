/** Pivots and structure keys in the shipped, reconciled Vancouver building survey. */
export const CIVIC_LANDMARK_SITES = {
  'central-library': {
    structures: ['osm-structure-193'],
    surveyParts: [161758, 161759, 161760, 157726],
    detailDistance: 440,
    placement: {
      lon: -123.11563,
      lat: 49.27967,
      yaw: Math.PI / 4,
      baseY: 24.5,
    },
  },
  'sun-tower': {
    structures: ['osm-structure-195'],
    detailDistance: 330,
    // The corner door meets the rendered Beatty/Pender sidewalk. The reconciled
    // survey base (7.55 m) is the building volume datum below this approach.
    placement: { lon: -123.108442, lat: 49.281042, yaw: 0, baseY: 11.17 },
  },
  'hotel-europe': {
    structures: ['osm-structure-23'],
    detailDistance: 150,
    placement: { lon: -123.10345, lat: 49.283405, yaw: 0, baseY: 4.48 },
  },
  'fairmont-hotel': {
    structures: ['osm-structure-44'],
    detailDistance: 400,
    placement: { lon: -123.1209972, lat: 49.283815, yaw: -0.77, baseY: 29.53 },
  },
  'art-gallery': {
    structures: ['osm-structure-215'],
    surveyParts: [160438],
    detailDistance: 230,
    placement: {
      lon: -123.1204275,
      lat: 49.2829196,
      yaw: 0.7853981633974483,
      baseY: 31.06,
    },
  },
  'holy-rosary': {
    structures: ['osm-structure-527'],
    surveyParts: [161020, 161019, 161575],
    detailDistance: 210,
    placement: { lon: -123.114551, lat: 49.281919, yaw: -0.77, baseY: 31.8 },
  },
  butterfly: {
    structures: ['osm-structure-537'],
    detailDistance: 400,
    placement: { lon: -123.12656, lat: 49.28185, yaw: 0, baseY: 40.8 },
  },
  qube: {
    structures: ['osm-structure-212'],
    detailDistance: 220,
    placement: {
      lon: -123.12750575,
      lat: 49.28900415,
      yaw: 0.775,
      baseY: 19.89,
    },
  },
  'sylvia-hotel': {
    structures: ['osm-structure-361'],
    detailDistance: 150,
    placement: { lon: -123.14244, lat: 49.28867, yaw: Math.PI / 4, baseY: 6.9 },
  },
  'hotel-georgia': {
    structures: ['osm-structure-189'],
    detailDistance: 210,
    placement: {
      lon: -123.119045,
      lat: 49.28349,
      yaw: Math.PI / 4,
      baseY: 29.3,
    },
  },
  'dominion-building': {
    structures: ['osm-structure-226'],
    detailDistance: 225,
    placement: { lon: -123.109712, lat: 49.282933, yaw: 0, baseY: 13.9 },
  },
  'museum-of-vancouver': {
    structures: ['osm-structure-435', 'osm-structure-434', 'osm-structure-433'],
    surveyParts: [150082],
    detailDistance: 210,
    placement: { lon: -123.144452, lat: 49.276255, yaw: 0, baseY: 8.5 },
  },
  'pacific-central': {
    // The City groups the trackside sheds and headhouse under a single building ID.
    // Only these seven polygons describe the passenger building.
    structures: [],
    surveyParts: [168256, 168258, 168107, 168255, 168106, 168257, 170427],
    detailDistance: 220,
    placement: { lon: -123.098115, lat: 49.273755, yaw: 0, baseY: 4.8 },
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
  CIVIC_LANDMARK_IDS.flatMap((id) => [...CIVIC_LANDMARK_SITES[id].structures]),
);

export const CIVIC_SURVEY_PARTS: ReadonlySet<number> = new Set(
  Object.values(CIVIC_LANDMARK_SITES).flatMap((site) =>
    'surveyParts' in site ? [...site.surveyParts] : [],
  ),
);
