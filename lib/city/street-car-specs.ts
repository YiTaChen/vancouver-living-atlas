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
  /** Half of wheelbase. Axles sit at axleOffset ± axle on the Z axis. */
  axle: number;
  /** Signed offset of the wheelbase midpoint from the centre of the body. */
  axleOffset: number;
  /** Half of the track, measured to the tyre centre plane. */
  track: number;
  radius: number;
  cabin: readonly [number, number, number, number];
};
export const STREET_FLEET = [
  {
    id: 'hatch',
    name: 'Pip EV',
    kind: 'City hatch',
    paint: 0x13746f,
    speed: 37,
    acceleration: 9.1,
    handling: 1.21,
    mass: 1170,
    eyeHeight: 1.27,
    length: 3.79,
    width: 1.735,
    height: 1.475,
    belt: 0.889,
    axle: 1.235,
    axleOffset: -0.069,
    track: 0.749,
    radius: 0.309,
    cabin: [-1.686, -1.264, 0.318, 1.038],
  },
  {
    id: 'coupe',
    name: 'Solstice GT',
    kind: 'Touring coupé',
    paint: 0x173c83,
    speed: 58,
    acceleration: 11.4,
    handling: 1.1,
    mass: 1480,
    eyeHeight: 1.12,
    length: 4.635,
    width: 1.895,
    height: 1.307,
    belt: 0.867,
    axle: 1.381,
    axleOffset: 0.088,
    track: 0.815,
    radius: 0.349,
    cabin: [-1.978, -0.913, 0.015, 0.827],
  },
  {
    id: 'wagon',
    name: 'Alpine 5',
    kind: 'Estate',
    paint: 0x3b4f5d,
    speed: 46,
    acceleration: 8.2,
    handling: 0.98,
    mass: 1690,
    eyeHeight: 1.28,
    length: 4.786,
    width: 1.865,
    height: 1.485,
    belt: 0.918,
    axle: 1.43,
    axleOffset: 0.073,
    track: 0.804,
    radius: 0.342,
    cabin: [-2.148, -1.733, 0.292, 1.082],
  },
  {
    id: 'pickup',
    name: 'Boundary XL',
    kind: 'Pickup',
    paint: 0xa14328,
    speed: 41,
    acceleration: 7.2,
    handling: 0.84,
    mass: 2250,
    eyeHeight: 1.49,
    length: 4.8,
    width: 1.917,
    height: 1.758,
    belt: 1.138,
    axle: 1.475,
    axleOffset: 0.104,
    track: 0.817,
    radius: 0.392,
    cabin: [-0.854, -0.711, 0.445, 1.044],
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
    length: 4.78,
    width: 1.921,
    height: 2.042,
    belt: 1.122,
    axle: 1.517,
    axleOffset: 0.055,
    track: 0.835,
    radius: 0.356,
    cabin: [-2.261, -2.128, 0.959, 1.756],
  },
  {
    id: 'sport',
    name: 'Strait S',
    kind: 'Mid-engine sport',
    paint: 0xf8570e,
    speed: 68,
    acceleration: 13.5,
    handling: 1.16,
    mass: 1320,
    eyeHeight: 1.015,
    length: 4.586,
    width: 1.984,
    height: 1.182,
    belt: 0.817,
    axle: 1.346,
    axleOffset: -0.061,
    track: 0.854,
    radius: 0.352,
    cabin: [-1.642, -0.567, 0.306, 1.238],
  },
  {
    id: 'rally',
    name: 'Gravel RX',
    kind: 'Rally',
    paint: 0x215099,
    speed: 52,
    acceleration: 11.7,
    handling: 1.18,
    mass: 1290,
    eyeHeight: 1.26,
    length: 4.138,
    width: 1.825,
    height: 1.439,
    belt: 0.921,
    axle: 1.299,
    axleOffset: -0.081,
    track: 0.784,
    radius: 0.339,
    cabin: [-1.792, -1.343, 0.257, 1.028],
  },
  {
    id: 'suv',
    name: 'Summit 4',
    kind: 'Trail 4×4',
    paint: 0x425543,
    speed: 39,
    acceleration: 7.6,
    handling: 0.88,
    mass: 2040,
    eyeHeight: 1.6,
    length: 4.565,
    width: 1.922,
    height: 1.823,
    belt: 1.114,
    axle: 1.425,
    axleOffset: 0.041,
    track: 0.824,
    radius: 0.402,
    cabin: [-2.092, -1.948, 0.439, 0.963],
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
    length: 4.682,
    width: 1.829,
    height: 1.521,
    belt: 0.938,
    axle: 1.412,
    axleOffset: 0.024,
    track: 0.794,
    radius: 0.335,
    cabin: [-1.806, -1.109, 0.353, 1.133],
  },
  {
    id: 'muscle',
    name: 'Ember 72',
    kind: 'Classic muscle',
    paint: 0x871b27,
    speed: 55,
    acceleration: 10.6,
    handling: 0.92,
    mass: 1790,
    eyeHeight: 1.13,
    length: 4.793,
    width: 1.935,
    height: 1.332,
    belt: 0.903,
    axle: 1.394,
    axleOffset: 0.124,
    track: 0.833,
    radius: 0.36,
    cabin: [-1.891, -0.971, 0.029, 0.633],
  },
  {
    id: 'camper',
    name: 'Tideway',
    kind: 'Surf camper',
    paint: 0x228e95,
    speed: 32,
    acceleration: 5.9,
    handling: 0.8,
    mass: 2340,
    eyeHeight: 1.54,
    length: 4.693,
    width: 1.892,
    height: 1.961,
    belt: 1.087,
    axle: 1.495,
    axleOffset: -0.044,
    track: 0.822,
    radius: 0.351,
    cabin: [-2.18, -1.953, 1.157, 1.841],
  },
  {
    id: 'sedan',
    name: 'Cove L',
    kind: 'Executive saloon',
    paint: 0x566279,
    speed: 49,
    acceleration: 9.2,
    handling: 1,
    mass: 1660,
    eyeHeight: 1.22,
    length: 4.797,
    width: 1.884,
    height: 1.431,
    belt: 0.916,
    axle: 1.46,
    axleOffset: 0.085,
    track: 0.808,
    radius: 0.353,
    cabin: [-1.813, -1.023, 0.278, 1.02],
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
    length: 4.78,
    width: 1.91,
    height: 1.54,
    belt: 0.957,
    axle: 1.444,
    axleOffset: 0.059,
    track: 0.821,
    radius: 0.357,
    cabin: [-1.746, -1.126, 0.436, 1.074],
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
  // Drop the lens with the nose so the top of the projector clears the hood.
  const headY =
    spec.belt -
    (spec.id === 'sport' ? 0.27 : spec.id === 'coupe' ? 0.232 : 0.216);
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
