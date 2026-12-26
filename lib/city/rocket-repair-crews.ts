import * as THREE from 'three';

type Site = {
  frame: THREE.Matrix4;
  distance: number;
  progress: number;
  phase: number;
  width: number;
  height: number;
  lift: number;
};

/** Site coordinates use metres, +Z toward the wall or the tree. */
export function plantingSite(
  x: number,
  y: number,
  z: number,
  phase: number,
): Site {
  return {
    frame: new THREE.Matrix4().makeRotationY(phase).setPosition(x, y, z),
    phase,
    progress: 0,
    distance: 0,
    width: 0,
    height: 0,
    lift: 0,
  };
}

/** Find the nearest usable stretch of actual facade, independent of winding.
 * The bounding rectangle is only used for colliders with no polygon. */
export function scaffoldSite(
  part: { polygon?: number[][][]; minY: number; maxY: number },
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  focus: THREE.Vector3,
  phase: number,
  ground?: (x: number, z: number) => number,
): Site | null {
  const { minX, minZ, maxX, maxZ } = bounds;
  const ring = part.polygon?.[0] ?? [
    [minX, minZ],
    [maxX, minZ],
    [maxX, maxZ],
    [minX, maxZ],
  ];
  const winding =
    Math.sign(
      THREE.ShapeUtils.area(ring.map(([x, z]) => new THREE.Vector2(x, z))),
    ) || 1;
  let nearest = Infinity,
    site: Site | null = null;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i],
      [bx, bz] = ring[(i + 1) % ring.length],
      dx = bx - ax,
      dz = bz - az,
      length = Math.hypot(dx, dz);
    if (length < 2.4) continue;
    const width = Math.min(7, length - 0.2),
      pad = width / (2 * length),
      t = THREE.MathUtils.clamp(
        ((focus.x - ax) * dx + (focus.z - az) * dz) / (length * length),
        pad,
        1 - pad,
      ),
      x = ax + t * dx,
      z = az + t * dz,
      distance = Math.hypot(x - focus.x, z - focus.z);
    if (distance >= nearest) continue;
    nearest = distance;
    const yaw = Math.atan2(-dz * winding, dx * winding);
    site = plantingSite(x, part.minY, z, yaw);
    site.phase = phase;
    site.width = width;
  }
  if (!site) return null;
  const m = site.frame.elements;
  if (ground) {
    const y = ground(m[12] - m[8], m[14] - m[10]);
    // Keep raised podiums, but allow the footings to meet sloping sidewalks.
    if (Math.abs(y - part.minY) < 3) m[13] = y;
  }
  site.height = part.maxY - m[13];
  return site.height > 1.8 ? site : null;
}

const steel = 0x8c9cab,
  navy = 0x233548,
  rubber = 0x18212e,
  amber = 0xffad19,
  vermilion = 0xff5716,
  wood = 0xb87f49,
  stripe = 0xe3f3d3;
const up = new THREE.Vector3(0, 1, 0);
const maxFacades = 6,
  maxPlantings = 8;

/** Bounded instancing: one draw per shape, no rig or texture downloads.
 * Only the closest sites get full crews. Distant damage still heals on time. */
export class RocketRepairCrews {
  readonly group = new THREE.Group();
  private readonly material = new THREE.MeshStandardMaterial({
    roughness: 0.74,
  });
  private readonly reflective = new THREE.MeshBasicMaterial({
    toneMapped: false,
  });
  private readonly batches: THREE.InstancedMesh[] = [];
  private readonly box = this.batch(new THREE.BoxGeometry(), 960);
  private readonly tube = this.batch(
    new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
    1100,
  );
  private readonly oval = this.batch(new THREE.SphereGeometry(0.5, 10, 7), 420);
  private readonly tape = this.batch(
    new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
    64,
    this.reflective,
  );
  private readonly lights = this.batch(
    new THREE.BoxGeometry(),
    256,
    this.reflective,
  );
  private readonly color = new THREE.Color();
  private readonly pose = new THREE.Object3D();
  private readonly frame = new THREE.Matrix4();
  private readonly direction = new THREE.Vector3();
  private time = 0;
  private subject: Site | null = null;
  private readonly lamp = new THREE.Vector3();
  get workLight() {
    return this.subject &&
      this.active.includes(this.subject) &&
      this.subject.distance < 35
      ? this.lamp
      : null;
  }
  private readonly active: Site[] = [];
  constructor(private readonly sites: Site[]) {
    this.group.name = 'Municipal rebuilding and replanting crews';
  }
  openingView(clear: (x: number, z: number) => boolean) {
    // Only probe the first few active street fronts, not the whole district.
    // Checking intermediate points avoids looking through a neighbouring wall.
    for (const site of this.sites.slice(0, 8)) {
      const facade = site.width > 0;
      const focus = new THREE.Vector3(
        0,
        facade ? 2.8 : 1.22,
        facade ? -1.1 : -1.22,
      ).applyMatrix4(site.frame);
      for (const side of [1, -1, 0]) {
        const view = new THREE.Vector3(
          (facade ? 5.5 : 4.3) * side,
          facade ? 5.8 : 4.5,
          facade ? -13 : -6.2,
        ).applyMatrix4(site.frame);
        if (
          [1, 0.66, 0.33].every((t) =>
            clear(
              THREE.MathUtils.lerp(focus.x, view.x, t),
              THREE.MathUtils.lerp(focus.z, view.z, t),
            ),
          )
        ) {
          this.subject = site;
          return { focus, view, subject: site };
        }
      }
    }
    return { focus: null, view: null, subject: null };
  }
  private batch(
    geometry: THREE.BufferGeometry,
    capacity: number,
    material: THREE.Material = this.material,
  ) {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, new THREE.Color());
    mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.group.add(mesh);
    this.batches.push(mesh);
    return mesh;
  }
  private stamp(mesh: THREE.InstancedMesh, color: number) {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    this.pose.updateMatrix();
    this.pose.matrix.premultiply(this.frame);
    mesh.setMatrixAt(mesh.count, this.pose.matrix);
    mesh.setColorAt(mesh.count++, this.color.setHex(color));
  }
  private part(
    mesh: THREE.InstancedMesh,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    pitch = 0,
  ) {
    this.pose.position.set(x, y, z);
    this.pose.rotation.set(pitch, 0, 0);
    this.pose.scale.set(w, h, d);
    this.stamp(mesh, color);
  }
  private rod(
    color: number,
    r: number,
    x: number,
    y: number,
    z: number,
    bx: number,
    by: number,
    bz: number,
  ) {
    this.pose.position.set((x + bx) * 0.5, (y + by) * 0.5, (z + bz) * 0.5);
    const dir = this.direction.set(bx - x, by - y, bz - z);
    this.pose.scale.set(r, dir.length() + 0.012, r);
    this.pose.quaternion.setFromUnitVectors(up, dir.normalize());
    this.stamp(this.tube, color);
  }
  private cone(x: number, z: number) {
    this.part(this.box, rubber, x, 0.036, z, 0.36, 0.072, 0.36);
    for (let i = 0; i < 4; i++) {
      const size = 0.26 - i * 0.055;
      this.part(
        i === 2 ? this.tape : this.tube,
        i === 2 ? stripe : vermilion,
        x,
        0.125 + i * 0.105,
        z,
        size,
        0.11,
        size,
      );
    }
  }
  private worker(
    x: number,
    y: number,
    z: number,
    phase: number,
    plant: boolean,
    detail: boolean,
  ) {
    const wave = 0.5 + 0.5 * Math.sin(this.time * (plant ? 3.7 : 5.9) + phase),
      bend = plant ? 0.27 + wave * 0.37 : 0.09 + 0.13 * wave,
      hip = y + 0.89 - (plant ? 0.1 * wave : 0),
      cos = Math.cos(bend),
      sin = Math.sin(bend),
      shoulder = hip + 0.5 * cos,
      reach = z + 0.5 * sin,
      face = plant ? 0x995e41 : x > 0 ? 0xc58259 : 0x86543e,
      coat = plant ? amber : vermilion;
    // The forward boot stays planted as weight shifts onto a bent front knee.
    for (const side of [-1, 1]) {
      const xx = x + side * 0.126,
        ankle = z + side * 0.16,
        knee = ankle + 0.07 + (plant ? 0.13 * wave : 0);
      this.part(
        this.box,
        rubber,
        xx,
        y + 0.087,
        ankle + 0.055,
        0.147,
        0.173,
        0.271,
      );
      if (detail) {
        this.part(
          this.box,
          0x0b111a,
          xx,
          y + 0.021,
          ankle + 0.064,
          0.155,
          0.041,
          0.292,
        );
        this.part(
          this.oval,
          0x594335,
          xx,
          y + 0.096,
          ankle + 0.124,
          0.157,
          0.115,
          0.168,
        );
      }
      this.rod(navy, 0.14, xx, y + 0.16, ankle, xx, y + 0.47, knee);
      this.rod(navy, 0.166, xx, y + 0.47, knee, xx, hip, z);
      if (detail)
        this.part(this.oval, navy, xx, y + 0.47, knee, 0.16, 0.18, 0.152);
    }
    this.part(this.oval, navy, x, hip, z, 0.412, 0.3, 0.278);
    this.part(
      this.tube,
      coat,
      x,
      hip + 0.29 * cos,
      z + 0.29 * sin,
      0.463,
      0.547,
      0.325,
      bend,
    );
    this.part(
      this.tube,
      rubber,
      x,
      hip + 0.036 * cos,
      z + 0.036 * sin,
      0.449,
      0.079,
      0.335,
      bend,
    );
    this.part(
      this.tape,
      stripe,
      x,
      hip + 0.18 * cos,
      z + 0.18 * sin,
      0.47,
      0.054,
      0.334,
      bend,
    );
    if (detail) {
      for (const side of [-1, 1]) {
        this.part(
          this.lights,
          stripe,
          x + side * 0.111,
          hip + 0.351 * cos,
          z + 0.351 * sin,
          0.041,
          0.393,
          0.298,
          bend,
        );
        this.part(
          this.box,
          0x5e4030,
          x + side * 0.214,
          hip,
          z,
          0.09,
          0.16,
          0.166,
        );
      }
      this.part(
        this.tube,
        navy,
        x,
        hip + 0.56 * cos,
        z + 0.56 * sin,
        0.214,
        0.104,
        0.202,
        bend,
      );
    }
    const head = hip + 0.725 * cos,
      nose = z + 0.725 * sin;
    this.part(this.oval, face, x, head, nose, 0.259, 0.329, 0.276, bend);
    this.part(
      this.oval,
      plant ? vermilion : amber,
      x,
      head + 0.115 * cos,
      nose + 0.114 * sin,
      0.335,
      0.239,
      0.357,
      bend,
    );
    this.part(
      this.tube,
      plant ? vermilion : amber,
      x,
      head + 0.078 * cos,
      nose + 0.035 + 0.078 * sin,
      0.364,
      0.037,
      0.429,
      bend,
    );
    if (detail) {
      for (const side of [-1, 1]) {
        this.part(
          this.oval,
          rubber,
          x + side * 0.127,
          head + 0.018,
          nose - 0.015,
          0.058,
          0.127,
          0.089,
          bend,
        );
        this.part(
          this.oval,
          amber,
          x + side * 0.147,
          head + 0.018,
          nose - 0.015,
          0.045,
          0.098,
          0.069,
          bend,
        );
      }
      this.part(
        this.box,
        navy,
        x,
        head + 0.011 * cos,
        nose + 0.081,
        0.253,
        0.065,
        0.123,
        bend,
      );
      this.part(
        this.oval,
        face,
        x,
        head - 0.032,
        nose + 0.112,
        0.056,
        0.061,
        0.08,
        bend,
      );
      this.part(
        this.box,
        plant ? vermilion : amber,
        x,
        head + 0.219 * cos,
        nose + 0.215 * sin,
        0.055,
        0.062,
        0.2,
        bend,
      );
    }
    const toolZ = z + (plant ? 0.8 - 0.072 * wave : 0.57 + 0.137 * wave),
      toolY = y + (plant ? 0.49 - 0.405 * wave : 1.71 - 0.27 * wave);
    if (plant) {
      this.rod(wood, 0.044, x, toolY, toolZ, x, toolY + 1.11, toolZ - 0.36);
      this.part(this.box, steel, x, toolY, toolZ, 0.213, 0.267, 0.053, -0.32);
      this.part(
        this.box,
        rubber,
        x,
        toolY + 1.11,
        toolZ - 0.36,
        0.178,
        0.047,
        0.057,
      );
    } else {
      this.rod(
        wood,
        0.048,
        x + 0.147,
        toolY - 0.306,
        toolZ - 0.055,
        x + 0.147,
        toolY,
        toolZ,
      );
      this.part(this.box, navy, x + 0.147, toolY, toolZ, 0.103, 0.097, 0.183);
      if (wave > 0.82 && detail)
        for (let i = 0; i < 5; i++) {
          const t = (wave - 0.82) * 5.5;
          this.part(
            this.lights,
            i % 2 ? 0xffcc58 : 0xfff4c2,
            x + 0.147 + Math.cos(i * 3.5) * t * 0.21,
            toolY - t * t * 0.35,
            t * (-0.15 - 0.023 * i) + toolZ,
            0.018,
            0.036,
            0.021,
          );
        }
    }
    for (const side of [-1, 1]) {
      const handX = x + (plant ? side * 0.041 : side * 0.147),
        handY = plant
          ? toolY + (side > 0 ? 0.61 : 1.075)
          : side > 0
            ? toolY - 0.25
            : shoulder - 0.21,
        handZ = plant
          ? toolZ - (side > 0 ? 0.2 : 0.35)
          : side > 0
            ? toolZ - 0.046
            : z + 0.39,
        elbowX = x + side * 0.298,
        elbowY = (handY + shoulder) / 2 - 0.166,
        elbowZ = (handZ + reach) / 2 - 0.084;
      this.rod(
        navy,
        0.137,
        x + side * 0.193,
        shoulder,
        reach,
        elbowX,
        elbowY,
        elbowZ,
      );
      this.rod(navy, 0.112, elbowX, elbowY, elbowZ, handX, handY, handZ);
      this.part(this.oval, 0x513c30, handX, handY, handZ, 0.124, 0.139, 0.14);
      if (detail) {
        this.part(
          this.oval,
          navy,
          x + side * 0.193,
          shoulder,
          reach,
          0.15,
          0.158,
          0.153,
        );
        this.part(this.oval, navy, elbowX, elbowY, elbowZ, 0.125, 0.126, 0.125);
      }
    }
  }
  private trees(site: Site) {
    const { progress: p, phase } = site;
    // Excavated soil and the two pegged support ties stay until the roots set.
    this.part(this.oval, 0x644434, 0, 0.017, 0, 1.58, 0.185, 1.46);
    this.part(this.oval, 0x835839, 0.45, 0.089, -0.39, 0.58, 0.23, 0.53);
    for (const side of [-1, 1]) {
      this.rod(wood, 0.071, 0.51 * side, 0, 0.071, 0.51 * side, 1.37, 0.071);
      this.rod(0x36534e, 0.037, 0.51 * side, 1.17, 0.071, 0, 0.92, 0);
    }
    this.cone(-0.79, -1.17);
    this.worker(0, 0, -1.15, phase, true, site.distance < 42);
    if (site.distance < 48 && p < 0.83) {
      this.part(this.tube, 0x406953, 0.78, 0.172, -0.97, 0.375, 0.34, 0.375);
      this.part(this.tube, 0x5f4231, 0.78, 0.343, -0.97, 0.33, 0.025, 0.33);
      this.rod(steel, 0.022, 0.6, 0.332, -0.97, 0.78, 0.54, -0.97);
      this.rod(steel, 0.022, 0.78, 0.54, -0.97, 0.96, 0.332, -0.97);
    }
  }
  private facade(site: Site) {
    const { width: w, phase, distance } = site,
      half = w * 0.5,
      deck = Math.max(0.17, site.lift),
      height = deck + 1.53,
      bays = Math.min(8, Math.ceil(height / 2.5));
    // Paired mast climber with pinned cross braces, a moving plank deck,
    // guard rails, two amber warning lights and an independent material hoist.
    for (const side of [-1, 1]) {
      const x = side * half;
      this.part(this.box, navy, x, 0.09, -0.82, 0.51, 0.18, 1.62);
      for (const z of [-1.38, -0.26])
        this.rod(steel, 0.088, x, 0.09, z, x, height, z);
      for (let i = 0; i < bays; i++) {
        const y = (i * height) / bays,
          top = ((i + 1) * height) / bays;
        this.rod(steel, 0.05, x, top, -0.26, x, top, -1.38);
        this.rod(steel, 0.052, x, y, -1.38, x, top, -0.26);
        this.rod(steel, 0.052, x, y, -0.26, x, top, -1.38);
      }
      this.part(
        this.lights,
        Math.sin(this.time * 5 + phase + side) > 0.35 ? 0xffda68 : 0xc9681a,
        x,
        height,
        -1.37,
        0.143,
        0.189,
        0.143,
      );
      this.part(this.box, amber, x, deck + 0.032, -0.82, 0.186, 0.48, 1.28);
      if (distance < 90) this.cone(x, -1.95);
    }
    // Fit a facing rail and studs so even the first deck has a real surface
    // to work on while collapsed walls are being raised behind it.
    this.part(this.box, steel, 0, deck + 1.444, 0.027, w, 0.137, 0.101);
    for (let i = 0; i <= 4; i++)
      this.part(
        this.box,
        wood,
        w * (i * 0.25 - 0.5),
        deck + 0.79,
        0.061,
        0.091,
        1.58,
        0.168,
      );
    this.part(this.box, 0x77523a, 0, deck - 0.081, -0.82, w, 0.136, 1.17);
    this.part(this.box, amber, 0, deck - 0.13, -1.417, w, 0.19, 0.085);
    for (const y of [0.04, 0.54, 1.03])
      this.rod(amber, 0.064, -half, deck + y, -1.409, half, deck + y, -1.409);
    for (let i = 0; i < 5; i++)
      this.rod(
        amber,
        0.052,
        (-0.5 + i * 0.25) * w,
        deck,
        -1.41,
        (-0.5 + i * 0.25) * w,
        deck + 1.04,
        -1.41,
      );
    if (distance < 90) {
      for (let i = 0; i < 5; i++)
        this.part(
          this.box,
          wood,
          0,
          deck - 0.019,
          -0.37 - 0.225 * i,
          w - 0.17,
          0.037,
          0.211,
        );
      for (let i = 0; i < Math.floor(w / 0.51); i++)
        this.part(
          this.box,
          rubber,
          -half + 0.29 + 0.51 * i,
          deck - 0.13,
          -1.469,
          0.198,
          0.172,
          0.02,
        );
      const cargo = Math.max(
        0.16,
        deck * (0.54 + 0.44 * Math.sin(this.time * 0.66 + phase)),
      );
      this.rod(steel, 0.096, -half, height, -0.82, -half - 0.89, height, -0.82);
      this.rod(
        rubber,
        0.022,
        -half - 0.62,
        height,
        -0.82,
        -half - 0.62,
        cargo + 0.65,
        -0.82,
      );
      for (const side of [-1, 1])
        this.rod(
          rubber,
          0.022,
          -half - 0.62,
          cargo + 0.65,
          -0.82,
          -half - 0.62 + side * 0.31,
          cargo,
          -0.82,
        );
      this.part(this.box, wood, -half - 0.62, cargo, -0.82, 0.72, 0.128, 0.72);
      for (let i = 0; i < 3; i++)
        this.part(
          this.box,
          0xb96441,
          -half - 0.62,
          cargo + 0.125 + i * 0.093,
          -0.82,
          0.509,
          0.082,
          0.556,
        );
    }
    this.worker(
      Math.min(0.78, w * 0.18),
      deck,
      -0.786,
      phase,
      false,
      distance < 48,
    );
    if (w > 3.9 && distance < 100)
      this.worker(-w * 0.254, deck, -0.786, phase + 2.7, false, distance < 48);
    // Keep a ground crew clearing debris as the platform leaves street level.
    if (distance < 38 && w > 3.2 && site === this.subject) {
      this.worker(-0.45, 0, -2.68, phase + 1.25, true, true);
      for (let i = 0; i < 6; i++)
        this.part(
          this.oval,
          i % 2 ? 0x705343 : 0x807064,
          -0.62 + i * 0.08,
          0.06,
          -1.91 - (i % 3) * 0.12,
          0.26,
          0.16,
          0.23,
        );
    }
  }
  draw(camera: THREE.Vector3, time: number, night = 0) {
    this.time = time;
    this.material.emissive.setRGB(0.068 * night, 0.05 * night, 0.031 * night);
    for (const batch of this.batches) batch.count = 0;
    for (const site of this.sites) {
      const m = site.frame.elements;
      site.distance = Math.hypot(
        m[12] - camera.x,
        m[13] - camera.y,
        m[14] - camera.z,
      );
    }
    this.active.length = 0;
    // Keep the opening crew in view while the camera is nearby.
    const rank = (site: Site) =>
      site === this.subject && site.distance < 24 ? -1 : site.distance;
    this.sites.sort((a, b) => rank(a) - rank(b));
    let facades = 0,
      trees = 0;
    for (const site of this.sites) {
      if (site.distance > 220) break;
      if (site.progress <= 0 || site.progress >= 1) continue;
      if (
        site.width
          ? facades >= maxFacades
          : trees >= maxPlantings || site.distance >= 110
      )
        continue;
      // A tower can have many measured spans sharing a single frontage.
      const m = site.frame.elements;
      if (
        this.active.some((other) => {
          const n = other.frame.elements;
          return (
            Math.hypot(m[12] - n[12], m[14] - n[14]) <
            Math.max(2.1, (site.width + other.width) * 0.48)
          );
        })
      )
        continue;
      this.active.push(site);
      this.frame.copy(site.frame);
      if (site === this.subject && site.distance < 35) {
        const x = site.width ? 1.65 : -1.55;
        const y = site.width ? 3.08 : 2.4;
        const z = site.width ? -2.55 : -1.65;
        this.rod(steel, 0.048, x, 0.28, z, x, y, z);
        for (let i = 0; i < 3; i++) {
          const a = (i * 2 * Math.PI) / 3;
          this.rod(
            amber,
            0.045,
            x,
            0.54,
            z,
            x + 0.42 * Math.cos(a),
            0.04,
            z + 0.42 * Math.sin(a),
          );
        }
        this.part(this.box, rubber, x, y, z, 0.47, 0.29, 0.12, 0.51);
        this.part(
          this.lights,
          0xfff1d2,
          x,
          y - 0.04,
          z + 0.067,
          0.4,
          0.22,
          0.03,
          0.51,
        );
        this.lamp.set(x, y - 0.13, z + 0.21).applyMatrix4(site.frame);
      }
      if (site.width) {
        facades++;
        this.facade(site);
      } else {
        trees++;
        this.trees(site);
      }
    }
    for (const batch of this.batches) {
      batch.visible = batch.count > 0;
      if (!batch.visible) continue;
      for (const attribute of [batch.instanceMatrix, batch.instanceColor!]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, batch.count * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    }
  }
  dispose() {
    this.group.removeFromParent();
    for (const batch of this.batches) {
      batch.geometry.dispose();
      batch.dispose();
    }
    this.material.dispose();
    this.reflective.dispose();
  }
}
