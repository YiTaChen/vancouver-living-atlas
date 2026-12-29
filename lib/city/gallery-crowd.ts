import * as T from 'three';
import { makeWalker } from './assets/walker';
import { booths } from './gallery-site';
import { finishSteps } from './startup-steps';

type Pose = 'photo' | 'cocoa' | 'watch' | 'point' | 'chat' | 'stroll' | 'shop';
type Guest = [Pose, number, number, number, number, number, number];
const berry = 0xb02636,
  spruce = 0x19524c,
  navy = 0x24395c,
  butter = 0xf2ad37,
  cream = 0xffe7be,
  rose = 0xd6798b,
  lake = 0x2871a3,
  plum = 0x7e405f,
  coal = 0x303443,
  camel = 0xb67444;
// Pose, local X/Z, heading in degrees from +Z, stature, parka and knitwear.
// Small circles of conversation alternate with family portraits. The axis
// facing the entrance and the paths across the plaza stay open.
const regulars: Guest[] = [
  ['photo', -4.55, 10.5, -175, 1.04, navy, cream],
  ['watch', -4.8, 6.2, -21, 0.99, berry, cream],
  ['point', -4.18, 6.75, -14, 0.68, butter, berry],
  ['cocoa', -5.5, 6, -9, 0.97, spruce, butter],
  ['chat', 4.7, 8.7, 97, 1.02, camel, cream],
  ['cocoa', 5.75, 8.5, -69, 0.91, plum, rose],
  ['watch', 5.3, 9.48, -158, 0.97, navy, berry],
  ['photo', 7.1, 4.2, -123, 0.96, berry, butter],
  ['point', 7.88, 3.82, -124, 0.84, lake, cream],
  ['watch', -7.72, 1.83, 111, 0.99, cream, plum],
  ['point', -8.2, 1.17, 97, 0.72, berry, cream],
  ['chat', -8.14, 0.43, 105, 1.03, coal, berry],
  ['cocoa', -12.45, 4, 35, 0.93, camel, navy],
  ['watch', -11.8, 4.95, -139, 1.05, lake, cream],
  ['chat', 11.2, 0.66, -63, 0.97, spruce, berry],
  ['cocoa', 10.31, 1.36, 136, 0.94, butter, cream],
  ['watch', 11.35, 1.83, -134, 1.04, coal, cream],
  ['photo', -8.8, -4.9, 61, 0.97, plum, rose],
  ['chat', -7.9, -2.2, -128, 0.92, lake, navy],
  ['cocoa', -8.15, -1.4, -148, 1.03, berry, butter],
  ['cocoa', 7.06, -4.6, 45, 1.0, cream, berry],
  ['chat', 8.0, -3.83, -117, 0.93, navy, cream],
  ['point', 6.92, -3.98, -58, 0.68, rose, plum],
  ['watch', -4.4, -8, 34, 0.96, spruce, cream],
  ['chat', -3.5, -8.25, 11, 1.01, butter, navy],
  ['watch', 3.3, -7.8, -22, 1.05, berry, coal],
  ['point', 4.05, -7.6, -31, 0.79, lake, butter],
];

// Queue coordinates follow each concession's local counter face. Leave
// a short gap between the customer placing an order and the next family.
function queue([x, z, a]: number[], orders: Guest[]): Guest[] {
  const sin = Math.sin(a),
    cos = Math.cos(a);
  return orders.map(([pose, u, v, turn, size, coat, scarf]) => [
    pose,
    x + u * cos + v * sin,
    z - u * sin + v * cos,
    (a * 180) / Math.PI + 180 + turn,
    size,
    coat,
    scarf,
  ]);
}
const galleryGuests: Guest[] = [
  ...regulars,
  ...queue(booths[0], [
    ['chat', -0.65, 2.17, 0, 0.95, plum, cream],
    ['watch', 0.63, 2.25, 4, 1.04, navy, butter],
    ['watch', -0.52, 3.34, -7, 1.02, camel, berry],
    ['point', -1.23, 3.41, 32, 0.72, rose, cream],
    ['chat', -0.67, 4.39, -14, 0.96, lake, coal],
    ['watch', -0.36, 5.32, 9, 0.96, spruce, rose],
  ]),
  ...queue(booths[1], [
    ['watch', -0.48, 2.26, 0, 0.96, berry, cream],
    ['cocoa', 0.72, 2.22, 4, 0.94, camel, spruce],
    ['chat', 0.54, 3.42, 17, 1.02, navy, berry],
    ['watch', 1.26, 3.52, -9, 0.96, cream, plum],
    ['chat', 0.82, 4.49, 11, 0.88, lake, cream],
    ['watch', 0.51, 5.32, -12, 1.01, spruce, butter],
  ]),
  ['photo', -4, -14.6, 19, 0.92, coal, berry],
  ['cocoa', 4.4, -13, -84, 0.98, plum, butter],
  ['chat', 3.41, -12.72, 112, 1.02, camel, cream],
  ['point', 3.37, -13.59, -4, 0.75, berry, cream],
  // Three pairs. XZ ground placement is resolved on the promenade below.
  ['stroll', 0, 0, 0, 1.01, navy, butter],
  ['stroll', 0, 0, 0, 0.93, berry, cream],
  ['stroll', 0, 0, 0, 0.95, cream, plum],
  ['stroll', 0, 0, 0, 1.04, spruce, berry],
  ['stroll', 0, 0, 0, 0.9, lake, cream],
  ['stroll', 0, 0, 0, 0.97, camel, navy],
];

// The six counter fronts in harbour-market, followed by small groups
// under the strings of lights. Leave a route to the seawall up the middle.
const marketGuests: Guest[] = [
  ...queue(
    [-12.5, 10.6, 0.79],
    [
      ['cocoa', -0.74, 2.26, 18, 0.94, spruce, cream],
      ['chat', 0.28, 2.2, -8, 1.02, navy, berry],
      ['shop', 0.44, 3.27, 11, 0.96, butter, plum],
    ],
  ),
  ...queue(
    [12.5, 10.6, -0.79],
    [
      ['shop', 0.67, 2.12, 9, 0.96, plum, rose],
      ['point', -0.11, 2.32, -18, 0.7, berry, cream],
      ['chat', -0.92, 2.53, -19, 1.01, camel, navy],
    ],
  ),
  // Gingerbread and beeswax candles.
  ...queue(
    [-8.4, 2.2, Math.PI / 2],
    [
      ['shop', -0.68, 2.22, -11, 0.98, berry, butter],
      ['point', 0.17, 2.26, 7, 0.72, lake, cream],
      ['chat', 0.9, 2.38, 19, 1.03, navy, cream],
      ['shop', -0.71, 3.38, 6, 0.92, cream, plum],
    ],
  ),
  ...queue(
    [-8.4, -4.8, Math.PI / 2],
    [
      ['chat', -0.15, 2.31, -11, 1.04, spruce, butter],
      ['shop', 0.76, 2.16, 20, 0.93, plum, cream],
    ],
  ),
  // Spiced cider and paper stars.
  ...queue(
    [8.4, 2.2, -Math.PI / 2],
    [
      ['cocoa', -1.01, 2.27, -9, 0.96, lake, rose],
      ['chat', 0.38, 2.32, 8, 1.02, coal, berry],
      ['shop', 0.62, 3.49, 14, 1, spruce, cream],
    ],
  ),
  ...queue(
    [8.4, -4.8, -Math.PI / 2],
    [
      ['shop', -0.25, 2.1, -8, 0.94, butter, navy],
      ['point', 0.56, 2.19, 14, 0.77, berry, cream],
      ['chat', -0.79, 3.15, -13, 1.03, navy, plum],
    ],
  ),
  ['cocoa', -4.89, 8.39, 82, 0.93, plum, cream],
  ['chat', -3.78, 8.55, -77, 1.04, lake, butter],
  ['shop', -4.5, 9.32, 166, 0.97, camel, berry],
  ['photo', 3.69, 9.5, -153, 1.01, navy, berry],
  ['point', 2.86, 9.08, -144, 0.68, rose, cream],
  ['cocoa', 3.74, -0.76, -63, 0.94, berry, cream],
  ['chat', 2.65, -0.2, 119, 0.99, spruce, camel],
  ['photo', -2.94, -3.05, 10, 0.98, camel, navy],
  ['cocoa', -3.7, -2.62, 29, 0.95, cream, berry],
  ['shop', 4.64, -8.56, -55, 0.97, lake, cream],
  ['chat', 3.71, -7.93, 119, 1.02, berry, butter],
  ['cocoa', 3.64, -9.14, 34, 0.93, navy, rose],
];

type Floor = (x: number, z: number) => number;

// Each pair follows the same continuous loop, with two straight sections
// joined by semicircles. They slow down on the tree side for a closer look.
function stroll(
  anchor: T.Object3D,
  slot: number,
  seconds: number,
  step: T.InstancedBufferAttribute,
  look: T.InstancedBufferAttribute,
  floor?: Floor,
) {
  const lane = slot % 2 ? 0.45 : -0.45;
  const radius = 2.6,
    turn = Math.PI * radius,
    straight = 18;
  const length = 2 * (straight + turn);
  const pause = 7,
    period = 68,
    ramp = 1.4;
  const phase = (seconds + (Math.floor(slot / 2) * period) / 3) % period;
  const t = Math.max(0, phase - pause),
    left = period - pause - t;
  const cruise = period - pause - ramp;
  const travelled =
    t < ramp
      ? (t * t) / (2 * ramp)
      : left < ramp
        ? cruise - (left * left) / (2 * ramp)
        : t - ramp * 0.5;
  const start = 5 + 0.55 * lane;
  const d = (travelled / cruise) * length + start;
  const arc =
    T.MathUtils.clamp(d - straight, 0, turn) +
    T.MathUtils.clamp(d - 2 * straight - turn, 0, turn);
  const theta = arc / radius;
  const mid =
    d < straight
      ? d - 9
      : d < straight + turn
        ? 9
        : d < 2 * straight + turn
          ? 9 - (d - straight - turn)
          : d < length
            ? -9
            : d - length - 9;
  const x = mid - 0.5 + (radius + lane) * Math.sin(theta);
  const z = 16 - (radius + lane) * Math.cos(theta);
  anchor.position.set(x, floor?.(x, z) ?? anchor.position.y, z);
  anchor.rotation.y = Math.PI / 2 - theta;

  // In stance, a foot travels backwards exactly as fast as its owner.
  // In swing, lift the sole and ease it forward to its next contact.
  const distance = d - start + lane * theta;
  const lap = length + lane * 2 * Math.PI;
  const stride = lap / Math.round(lap / (1.04 * anchor.scale.y));
  const weight = T.MathUtils.smoothstep(
    Math.min(distance, lap - distance),
    0,
    0.44,
  );
  const cycle = distance / stride + slot * 0.39;
  const foot = (offset: number) => {
    const p = 2 * ((cycle + offset) % 1);
    const swing = Math.max(0, p - 1);
    const shift = p < 1 ? 0.5 - p : T.MathUtils.smoothstep(swing, 0, 1) - 0.5;
    return [
      ((shift * stride * 0.5) / anchor.scale.y) * weight,
      0.103 * Math.sin(swing * Math.PI) ** 2 * weight,
    ] as const;
  };
  step.setXYZW(slot, ...foot(0), ...foot(0.5));
  const admire = T.MathUtils.smoothstep(Math.min(phase, pause - phase), 0, 1.4);
  look.setX(slot, admire);
}

// After a lazy chunk reload, the walker can come from an earlier Three
// module. Its public type flags survive the change of constructor identity.
function walkerMesh(
  o: T.Object3D,
): o is T.Mesh<T.BufferGeometry, T.MeshStandardMaterial> {
  return (o as T.Mesh).isMesh === true;
}
function forearm(arm: T.Object3D) {
  return arm.children.find((child) => (child as T.Group).isGroup)!;
}
const down = new T.Vector3(0, -1, 0);
// Bend the original walker's two articulated sleeves to reach the phone,
// mittens or cup. Segment lengths are the shoulder/elbow and elbow/palm
// offsets of the atlas walker, in metres.
function reach(arm: T.Object3D, side: number, target: T.Vector3) {
  const fore = forearm(arm);
  const direction = target.sub(arm.position).clone();
  const d = direction.length();
  direction.normalize();
  const bend = new T.Vector3(side * 0.35, -1, 0);
  bend.addScaledVector(direction, -bend.dot(direction)).normalize();
  const length = -fore.position.y;
  const along = (length ** 2 - 0.315 ** 2 + d * d) / (2 * d);
  const elbow = direction
    .clone()
    .multiplyScalar(along)
    .addScaledVector(bend, Math.sqrt(Math.max(0, length ** 2 - along ** 2)));
  arm.quaternion.setFromUnitVectors(down, elbow.clone().normalize());
  fore.quaternion
    .setFromUnitVectors(down, target.sub(elbow).normalize())
    .premultiply(arm.quaternion.clone().invert());
}

// The same detailed faces, profile shoes and joints as street navigation.
// Bake clothing and poses once, then instance them across the plaza.
export function visitorModel(pose: Pose, compact: boolean) {
  return finishSteps(visitorModelSteps([pose], compact)).get(pose)!;
}

// Reuse the two rigid walker masters only for this build. Cloning the
// hierarchy keeps joint transforms private while sharing the CPU source data.
export function* visitorModelSteps(poses: Iterable<Pose>, compact: boolean) {
  const bases = new Map<string, T.Group>();
  const models = new Map<Pose, T.BufferGeometry>();
  let complete = false;
  try {
    for (const pose of poses) {
      const female = pose === 'cocoa' || pose === 'watch' || pose === 'shop';
      const key = female && !compact ? 'female' : 'male';
      let base = bases.get(key);
      if (!base) {
        base = makeWalker(key).group;
        bases.set(key, base);
        yield;
      }
      const geometry = yield* bakeVisitor(base.clone(), pose, compact, female);
      models.set(pose, geometry);
      geometry.computeBoundingSphere();
      yield;
    }
    complete = true;
    return models;
  } finally {
    if (!complete) for (const geometry of models.values()) geometry.dispose();
  }
}

function* bakeVisitor(
  group: T.Group,
  pose: Pose,
  compact: boolean,
  female: boolean,
) {
  const body = group.getObjectByName('Jacket, shoulders and backpack')!;
  const head = group.getObjectByName('Face and hair')!;
  const coat = 0x2c6c70,
    knit = 0x783e32,
    wool = 0xedd9bd,
    glove = 0x363442;
  const skin = 0xbd8e73;
  const piece = (
    owner: T.Object3D,
    g: T.BufferGeometry,
    c: number,
    x: number,
    y: number,
    z: number,
  ) => {
    const item = new T.Mesh(g, new T.MeshBasicMaterial({ color: c }));
    item.position.set(x, y, z);
    owner.add(item);
    return item;
  };
  const roll = (
    owner: T.Object3D,
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => {
    const item = piece(
      owner,
      new T.SphereGeometry(1, compact ? 6 : 10, compact ? 4 : 6),
      c,
      x,
      y,
      z,
    );
    item.scale.set(w, h, d);
    return item;
  };
  const bar = (
    owner: T.Object3D,
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => piece(owner, new T.BoxGeometry(w, h, d), c, x, y, z);

  // On coarse screens, use single mittens, shorter hair under the hat
  // and a simpler eye profile, retaining all poses and both queues.
  if (compact) {
    if (female) head.scale.x = 0.93;
    for (const child of head.children)
      if (
        walkerMesh(child) &&
        [0xdddcd3, 0x222b2b].includes(child.material.color.getHex())
      )
        child.visible = false;
    for (const s of [-1, 1])
      roll(head, 0x322723, s * 0.042, 0.024, 0.089, 0.011, 0.009, 0.006);
  }
  // Replace the summer jacket and backpack with a shaped, quilted coat.
  for (const child of body.children)
    if (walkerMesh(child) && child.material.color.getHex() !== skin)
      child.visible = false;
  const hem = pose === 'watch' ? -0.23 : pose === 'cocoa' ? -0.12 : -0.06;
  const width = female ? 0.19 : 0.205;
  const profile = [new T.Vector2(0, hem), new T.Vector2(width - 0.01, hem)];
  for (let i = 0; i < 6; i++) {
    const y = hem + ((0.4 - hem) * i) / 6;
    const r = width + (female ? 0.016 : 0.008) * Math.cos(i * 1.15);
    profile.push(new T.Vector2(r, y), new T.Vector2(r + 0.009, y + 0.034));
  }
  profile.push(
    new T.Vector2(0.218, 0.4),
    new T.Vector2(0.194, 0.451),
    new T.Vector2(0.08, 0.49),
    new T.Vector2(0, 0.49),
  );
  piece(
    body,
    new T.LatheGeometry(profile, compact ? 9 : 16),
    coat,
    0,
    0,
    0,
  ).scale.z = 0.71;
  roll(body, coat, 0, 0.38, -0.12, 0.193, 0.125, 0.107);
  roll(
    body,
    pose === 'photo' ? coal : knit,
    0,
    0.41,
    -0.15,
    0.181,
    0.089,
    0.084,
  );
  for (let i = 0; i < 5; i++)
    piece(
      body,
      new T.OctahedronGeometry(0.013),
      0xbe9355,
      0,
      hem + 0.06 + i * 0.085,
      0.145,
    );

  // Layered scarf, folded brim, small pom-pom or a wrapped ear band.
  roll(body, knit, 0, 0.477, 0.014, 0.173, 0.077, 0.154).rotation.z = 0.13;
  roll(body, knit, 0, 0.518, 0.018, 0.147, 0.049, 0.129).rotation.z = -0.1;
  bar(body, knit, -0.085, 0.327, 0.153, 0.097, 0.305, 0.03).rotation.z = -0.19;
  for (const y of [0.197, 0.22])
    bar(body, wool, -0.108, y, 0.17, 0.098, 0.011, 0.006).rotation.z = -0.19;
  if (pose !== 'chat') {
    roll(head, knit, 0, 0.117, -0.017, 0.127, 0.119, 0.129);
    piece(
      head,
      new T.CylinderGeometry(0.131, 0.123, 0.065, compact ? 10 : 18),
      knit,
      0,
      0.102,
      -0.007,
    );
    if (pose !== 'photo') {
      piece(
        head,
        new T.CylinderGeometry(0.134, 0.134, 0.013, compact ? 10 : 18),
        wool,
        0,
        0.116,
        -0.007,
      );
      roll(head, wool, 0, 0.235, -0.045, 0.048, 0.05, 0.048);
    }
  } else {
    for (const s of [-1, 1])
      roll(head, knit, s * 0.105, 0.006, 0, 0.036, 0.062, 0.056);
  }
  if (pose === 'point') head.scale.multiplyScalar(1.14);
  head.rotation.x =
    pose === 'point'
      ? -0.39
      : pose === 'photo'
        ? -0.16
        : pose === 'watch'
          ? -0.21
          : 0;
  for (const s of [-1, 1]) {
    const arm = body.getObjectByName(
      s < 0 ? 'Left shoulder' : 'Right shoulder',
    )!;
    for (const child of arm.children)
      if (walkerMesh(child)) child.scale.set(1.2, 1, 1.2);
    if (compact) {
      const fore = forearm(arm);
      for (const child of fore.children)
        if (walkerMesh(child) && child.material.color.getHex() === skin)
          child.visible = false;
      roll(fore, glove, 0, -0.309, 0.005, 0.045, 0.065, 0.033);
    }
    if (pose === 'stroll') {
      arm.rotation.set(0, 0, s * 0.075);
      continue;
    }
    const palm = new T.Vector3(s * 0.153, -0.032, 0.137);
    if (pose === 'photo') palm.set(s * 0.081, 0.673, 0.384);
    if (pose === 'cocoa') palm.set(s * 0.057, 0.328, 0.292);
    if (pose === 'point' && s === 1) palm.set(0.314, 0.774, 0.443);
    if (pose === 'shop' && s === 1) palm.set(0.32, -0.118, 0.107);
    if (pose === 'chat' && s === -1) palm.set(-0.312, 0.265, 0.361);
    reach(arm, s, palm);
  }
  if (pose === 'photo') {
    bar(body, coal, 0, 0.693, 0.393, 0.16, 0.084, 0.014).rotation.x = -0.23;
    bar(body, 0x8ec1ce, 0, 0.695, 0.385, 0.142, 0.074, 0.002).rotation.x =
      -0.23;
    roll(body, 0x162330, -0.049, 0.713, 0.4, 0.012, 0.012, 0.009);
  }
  if (pose === 'cocoa') {
    piece(
      body,
      new T.CylinderGeometry(0.048, 0.033, 0.134, 12),
      berry,
      0,
      0.344,
      0.3,
    );
    piece(
      body,
      new T.CylinderGeometry(0.05, 0.052, 0.019, 12),
      cream,
      0,
      0.415,
      0.3,
    );
  }
  if (pose === 'shop') {
    // Twine handles loop through a mitten. The gift ribbon picks up
    // each shopper's scarf colour without another material or draw.
    bar(body, 0xc7874c, 0.32, -0.384, 0.107, 0.135, 0.296, 0.26);
    bar(body, knit, 0.32, -0.384, 0.107, 0.14, 0.3, 0.037);
    bar(body, wool, 0.32, -0.43, 0.107, 0.142, 0.022, 0.265);
    for (const s of [-1, 1])
      bar(
        body,
        0x96582b,
        0.32,
        -0.177,
        0.107 + s * 0.037,
        0.011,
        0.155,
        0.011,
      ).rotation.x = -s * 0.51;
  }

  yield;
  const pieces: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] = [];
  let vertices = 0,
    size = 0;
  group.traverseVisible((o) => {
    if (!walkerMesh(o)) return;
    pieces.push(o);
    vertices += o.geometry.attributes.position.count;
    size += o.geometry.index?.count ?? o.geometry.attributes.position.count;
  });
  const indices =
    vertices > 65535 ? new Uint32Array(size) : new Uint16Array(size);
  const p = new Float32Array(vertices * 3),
    n = new Float32Array(vertices * 3),
    colors = new Float32Array(vertices * 3),
    parts = new Float32Array(vertices),
    limbs = pose === 'stroll' ? new Float32Array(vertices) : undefined;
  const v = new T.Vector3(),
    normal = new T.Matrix3();
  group.updateMatrixWorld();
  let at = 0,
    next = 0,
    checkpoint = 3072;
  for (const o of pieces) {
    const g: T.BufferGeometry = o.geometry;
    const rgb = o.material.color as T.Color;
    const id = rgb.getHex();
    const fabric =
      id === coat || id === 0x80506f
        ? 1
        : id === knit
          ? 2
          : id === skin
            ? 3
            : 0;
    const color =
      fabric === 3 && o.parent !== head && o.parent !== body
        ? new T.Color(glove)
        : rgb;
    normal.getNormalMatrix(o.matrixWorld);
    const bone = o.parent?.name || o.parent?.parent?.name || '';
    const side = bone.startsWith('Left') ? -1 : 1;
    const limb = bone.endsWith('shoulder')
      ? side * 2
      : /thigh|shin|shoe/.test(bone)
        ? side
        : 0;
    const first = at;
    const count = g.index?.count ?? g.attributes.position.count;
    for (let i = 0; i < count; i++)
      indices[next++] = first + (g.index?.getX(i) ?? i);
    for (let k = 0; k < g.attributes.position.count; k++) {
      v.fromBufferAttribute(g.attributes.position, k).applyMatrix4(
        o.matrixWorld,
      );
      v.toArray(p, at * 3);
      v.fromBufferAttribute(g.attributes.normal, k).applyNormalMatrix(normal);
      v.toArray(n, at * 3);
      color.toArray(colors, at * 3);
      parts[at] = color === rgb ? fabric : 0;
      if (limbs) limbs[at] = limb;
      at++;
    }
    if (at >= checkpoint) {
      yield;
      checkpoint = at + 3072;
    }
  }
  // Only this baked geometry is rendered. Source meshes never reach the GPU.
  const result = new T.BufferGeometry();
  result.setIndex(new T.BufferAttribute(indices, 1));
  result.setAttribute('position', new T.BufferAttribute(p, 3));
  result.setAttribute('normal', new T.BufferAttribute(n, 3));
  result.setAttribute('color', new T.BufferAttribute(colors, 3));
  result.setAttribute('fabric', new T.BufferAttribute(parts, 1));
  if (limbs) result.setAttribute('limb', new T.BufferAttribute(limbs, 1));
  return result;
}

function walkingFabric(fabric: T.MeshStandardMaterial) {
  const walking = fabric.clone();
  walking.customProgramCacheKey = () => 'gallery-walking';
  walking.onBeforeCompile = (shader, renderer) => {
    fabric.onBeforeCompile(shader, renderer);
    shader.vertexShader =
      'attribute vec4 gait; attribute float limb, admire;\n' +
      shader.vertexShader
        .replace(
          'instanceMatrix[3].x*9.4+instanceMatrix[3].z',
          'float(gl_InstanceID)*2.4',
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        vec2 foot=limb<0.?gait.xy:gait.zw;
        if(abs(limb)==1.){
          float mixLeg=clamp((.91-position.y)/.81,0.,1.);
          transformed.z+=foot.x*mixLeg+.7*foot.y*sin(3.14159*mixLeg);
          transformed.y+=foot.y*mixLeg;
        }
        if(abs(limb)==2.){
          float swing=foot.x*1.17;
          transformed.yz=mat2(cos(swing),sin(swing),-sin(swing),cos(swing))*(position.yz-vec2(1.324,0.))+vec2(1.324,0.);
        }
        float turn=admire*(.59*smoothstep(.89,1.28,position.y)+.67*smoothstep(1.42,1.56,position.y));
        transformed.xz=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*transformed.xz;
      `,
        );
  };
  return walking;
}

export function visitorFabric() {
  const fabric = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
  });
  const time = { value: 0 },
    glow = { value: 0 };
  fabric.onBeforeCompile = (shader) => {
    shader.uniforms.guestTime = time;
    shader.uniforms.guestGlow = glow;
    shader.vertexShader =
      `attribute float fabric;
      attribute vec3 knit;
      attribute vec3 complexion;
      uniform float guestTime;
      ` +
      shader.vertexShader
        .replace(
          '#include <color_vertex>',
          `vColor = vec4(fabric < 0.5 ? color : fabric < 1.5 ? instanceColor : fabric < 2.5 ? knit : complexion, 1.0);`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
      float phase=guestTime+instanceMatrix[3].x*9.4+instanceMatrix[3].z;
      float head=smoothstep(1.42,1.55,position.y)*(1.-smoothstep(.18,.30,abs(position.z)));
      float angle=0.17*sin(phase*0.86)*head;
      transformed.xz=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*transformed.xz;
      transformed.y+=0.005*sin(phase*2.1)*smoothstep(0.93,1.54,position.y);`,
        );
    shader.fragmentShader =
      'uniform float guestGlow;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance+=guestGlow*diffuseColor.rgb*vec3(1.,.78,.58)*(.56+.44*abs(normal.z));`,
      );
  };
  return { fabric, time, glow };
}

export function makeVisitors(layout?: 'market' | boolean): T.Group {
  return finishSteps(visitorSteps(layout));
}

export function* visitorSteps(
  layout?: 'market' | boolean,
): Generator<void, T.Group> {
  const market = layout === 'market';
  const compact =
    typeof layout === 'boolean'
      ? layout
      : typeof matchMedia === 'function' &&
        matchMedia('(pointer:coarse)').matches;
  const guests = market ? marketGuests : galleryGuests;
  const group = new T.Group();
  group.name = market ? 'Harbour market shoppers' : 'Gallery visitors';
  const visitors = guests.map(([, x, z, yaw, size]) => {
    const anchor = new T.Object3D();
    anchor.position.set(x, 0, z);
    anchor.rotation.y = (yaw * Math.PI) / 180;
    anchor.scale.setScalar(size);
    return anchor;
  });
  const poses = new Set(guests.map(([type]) => type));
  const models = yield* visitorModelSteps(poses, compact);
  const { fabric, time, glow } = visitorFabric();
  const batches = [...poses].map((pose) => {
    const slots = guests.flatMap(([type], i) => (type === pose ? [i] : []));
    const geometry = models.get(pose)!;
    const moving = pose === 'stroll';
    const mesh = new T.InstancedMesh(
      geometry,
      moving ? walkingFabric(fabric) : fabric,
      slots.length,
    );
    if (moving) {
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      geometry.setAttribute(
        'gait',
        new T.InstancedBufferAttribute(
          new Float32Array(slots.length * 4),
          4,
        ).setUsage(T.DynamicDrawUsage),
      );
      geometry.setAttribute(
        'admire',
        new T.InstancedBufferAttribute(
          new Float32Array(slots.length),
          1,
        ).setUsage(T.DynamicDrawUsage),
      );
    }
    mesh.name = (market ? 'Market shoppers / ' : 'Plaza visitors / ') + pose;
    const scarf = new T.InstancedBufferAttribute(
      new Float32Array(slots.length * 3),
      3,
    );
    const skin = new T.InstancedBufferAttribute(
      new Float32Array(slots.length * 3),
      3,
    );
    const tones = [0xe2ac83, 0x9e5d3e, 0xeab28e, 0xa67a5d, 0x774a35];
    slots.forEach((i, j) => {
      const row = guests[i];
      mesh.setColorAt(j, new T.Color(row[5]));
      scarf.set(new T.Color(row[6]).toArray(), j * 3);
      skin.set(new T.Color(tones[i % tones.length]).toArray(), j * 3);
    });
    geometry.setAttribute('knit', scarf);
    geometry.setAttribute('complexion', skin);
    group.add(mesh);
    return { mesh, slots, moving };
  });
  // Soft local contact for balanced mode, where directional shadows are off.
  const disc = new T.CircleGeometry(0.44, 18)
    .rotateX(-Math.PI / 2)
    .translate(0, 0.016, 0);
  const fade = new Float32Array(disc.attributes.position.count * 4);
  fade[3] = 0.38;
  disc.setAttribute('color', new T.Float32BufferAttribute(fade, 4));
  const shadows = new T.InstancedMesh(
    disc,
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    }),
    visitors.length,
  );
  shadows.name = 'Visitor contact shadows';
  group.add(shadows);
  let floor: Floor | undefined;
  let lastSeconds = -Infinity;
  const setFloor = (sample: Floor) => {
    floor = sample;
    if (market)
      for (const { position } of visitors)
        position.y = sample(position.x, position.z);
    lastSeconds = -Infinity;
  };
  const heights: number[] = [];
  const updateNight = (night: number, seconds: number) => {
    time.value = seconds;
    glow.value = market ? 0.045 + night * 0.5 : night * 0.34;
    let moved = false;
    for (const { mesh, slots, moving } of batches) {
      let changed = false;
      slots.forEach((i, j) => {
        const visitor = visitors[i];
        if (moving && seconds !== lastSeconds) {
          const attrs = mesh.geometry.attributes;
          stroll(
            visitor,
            j,
            seconds,
            attrs.gait as T.InstancedBufferAttribute,
            attrs.admire as T.InstancedBufferAttribute,
            floor,
          );
        } else if (heights[i] === visitor.position.y) return;
        heights[i] = visitor.position.y;
        visitor.updateMatrix();
        mesh.setMatrixAt(j, visitor.matrix);
        shadows.setMatrixAt(i, visitor.matrix);
        moved = true;
        changed = true;
      });
      if (changed) {
        if (moving) {
          mesh.geometry.attributes.gait.needsUpdate = true;
          mesh.geometry.attributes.admire.needsUpdate = true;
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    }
    lastSeconds = seconds;
    if (moved) {
      shadows.instanceMatrix.needsUpdate = true;
      shadows.computeBoundingSphere();
    }
  };
  group.userData = { visitors, updateNight, setFloor };
  updateNight(0, 0);
  return group;
}
