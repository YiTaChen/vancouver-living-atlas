import * as THREE from 'three';
import type { RuntimeStationData, StationFloor } from './skytrain-stations';
import { buildWalkingSignMesh, walkingSignAt } from './skytrain-walking-signs';

type Axis = '+x' | '-x' | '+z' | '-z';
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
  incoming: Axis;
  onward: Axis;
}
function landing(
  floor: string,
  x: number,
  z: number,
  incoming: Axis,
  onward: Axis,
): Landing {
  return { floor, x, z, incoming, onward };
}
interface SignBank {
  line: string;
  street: string;
  landings: Landing[];
  platforms: { floor: string; exitX: number; exitZ: number }[];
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
      platforms: [{ floor: 'waterfront-canada', exitX: 0.94, exitZ: 0.68 }],
    },
  ],
  burrard: [
    {
      line: 'Expo Line',
      street: 'Burrard / Dunsmuir',
      landings: [
        landing('burrard-ticket-atrium', 0.42, 0.52, '-z', '+x'),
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
        { floor: 'granville-upper', exitX: 0, exitZ: 0.3 },
        { floor: 'granville-lower', exitX: 0, exitZ: 0.3 },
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
      const approach = axes[incoming],
        leaving = axes[onward];
      signs.push(
        walkingSignAt(
          at.clone().addScaledVector(approach, -0.45),
          approach,
          leaving,
          false,
        ),
      );
      signs.push(
        walkingSignAt(
          at.clone().addScaledVector(leaving, 0.45),
          leaving.clone().negate(),
          approach.clone().negate(),
          true,
        ),
      );
    }
    for (const { floor, exitX, exitZ } of bank.platforms) {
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
        const at = centre.clone();
        at[along] = b.min[along] + (size[along] * (i + 0.5)) / repeats;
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
              at.clone().addScaledVector(approach, -0.24),
              approach,
              towardExit,
              true,
              false,
            ),
          );
        }
        if (Math.abs(towardExit[along]) > 0.9)
          signs.push(walkingSignAt(at, towardExit, towardExit, true, false));
      }
    }
    return { line: bank.line, street: bank.street, signs };
  });
}

export function buildConcourseSigns(
  data: RuntimeStationData,
  cutaway: THREE.Plane,
) {
  return concourseSignLayouts(data).map((layout) =>
    buildWalkingSignMesh(layout, cutaway),
  );
}
