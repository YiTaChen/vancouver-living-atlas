import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { projectBeforeStanleyPark } from './stanley-park-source-compatibility.mjs';

const sha = (source) => createHash('sha256').update(source).digest('hex');

// Exact navigation.ts revisions at 4c5c914 and its parent c006354. Subtract
// only their reviewed differences before applying the older material receipts.
const libraryHash =
  '2ed9f8166ac4d95dab29ae9234ccca5bcae2edb4ec4beada5069651a28d77511';
const priorHash =
  '96e0a61b27752003abb3ec37742a1945cab2c2f3f70d31de0961483700d7bafc';
const lineEdits = [
  // Navigation imports
  [20, 29],
  // Walkable-floor lookup
  [59, 63],
  // Walking collision
  [601, 605],
  // Ground-probe priority
  [814, 816],
  // Drive mode guard
  [904, 905],
  // Substep distance beside public floors
  [
    1174,
    1179,
    '    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / ((this.e.interiors?.height(this.position.x,this.position.z) !== undefined || this.e.interiors?.height(this.position.x+dx,this.position.z+dz) !== undefined) ? 0.3 : 1.5)));\n',
  ],
  // Indoor movement and wall sliding
  [1182, 1202],
  // Third-person camera containment
  [1444, 1451],
  // Third-person field of view
  [1481, 1482, '        Math.max(0.1, pos.distanceTo(walkTarget))))))\n'],
  // Elevator landing and floor transfer
  [1489, 1510],
  // Walking height on upper floors
  [1512, 1514, "    if (this.surface === 'bridge') return this.position.y;\n"],
  // Ground-height queries
  [1517, 1519],
];

export function projectBeforeLibrary(path, source) {
  const park = projectBeforeStanleyPark(path, source);
  source = park.source;
  if (path !== 'lib/city/navigation.ts' || !source.includes('LIBRARY_WALK_ID'))
    return park;
  assert.equal(
    sha(source),
    libraryHash,
    'Protected pre-seating source drift: reviewed Central Library navigation',
  );
  const lines = source.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  for (const [start, end, prior = ''] of lineEdits.toReversed())
    lines.splice(start, end - start, prior);
  const projected = lines.join('');
  assert.equal(
    sha(projected),
    priorHash,
    'Central Library projection must restore the prior street pilot source',
  );
  return { source: projected, reviewed: [...park.reviewed, 'Central Library navigation'] };
}
