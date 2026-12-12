import assert from 'node:assert/strict';
import test from 'node:test';
import { cityModule } from './helpers/city-modules.mjs';

const { STREET_FLEET, makeStreetCar } = await import(
  cityModule('street-fleet')
);
const { Coachwork } = await import(cityModule('assets/street-shell'));
const { buildStreetBody } = await import(cityModule('assets/street-car'));

test('each wheel centre, arch and both traffic LODs agree on stance and offset', () => {
  for (const spec of STREET_FLEET) {
    const car = makeStreetCar(spec.id);
    const { axle, axleOffset, radius, track, width, id } = spec;
    const [shell, ...wheels] = car.group.children;
    const body = new Coachwork(null, spec, 'player');
    const round = (x, z) => [x, z].map((v) => v.toFixed(4)).join(',');
    const centres = new Set();
    for (const wheel of wheels) {
      const { x, y, z } = wheel.position;
      assert.ok(Math.abs(Math.abs(z - axleOffset) - axle) < 1e-6, id);
      assert.equal(Math.abs(x), track);
      assert.equal(y, radius);
      centres.add(round(x, z));
      // Check the actual arch crest, not just the profile dimensions.
      const positions = shell.geometry.attributes.position;
      let crest = Infinity;
      for (let i = 0; i < positions.count; i++) {
        if (
          Math.abs(positions.getZ(i) - z) > 0.0001 ||
          Math.sign(x) * positions.getX(i) < width / 2 - 0.025
        )
          continue;
        crest = Math.min(crest, positions.getY(i));
      }
      assert.ok(
        crest - 2 * radius > 0.02 && crest - 2 * radius < 0.08,
        id + ' tyre clearance ' + (crest - 2 * radius),
      );
      assert.ok(body.edge(z) > radius + body.cut + 0.03, id);
    }
    assert.equal(centres.size, 4);
    for (const lod of ['near', 'mid']) {
      const g = buildStreetBody(spec, lod);
      const a = g.attributes.trafficWheel,
        pivots = new Set();
      for (let i = 0; i < a.count; i++)
        if (a.getW(i)) pivots.add(round(a.getX(i), a.getZ(i)));
      assert.deepEqual(pivots, centres, id + ' ' + lod);
      g.dispose();
    }
    car.dispose();
  }
});

test('the bumper never folds back towards the wheel on short overhangs', () => {
  for (const spec of STREET_FLEET) {
    const body = new Coachwork(null, spec, 'player');
    for (const end of [-1, 1]) {
      const start = spec.axle + spec.axleOffset * end + body.cut;
      assert.ok(start < body.l);
      for (const height of [0, 0.07, 0.25, 0.5, 0.82, 0.96, 1]) {
        let last = start;
        for (let i = 1; i <= 36; i++) {
          const z = end * (start + ((body.l - start) * i) / 36);
          const y = body.floor + height * (body.edge(z) - body.floor);
          const station = end * body.side(1, z, y)[2];
          assert.ok(station > last, spec.id + ' at ' + z);
          last = station;
        }
      }
    }
  }
});
