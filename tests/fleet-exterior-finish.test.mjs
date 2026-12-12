import test from 'node:test';
import assert from 'node:assert/strict';
import { cityModule } from './helpers/city-modules.mjs';

const { STREET_FLEET } = await import(cityModule('street-car-specs'));
const { buildStreetBody, buildStreetWheel } = await import(
  cityModule('assets/street-car')
);

test('Blender occlusion fits all 13 full-detail shells and changing paint preserves trim, normals and anchors', () => {
  for (const spec of STREET_FLEET) {
    const baked = buildStreetBody(spec, 'player', 0xffffff);
    const raw = buildStreetBody(spec, 'player', 0xffffff, false);
    const wheel = buildStreetWheel(spec);
    const { position, normal, color, fleetFinish } = baked.attributes;
    assert.equal(baked.userData.occlusionVertices, position.count, spec.id);
    assert.deepEqual(baked.index.array, raw.index.array);
    assert.deepEqual(position.array, raw.attributes.position.array);
    assert.deepEqual(normal.array, raw.attributes.normal.array);
    assert.deepEqual(fleetFinish.array, raw.attributes.fleetFinish.array);
    let occluded = 0,
      unoccluded = 0;
    for (let i = 0; i < color.count; i++) {
      const delta = raw.attributes.color.getX(i) - color.getX(i);
      if (delta > 1e-5) occluded++;
      else unoccluded++;
      assert.ok(delta >= 0);
      assert.ok(
        Math.abs(
          Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1,
        ) < 0.0001,
        spec.id,
      );
    }
    assert.ok(occluded > 250 && unoccluded > 250, spec.id);
    assert.ok((baked.index.count + 4 * wheel.index.count) / 3 < 55000, spec.id);
    const tinted = buildStreetBody(spec, 'player', 0x192e4f);
    for (let i = 0; i < color.count; i++) {
      if (fleetFinish.getX(i))
        assert.ok(tinted.attributes.color.getX(i) < color.getX(i));
      else assert.equal(tinted.attributes.color.getX(i), color.getX(i));
    }
    for (const g of [raw, baked, tinted, wheel]) g.dispose();
  }
});
