export const streets = {
  walk: 'WATER ST',
  drive: 'ROBSON ST',
  boat: 'coal-harbour',
} as const;
export type Departure = keyof typeof streets | 'seaplane' | 'helicopter';
export type TripPhase =
  | 'map'
  | 'aim'
  | 'invalid'
  | 'valid'
  | 'pending'
  | 'moving';
