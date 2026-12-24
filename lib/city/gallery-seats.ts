import * as T from 'three';

type Point = [number, number, number];

// One café table set. The two batches keep every slat, hinge and sprig
// together without adding individual scene nodes to the plaza.
export function makeSeats() {
  const red = 0xe01c29,
    rim = 0xf83535,
    enamel = 0xb7071e,
    cap = 0x403d41;
  const pin = 0xceb483,
    spruce = 0x18503a;
  const box = new T.BoxGeometry();
  const cylinder = new T.CylinderGeometry(1, 1, 1, 32);
  const cup = new T.CylinderGeometry(1, 0.75, 1, 16);
  const bead = new T.IcosahedronGeometry(1);
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const tint = new T.Color(),
    pose = new T.Object3D(),
    point = new T.Vector3();
  const anchor = new T.Object3D();
  function part(
    g: T.BufferGeometry,
    color: number,
    [x, y, z]: Point,
    [w, h, d]: Point,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    pose.position.set(x, y, z);
    pose.scale.set(w, h, d);
    pose.rotation.set(rx, ry, rz, 'YXZ');
    pose.updateMatrix();
    pose.matrix.premultiply(anchor.matrix);
    tint.setHex(color);
    const offset = positions.length / 3,
      p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      point.fromBufferAttribute(p, i).applyMatrix4(pose.matrix);
      positions.push(point.x, point.y, point.z);
      colors.push(tint.r, tint.g, tint.b);
    }
    for (let i = 0; i < (g.index?.count ?? p.count); i++)
      indices.push(offset + (g.index ? g.index.getX(i) : i));
  }
  function leg(
    x: number,
    y: number,
    z: number,
    endY: number,
    endZ: number,
    width: number,
    depth: number,
    color: number,
  ) {
    part(
      box,
      color,
      [x, (y + endY) / 2, (z + endZ) / 2],
      [width, Math.hypot(endY - y, endZ - z), depth],
      Math.atan2(endZ - z, endY - y),
    );
  }
  function batch() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    positions.length = colors.length = indices.length = 0;
    return g;
  }

  // Curved double backs, dished seats and crossed powder-coated flat straps.
  for (const [angle, radius, twist] of [
    [-1.29, 0.806, -0.125],
    [1.24, 0.924, 0.13],
    [3.31, 0.769, 0.04],
  ]) {
    anchor.position.set(radius * Math.sin(angle), 0, radius * Math.cos(angle));
    anchor.rotation.y = angle + twist;
    anchor.updateMatrix();
    for (const side of [-1, 1]) {
      const x = 0.199 * side;
      leg(x, 0.017, -0.212, 0.439, 0.171, 0.015, 0.032, enamel);
      leg(x, 0.431, 0.165, 0.863, 0.242, 0.018, 0.029, red);
      leg(x * 0.897, 0.017, 0.212, 0.441, -0.173, 0.015, 0.032, red);
      leg(x, 0.429, 0.186, 0.429, -0.183, 0.016, 0.029, enamel);
      part(bead, pin, [x * 1.04, 0.25, 0], [0.006, 0.016, 0.016]);
      for (const d of [-1, 1])
        part(
          box,
          cap,
          [d === -1 ? x : x * 0.897, 0.014, d * 0.213],
          [0.026, 0.028, 0.043],
        );
      part(box, red, [0, 0.114, side * 0.126], [0.375, 0.015, 0.015]);
    }
    for (let i = -2; i <= 2; i++)
      part(
        box,
        red,
        [0, 0.45 + 0.003 * i * i, i * 0.077],
        [0.427, 0.016, 0.0675],
        -0.061 * i,
      );
    for (const y of [0.727, 0.821]) {
      for (let i = -4; i <= 4; i++) {
        const x = i * 0.048;
        part(
          box,
          red,
          [x, y, 0.261 - 0.85 * x * x + (y - 0.821) * 0.148],
          [0.052, 0.073, 0.014],
          0.15,
          1.64 * x,
        );
      }
    }
  }
  anchor.position.set(0, 0, 0);
  anchor.rotation.set(0, 0, 0);
  anchor.updateMatrix();
  for (const side of [-1, 1]) {
    const x = 0.187 * side;
    leg(x, 0.014, -0.287, 0.72, 0.229, 0.021, 0.036, red);
    leg(x * 0.846, 0.014, 0.287, 0.72, -0.229, 0.021, 0.036, enamel);
    part(bead, pin, [x * 1.057, 0.407, 0], [0.008, 0.018, 0.018]);
    for (const d of [-1, 1])
      part(
        box,
        cap,
        [d === -1 ? x : x * 0.846, 0.013, d * 0.287],
        [0.032, 0.026, 0.052],
      );
    part(box, enamel, [0, 0.695, side * 0.23], [0.417, 0.018, 0.023]);
  }
  part(box, red, [0, 0.407, 0], [0.384, 0.018, 0.018]);
  part(cylinder, enamel, [0, 0.723, 0], [0.386, 0.029, 0.386]);
  part(cylinder, rim, [0, 0.741, 0], [0.391, 0.012, 0.391]);

  // Sleeved takeaway cups, a holly ring and a brass candle holder.
  for (const [x, z, colour] of [
    [-0.254, 0.067, spruce],
    [0.182, 0.197, red],
    [0.072, -0.244, 0x834329],
  ]) {
    part(cup, 0xf7f0d6, [x, 0.81, z], [0.047, 0.126, 0.047]);
    part(cylinder, colour, [x, 0.809, z], [0.045, 0.065, 0.045]);
    part(cylinder, 0x392b25, [x, 0.88, z], [0.051, 0.015, 0.051]);
    part(cylinder, 0x4c3a34, [x, 0.892, z], [0.043, 0.01, 0.043]);
  }
  part(cylinder, pin, [0, 0.766, 0], [0.072, 0.038, 0.072]);
  for (let i = 0; i < 18; i++) {
    const a = (i * Math.PI) / 9,
      x = Math.sin(a),
      z = Math.cos(a);
    part(
      bead,
      [spruce, 0x347046, 0x124a39][i % 3],
      [0.095 * x, 0.774, 0.095 * z],
      [0.024, 0.023, 0.056],
      0.29,
      a + 0.68,
    );
    if (i % 3 === 0)
      part(bead, red, [0.097 * x, 0.799, 0.097 * z], [0.016, 0.016, 0.016]);
  }
  part(cylinder, pin, [0, 0.903, 0], [0.06, 0.011, 0.06]);
  for (const d of [-1, 1])
    for (const s of [-1, 1])
      part(box, pin, [d * 0.04, 0.839, s * 0.04], [0.005, 0.132, 0.005]);
  const group = new T.Group();
  group.name = 'Georgia Plaza bistro';
  const furniture = new T.Mesh(
    batch(),
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.47,
      metalness: 0.19,
      emissive: 0x371009,
    }),
  );
  furniture.castShadow = furniture.receiveShadow = true;
  part(cylinder, 0xffbc53, [0, 0.837, 0], [0.049, 0.121, 0.049]);
  part(bead, 0xffefbb, [0, 0.919, 0], [0.012, 0.034, 0.012], 0.215);
  const candle = new T.Mesh(
    batch(),
    new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  );
  candle.userData.sheltered = true;
  group.add(furniture, candle);
  for (const g of [box, cylinder, cup, bead]) g.dispose();
  return group;
}
