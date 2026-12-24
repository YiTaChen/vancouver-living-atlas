// Centreline, heading vector and sidewalk offset (metres). These are entry
// points into normal free travel, so turns, camera and vehicles remain live.
export const streets = {
  gastown: ['Gastown · Water St', 1390, 185.33, 1, 0.275, -7.6, 'waterfront'],
  robson: ['Robson St · Bute', -86, -159.5, 1, 0.992, 9.6, 'downtown'],
  yaletown: ['Yaletown · Mainland', 490, 1209.5, 1, -1.015, -8.4, 'falsecreek'],
  granville: ['Granville St', 285, 828.6, 1, -1.015, 8.8, 'downtown'],
  chinatown: ['Chinatown · E Pender', 1751, 613.9, 1, 0.048, 9, 'downtown'],
  davie: ['West End · Davie', -743, 117.6, 1, 0.991, 10.8, 'english'],
  denman: ['Denman St', -898, -246, 1, -1.017, -8.5, 'english'],
  harbour: ['Coal Harbour · Cordova', 468, -343, 1, 0.454, 10.9, 'harbour'],
  island: ['Granville Island', -556, 1506, 1, 1.198, 4.4, 'falsecreek'],
  kits: ['Kitsilano · W 4th', -2101, 1982, 1, 0.022, -8.4, 'english'],
  village: ['Olympic Village', 1549, 1729, 0.03, -1, -5.9, 'science'],
  georgia: ['West Georgia St', 275, -47, 1, 0.992, 8.8, 'downtown'],
} as const;
export type StreetId = keyof typeof streets;
export type StreetVisit = { street: StreetId; trip: 'walk' | 'drive' };
export function streetLink(params: URLSearchParams): StreetVisit | undefined {
  const name = params.get('street');
  if (!name || !Object.hasOwn(streets, name)) return;
  return {
    street: name as StreetId,
    trip: params.get('trip') === 'drive' ? 'drive' : 'walk',
  };
}
