import shadows from './street-shadow.json';
import { equipment } from './street-trim';
import * as THREE from 'three';
import type { StreetCarSpec } from '../street-car-specs';
import {
  type Detail,
  type P,
  Panels,
  metal,
  satin,
  trim,
  rubber,
  gold,
} from './street-panels';
import { Coachwork } from './street-shell';
import { canopy } from './street-canopy';
import { fascia } from './street-fascia';
export { buildStreetWheel } from './street-wheel';

/** All faces carry their surface finish. Only one material is needed for an
 * entire NPC fleet, including separately coloured high-gloss and matt parts. */
export function applyStreetFinish(material: THREE.MeshStandardMaterial) {
  // oxlint-disable-next-line typescript/unbound-method
  const previous = material.onBeforeCompile;
  // oxlint-disable-next-line typescript/unbound-method
  const previousKey = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 fleetFinish; varying vec2 vFleetSurface;',
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
#ifdef USE_INSTANCING_COLOR
  vColor.rgb = mix(color.rgb, vColor.rgb, fleetFinish.x);
#endif
vFleetSurface = fleetFinish.yz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <opaque_fragment>',
        `// Soft, sky-facing clearcoat lobes. Use the current scene illumination
         // as the source so glass never turns into a glowing panel at night.
         vec3 fleetEye = normalize(vViewPosition);
         vec3 fleetRay = inverseTransformDirection(reflect(-fleetEye,normal),viewMatrix);
         float fleetRim = pow(1.0-clamp(dot(normal,fleetEye),0.,1.),3.);
         float fleetGloss = 1.-smoothstep(.22,.45,vFleetSurface.x);
         float fleetGlass = 1.-smoothstep(.11,.14,vFleetSurface.x);
         float fleetSky = smoothstep(-.075,.38,fleetRay.y);
         float fleetLine = 1.-smoothstep(.012,.115,abs(fleetRay.y-.195));
         float fleetDay = min(1.,length(irradiance)*.42+length(totalDiffuse)*1.28);
         vec3 fleetEnv = vec3(.76,.865,1.) * fleetDay;
         // A distant skyline in the specular lobe breaks up the horizon
         // of the sky-only environment map. Fade the detail on distant LODs.
         float fleetAngle=atan(fleetRay.z,fleetRay.x+.00001)*19.098593;
         float fleetCell=floor(fleetAngle);
         float fleetHigh=.055+.235*fract(sin(fleetCell*42.6)*437.71);
         float fleetWindow=smoothstep(.09,.19,fract(fleetAngle))*
           (1.-smoothstep(.86,.95,fract(fleetAngle)));
         float fleetBuilding=smoothstep(fleetHigh-.025,fleetHigh+.025,fleetRay.y);
         float fleetBlocks=fleetDay*fleetGloss*(1.-smoothstep(8.,23.,length(vViewPosition)))*
           smoothstep(-.045,.026,fleetRay.y)*(1.-fleetBuilding)*fleetWindow;
         outgoingLight *= 1.-fleetGlass*.26*(1.-fleetSky);
         outgoingLight += fleetEnv*fleetGlass*.033;
         outgoingLight += fleetEnv*fleetBlocks*(.029+.057*fleetGlass);
         // White light guides and red optical elements are moulded into the body.
         float fleetLamp=(1.-step(.205,vFleetSurface.x))*(1.-step(.15,vFleetSurface.y));
         outgoingLight+=fleetLamp*diffuseColor.rgb*(.32+.51*(1.-fleetDay));
         outgoingLight += fleetEnv*fleetGloss*(
           .016*fleetSky + .043*fleetLine + .13*fleetRim*fleetSky
           + fleetGlass*(.076*fleetSky+.069*fleetLine+.18*fleetRim));
         #include <opaque_fragment>`,
      )
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec2 vFleetSurface;',
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = vFleetSurface.x;',
      )
      .replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nmetalnessFactor = vFleetSurface.y;',
      );
  };
  material.customProgramCacheKey = () =>
    previousKey.call(material) + '/atlas-street-fleet-v2';
  return material;
}

function wheel(
  p: Panels,
  spec: StreetCarSpec,
  detail: Detail,
  x: number,
  y: number,
  z: number,
) {
  const r = spec.radius,
    n = detail === 'player' ? 24 : detail === 'near' ? 10 : 8;
  const width =
    spec.id === 'sport' || spec.id === 'suv' || spec.id === 'pickup'
      ? 0.124
      : 0.108;
  const polished =
    spec.id === 'rally'
      ? gold
      : spec.id === 'sport' || spec.id === 'patrol'
        ? satin
        : metal;
  const rimSize =
    spec.id === 'suv' || spec.id === 'pickup'
      ? 0.55
      : spec.id === 'sport' || spec.id === 'coupe'
        ? 0.78
        : 0.675;
  const point = (dx: number, size: number, i: number): P => [
    x + dx,
    y + r * size * Math.cos((2 * Math.PI * i) / n),
    z + r * size * Math.sin((2 * Math.PI * i) / n),
  ];
  const ring = (dx: number, size: number) =>
    Array.from({ length: n }, (_, i) => point(dx, size, i));
  p.loft(rubber, ring(-width, 1), ring(width, 1));
  for (const sign of [-1, 1]) {
    const face = ring(sign * width, 1);
    if (sign * x < 0) {
      p.cap(rubber, sign > 0 ? face : face.reverse());
      continue;
    }
    const inner = ring(sign * width, rimSize);
    if (sign > 0) p.loft(rubber, face, inner);
    else p.loft(rubber, inner, face);
    if (detail === 'mid') {
      p.cap(satin, sign > 0 ? inner : inner.reverse());
      continue;
    }
    const lip = ring(sign * (width + 0.004), rimSize - 0.084);
    if (sign > 0) p.loft(polished, inner, lip);
    else p.loft(polished, lip, inner);
    p.cap(trim, sign > 0 ? lip : lip.reverse());
    const spokes = spec.id === 'muscle' ? 5 : spec.id === 'rally' ? 8 : 6;
    for (let k = 0; k < spokes; k++) {
      const i = (k * n) / spokes,
        dx = sign * (width + 0.01);
      const spoke: P[] = [
        point(dx, 0.11, i - (0.16 * n) / spokes),
        point(dx, rimSize - 0.045, i),
        point(dx, rimSize - 0.045, i + (0.25 * n) / spokes),
        point(dx, 0.11, i + (0.2 * n) / spokes),
      ];
      if (sign < 0) spoke.reverse();
      p.face(polished, spoke[0], spoke[1], spoke[2], spoke[3]);
    }
    const hub = ring(sign * (width + 0.012), 0.16);
    p.cap(polished, sign > 0 ? hub : hub.reverse());
  }
}
/** Geometry is built once per template, never inside the simulation loop. */
export function buildStreetBody(
  spec: StreetCarSpec,
  detail: Detail,
  bodyColor = 0xffffff,
  baked = true,
) {
  const p = new Panels(bodyColor, detail !== 'player');
  const body = new Coachwork(p, spec, detail);
  body.build();
  canopy(body);
  equipment(body);
  for (const end of [-1, 1])
    fascia(
      p,
      spec,
      end,
      detail,
      (u, y, d) => body.face(end, u, y, d),
      body.edge(end * body.l),
      body.floor,
    );
  if (detail !== 'player') {
    for (const side of [-1, 1])
      for (const end of [-1, 1]) {
        const x = side * spec.track,
          z = spec.axleOffset + end * spec.axle;
        p.wheel = [x, spec.radius, z, spec.radius];
        wheel(p, spec, detail, x, spec.radius, z);
      }
  }
  const geometry = p.finish();
  if (detail === 'player' && baked) {
    // Blender bakes an occlusion value for each original body vertex. The
    // small run stream is shared by the full NPC, player and garage models.
    const [count, rle] = shadows[spec.id] as [number, string];
    const color = geometry.getAttribute('color');
    if (color.count === count) {
      let cursor = 0;
      const bytes = atob(rle);
      for (let j = 0; j < bytes.length; j++) {
        const byte = bytes.charCodeAt(j);
        const amount = 1 - (byte & 15) * 0.042;
        const next = cursor + 1 + (byte >> 4);
        if (amount !== 1)
          for (let k = cursor; k < next; k++)
            color.setXYZ(
              k,
              color.getX(k) * amount,
              color.getY(k) * amount,
              color.getZ(k) * amount,
            );
        cursor = next;
      }
      geometry.userData.occlusionVertices = cursor;
    }
  }
  return geometry;
}
