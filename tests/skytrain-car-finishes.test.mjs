import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { buildCarFinishes } = await import(cityModule('skytrain-car-finishes'));
const { disposeCabinScene } = await import(cityModule('skytrain-cabin-assets'));
const { campaigns } = await import(cityModule('atlas-campaigns'));
const { cabins } = JSON.parse(
  readFileSync('public/models/blender/metro/manifest.json'),
);

for (const cabin of cabins) {
  test(
    cabin.id +
      ' trim respects every real doorway, seat eye, and cabin envelope at both LODs',
    () => {
      const canada = cabin.id === 'canada-line';
      for (const lod of [0, 1]) {
        const group = buildCarFinishes(cabin, lod);
        try {
          assert.equal(group.children.length, 2);
          const bounds = new THREE.Box3().setFromObject(group);
          const width = canada ? 1.42 : 1.26;
          assert(bounds.min.x > -width && bounds.max.x < width);
          assert(bounds.min.y > (canada ? 1.1 : 0));
          assert(bounds.max.y < (canada ? 3.46 : 2.27));
          let count = 0;
          const spacing = canada ? 6.4 : 4.9,
            floor = canada ? 1.1 : 0;
          // Probe both sides of the aisle. The Expo car has an authored slim
          // pole exactly on centre, so reserve only its 35 mm mounting collar.
          const post = canada ? 0 : 0.0351;
          const openings = [-spacing, 0, spacing].flatMap((z) =>
            [
              [-width, -post],
              [post, width],
            ].map(
              ([lo, hi]) =>
                new THREE.Box3(
                  new THREE.Vector3(lo, floor + 0.025, z - 0.72),
                  new THREE.Vector3(hi, floor + 1.94, z + 0.72),
                ),
            ),
          );
          const v = new THREE.Vector3(),
            b = new THREE.Box3();
          for (const mesh of group.children) {
            const g = mesh.geometry,
              pos = g.attributes.position;
            count += g.index.count / 3;
            for (let i = 0; i < g.index.count; i += 3) {
              b.makeEmpty();
              for (let j = i; j < i + 3; j++)
                b.expandByPoint(v.fromBufferAttribute(pos, g.index.getX(j)));
              for (const opening of openings)
                assert(
                  !b.intersectsBox(opening),
                  'finish must keep the existing doorway clear',
                );
              for (const view of cabin.viewpoints)
                assert(
                  b.distanceToPoint(v.fromArray(view.positionM)) > 0.075,
                  view.id,
                );
            }
          }
          assert(count < 3500);
        } finally {
          disposeCabinScene(group);
        }
      }
    },
  );
}

test('one printed sheet per train type survives sibling release, restores the correct reading direction and frees the last copy', () => {
  const old = globalThis.document;
  const labels = [];
  Reflect.set(globalThis, 'document', {
    createElement(name) {
      assert.equal(name, 'canvas');
      return {
        getContext: () => ({
          fillRect() {},
          fillText(title) {
            labels.push(title);
          },
        }),
      };
    },
  });
  try {
    for (const cabin of cabins) {
      const first = buildCarFinishes(cabin, 0),
        second = buildCarFinishes(cabin, 1);
      const getPrint = (g) =>
        g.getObjectByName('Cabin | lamps and interior cards');
      const sheet = getPrint(first).material.map;
      assert(sheet instanceof THREE.CanvasTexture);
      assert.equal(sheet.colorSpace, THREE.SRGBColorSpace);
      assert(sheet.image.width * sheet.image.height <= 1024 * 800);
      assert.equal(sheet, getPrint(second).material.map);
      const ids = first.userData.campaigns;
      assert.equal(ids.length, cabin.id === 'mark-v' ? 4 : 8);
      assert.equal(new Set(ids).size, Math.min(ids.length, campaigns.length));
      for (const id of ids)
        assert(
          labels.includes(campaigns.find((c) => c.id === id).title.join(' ')),
        );
      const { position, uv } = getPrint(first).geometry.attributes;
      let cards = 0;
      for (let i = 0; i < position.count; i += 4) {
        // Distinguish printed cards from the narrow lamp lenses and line names.
        const w = (uv.getX(i + 1) - uv.getX(i)) * sheet.image.width;
        const h = (uv.getY(i + 3) - uv.getY(i)) * sheet.image.height;
        if (h < 140) continue;
        assert(Math.abs(w / h - 35 / 11) < 0.01);
        assert(position.getY(i + 3) > position.getY(i));
        assert(
          (position.getZ(i + 1) - position.getZ(i)) * position.getX(i) > 0,
        );
        cards++;
      }
      assert.equal(cards, ids.length);
      let disposals = 0;
      sheet.addEventListener('dispose', () => disposals++);
      disposeCabinScene(first);
      assert.equal(disposals, 0);
      disposeCabinScene(second);
      assert.equal(disposals, 1);
      const fresh = buildCarFinishes(cabin, 0);
      assert.notEqual(getPrint(fresh).material.map, sheet);
      disposeCabinScene(fresh);
    }
  } finally {
    if (old === undefined) delete globalThis.document;
    else globalThis.document = old;
  }
});
