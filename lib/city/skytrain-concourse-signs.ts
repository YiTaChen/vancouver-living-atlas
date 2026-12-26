import * as THREE from 'three';
import type { RuntimeStationData, StationFloor } from './skytrain-stations';
import { triangleHeight } from './skytrain-station-floor';
import {
  buildWalkingSignMesh,
  stationSignSupports,
  walkingSignAt,
} from './skytrain-walking-signs';

type Axis = '+x' | '-x' | '+z' | '-z';
type Heading = Axis | [number, number];
const axes: Record<Axis, THREE.Vector3> = {
  '+x': new THREE.Vector3(1, 0, 0),
  '-x': new THREE.Vector3(-1, 0, 0),
  '+z': new THREE.Vector3(0, 0, 1),
  '-z': new THREE.Vector3(0, 0, -1),
};

interface Landing {
  floor: string;
  x: number;
  z: number;
  incoming: Heading;
  onward: Heading;
}
function landing(
  floor: string,
  x: number,
  z: number,
  incoming: Heading,
  onward: Heading,
): Landing {
  return { floor, x, z, incoming, onward };
}
interface SignBank {
  line: string;
  street: string;
  landings: Landing[];
  platforms: {
    floor: string;
    exitX: number;
    exitZ: number;
    span?: [number, number];
  }[];
}

// Each pair of faces belongs to an actual architectural decision point.
// Coordinates are fractions of the named floor in the station-local X/Z frame.
const banks: Partial<Record<RuntimeStationData['id'], SignBank[]>> = {
  waterfront: [
    {
      line: 'Expo Line',
      street: 'Howe Street',
      landings: [
        landing('waterfront-howe-middle-west-0', 0.72, 0.42, '+x', '+x'),
        landing('waterfront-howe-middle-junction', 0.51, 0.43, '+x', '-z'),
        landing('waterfront-howe-paid-hall-0', 0.57, 0.58, '-z', '-z'),
        landing('waterfront-howe-platform-tunnel-0', 0.5, 0.48, '-z', '-z'),
      ],
      platforms: [{ floor: 'waterfront-expo', exitX: 0.5, exitZ: 1 }],
    },
    {
      line: 'Canada Line',
      street: 'Granville Street',
      landings: [
        landing(
          'waterfront-granville-stairs-lower-landing',
          0.5,
          0.54,
          '-x',
          '-z',
        ),
        landing('waterfront-canada-south-approach-0', 0.49, 0.25, '-z', '-x'),
      ],
      platforms: [
        {
          floor: 'waterfront-canada',
          exitX: 0.94,
          exitZ: 0.68,
          span: [0.5, 1],
        },
      ],
    },
    {
      line: 'Canada Line',
      street: 'Cordova Street',
      landings: [
        // The north stairs lead under Cordova to the heritage lobby. Pass
        // through the middle gate opening into the angled passage beside it.
        landing(
          'waterfront-canada-north-concourse',
          0.14,
          0.47,
          [1, 0.24],
          [1, 0.24],
        ),
        landing(
          'waterfront-canada-north-concourse',
          0.56,
          0.6,
          [1, 0.24],
          [1, 0.32],
        ),
        landing(
          'waterfront-under-cordova-passage-3',
          0.5,
          0.5,
          [1, 0.27],
          [1, 0.27],
        ),
        landing(
          'waterfront-under-cordova-passage-2',
          0.5,
          0.5,
          [1, 0.33],
          [1, 0.33],
        ),
        landing(
          'waterfront-under-cordova-passage-1',
          0.21,
          0.25,
          [-0.26, 1],
          [1, 0.6],
        ),
        landing(
          'waterfront-under-cordova-passage-0',
          0.5,
          0.5,
          [-0.26, 1],
          [-0.26, 1],
        ),
        landing(
          'waterfront-canada-lobby-full-bank-lower-landing',
          0.5,
          0.5,
          [-0.28, 1],
          [-0.28, 1],
        ),
        landing(
          'waterfront-heritage-hall',
          0.5,
          0.92,
          [-0.72, 0.7],
          [-0.28, 1],
        ),
        landing(
          'waterfront-heritage-hall',
          0.68,
          0.77,
          [-1, 0.1],
          [-0.72, 0.7],
        ),
      ],
      platforms: [
        {
          floor: 'waterfront-canada',
          exitX: 0.04,
          exitZ: 0.33,
          span: [0, 0.5],
        },
      ],
    },
  ],
  burrard: [
    {
      line: 'Expo Line',
      street: 'Burrard / Dunsmuir',
      landings: [
        landing('burrard-street-plaza', 0.5, 0.71, '-z', '-z'),
        landing('burrard-ticket-atrium', 0.42, 0.52, '-z', '+x'),
        // A rider leaving either outside escalator lane can already be past
        // the bank's first sign. Keep the plaza stairs marked across the hall,
        // before the brightly lit side passage comes into view.
        landing('burrard-ticket-atrium', 0.69, 0.53, '+x', '+x'),
        landing('burrard-ticket-atrium', 0.88, 0.62, '+x', '+x'),
        landing('burrard-upper-hub', 0.5, 0.48, '+x', '+z'),
        landing('burrard-lower-hub', 0.62, 0.9, '+z', '+x'),
      ],
      platforms: [
        { floor: 'burrard-upper', exitX: 0.3, exitZ: 0 },
        { floor: 'burrard-lower', exitX: 0, exitZ: 0.17 },
      ],
    },
  ],
  granville: [
    {
      line: 'Expo Line',
      street: 'Dunsmuir Street',
      landings: [
        landing('granville-dunsmuir-street-hall', 0.4, 0.54, '-x', '-x'),
        landing('granville-dunsmuir-entry-lower-hall', 0.12, 0.25, '-x', '-z'),
        landing('granville-dunsmuir-bank-top-hall', 0.17, 0.45, '-z', '+x'),
        landing('granville-dunsmuir-bank-top-hall', 0.68, 0.38, '+x', '+z'),
        landing('granville-dunsmuir-lower-hub', 0.09, 0.4, '-x', '+z'),
        landing('granville-dunsmuir-lower-hub', 0.09, 0.54, '+z', '+x'),
      ],
      platforms: [
        { floor: 'granville-upper', exitX: 0, exitZ: 0.3, span: [0.23, 1] },
        { floor: 'granville-lower', exitX: 0, exitZ: 0.3, span: [0.23, 1] },
      ],
    },
    {
      line: 'Expo Line',
      street: 'Granville Street',
      landings: [
        landing('granville-mall-entrance', 0.5, 0.12, '+z', '+z'),
        landing('granville-mall-entrance', 0.5, 0.86, '+z', '+x'),
        landing('granville-bay-bottom-landing', 0.48, 0.49, '+x', '-z'),
        landing('granville-original-mall-passage', 0.5, 0.19, '-z', '-z'),
        landing('granville-original-mall-crosspassage', 0.04, 0.52, '-z', '+x'),
        landing('granville-original-mall-crosspassage', 0.52, 0.52, '+x', '+x'),
        landing('granville-original-ticket-hall', 0.3, 0.5, '+x', '+z'),
        landing('granville-upper-hub', 0.5, 0.43, '+z', '+x'),
        landing('granville-lower-hub', 0.13, 0.48, '-x', '+x'),
        landing('granville-lower-hub', 0.82, 0.45, '+x', '+x'),
      ],
      platforms: [
        { floor: 'granville-upper', exitX: 0, exitZ: 0.15, span: [0, 0.23] },
        { floor: 'granville-lower', exitX: 0, exitZ: 0.15, span: [0, 0.23] },
      ],
    },
  ],
  'stadium-chinatown': [
    {
      line: 'Expo Line',
      street: 'Beatty Street',
      landings: [
        landing('stadium-main-concourse', 0.5, 0.48, '+z', '+z'),
        landing('stadium-west-platform-approach', 0.5, 0.5, '+z', '+z'),
      ],
      platforms: [{ floor: 'stadium-expo', exitX: 0.5, exitZ: 0 }],
    },
  ],
  'yaletown-roundhouse': [
    {
      line: 'Canada Line',
      street: 'Davie / Mainland',
      landings: [
        landing('yaletown-entry-turn-landing', 0.55, 0.45, '+x', '+z'),
        landing('yaletown-entry-turn-landing', 0.55, 0.72, '+z', '-x'),
        landing('yaletown-unpaid-concourse', 0.47, 0.51, '-x', '-x'),
        landing('yaletown-paid-north-landing', 0.84, 0.78, '-z', '-x'),
        landing('yaletown-paid-north-landing', 0.56, 0.78, '-x', '+z'),
      ],
      platforms: [{ floor: 'yaletown-canada', exitX: 0.6, exitZ: 0.54 }],
    },
  ],
};

function floorBounds(floor: StationFloor) {
  return new THREE.Box3().setFromPoints(
    floor.vertices.map((p) => new THREE.Vector3(...p)),
  );
}

function horizontalDirection(heading: Heading) {
  return typeof heading === 'string'
    ? axes[heading]
    : new THREE.Vector3(heading[0], 0, heading[1]).normalize();
}

export function concourseSignLayouts(data: RuntimeStationData) {
  const floors = new Map(data.floors.map((f) => [f.id, f]));
  return (banks[data.id] ?? []).map((bank) => {
    const signs: ReturnType<typeof walkingSignAt>[] = [];
    for (const { floor, x, z, incoming, onward } of bank.landings) {
      const slab = floors.get(floor);
      if (!slab) continue;
      const bounds = floorBounds(slab);
      const at = new THREE.Vector3().lerpVectors(bounds.min, bounds.max, 0.5);
      at.x = THREE.MathUtils.lerp(bounds.min.x, bounds.max.x, x);
      at.z = THREE.MathUtils.lerp(bounds.min.z, bounds.max.z, z);
      const approach = horizontalDirection(incoming),
        leaving = horizontalDirection(onward);
      const inbound = at.clone().addScaledVector(approach, -0.45);
      const outbound = at.clone().addScaledVector(leaving, 0.45);
      // The painted arrow belongs on the local plane of a sloping corridor.
      // The centre elevation of its bounds can be well above the surface
      // at an angled corner.
      inbound.y = triangleHeight(inbound.x, inbound.z, slab) ?? inbound.y;
      outbound.y = triangleHeight(outbound.x, outbound.z, slab) ?? outbound.y;
      signs.push(walkingSignAt(inbound, approach, leaving, false));
      signs.push(
        walkingSignAt(
          outbound,
          leaving.clone().negate(),
          approach.clone().negate(),
          true,
        ),
      );
    }
    for (const { floor, exitX, exitZ, span = [0, 1] } of bank.platforms) {
      const platform = floors.get(floor);
      if (!platform) continue;
      const b = floorBounds(platform),
        size = b.getSize(new THREE.Vector3());
      const centre = b.getCenter(new THREE.Vector3());
      const along = size.x > size.z ? 'x' : 'z',
        across = along === 'x' ? 'z' : 'x';
      const exit = new THREE.Vector3(
        THREE.MathUtils.lerp(b.min.x, b.max.x, exitX),
        centre.y,
        THREE.MathUtils.lerp(b.min.z, b.max.z, exitZ),
      );
      const repeats = Math.max(1, Math.ceil(size[along] / 17));
      for (let i = 0; i < repeats; i++) {
        const fraction = (i + 0.5) / repeats;
        if (fraction < span[0] || fraction >= span[1]) continue;
        const at = centre.clone();
        at[along] = b.min[along] + size[along] * fraction;
        // At the centre of Yaletown the permanent Davie Street sign already
        // spans the stair mouth. Leave it clear of the alighting face pair.
        if (floor === 'yaletown-canada' && Math.abs(at.z - centre.z) < 1)
          continue;
        const towardExit = new THREE.Vector3();
        if (Math.abs(exit[along] - at[along]) > 3)
          towardExit[along] = Math.sign(exit[along] - at[along]);
        else {
          towardExit.copy(exit).sub(at).setY(0).normalize();
          if (towardExit.lengthSq() < 0.01) continue;
        }
        for (const side of [-1, 1]) {
          const approach = new THREE.Vector3();
          approach[across] = side;
          signs.push(
            walkingSignAt(
              at.clone().addScaledVector(approach, -1.02),
              approach,
              towardExit,
              true,
              false,
            ),
          );
        }
        if (Math.abs(towardExit[along]) > 0.9)
          signs.push(
            walkingSignAt(
              at.clone().addScaledVector(towardExit, -1.02),
              towardExit,
              towardExit,
              true,
              false,
            ),
          );
      }
    }
    return { line: bank.line, street: bank.street, signs };
  });
}

export function buildConcourseSigns(
  data: RuntimeStationData,
  cutaway: THREE.Plane,
) {
  const support = stationSignSupports(data);
  return concourseSignLayouts(data).map((layout) =>
    buildWalkingSignMesh(layout, cutaway, support),
  );
}
