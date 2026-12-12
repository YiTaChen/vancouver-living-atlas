import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { projectBeforeWinterStreets } from './winter-streets-source-compatibility.mjs';

const sha = (text) => createHash('sha256').update(text).digest('hex');

// Navigation's full integrated source and the preceding PR #55 source are both
// locked. Material-only fixtures compare the projection in memory. Production
// always executes the actual rail index and height-aware movement substeps.
const parkHash =
  '307028ae84b4c8e09e3571f276f73409e80cb543c9f3abc90431a105e0a3e368';
const priorHash =
  '2ed9f8166ac4d95dab29ae9234ccca5bcae2edb4ec4beada5069651a28d77511';
const label = 'Stanley Park obstacle navigation';

export function projectBeforeStanleyPark(path, source) {
  const winter = projectBeforeWinterStreets(path, source);
  source = winter.source;
  if (
    path !== 'lib/city/navigation.ts' ||
    !source.includes('StanleyParkObstacleIndex')
  )
    return winter;
  assert.equal(
    sha(source),
    parkHash,
    'Protected pre-seating source drift: reviewed ' + label,
  );
  const lines = source.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  // Descending, zero-based slices keep the old library's floor and substeps.
  lines.splice(
    1186,
    5,
    '    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (nearPublicFloor ? 0.3 : 1.5)));\n',
  );
  lines.splice(821, 3); // park rail collision query
  lines.splice(190, 3); // per-city index creation
  lines.splice(188, 1); // index field
  lines.splice(33, 1); // index import
  const projected = lines.join('');
  assert.equal(
    sha(projected),
    priorHash,
    'Stanley Park projection must restore the exact Central Library release',
  );
  return { source: projected, reviewed: [...winter.reviewed, label] };
}
