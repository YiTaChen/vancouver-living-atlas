import * as THREE from 'three';
import type { CityEngine } from '../engine';
import type { GroundSurfaceIndex } from '../ground-surface';
import type { TravelSurfaceIndex } from '../travel-surfaces';

type Navigation = NonNullable<CityEngine['navigation']>;
type Contact = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
const up = new THREE.Vector3(0, 1, 0);
const margin = 0.56;

// The pilot's single plane already provides world-space fading and local UVs.
// Its alpha modulates a feathered underbody; tyre cores remain dark even at the
// edge of the Robson mask. All distances are in metres, across every chassis.
const contact = `
vec2 footprint = abs((vAtlasContactUv - .5) * (2. * atlasBody.xy + ${(margin * 2).toFixed(2)}));
vec2 corner = footprint - atlasBody.xy * vec2(.9, .88) + .34;
float bodyGap = length(max(corner, vec2(0.))) + min(max(corner.x, corner.y), 0.) - .34;
float underside = 1. - smoothstep(-.35, .54, bodyGap);
float axle = vAtlasContactUv.y < .5 ? atlasBody.z : atlasBody.w;
vec2 tyreGap = abs(footprint - vec2(atlasTrack, axle));
float tyre = 1. - smoothstep(.12, 1., length(tyreGap / vec2(.34, .45)));
float wheelCore = 1. - smoothstep(.0, .135, length(max(tyreGap - vec2(.076, .043), vec2(0.))));
diffuseColor.a = min(.92, underside * (.32 + diffuseColor.a) + .34 * tyre + .47 * wheelCore);
diffuseColor.rgb *= .23;
`;

function install(car: THREE.Group) {
  const mesh = car.children.find(
    (o): o is Contact =>
      o instanceof THREE.Mesh &&
      o.geometry instanceof THREE.PlaneGeometry &&
      o.material instanceof THREE.MeshBasicMaterial &&
      o.material
        .customProgramCacheKey()
        .includes('/robson-burrard-contact-shadow-v1'),
  );
  if (!mesh) return;
  const m = mesh.material,
    body = new THREE.Vector4(),
    track = { value: 0 };
  const position = mesh.position.clone(),
    scale = mesh.scale.clone(),
    visible = mesh.visible;
  // oxlint-disable-next-line typescript/unbound-method
  const compile = m.onBeforeCompile;
  // oxlint-disable-next-line typescript/unbound-method
  const key = m.customProgramCacheKey;
  m.onBeforeCompile = (shader, renderer) => {
    compile.call(m, shader, renderer);
    shader.uniforms.atlasBody = { value: body };
    shader.uniforms.atlasTrack = track;
    shader.fragmentShader =
      'uniform vec4 atlasBody; uniform float atlasTrack;\n' +
      shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        contact + '\n#include <alphatest_fragment>',
      );
  };
  m.customProgramCacheKey = () => key.call(m) + '/wheel-contact-v1';
  m.needsUpdate = true;
  const state = {
    mesh,
    body,
    track,
    car,
    auto: car.matrixAutoUpdate,
    pose: new THREE.Matrix4(),
    tilt: new THREE.Quaternion(),
    normal: new THREE.Vector3(),
    last: new THREE.Vector3(),
    model: null as THREE.Group | null,
    yaw: NaN,
    surface: '',
    id: undefined as string | undefined,
    layer: undefined as number | undefined,
    restore() {
      reset(state);
      mesh.visible = visible;
      mesh.position.copy(position);
      mesh.scale.copy(scale);
      m.onBeforeCompile = compile;
      m.customProgramCacheKey = key;
      m.needsUpdate = true;
    },
  };
  installed.set(car, state);
  return state;
}
type State = NonNullable<ReturnType<typeof install>>;
const installed = new WeakMap<THREE.Group, State>();
function reset(state: State) {
  if (state.model) {
    state.car.matrixAutoUpdate = state.auto;
    state.car.updateMatrix();
    state.model = null;
  }
  state.mesh.visible = false;
}

function floor(
  city: CityEngine,
  n: Navigation,
  x: number,
  z: number,
): number | undefined {
  if (n.surface === 'bridge') {
    if (!n.surfaceId) return n.reachableDeck(x, z);
    const index = city.data.travelSurfaces as TravelSurfaceIndex | undefined;
    return index
      ?.lookup(x, z)
      .find(
        (hit) =>
          hit.surfaceId === n.surfaceId &&
          hit.layer === n.surfaceLayer &&
          hit.allowedModes.includes('drive'),
      )?.y;
  }
  const roads = city.data.roadSurface as GroundSurfaceIndex | undefined;
  return (
    roads?.sample(x, z, n.car.position.y) ??
    n.groundSurface?.sample(x, z, n.car.position.y) ??
    city.elevation(x, z)
  );
}

/** Fit a rigid contact plane through the four wheel patches on the current
 * floor. Navigation intentionally keeps a 20 cm clearance on roads; only the
 * rendered chassis and the existing shadow move, never the camera or hit box. */
export function updateVehicleGrounding(city: CityEngine) {
  const n = city.navigation;
  if (!n?.car) return;
  let state = installed.get(n.car);
  if (
    city.settings.mode !== 'drive' ||
    n.mode !== 'drive' ||
    !n.car.visible ||
    n.surface === 'water'
  ) {
    if (state?.model) reset(state);
    return;
  }
  const street = n.streetVehicle,
    classic = n.carModel === 'classic';
  const model =
    street?.model.group ?? (classic ? n.classicCar : n.roadster.group);
  state ??= install(n.car);
  if (!state) return;
  const { mesh, body, track, normal, last } = state,
    origin = n.car.position,
    yaw = n.car.rotation.y;
  if (state.model !== model) {
    reset(state);
    const spec = street?.profile;
    if (spec) {
      body.set(
        spec.width / 2,
        spec.length / 2,
        spec.axle + spec.axleOffset,
        spec.axle - spec.axleOffset,
      );
    } else body.set(0.97, classic ? 2.395 : 2.285, classic ? 1.35 : 1.38, 1.4);
    track.value = spec?.track ?? (classic ? 0.841 : 0.837);
    const { width, height } = mesh.geometry.parameters;
    mesh.scale.set(
      ((body.x + margin) * 2) / width,
      ((body.y + margin) * 2) / height,
      1,
    );
  } else if (
    last.equals(origin) &&
    yaw === state.yaw &&
    n.surface === state.surface &&
    n.surfaceId === state.id &&
    n.surfaceLayer === state.layer
  )
    return;
  const centre = floor(city, n, origin.x, origin.z);
  if (
    centre === undefined ||
    !Number.isFinite(centre) ||
    Math.abs(centre - origin.y) > 1.6
  ) {
    reset(state);
    return;
  }
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const sample = (x: number, z: number) => {
    const y = floor(
      city,
      n,
      origin.x + c * x + s * z,
      origin.z - s * x + c * z,
    );
    // Keep missing shoulders and a different storey out of the fit.
    return y !== undefined && Math.abs(y - centre) < 0.6 ? y : centre;
  };
  const half = track.value,
    fl = sample(-half, body.z),
    fr = sample(half, body.z),
    rl = sample(-half, -body.w),
    rr = sample(half, -body.w);
  const bank = (fr - fl + rr - rl) / (4 * half),
    grade = (fl + fr - rl - rr) / (2 * (body.z + body.w));
  normal
    .set(
      -THREE.MathUtils.clamp(bank, -0.26, 0.26),
      1,
      -THREE.MathUtils.clamp(grade, -0.32, 0.32),
    )
    .normalize();
  const y = (fl + fr) / 2 - grade * body.z - origin.y;
  // A single render transform keeps root-local scrape decals aligned when
  // the grade changes. Navigation still owns the unmodified position and yaw.
  const clearance = !street && !classic ? 0.01 : 0;
  state.tilt.setFromUnitVectors(up, normal);
  state.pose
    .makeRotationFromQuaternion(state.tilt)
    .setPosition(0, y - clearance, 0);
  n.car.matrixAutoUpdate = false;
  n.car.updateMatrix();
  n.car.matrix.multiply(state.pose);
  mesh.position.y = clearance + 0.032;
  mesh.visible = true;
  last.copy(origin);
  state.model = model;
  state.yaw = yaw;
  state.surface = n.surface;
  state.id = n.surfaceId;
  state.layer = n.surfaceLayer;
}

export function disposeVehicleGrounding(city: CityEngine) {
  const car = city.navigation?.car;
  if (!car) return;
  installed.get(car)?.restore();
  installed.delete(car);
}
