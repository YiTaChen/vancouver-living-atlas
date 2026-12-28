import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { makeReindeer, reindeerSteps } = await import(
  cityModule('santa-reindeer')
);

void test('staging yields within each animal and preserves all joint and trace buffers', () => {
  const staged = reindeerSteps();
  let count = 0;
  let result = staged.next();
  while (!result.done) {
    assert.equal(result.value, undefined);
    count++;
    result = staged.next();
  }
  assert.ok(count >= 12, 'body, head and legs are separate steps');
  const cancelled = reindeerSteps();
  for (let i = 0; i < count - 1; i++) cancelled.next();
  cancelled.return();
  assert.deepEqual(cancelled.next(), { done: true, value: undefined });

  const actual = result.value;
  const expected = makeReindeer();
  try {
    assert.deepEqual(
      actual.group.children.map((m) => m.name),
      expected.group.children.map((m) => m.name),
    );
    actual.group.children.forEach(({ geometry }, index) => {
      const original = expected.group.children[index].geometry;
      assert.deepEqual(geometry.index.array, original.index.array);
      for (const [name, attribute] of Object.entries(original.attributes))
        assert.deepEqual(geometry.attributes[name].array, attribute.array);
    });
  } finally {
    actual.dispose();
    expected.dispose();
  }
});

function at(m, x, y, z) {
  return new T.Vector3(m.x * x - m.y * y + m.z, m.y * x + m.x * y + m.w, z);
}

void test('all sixteen hooves plant on the roof and clear it through takeoff and gallop', () => {
  const team = makeReindeer();
  const [deer, lines, glow] = team.group.children;
  const { position, rig } = deer.geometry.attributes;
  const poses = deer.material.uniforms.poses.value;
  const toes = new Set();
  const extension = Array.from({ length: 4 }, () => ({
    min: Infinity,
    max: -Infinity,
  }));
  const nearest = Array.from({ length: poses.length }, () => []);
  for (let i = 0; i < position.count; i++) {
    const j = rig.getX(i),
      x = position.getX(i),
      y = position.getY(i);
    if (y < 1e-6) toes.add(j);
    if (y < 0.45 || x > 6.7) nearest[j].push([x, y]);
  }
  assert.equal(toes.size, 16);
  for (const fraction of [0, 0.05, 0.25, 0.5, 0.75, 1]) {
    for (let frame = 0; frame < 96; frame++) {
      team.update(frame / 32, fraction, 1);
      let min = Infinity,
        max = -Infinity;
      poses.forEach((m, j) => {
        assert.ok(Math.abs(m.x * m.x + m.y * m.y - 1) < 1e-8);
        for (const [x, y] of nearest[j]) {
          min = Math.min(min, m.y * x + m.x * y + m.w);
          max = Math.max(max, m.x * x - m.y * y + m.z);
        }
      });
      if (!fraction) {
        for (const j of toes) assert.equal(poses[j].w, 0);
        assert.ok(Math.abs(min) < 1e-6);
      } else assert.ok(min >= 0, 'hoof grazed the roof');
      assert.ok(max <= 7.95, 'front clearance');
      assert.ok(
        glow.position.distanceTo(at(poses[52], 7.745, 1.773, 0.86)) < 1e-6,
      );
      for (let i = 0; i < 4; i++) {
        const x = i < 2 ? 3.5 : 6.5;
        for (const j of [7, 10]) {
          const fore = at(poses[17 * i + j], x + 0.462, 0.045, 0);
          const hind = at(poses[17 * i + j + 6], x - 0.482, 0.045, 0);
          assert.ok(
            fore.distanceTo(hind) > 0.18,
            'hooves crossed during a tuck',
          );
        }
      }
      if (fraction === 1)
        for (const [i, bounds] of extension.entries()) {
          const p = at(
            poses[17 * i + 7],
            (i < 2 ? 3.5 : 6.5) + 0.462,
            0,
            (i % 2 ? 0.86 : -0.86) - 0.161,
          );
          bounds.min = Math.min(bounds.min, p.x);
          bounds.max = Math.max(bounds.max, p.x);
        }
    }
  }
  for (const b of extension) assert.ok(b.max - b.min > 1.18);
  assert.ok(lines.geometry.attributes.position.array.every(Number.isFinite));
  team.dispose();
});

void test('each moving trace connects its exact pair of brass fittings', () => {
  const team = makeReindeer();
  const [deer, lines] = team.group.children;
  const joints = deer.material.uniforms.poses.value;
  const p = lines.geometry.attributes.position;
  const stride = p.count / 16;
  const ring = (start) => {
    const centre = new T.Vector3();
    for (let i = 0; i < 5; i++)
      centre.add(new T.Vector3().fromBufferAttribute(p, start + i));
    return centre.divideScalar(5);
  };
  for (let frame = 0; frame < 32; frame++) {
    team.update(frame / 19, Math.sin(frame * 0.12) ** 2, frame / 31);
    for (let i = 0; i < 4; i++) {
      const x = i < 2 ? 3.5 : 6.5,
        z = i % 2 ? 0.86 : -0.86;
      for (let j = 0; j < 2; j++) {
        const side = j ? 1 : -1;
        const offset = (4 * i + j * 2) * stride;
        const from =
          i < 2
            ? new T.Vector3(1.42, 0.87, Math.sign(z) * 0.59)
            : at(joints[(i - 2) * 17], x - 3 + 0.298, 1.175, z + side * 0.341);
        const chest = at(joints[i * 17], x + 0.298, 1.175, z + side * 0.341);
        const bit = at(joints[i * 17 + 1], x + 0.835, 1.696, z + 0.16 * side);
        assert.ok(from.distanceTo(ring(offset)) < 1e-5);
        assert.ok(chest.distanceTo(ring(offset + stride - 5)) < 1e-5);
        assert.ok(chest.distanceTo(ring(offset + stride)) < 1e-5);
        assert.ok(bit.distanceTo(ring(offset + stride * 2 - 5)) < 1e-5);
      }
    }
  }
  team.dispose();
});

void test('one body, one trace batch and one glow share the flight without resource churn', () => {
  const team = makeReindeer();
  const scene = new T.Scene();
  scene.add(team.group);
  const parts = team.group.children;
  assert.equal(parts.length, 3);
  assert.ok(parts.reduce((n, p) => n + p.geometry.index.count / 3, 0) < 40000);
  const resources = new Set(parts.flatMap((m) => [m.material, m.geometry]));
  let released = 0;
  for (const r of resources) r.addEventListener('dispose', () => released++);
  const [deer, lines] = parts;
  const stable = deer.geometry.attributes.position.version;
  const moving = lines.geometry.attributes.position.version;
  team.update(8, 0.7, 0.8);
  assert.equal(deer.material.uniforms.night.value, 0.8);
  assert.equal(deer.geometry.attributes.position.version, stable);
  assert.equal(lines.geometry.attributes.position.version, moving + 1);
  team.dispose();
  team.dispose();
  team.update(10, 1, 0);
  assert.equal(team.group.parent, null);
  assert.equal(team.group.children.length, 0);
  assert.equal(released, resources.size);
  assert.equal(lines.geometry.attributes.position.version, moving + 1);
});
