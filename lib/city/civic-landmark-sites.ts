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
} as const;

// Additional parcels in Library Square’s stepped Robson/Hamilton retail wing.
export const LIBRARY_RETAIL_PARTS: ReadonlySet<number> = new Set([
  161758, 161759, 161760, 157726,
]);
