import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const sha = (source) => createHash('sha256').update(source).digest('hex');
const launchHash =
  'd84ca137c204a8fe857fb311013124f238282d07d039411c582cd58719672cb7';
const reviewedHash =
  '5286c097179877da8ede167f219d6444a0b6bc626ed73e7b906e325c0db4af90';
const priorHash =
  'd816c253b44be7825eb5f1f2c6e714214da9cc228e5da30f70350fbde6023cc5';

// Zero-based, end-exclusive ranges in the reviewed water-world.ts only.
// Reverse the staged constructor, obstacle batches and shoreline checkpoints.
// All hull, seam, depth and solid-footprint calculations remain protected.
const lineEdits = [
  [71, 72],
  [91, 92],
  [
    97,
    138,
    "    for (const p of core) this.index(p, 'core');\n" +
      "    for (const p of this.regional) this.index(p, 'regional');\n",
  ],
  [
    150,
    152,
    '    for (const s of surfaces) if (s.polygon) this.index(s.polygon);\n',
  ],
  [153, 154],
  [197, 203],
  [207, 208],
];

export function projectBeforeWaterIndexSteps(source) {
  const hash = sha(source);
  if (hash === priorHash) return { source, reviewed: [] };
  const reviewed = [];
  if (hash === launchHash) {
    source = source.replace(
      "      'coal-harbour': [-123.1225, 49.293],",
      "      'coal-harbour': [-123.125, 49.295],",
    );
    reviewed.push('Coal Harbour launch point');
  }
  assert.equal(
    sha(source),
    reviewedHash,
    'Protected pre-seating source drift: reviewed water index batches',
  );
  const lines = source.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  for (const [start, end, prior = ''] of lineEdits.toReversed())
    lines.splice(start, end - start, prior);
  const projected = lines.join('');
  assert.equal(
    sha(projected),
    priorHash,
    'Water index projection must restore the original collision source',
  );
  return {
    source: projected,
    reviewed: [...reviewed, 'batched water collision index construction'],
  };
}
