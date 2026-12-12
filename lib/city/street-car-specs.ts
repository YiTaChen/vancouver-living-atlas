/**
 * Original designs for the Atlas. Metres, kilograms, m/s, m/s².
 * Keep the largest chassis inside the drive controller's 4.8 × 2 m envelope.
 * The cabin spans four longitudinal stations, from rear glass base to windscreen base.
 */
type Spec = {
  id: string;
  name: string;
  kind: string;
  paint: number;
  speed: number;
  acceleration: number;
  handling: number;
  mass: number;
  eyeHeight: number;
  length: number;
  width: number;
  height: number;
  belt: number;
  axle: number;
  radius: number;
  cabin: readonly [number, number, number, number];
};
export const STREET_FLEET = [
  {
    id: 'hatch',
    name: 'Pip EV',
    kind: 'City hatch',
    paint: 0x26b9ae,
    speed: 37,
    acceleration: 9.1,
    handling: 1.21,
    mass: 1170,
    eyeHeight: 1.27,
    length: 3.58,
    width: 1.72,
    height: 1.52,
    belt: 0.93,
    axle: 1.13,
    radius: 0.295,
    cabin: [-1.54, -1.28, 0.47, 1.14],
  },
  {
    id: 'coupe',
    name: 'Solstice GT',
    kind: 'Touring coupé',
    paint: 0x274bc9,
    speed: 58,
    acceleration: 11.4,
    handling: 1.1,
    mass: 1480,
    eyeHeight: 1.12,
    length: 4.46,
    width: 1.87,
    height: 1.34,
    belt: 0.895,
    axle: 1.34,
    radius: 0.33,
    cabin: [-1.83, -0.96, 0.14, 0.91],
  },
  {
    id: 'wagon',
    name: 'Alpine 5',
    kind: 'Estate',
    paint: 0x596c80,
    speed: 46,
    acceleration: 8.2,
    handling: 0.98,
    mass: 1690,
    eyeHeight: 1.28,
    length: 4.72,
    width: 1.89,
    height: 1.54,
    belt: 0.98,
    axle: 1.42,
    radius: 0.34,
    cabin: [-2.16, -1.89, 0.55, 1.23],
  },
  {
    id: 'pickup',
    name: 'Boundary XL',
    kind: 'Pickup',
    paint: 0xb8522c,
    speed: 41,
    acceleration: 7.2,
    handling: 0.84,
    mass: 2250,
    eyeHeight: 1.49,
    length: 4.75,
    width: 1.97,
    height: 1.79,
    belt: 1.13,
    axle: 1.51,
    radius: 0.397,
    cabin: [-0.43, -0.35, 0.72, 1.19],
  },
  {
    id: 'van',
    name: 'Parcel One',
    kind: 'Delivery van',
    paint: 0xe5e6de,
    speed: 34,
    acceleration: 6.5,
    handling: 0.79,
    mass: 2180,
    eyeHeight: 1.57,
    length: 4.72,
    width: 1.97,
    height: 2.23,
    belt: 1.15,
    axle: 1.45,
    radius: 0.355,
    cabin: [-2.25, -2.18, 1.27, 1.91],
  },
  {
    id: 'sport',
    name: 'Strait S',
    kind: 'Mid-engine sport',
    paint: 0xff6628,
    speed: 68,
    acceleration: 13.5,
    handling: 1.16,
    mass: 1320,
    eyeHeight: 1.015,
    length: 4.36,
    width: 1.96,
    height: 1.235,
    belt: 0.85,
    axle: 1.37,
    radius: 0.328,
    cabin: [-1.48, -0.68, 0.36, 1.22],
  },
  {
    id: 'rally',
    name: 'Gravel RX',
    kind: 'Rally',
    paint: 0x3368bb,
    speed: 52,
    acceleration: 11.7,
    handling: 1.18,
    mass: 1290,
    eyeHeight: 1.26,
    length: 4.07,
    width: 1.84,
    height: 1.495,
    belt: 0.97,
    axle: 1.27,
    radius: 0.342,
    cabin: [-1.76, -1.43, 0.47, 1.07],
  },
  {
    id: 'suv',
    name: 'Summit 4',
    kind: 'Trail 4×4',
    paint: 0x5f7653,
    speed: 39,
    acceleration: 7.6,
    handling: 0.88,
    mass: 2040,
    eyeHeight: 1.6,
    length: 4.29,
    width: 1.95,
    height: 1.89,
    belt: 1.135,
    axle: 1.33,
    radius: 0.401,
    cabin: [-1.94, -1.88, 0.63, 1.03],
  },
  {
    id: 'taxi',
    name: 'Beacon Cab',
    kind: 'Taxi',
    paint: 0xffbc20,
    speed: 43,
    acceleration: 8.6,
    handling: 1.03,
    mass: 1580,
    eyeHeight: 1.35,
    length: 4.61,
    width: 1.86,
    height: 1.59,
    belt: 1.0,
    axle: 1.39,
    radius: 0.335,
    cabin: [-1.8, -1.21, 0.49, 1.13],
  },
  {
    id: 'muscle',
    name: 'Ember 72',
    kind: 'Classic muscle',
    paint: 0x96212c,
    speed: 55,
    acceleration: 10.6,
    handling: 0.92,
    mass: 1790,
    eyeHeight: 1.13,
    length: 4.74,
    width: 1.94,
    height: 1.39,
    belt: 0.925,
    axle: 1.41,
    radius: 0.344,
    cabin: [-1.84, -1.02, 0.14, 0.69],
  },
  {
    id: 'camper',
    name: 'Tideway',
    kind: 'Surf camper',
    paint: 0x40a8b7,
    speed: 32,
    acceleration: 5.9,
    handling: 0.8,
    mass: 2340,
    eyeHeight: 1.54,
    length: 4.52,
    width: 1.91,
    height: 1.99,
    belt: 1.13,
    axle: 1.39,
    radius: 0.346,
    cabin: [-2.13, -1.96, 1.43, 1.94],
  },
  {
    id: 'sedan',
    name: 'Cove L',
    kind: 'Executive saloon',
    paint: 0x667894,
    speed: 49,
    acceleration: 9.2,
    handling: 1,
    mass: 1660,
    eyeHeight: 1.22,
    length: 4.71,
    width: 1.9,
    height: 1.46,
    belt: 0.94,
    axle: 1.435,
    radius: 0.33,
    cabin: [-1.72, -1.1, 0.53, 1.16],
  },
  {
    id: 'patrol',
    name: 'Harbour Unit',
    kind: 'Patrol',
    paint: 0x192d40,
    speed: 57,
    acceleration: 11,
    handling: 1.07,
    mass: 1850,
    eyeHeight: 1.31,
    length: 4.69,
    width: 1.91,
    height: 1.54,
    belt: 0.997,
    axle: 1.41,
    radius: 0.348,
    cabin: [-1.6, -1.18, 0.49, 1.17],
  },
] as const satisfies readonly Spec[];

export type StreetCarId = (typeof STREET_FLEET)[number]['id'];
export type StreetCarSpec = Spec & { id: StreetCarId };
const byId = new Map<StreetCarId, StreetCarSpec>(
  STREET_FLEET.map((spec) => [spec.id, spec]),
);
export function streetCar(id: StreetCarId): StreetCarSpec {
  const found = byId.get(id);
  if (!found) throw new RangeError('Unknown street car: ' + id);
  return found;
}

/** Dimensions are shared by the visible lenses and the existing night light pool. */
export function streetLights(spec: StreetCarSpec) {
  const z = spec.length / 2 + 0.022;
  const headY = spec.belt - (spec.id === 'sport' ? 0.24 : 0.19);
  const lens = spec.id === 'sport' || spec.id === 'coupe' ? 0.079 : 0.12;
  return {
    head: [spec.width * 0.312, headY, z, spec.width * 0.174, lens] as const,
    tail: [
      spec.width * 0.328,
      spec.belt - 0.164,
      -z,
      spec.width * 0.152,
      lens,
    ] as const,
    spillLength: 11,
    spillWidth: 4.4,
  };
}
export type StreetLights = ReturnType<typeof streetLights>;
