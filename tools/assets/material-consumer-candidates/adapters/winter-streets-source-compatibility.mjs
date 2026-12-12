import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const sha = (source) => createHash('sha256').update(source).digest('hex');
const label = 'Winter streets navigation';
const winterHash =
  'a8f58c84fc63c6d4137361b19995f9791a0be813071269f18bf618758bd4506a';
const parkHash =
  '307028ae84b4c8e09e3571f276f73409e80cb543c9f3abc90431a105e0a3e368';

// In-memory source audit only. Runtime collision and geometry checks still run
// against the real navigation module. Both endpoints must match byte for byte.
export function projectBeforeWinterStreets(path, source) {
  if (
    path !== 'lib/city/navigation.ts' ||
    !/street-fleet|streetVehicle|neighbourhoodDetails|pursuit\?\./.test(source)
  )
    return { source, reviewed: [] };
  assert.equal(
    sha(source),
    winterHash,
    'Protected pre-seating source drift: reviewed ' + label,
  );
  const lines = source.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  // Descending zero-based positions refer to the locked winter revision.
  lines.splice(1711, 5); // vehicle disposal
  lines.splice(
    1421,
    2,
    '      this.roadster.update(this.wheelDistance, this.steering);\n',
  );
  lines.splice(
    1364,
    1,
    '      const steering = turn*(handling?.steering??1)+(Math.abs(this.speed)>1?(handling?.steeringBias??0):0);\n',
  );
  lines.splice(
    1360,
    1,
    "        (this.carModel === 'roadster' ? ROADSTER_TOP_SPEED : 21)*(handling?.topSpeed??1),\n",
  );
  lines.splice(
    1358,
    1,
    "        stopped ? Math.max(0,this.speed-12*dt) : this.speed + (this.touchBrake ? 0 : forward) * dt * (this.carModel === 'roadster' ? ROADSTER_ACCELERATION : 8)*(handling?.acceleration??1),\n",
  );
  lines.splice(1356, 1); // selected vehicle profile
  lines.splice(1304, 1, '    this.trafficStop?.update(dt);\n');
  lines.splice(1091, 1); // end pursuit on bridge transfer
  lines.splice(962, 1); // mode change
  lines.splice(859, 1); // map placement
  lines.splice(845, 2); // street displays and parking
  lines.splice(362, 8); // vehicle switch
  lines.splice(170, 1); // driver height
  lines.splice(160, 9); // vehicle ownership
  lines.splice(0, 1); // fleet types
  const projected = lines.join('');
  assert.equal(
    sha(projected),
    parkHash,
    'Winter streets projection must restore the exact Stanley Park release',
  );
  return { source: projected, reviewed: [label] };
}
