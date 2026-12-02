import * as THREE from 'three';
import type { CivicMeshBuilder } from './civic-mesh-builder';

export type Point = [x: number, z: number];
export type Colour = THREE.ColorRepresentation;

export const STONE = 0xc19983;
export const EDGE = 0xd0af99;
export const DARK_STONE = 0xaa8070;
export const GLASS = 0x405b63;
export const METAL = 0x788185;

// Local +X follows the block from Robson toward W Georgia and +Z toward Hamilton.
// The library, concourse and office are parts of the same OSM structure (193).
export function prism(
  mesh: CivicMeshBuilder,
  ring: Point[],
  bottom: number,
  top: number,
  colour: Colour,
) {
  const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: top - bottom,
    bevelEnabled: false,
  });
  mesh.add(geometry.rotateX(-Math.PI / 2), colour, 0, bottom, 0);
}

export function band(
  mesh: CivicMeshBuilder,
  outside: Point[],
  inside: Point[],
  bottom: number,
  top: number,
  colour: Colour,
) {
  prism(mesh, [...outside, ...inside.slice().reverse()], bottom, top, colour);
}

export function span(
  mesh: CivicMeshBuilder,
  a: Point,
  b: Point,
  base: number,
  height: number,
  depth: number,
  colour: Colour,
) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  mesh.box(
    Math.hypot(dx, dz),
    height,
    depth,
    colour,
    (a[0] + b[0]) / 2,
    base + height / 2,
    (a[1] + b[1]) / 2,
    -Math.atan2(dz, dx),
  );
}

export type Vertex = [x: number, y: number, z: number];

// Single exposed surface for glazing bars, paving and fascia. Keep the two
// principal viewpoints (outside and inside the same shell) visible if needed.
export function face(
  mesh: CivicMeshBuilder,
  a: Vertex,
  b: Vertex,
  c: Vertex,
  d: Vertex,
  colour: Colour,
  bothSides = false,
) {
  const vertices = bothSides ? [a, b, c, d, d, c, b, a] : [a, b, c, d];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(vertices.flat(), 3),
  );
  geometry.setIndex(
    bothSides ? [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7] : [0, 1, 2, 0, 2, 3],
  );
  mesh.add(geometry, colour);
}

// A slim bar in three dimensions; box spans handle the level members.
export function glazingBar(
  mesh: CivicMeshBuilder,
  a: Vertex,
  b: Vertex,
  breadth: number,
  height: number,
  colour: Colour,
) {
  const start = new THREE.Vector3(...a),
    end = new THREE.Vector3(...b);
  const direction = end.clone().sub(start);
  const geometry = new THREE.BoxGeometry(breadth, height, direction.length());
  geometry.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      direction.normalize(),
    ),
  );
  const centre = start.lerp(end, 0.5);
  mesh.add(geometry, colour, centre.x, centre.y, centre.z);
}

export function arcPoint(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
