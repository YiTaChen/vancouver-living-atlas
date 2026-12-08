import * as THREE from 'three';
import { BROCKTON_FIELDS } from './brockton-fields-source';
import { project } from './geo';
import type { TerrainPathDraper } from './terrain-draped-path';

type Point = [number, number];

// The three mapped grass boundaries share neither a height nor a bearing.
// Drape the paint and turf onto the actual ground triangles used for walking.
export function addBrocktonFields(
  terrain: THREE.Group,
  draper: TerrainPathDraper,
) {
  const positions: number[] = [],
    colours: number[] = [];
  const tint = new THREE.Color();
  function append(geometry: THREE.BufferGeometry, colour: number, lift = 0) {
    const attribute = geometry.getAttribute('position');
    tint.setHex(colour);
    for (let i = 0; i < attribute.count; i++) {
      positions.push(
        attribute.getX(i),
        attribute.getY(i) + lift,
        attribute.getZ(i),
      );
      colours.push(tint.r, tint.g, tint.b);
    }
    geometry.dispose();
  }

  function patch(outline: Point[], colour: number, lift = 0, hole?: Point[]) {
    const outer = outline.map(([x, z]) => new THREE.Vector2(x, z));
    const holes = hole ? [hole.map(([x, z]) => new THREE.Vector2(x, z))] : [];
    const faces = THREE.ShapeUtils.triangulateShape(outer, holes);
    const vertices = [...outer, ...holes.flat()];
    const source = new THREE.BufferGeometry();
    source.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        faces.flatMap((face) =>
          face.flatMap((i) => [vertices[i].x, 0, vertices[i].y]),
        ),
        3,
      ),
    );
    const surface = draper.drape(source);
    source.dispose();
    append(surface, colour, lift);
  }

  const outlines = {
    oval: BROCKTON_FIELDS.oval.map(project),
    north: BROCKTON_FIELDS.northCricket.map(project),
    south: BROCKTON_FIELDS.southCricket.map(project),
  };
  const ovalCentre = project([-123.125235, 49.299548]);
  const northWicket = project([-123.123611, 49.299626]);
  const southWicket = project([-123.123267, 49.298605]);
  const inset = (outline: Point[], centre: Point, ratio: number): Point[] =>
    outline.map(([x, z]) => [
      centre[0] + (x - centre[0]) * ratio,
      centre[1] + (z - centre[1]) * ratio,
    ]);

  // The compacted track follows the mapped asymmetric oval, including the
  // straights. Its grass infield and both cricket outfields share one draw.
  const infield = inset(outlines.oval, ovalCentre, 0.89);
  patch(outlines.oval, 0xa49881, 0, infield);
  patch(infield, 0x698449);
  for (const [field, centre] of [
    [outlines.north, northWicket],
    [outlines.south, southWicket],
  ] as const) {
    let outside = field;
    const mown = [0x728e50, 0x778f51];
    for (let i = 0; i < 4; i++) {
      const inside = inset(field, centre, 0.8 - i * 0.2);
      patch(outside, mown[i % 2], 0, inside);
      outside = inside;
    }
    patch(outside, mown[0]);
  }

  function pitchPoint(
    centre: Point,
    angle: number,
    width: number,
    length: number,
  ): Point {
    return [
      centre[0] + width * Math.cos(angle) + length * Math.sin(angle),
      centre[1] + width * Math.sin(angle) - length * Math.cos(angle),
    ];
  }
  function rectangle(
    centre: Point,
    angle: number,
    u: number,
    v: number,
    w: number,
    h: number,
    colour: number,
    lift: number,
  ) {
    const points: Point[] = [
      [u - w / 2, v - h / 2],
      [u + w / 2, v - h / 2],
      [u + w / 2, v + h / 2],
      [u - w / 2, v + h / 2],
    ];
    patch(
      points.map(([x, z]) => pitchPoint(centre, angle, x, z)),
      colour,
      lift,
    );
  }
  // Illustrative field markings follow the long axis of each ground.
  const angle = (10 * Math.PI) / 180;
  const paint = 0xc5c9a6;
  for (const v of [-50, -28, 0, 28, 50])
    rectangle(ovalCentre, angle, 0, v, 53, 0.17, paint, 0.02);
  for (const u of [-26.5, 26.5])
    rectangle(ovalCentre, angle, u, 0, 0.17, 100, paint, 0.02);
  for (const [centre, bearing] of [
    [northWicket, 0.13],
    [southWicket, -0.03],
  ] as const) {
    rectangle(centre, bearing, 0, 0, 3.05, 20.12, 0xb7ab78, 0.02);
    for (const v of [-8.84, 8.84])
      rectangle(centre, bearing, 0, v, 3.5, 0.12, paint, 0.04);
  }
  function supportY(x: number, z: number) {
    const foot = new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [x, 0, z, x + 0.03, 0, z, x, 0, z + 0.03],
        3,
      ),
    );
    const draped = draper.drape(foot);
    const y = draped.getAttribute('position').getY(0);
    draped.dispose();
    foot.dispose();
    return y;
  }
  const bar = (a: THREE.Vector3, b: THREE.Vector3) => {
    const delta = b.clone().sub(a);
    const cylinder = new THREE.CylinderGeometry(
      0.095,
      0.095,
      delta.length(),
      6,
    );
    cylinder.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        delta.normalize(),
      ),
    );
    const midpoint = a.clone().lerp(b, 0.5);
    cylinder.translate(midpoint.x, midpoint.y, midpoint.z);
    append(cylinder.toNonIndexed(), 0xe1dfd2);
    cylinder.dispose();
  };
  for (const v of [-50, 50]) {
    const centre = pitchPoint(ovalCentre, angle, 0, v);
    const [lx, lz] = pitchPoint(centre, angle, -2.8, 0),
      [rx, rz] = pitchPoint(centre, angle, 2.8, 0);
    const leftY = supportY(lx, lz),
      rightY = supportY(rx, rz);
    const crossbarY = (leftY + rightY) / 2 + 3;
    bar(
      new THREE.Vector3(lx, leftY - 0.2, lz),
      new THREE.Vector3(lx, leftY + 8, lz),
    );
    bar(
      new THREE.Vector3(rx, rightY - 0.2, rz),
      new THREE.Vector3(rx, rightY + 8, rz),
    );
    bar(
      new THREE.Vector3(lx, crossbarY, lz),
      new THREE.Vector3(rx, crossbarY, rz),
    );
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  const grounds = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      side: THREE.DoubleSide,
    }),
  );
  grounds.name = 'Brockton Oval and cricket grounds';
  grounds.receiveShadow = true;
  terrain.add(grounds);
}
