import * as THREE from 'three';
import {
  ROCKET_CONFIGS,
  type RocketKind,
  type RocketState,
} from '../rocket-state';
import {
  RecoveryParts,
  graphite,
  ice,
  iron,
  recoveryMetal,
  red,
  steel,
  yellow,
} from './rocket-recovery-geometry';
import { deckVapor } from './rocket-recovery-effects';
import { exhaustNoise } from './rocket-exhaust';
import { jaw, platform, tower, towerRoof } from './rocket-recovery-tower';
import { sideRecoveryDocks } from './rocket-side-recovery';

const { smoothstep } = THREE.MathUtils;
const sides = [-1, 1];

/** A rotary quick disconnect. The telescoping shoe clears the hull before
 * the truss swings away, so the connector doesn't scrape along the ship. */
function umbilical(
  parent: THREE.Group,
  material: THREE.Material,
  y: number,
  footprint: number,
) {
  const arm = new THREE.Group();
  arm.name = 'Ship quick disconnect';
  arm.position.set(-2.66, y, 0);
  parent.add(arm);
  const b = new RecoveryParts();
  b.tube(graphite, [0, -0.14, 0], 0.28, 1.48, 16);
  for (const level of [-0.76, -0.12, 0.49])
    b.tube(steel, [0, level, 0], 0.31, 0.095, 16);
  b.box(iron, [0.61, -0.16, 0], [1.31, 0.15, 0.79]);
  b.box(graphite, [1.22, 0, 0], [0.29, 0.43, 0.68]);
  for (const s of sides) {
    const z = 0.31 * s;
    b.beam(iron, [0, -0.81, z], [1.24, -0.22, z], 0.112);
    b.beam(steel, [0, -0.17, z], [0.51, -0.55, z], 0.075);
    b.beam(steel, [0.51, -0.55, z], [0.51, -0.17, z], 0.075);
    b.beam(steel, [0.51, -0.17, z], [0.89, -0.37, z], 0.075);
    b.box(yellow, [0.6, 0.29, s * 0.39], [1.22, 0.035, 0.035]);
    for (const x of [0.18, 0.61, 1.12])
      b.box(steel, [x, 0.06, s * 0.39], [0.035, 0.47, 0.035]);
    for (const x of [0.28, 0.64, 1.02])
      b.box(graphite, [x, -0.14, s * 0.398], [0.16, 0.11, 0.045]);
    // Parallel insulated supply pipes over the truss with flanged unions.
    const pipe = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.13, 0.4, s * 0.18),
      new THREE.Vector3(0.29, 0.33, s * 0.18),
      new THREE.Vector3(0.51, 0.057, s * 0.18),
      new THREE.Vector3(1.17, 0.055, s * 0.18),
    ]);
    b.add(new THREE.TubeGeometry(pipe, 12, 0.081, 8), ice);
    for (const x of [0.63, 0.83, 1.02])
      b.add(
        new THREE.CylinderGeometry(0.1, 0.1, 0.057, 10)
          .rotateZ(Math.PI / 2)
          .translate(x, 0.051, s * 0.18),
        iron,
      );
  }
  b.mesh(arm, 'Insulated propellant lines and swing truss', material);
  const nose = new RecoveryParts();
  nose.box(steel, [-0.23, 0, 0], [0.4, 0.25, 0.48]);
  nose.box(red, [-0.064, 0, 0], [0.084, 0.39, 0.58]);
  nose.box(graphite, [-0.016, 0, 0], [0.055, 0.35, 0.55]);
  const shoe = nose.mesh(arm, 'Retracting feed coupler', material);
  return (release: number) => {
    shoe.position.x = 1.64 - 0.23 * smoothstep(release, 0, 0.19);
    // The pivot slides back on its supply rail as it swings, giving the
    // wider Atlas side boosters room to pass when the pad faces inland.
    const swing = smoothstep(release, 0.18, 1);
    arm.position.x = -2.66 - Math.max(0, footprint - 2.1) * swing;
    arm.rotation.y = -1.49 * swing;
  };
}

/** Support ring around the engines. Gaps between the clamps carry water
 * outwards. The vehicle and its exhaust remain at the simulation's datum. */
function launchMount(
  b: RecoveryParts,
  lights: RecoveryParts,
  r: number,
  footprint: number,
) {
  const ring = footprint + 0.18;
  b.tube(iron, [0, -0.36 / r, 0], ring + 0.22, 0.68 / r, 64);
  b.tube(graphite, [0, -0.01 / r, 0], ring, 0.02 / r, 64);
  // A pair of water headers circling the mount, bolted down between sprays.
  for (const offset of [0.061, 0.144]) {
    b.add(
      new THREE.TorusGeometry(ring + offset, 0.034, 5, 72)
        .rotateX(Math.PI / 2)
        .translate(0, 0.081, 0),
      offset > 0.1 ? iron : steel,
    );
  }
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12,
      x = Math.cos(a),
      z = Math.sin(a);
    const block = (
      radial: number,
      level: number,
      length: number,
      height: number,
      width: number,
      color: number,
    ) =>
      b.add(
        new THREE.BoxGeometry(length, height, width)
          .rotateY(-a)
          .translate(x * radial, level, z * radial),
        color,
      );
    block(ring, 0.082, 0.27, 0.18, 0.37, steel);
    block(ring, 0.173, 0.22, 0.057, 0.33, iron);
    block(ring - 0.097, 0.21, 0.073, 0.04, 0.24, graphite);
    block(ring + 0.121, 0.113, 0.088, 0.027, 0.395, graphite);
    for (const s of sides) {
      b.tube(
        ice,
        [
          x * (ring + 0.047) + z * 0.113 * s,
          0.209,
          z * (ring + 0.047) - x * 0.113 * s,
        ],
        0.024,
        0.032,
        6,
      );
    }
    const half = a + Math.PI / 24;
    b.tube(
      steel,
      [Math.cos(half) * (ring + 0.115), 0.06, Math.sin(half) * (ring + 0.115)],
      0.047,
      0.116,
      6,
    );
    if (i % 3 === 0) {
      block(ring + 0.23, 0.11, 0.24, 0.23, 0.28, yellow);
      block(ring + 0.35, 0.11, 0.026, 0.135, 0.216, iron);
      for (const y of [0.069, 0.103, 0.136])
        block(ring + 0.365, y, 0.027, 0.017, 0.182, graphite);
      lights.box(
        0xffb452,
        [x * (ring + 0.25), 0.25, z * (ring + 0.25)],
        [0.14, 0.075, 0.14],
      );
    }
  }
}

/** Three continuous cryogenic bleeds and the inward-facing deluge jets share
 * one instanced pass. Flow stops at the valve first. Older puffs continue to
 * drift and disperse after shutdown, including during the camera cut. */
function condensation(parent: THREE.Group, height: number, ring: number) {
  const plane = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = plane.index;
  g.attributes = plane.attributes;
  // Six lamp blooms share the pass. No point lights are added to the city.
  const vents = 3 * 32;
  const jets = 24 * 13;
  const floods = 6;
  g.instanceCount = vents + jets + floods + 12;
  g.setAttribute(
    'seed',
    new THREE.InstancedBufferAttribute(
      Float32Array.from({ length: g.instanceCount }, (_, i) => i),
      1,
    ),
  );
  const uniforms = {
    clock: { value: 0 },
    height: { value: height },
    ring: { value: ring },
    cutoff: { value: 1 },
    flood: { value: 0 },
    night: { value: 0 },
    hot: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
    #include <common>
    #include <logdepthbuf_pars_vertex>
    attribute float seed;
    uniform float clock,height,ring,cutoff,flood,night,hot;
    varying vec3 cloud;
    varying float density,glare;
    void main(){
      float jet=floor(seed/32.);
      float age=fract(mod(seed,32.)/32.+clock*(.47+jet*.06));
      float size;
      vec3 centre;
      glare=0.;
      if(seed>=${vents + jets + floods}.){
        float a=seed*.5235987756;
        centre=vec3(cos(a)*(ring-.58),.315,sin(a)*(ring-.58));
        size=3.12+.51*sin(seed*1.9+clock*32.);
        glare=2.;
        density=hot;
      }else if(seed>=${vents + jets}.){
        float lamp=seed-${vents + jets}.;
        float s=mod(lamp,2.)*2.-1.;
        centre=vec3(-2.87,height*(.174+.226*floor(lamp*.5)),s*1.56);
        size=2.36;
        glare=1.;
        density=night;
      }else if(jet<3.){
        // The cold gas rolls down before it disperses in the crosswind.
        vec3 path=vec3(1.,height*.715,.045);
        vec3 flow=vec3(3.9,-1.48,1.39);
        if(jet>1.5){
          path=vec3(-1.12,height*.685,.32);
          flow=vec3(-2.4,-1.53,3.15);
        } else if(jet>.5){
          path=vec3(.65,height*.356,.79);
          flow=vec3(3.2,-2.29,3.4);
        }
        float puff=sin(seed*6.95+age*4.);
        float drift=age*(1.36-.36*age);
        centre=path+flow*vec3(drift,age*age,drift);
        centre+=vec3(.37*sin(seed),.38*puff,.43*cos(seed)) * age;
        size=.31+age*(2.35+.68*sin(seed*7.1));
        density=.5*smoothstep(cutoff-.12,cutoff+.05,age)*(1.-smoothstep(.1,1.,age));
      }else{
        float theta=floor((seed-${vents}.)/13.)*.26179939;
        age=fract(seed/13.+theta*1.84+clock*2.73);
        float rad=ring-.11-age*(ring-.53);
        centre=vec3(rad*cos(theta),.21+(1.56+sin(theta*21.)*.17)*age*(1.-age),rad*sin(theta));
        size=.2+.76*age;
        glare=-1.;
        density=.41*flood*(1.-smoothstep(.5,1.,age));
      }
      size*=step(.001,density);
      vec4 eye=modelViewMatrix*vec4(centre,1.);
      eye.xy+=position.xy*size*length(modelMatrix[0].xyz);
      cloud=vec3(uv-.5,age);
      gl_Position=projectionMatrix*eye;
      #include <logdepthbuf_vertex>
    }`,
    fragmentShader: /* glsl */ `
    #include <common>
    #include <logdepthbuf_pars_fragment>
    uniform float night,hot;
    varying vec3 cloud;
    varying float density,glare;
    ${exhaustNoise}
    void main(){
      #include <logdepthbuf_fragment>
      vec2 uv=cloud.xy*4.8+cloud.z*2.5;
      float n=.69*eddy(uv)+.31*eddy(uv*2.3);
      float a=(1.-smoothstep(.045,.49,length(cloud.xy)+(.45-n)*.235))*density;
      vec3 color=mix(vec3(.63,.72,.79),vec3(1.1),n)*(1.-night*.71);
      if(glare<-.5) color=mix(color,vec3(1.8,.76,.32),hot);
      if(glare>1.5){
        float d=length(cloud.xy*vec2(1.,1.26));
        color=mix(vec3(3.1,1.4,.68),vec3(1.3,.19,.034),smoothstep(.01,.26,d));
        a=density*(1.-smoothstep(.016,.47,d+(.5-n)*.16))*.74;
      }else if(glare>.5){
        float radius=dot(cloud.xy,cloud.xy);
        color=vec3(1.6,1.42,1.06);
        a=density*(.65*exp(-radius*390.)+.2*exp(-radius*24.));
      }
      gl_FragColor=vec4(color,a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const cloud = new THREE.Mesh(g, material);
  cloud.name = 'Cryogenic bleed and water deluge';
  cloud.frustumCulled = false;
  parent.add(cloud);
  return (
    clock: number,
    cutoff: number,
    flood: number,
    hot: number,
    night: number,
  ) => {
    uniforms.clock.value = clock;
    uniforms.cutoff.value = cutoff;
    uniforms.flood.value = flood;
    uniforms.hot.value = hot;
    uniforms.night.value = night;
    cloud.visible = cutoff < 1 || flood > 0.005 || hot > 0.005 || night > 0.005;
  };
}

/** The launch and recovery crews use the same guided arms and coastal apron.
 * Local dimensions are expressed in hull radii, except for the fixed 3 m
 * freeboard. Position the returned group at the rocket's launch origin. */
export function createLaunchPad(kind: RocketKind) {
  const {
    radius: r,
    height: h,
    footprintRadius,
    ignitionDuration,
  } = ROCKET_CONFIGS[kind];
  const height = h / r,
    ring = footprintRadius / r;
  const group = new THREE.Group();
  group.name = 'Orbital launch complex';
  group.scale.setScalar(r);
  const metal = recoveryMetal();
  const lamps = new THREE.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
  });
  const beacon = lamps.clone();
  const snow = metal.clone();
  snow.transparent = true;
  snow.depthWrite = false;

  const b = new RecoveryParts(),
    lights = new RecoveryParts(),
    caps = new RecoveryParts(),
    strobes = new RecoveryParts();
  const top = towerRoof(height);
  tower(b, lights, caps, strobes, top);
  launchMount(b, lights, r, ring);
  // Three pairs of shielded floodlights face the rocket from the front rails.
  for (const s of sides) {
    for (let i = 0; i < 3; i++) {
      const y = height * (0.174 + 0.226 * i),
        z = s * 1.56;
      b.box(iron, [-3.12, y, s * 1.376], [0.1, 0.104, 0.48]);
      b.box(graphite, [-3.034, y, z], [0.195, 0.23, 0.38]);
      b.box(steel, [-2.98, y + 0.131, z], [0.27, 0.042, 0.408]);
      lights.box(0xfff1d2, [-2.92, y, z], [0.033, 0.17, 0.33]);
    }
  }
  // Embed the feet below road level and keep the apron level with the nozzles.
  b.box(graphite, [-4.3, -0.33 / r, 0], [3.12, 0.8 / r, 3.06]);
  // Instrument cable trays lead to the mount from the sheltered side.
  for (const s of sides) {
    const x = -2.78;
    b.box(iron, [x, 0.085, s * 1.24], [0.81, 0.17, 0.4]);
    b.box(steel, [x, 0.18, s * 1.24], [0.84, 0.043, 0.36]);
    for (const z of [0.76, 0.94]) {
      b.tube(steel, [-3.39, height * 0.336, s * z], 0.063, height * 0.664, 8);
      b.beam(
        steel,
        [-3.39, height * 0.67, s * z],
        [-2.9, height * 0.67, s * 0.19],
        0.12,
      );
    }
  }
  b.mesh(group, 'Launch tower, apron and mount', metal);
  lights.mesh(group, 'Launch deck task lighting', lamps);
  strobes.mesh(group, 'Mast warning lights', beacon);
  const roof = caps.mesh(group, 'Snow on launch tower', snow);
  roof.castShadow = false;

  // Create the offshore deck only when launching from the water complex.
  const deck = new THREE.Group();
  deck.name = 'Offshore launch platform';
  // Keep the deck and all four access bridges level just under the mount.
  deck.position.y = -0.08;
  let updateDocks: ReturnType<typeof sideRecoveryDocks> | undefined;
  group.add(deck);
  function buildDeck() {
    const apron = new RecoveryParts(),
      strips = new RecoveryParts(),
      powder = new RecoveryParts();
    platform(apron, strips, powder, r);
    if (kind === 'super-heavy') updateDocks = sideRecoveryDocks(deck, metal);
    for (const s of sides) {
      const z = s * 6.03;
      for (const x of [-4.9, 0, 3.92]) {
        apron.tube(graphite, [x, -2.21 / r, z], 0.25, 4.2 / r, 14);
        apron.tube(iron, [x, -0.23 / r, z], 0.27, 0.34 / r, 14);
        apron.tube(yellow, [x, -0.53 / r, z], 0.26, 0.23 / r, 14);
      }
    }
    apron.mesh(deck, 'Sea deck and fenders', metal);
    strips.mesh(deck, 'Seawall lights', lamps);
    powder.mesh(deck, 'Snow on seawall', snow).castShadow = false;
  }

  // A single winch crosshead spanning both vertical guide tracks.
  const lift = new THREE.Group(),
    trolley = new RecoveryParts();
  lift.name = 'Launch lift carriage';
  group.add(lift);
  for (const s of sides) {
    trolley.box(graphite, [-2.85, -0.79, s * 1.18], [0.38, 2.09, 0.45]);
    for (const y of [-1.57, -0.83, 0.04]) {
      trolley.box(iron, [-2.82, y, s * 1.31], [0.53, 0.24, 0.77]);
      trolley.box(steel, [-2.58, y, s * 1.18], [0.12, 0.16, 0.28]);
    }
  }
  for (const y of [-1.57, 0.04])
    trolley.box(iron, [-2.82, y, 0], [0.29, 0.29, 2.72]);
  trolley.mesh(lift, 'Lift crosshead', metal);
  const port = jaw(metal, lamps, lift),
    starboard = port.clone();
  lift.add(starboard);
  port.name = 'Port launch arm';
  starboard.name = 'Starboard launch arm';
  port.position.set(-2.66, 0, 1.51);
  starboard.position.set(-2.66, 0, -1.51);
  const swing = umbilical(group, metal, height * 0.685, ring);
  const vent = condensation(group, height, ring + 0.18);
  const steam = deckVapor(group, 1.18, true);
  return {
    group,
    update(
      state: RocketState,
      time: number,
      accumulation: number,
      night: number,
    ) {
      // Hold the launch site through the aft-facing onboard shot on every
      // size. At core separation the recovery director takes over the site.
      group.visible =
        !state.separation &&
        state.phase !== 'space' &&
        state.phase !== 'sinking';
      if (!group.visible) return;
      deck.visible = state.support.kind === 'platform';
      if (deck.visible) {
        if (!deck.children.length) buildDeck();
        updateDocks?.(accumulation, night);
      }
      const { phase, phaseElapsed, flightElapsed } = state;
      const assembling = phase === 'building',
        waiting = phase === 'ready',
        countdown = phase === 'countdown',
        ignition = phase === 'ignition',
        airborne = phase === 'flight';
      const spool = ignition ? phaseElapsed / ignitionDuration : 0;
      const spread = assembling
        ? 1 - smoothstep(state.buildProgress, 0.71, 1)
        : waiting
          ? 0
          : countdown
            ? smoothstep(phaseElapsed, 0.26, 3.65)
            : 1;
      lift.position.x = -Math.max(0, ring - 2.63) * spread;
      lift.position.y = height * (0.826 + 0.089 * spread);
      port.rotation.y = -0.955 * spread;
      starboard.rotation.y = 0.955 * spread;
      const release = assembling
        ? 1 - smoothstep(state.buildProgress, 0.82, 0.998)
        : waiting || countdown
          ? 0
          : ignition
            ? smoothstep(spool, 0.07, 0.89)
            : 1;
      swing(release);

      const cutoff =
        waiting || countdown ? 0 : ignition ? smoothstep(spool, 0.04, 0.99) : 1;
      const flood = countdown
        ? smoothstep(1.44 - state.countdown, 0, 0.8)
        : ignition
          ? 1
          : airborne
            ? 1 - smoothstep(flightElapsed, 0, 1.05)
            : 0;
      const hot = ignition
        ? smoothstep(spool, 0, 0.79)
        : airborne
          ? 1 - smoothstep(flightElapsed, 0, 1.13)
          : 0;
      const vapor = ignition
        ? smoothstep(spool, 0.04, 0.68)
        : airborne
          ? 1 - smoothstep(flightElapsed, 0.72, 4.1)
          : 0;
      vent(time, cutoff, flood, hot, night);
      steam(time, vapor * 0.96, accumulation, night);
      beacon.color.setScalar(Math.cos(time * 5.2) > 0.5 ? 2 : 0.28);
      lamps.color.setScalar(0.92 + night * 0.75);
      metal.emissive.setRGB(0.022 * night, 0.031 * night, 0.046 * night);
      snow.emissive.setRGB(0.14 * night, 0.19 * night, 0.26 * night);
      snow.opacity = Math.min(1, accumulation * 1.8);
      snow.visible = snow.opacity > 0.01;
    },
    dispose() {
      group.removeFromParent();
      const resources = new Set<THREE.BufferGeometry | THREE.Material>();
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          resources.add(o.geometry);
          resources.add(o.material);
        }
      });
      group.clear();
      resources.forEach((resource) => resource.dispose());
    },
  };
}
