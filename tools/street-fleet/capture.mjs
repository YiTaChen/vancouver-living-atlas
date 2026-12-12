// Export the same indexed model used by the simulation, before baked lighting.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cityModule } from '../../tests/helpers/city-modules.mjs';
const { STREET_FLEET } = await import(cityModule('street-car-specs'));
const { buildStreetBody, buildStreetWheel } = await import(
  cityModule('assets/street-car')
);
const out = process.argv[2];
if (!out) throw Error('Provide a scratch directory');
mkdirSync(out, { recursive: true });
function packet(g) {
  const result = Object.fromEntries(
    ['position', 'normal', 'color', 'fleetFinish'].map((key) => [
      key,
      Array.from(g.attributes[key].array),
    ]),
  );
  result.triangles = Array.from(g.index.array);
  g.dispose();
  return result;
}
for (const spec of STREET_FLEET) {
  const raw = buildStreetBody(spec, 'player', spec.paint, false);
  const data = {
    spec,
    body: packet(raw),
    wheel: packet(buildStreetWheel(spec)),
  };
  writeFileSync(join(out, spec.id + '.json'), JSON.stringify(data));
}
