import * as T from 'three';
import data from './christmas-stag.json';

// The Blender source in tools/season/stag.py exports millimetre paths with
// variable radii and a handful of solid details. Merge by finish, not spline.
class Batch {
  positions: number[] = [];
  colors: number[] = [];
  indices: number[] = [];
  color = new T.Color();

  vertex(x: number, y: number, z: number) {
    this.positions.push(x, y, z);
    this.colors.push(this.color.r, this.color.g, this.color.b);
    return this.positions.length / 3 - 1;
  }

  geometry() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3));
    if (this.indices.length) {
      g.setIndex(this.indices);
      g.computeVertexNormals();
    }
    return g;
  }
}

function lamp(lights: Batch, halos: Batch, p: T.Vector3, phase: number) {
  const { x, y, z } = p;
  const r = phase % 5 ? 0.015 : 0.021;
  lights.color.setHex(phase % 3 ? 0xffebaa : 0xfffcdf);
  const top = lights.vertex(x, y + r, z);
  lights.vertex(x, y - r, z);
  lights.vertex(x + r, y, z);
  lights.vertex(x, y, z - r);
  lights.vertex(x - r, y, z);
  lights.vertex(x, y, z + r);
  for (let i = 0; i < 4; i++) {
    const a = top + 2 + i,
      b = top + 2 + ((i + 1) % 4);
    lights.indices.push(top, a, b, top + 1, b, a);
  }
  halos.color.setHex(phase % 3 ? 0xffb333 : 0xffdc8c);
  halos.vertex(x, y, z);
}

function sweep(path: number[], body: Batch, lights: Batch, halos: Batch) {
  const sides = path[5] <= 6 ? 4 : 6;
  const pitch = path[1] / 1000;
  body.color.setHex(path[0]);
  const previous = new T.Vector3(),
    centre = new T.Vector3(),
    tangent = new T.Vector3();
  const u = new T.Vector3(0, 0, 1),
    v = new T.Vector3(),
    p = new T.Vector3();
  let nextLamp = pitch * 0.4,
    phase = 0;
  for (let i = 2; i < path.length; i += 4) {
    centre.fromArray(path, i).multiplyScalar(0.001);
    tangent
      .fromArray(path, Math.min(i + 4, path.length - 4))
      .multiplyScalar(0.001);
    tangent.sub(i === 2 ? centre : previous).normalize();
    // Transport one axis along the wire, preserving the section through bends.
    if (Math.abs(u.dot(tangent)) > 0.999) {
      if (Math.abs(tangent.x) < 0.9) u.set(1, 0, 0);
      else u.set(0, 1, 0);
    }
    v.crossVectors(tangent, u).normalize();
    u.crossVectors(v, tangent);
    const radius = path[i + 3] / 1000;
    for (let j = 0; j < sides; j++) {
      const angle = (j * Math.PI * 2) / sides;
      p.copy(centre)
        .addScaledVector(u, radius * Math.cos(angle))
        .addScaledVector(v, radius * Math.sin(angle));
      const a = body.vertex(p.x, p.y, p.z);
      if (i === 2) continue;
      const b = j ? a - 1 : a + sides - 1;
      body.indices.push(b - sides, a - sides, b, b, a - sides, a);
    }
    if (pitch && i > 2) {
      const length = centre.distanceTo(previous);
      while (nextLamp < length) {
        p.lerpVectors(previous, centre, nextLamp / length);
        // On the thicker antler beams, wind the lights around the outside.
        if (radius > 0.011) {
          const angle = phase * 1.23;
          p.addScaledVector(u, radius * Math.cos(angle)).addScaledVector(
            v,
            radius * Math.sin(angle),
          );
        }
        lamp(lights, halos, p, phase++);
        nextLamp += pitch;
      }
      nextLamp -= length;
    }
    previous.copy(centre);
  }
}

function fairyLights() {
  const pixels = new Uint8Array(32 * 32 * 4);
  for (let i = 0; i < 1024; i++) {
    const r = Math.hypot((i % 32) - 15.5, Math.floor(i / 32) - 15.5) / 16;
    const a = Math.max(0, 1 - r) ** 3;
    pixels.set([255, 255, 255, Math.round(255 * a)], i * 4);
  }
  const map = new T.DataTexture(pixels, 32, 32);
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return new T.PointsMaterial({
    map,
    vertexColors: true,
    size: 0.27,
    toneMapped: false,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

/** 3.4 m tall, grounded at y=0, muzzle facing +X, bow towards +Z. */
export function makeStag(): T.Group {
  const body = new Batch(),
    lights = new Batch(),
    halos = new Batch();
  for (const path of data.paths) sweep(path, body, lights, halos);
  for (const surface of data.surfaces) {
    const [color, xyz, triangles] = surface as [number, number[], number[]];
    const start = body.positions.length / 3;
    body.color.setHex(color);
    for (let i = 0; i < xyz.length; i += 3)
      body.vertex(xyz[i] / 1000, xyz[i + 1] / 1000, xyz[i + 2] / 1000);
    for (const index of triangles) body.indices.push(start + index);
  }
  const group = new T.Group();
  group.name = 'Harbour Stag';
  group.add(
    new T.Mesh(
      body.geometry(),
      new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.37,
        metalness: 0.46,
        side: T.DoubleSide,
        emissive: 0x5a2807,
      }),
    ),
    new T.Mesh(
      lights.geometry(),
      new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    ),
    new T.Points(halos.geometry(), fairyLights()),
  );
  return group;
}

export function disposeStag(group: T.Group) {
  group.removeFromParent();
  for (const part of group.children) {
    if (part instanceof T.Points || part instanceof T.Mesh) {
      part.geometry.dispose();
      part.material.map?.dispose();
      part.material.dispose();
    }
  }
  group.clear();
}
