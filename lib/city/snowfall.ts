import * as T from 'three';
import type { CityEngine } from './engine';
import { libraryOpenPlaza, libraryWalkFoot } from './library-navigation';
import { CIVIC_LANDMARK_SITES } from './civic-landmark-sites';
import {
  LIBRARY_STOREY,
  libraryFloorY,
} from './assets/library-interior-layout';
import { project } from './geo';

const capacity = 20000;

// A depth-tested volume, wrapped in world space so flakes pass by the moving
// vehicle. The outer shell fades before recycling. No per-frame CPU uploads.
const vertexShader = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform float seconds, pixelScale, shelter, opacity;
varying float alpha;
void main() {
  float seed = fract(position.x * 163.7 + position.z * 27.1);
  float size = fract(position.y * 73.);
  float phase = seed * 6.283 + seconds * (.45 + size);
  vec3 wind = vec3(.48*seconds + .47*sin(phase), -seconds*(.83 + size*.89),
                   .19*seconds + .26*cos(phase*1.34));
  float span = seed < .36 ? 27. : 70.;
  vec3 offset = mod(position*span + wind - cameraPosition,span) - span*.5;
  vec3 view = mat3(viewMatrix)*offset;
  float distanceToEye = length(offset);
  float edge = 1.-smoothstep(.34,.5,distanceToEye/span);
  float nearFade = smoothstep(shelter,shelter+1.35,distanceToEye);
  float speck = pixelScale * (.016 + size*.043) / max(-view.z,1.);
  gl_PointSize = clamp(1.4 + speck,1.4,11.);
  gl_Position = projectionMatrix*vec4(view,1.);
  alpha = opacity * edge * nearFade * (.36+.56*size);
  #include <logdepthbuf_vertex>
}`;
const fragmentShader = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float night;
varying float alpha;
void main() {
  #include <logdepthbuf_fragment>
  vec2 p = gl_PointCoord*2.-1.;
  float a = alpha * (1.-smoothstep(.1,1.,dot(p,p)));
  gl_FragColor = vec4(mix(vec3(1.55,1.68,1.82),vec3(.63,.77,1.),night),a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const library = CIVIC_LANDMARK_SITES['central-library'].placement;
const [libraryX, libraryZ] = project([library.lon, library.lat]);
const terrace = library.baseY + libraryFloorY(9);

function insideLibrary(x: number, y: number, z: number) {
  // A null navigation result includes unsupported heights, even in flight
  // directly above the library. Bound the shelter by the real roof first.
  if (y >= terrace + LIBRARY_STOREY || libraryOpenPlaza(x, z)) return false;
  if (y >= terrace) {
    const localZ =
      (x - libraryX) * Math.sin(library.yaw) +
      (z - libraryZ) * Math.cos(library.yaw);
    // The ninth-floor glazing at -1.7 separates the rooms from the open deck.
    if (localZ > -1.7) return false;
  }
  return libraryWalkFoot(x, z, y) !== undefined;
}

function shelterRadius(city: CityEngine, { x, y, z }: T.Vector3) {
  if (city.skyTrainTravel?.underground) return 40;
  if (city.skyTrainTravel?.aboard || city.busVisit?.aboard) return 5;
  const station = city.skyTrainTravel?.stationSnowShelter;
  if (station) return station;
  if (!city.settings.buildings) return 0.45;
  const floor = city.interiors?.height(x, z);
  if ((floor !== undefined && y < floor + 18) || insideLibrary(x, y, z))
    return 40;
  return 0.45;
}

export class Snowfall {
  readonly flakes: T.Points<T.BufferGeometry, T.ShaderMaterial>;
  constructor() {
    const geometry = new T.BufferGeometry();
    const positions = new Float32Array(capacity * 3);
    let state = 6151;
    for (let i = 0; i < positions.length; i++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      positions[i] = state / 4294967296;
    }
    geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
    this.flakes = new T.Points(
      geometry,
      new T.ShaderMaterial({
        uniforms: {
          seconds: { value: 0 },
          pixelScale: { value: 0 },
          night: { value: 0 },
          shelter: { value: 0 },
          opacity: { value: 1 },
        },
        vertexShader,
        fragmentShader,
        depthWrite: false,
        transparent: true,
      }),
    );
    this.flakes.name = 'Falling snow';
    this.flakes.frustumCulled = false;
    this.flakes.renderOrder = 8;
    this.flakes.raycast = () => {};
  }
  update(
    city: CityEngine,
    camera: T.PerspectiveCamera,
    time: number,
    night: number,
  ) {
    const { flakes } = this;
    const amount = city.season.snow ? city.season.snowfall / 100 : 0;
    const height = camera.position.y;
    // Thin the nearby particles on a high map so landmarks stay legible.
    const map =
      city.settings.mode === 'orbit'
        ? T.MathUtils.smoothstep(height, 100, 1250)
        : 0;
    const shelter = amount ? shelterRadius(city, camera.position) : 0;
    flakes.visible = amount > 0 && shelter < 36 && (map > 0 || height < 2000);
    if (!flakes.visible) return;
    const budget = city.settings.quality === 'balanced' ? 0.72 : 1;
    flakes.geometry.setDrawRange(
      0,
      Math.ceil(capacity * amount * budget * (1 - 0.65 * map)),
    );
    const u = flakes.material.uniforms;
    u.shelter.value = shelter;
    u.seconds.value = time * 0.001;
    u.night.value = night;
    u.opacity.value = (1 - 0.52 * map) * (0.84 + 0.26 * amount);
    u.pixelScale.value =
      city.renderer.domElement.height *
      camera.projectionMatrix.elements[5] *
      0.5;
  }
  dispose() {
    this.flakes.removeFromParent();
    this.flakes.geometry.dispose();
    this.flakes.material.dispose();
  }
}
