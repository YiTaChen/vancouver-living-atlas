import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { createCanopyGeometry, prepareConiferOrbit, CANOPY_TRIANGLE_BUDGETS } =
  await import(cityModule('assets/tree-canopy'));

for (const conifer of [false, true]) {
  for (const detail of ['medium', 'distant', 'motion']) {
    test(`${conifer ? 'conifer' : 'broadleaf'} ${detail} preserves height/clearance and existing triangle budget`, () => {
      const a = createCanopyGeometry(conifer, detail),
        b = createCanopyGeometry(conifer, detail),
        corners = a.index.array,
        position = a.getAttribute('position'),
        normal = a.getAttribute('normal'),
        color = a.getAttribute('color');
      assert.deepEqual(corners, b.index.array);
      assert.equal(corners.length / 3, a.userData.triangles);
      assert.equal(
        a.userData.triangles,
        detail === 'motion'
          ? 14
          : conifer
            ? 40
            : detail === 'medium'
              ? 240
              : 60,
      );
      assert.ok(
        corners.length / 3 <=
          CANOPY_TRIANGLE_BUDGETS[conifer ? 'conifer' : 'broadleaf'][detail],
      );
      assert.equal(
        position.count,
        detail === 'motion'
          ? conifer
            ? 17
            : 9
          : conifer
            ? 48
            : detail === 'medium'
              ? 126
              : 36,
      );
      assert.equal(
        new Set(corners).size,
        position.count,
        'every vertex is used',
      );
      assert.equal(a.groups.length, 0, 'one existing draw, no per-lobe groups');
      assert.equal(a.userData.originalProceduralAsset, true);
      assert.ok(Math.abs(a.boundingBox.max.y - 1) < 1e-6);
      assert.ok(a.boundingBox.min.y >= 0.25);
      for (const attr of ['position', 'normal', 'color']) {
        assert.deepEqual(
          a.getAttribute(attr).array,
          b.getAttribute(attr).array,
        );
        assert.ok(a.getAttribute(attr).array.every(Number.isFinite));
        assert.equal(a.getAttribute(attr).count, position.count);
      }
      const p = new THREE.Vector3(),
        n = new THREE.Vector3();
      for (let i = 0; i < position.count; i++) {
        p.fromBufferAttribute(position, i);
        n.fromBufferAttribute(normal, i);
        assert.ok(
          Math.hypot(p.x, p.z) <= 0.285001,
          'crown must stay inside pre-existing clearance disk',
        );
        assert.ok(Math.abs(n.length() - 1) < 1e-5);
        for (const value of [color.getX(i), color.getY(i), color.getZ(i)])
          assert.ok(
            value > 0.5 && value <= 1.05,
            'subtle baked shade without overbright/black trees',
          );
      }
      const p0 = new THREE.Vector3(),
        p1 = new THREE.Vector3(),
        p2 = new THREE.Vector3();
      for (let i = 0; i < corners.length; i += 3) {
        p0.fromBufferAttribute(position, corners[i]);
        p1.fromBufferAttribute(position, corners[i + 1]);
        p2.fromBufferAttribute(position, corners[i + 2]);
        const face = p1.sub(p0).cross(p2.sub(p0));
        assert.ok(face.lengthSq() > 1e-10, 'no degenerate canopy triangles');
        const vertexNormals = new THREE.Vector3();
        for (let k = 0; k < 3; k++)
          vertexNormals.add(n.fromBufferAttribute(normal, corners[i + k]));
        assert.ok(
          face.dot(vertexNormals) > 0,
          'front faces agree with shading normals',
        );
      }
      a.dispose();
      b.dispose();
    });
  }
}

test('crown shade preserves local foliage variation without an extra shader or texture', () => {
  for (const conifer of [false, true]) {
    const g = createCanopyGeometry(conifer),
      position = g.getAttribute('position'),
      colors = g.getAttribute('color');
    let low = 0,
      lowCount = 0,
      high = 0,
      highCount = 0;
    for (let i = 0; i < position.count; i++) {
      if (position.getY(i) < 0.55) {
        low += colors.getY(i);
        lowCount++;
      }
      if (position.getY(i) > 0.85) {
        high += colors.getY(i);
        highCount++;
      }
    }
    assert.ok(lowCount > 0 && highCount > 0);
    assert.ok(high / highCount > low / lowCount + 0.05);
    assert.equal(g.getAttribute('uv'), undefined, 'no new texture sampling');
    g.dispose();
  }
});

test('only back-facing conifer undersides are skipped over an upright forest cell', () => {
  const geometry = createCanopyGeometry(true);
  const material = new THREE.MeshStandardMaterial();
  const mesh = new THREE.InstancedMesh(geometry, material, 12);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const renderer = { shadowMap: { enabled: false } };
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < mesh.count; i++) {
    const size = 5 + i * 2;
    matrix.makeRotationY(i * 2.4).scale(new THREE.Vector3(size, size, size));
    mesh.setMatrixAt(
      i,
      matrix.setPosition((i % 4) * 100, 10 * i, Math.floor(i / 4) * 150),
    );
  }
  mesh.computeBoundingSphere();
  const index = geometry.index;
  const faces = () =>
    Array.from({ length: index.count / 3 }, (_, i) =>
      index.array.slice(i * 3, i * 3 + 3).join(','),
    ).sort((a, b) => a.localeCompare(b));
  const original = faces();
  let orbit = true;
  prepareConiferOrbit(geometry, () => (orbit ? camera : undefined))(mesh);
  assert.deepEqual(faces(), original, 'all triangles retain winding');
  const draw = (eye = camera) => {
    eye.updateMatrixWorld();
    mesh.onBeforeRender(renderer, scene, eye, geometry, material);
    return geometry.drawRange.count;
  };
  const triangle = new THREE.Triangle();
  for (const eye of [
    [150, 6000, 150],
    [3600, 6400, 4200],
    [4000, 2300, 1000],
  ]) {
    camera.position.set(...eye);
    const count = draw();
    assert.ok(count >= index.count / 2 && count < index.count);
    for (let instance = 0; instance < mesh.count; instance++) {
      mesh.getMatrixAt(instance, matrix);
      for (let start = count; start < index.count; start += 3) {
        const vertices = [triangle.a, triangle.b, triangle.c];
        vertices.forEach((p, j) =>
          p
            .fromBufferAttribute(
              geometry.attributes.position,
              index.getX(start + j),
            )
            .applyMatrix4(matrix),
        );
        const view = camera.position.clone().sub(triangle.a);
        assert.ok(triangle.getNormal(new THREE.Vector3()).dot(view) < 0);
      }
    }
    mesh.onAfterRender();
    assert.equal(geometry.drawRange.count, Infinity);
    assert.equal(geometry.index, index, 'no per-frame buffer swaps');
  }
  camera.position.set(150, 2, 150);
  assert.equal(draw(), Infinity);
  camera.position.y = 6000;
  assert.equal(draw(camera.clone()), Infinity);
  orbit = false;
  assert.equal(draw(), Infinity);
  orbit = true;
  renderer.shadowMap.enabled = true;
  assert.equal(draw(), Infinity);
  renderer.shadowMap.enabled = false;
  assert.equal(draw(), index.count / 2);
  mesh.onBeforeShadow();
  assert.equal(geometry.drawRange.count, Infinity);
  material.side = THREE.DoubleSide;
  assert.equal(draw(), Infinity);
  material.side = THREE.FrontSide;
  mesh.instanceMatrix.needsUpdate = true;
  assert.equal(draw(), Infinity, 'damaged and swapped instances stay complete');
});
