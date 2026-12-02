import { project } from './geo';
import { CIVIC_LANDMARK_SITES } from './civic-landmark-sites';
import {
  LIBRARY_CORE,
  LIBRARY_LIFT,
  LIBRARY_LEVELS,
  LIBRARY_STAIRS,
  LIBRARY_ROOF_VOID,
  LIBRARY_STOREY,
  libraryFloorExtensions,
  libraryGalleryContains,
  libraryGalleryRailBlocks,
  libraryFloorSolids,
  libraryFloorY,
  type LibrarySolid,
} from './assets/library-interior-layout';
import {
  LIBRARY_MAIN_DOOR,
  LIBRARY_CAFE_BAYS,
  LIBRARY_STACK_POST_X,
  LIBRARY_OUTER_PORTALS,
  libraryConcourseContains,
  libraryConcourseY,
} from './library-concourse';

export const LIBRARY_WALK_ID = 'central-library-public-floor';
const placement = CIVIC_LANDMARK_SITES['central-library'].placement;
const [centerX, centerZ] = project([placement.lon, placement.lat]);
const cos = Math.cos(placement.yaw),
  sin = Math.sin(placement.yaw);
const radius = 0.31; // Walker body clearance at handrails, doors and shelves.
const bodySamples = [
  [-radius, 0],
  [radius, 0],
  [0, -radius],
  [0, radius],
] as const;

export function nearLibrary(x: number, z: number) {
  return Math.abs(x - centerX) < 65 && Math.abs(z - centerZ) < 65;
}
function inRect(x: number, z: number, r: LibrarySolid, margin = 0) {
  return (
    x >= r.minX - margin &&
    x <= r.maxX + margin &&
    z >= r.minZ - margin &&
    z <= r.maxZ + margin
  );
}
const minLevel = LIBRARY_LEVELS[0],
  maxLevel = LIBRARY_LEVELS[LIBRARY_LEVELS.length - 1];
const nearestStorey = (y: number) =>
  Math.round((y - libraryFloorY(minLevel)) / LIBRARY_STOREY) + minLevel;

/** Height of a supported foot, null for an owned wall, undefined outside this visit. */
export function libraryLocalFoot(
  x: number,
  z: number,
  referenceY?: number,
): number | null | undefined {
  const foot = referenceY ?? libraryFloorY(2);
  const level = Math.max(minLevel, Math.min(maxLevel, nearestStorey(foot)));
  const inCore = inRect(x, z, LIBRARY_CORE);
  const extensions = libraryFloorExtensions(level);
  const inExtension =
    extensions.some((box) => inRect(x, z, box)) ||
    libraryGalleryContains(level, x, z);
  const inHall = libraryConcourseContains(x, z);
  if (!inCore && !inExtension && !inHall) return undefined;

  const inDoor =
    x >= LIBRARY_MAIN_DOOR.minX + radius &&
    x <= LIBRARY_MAIN_DOOR.maxX - radius;
  const nearFacade =
    Math.abs(z - LIBRARY_CORE.maxZ) < radius + 0.13 &&
    x >= LIBRARY_CORE.minX - radius &&
    x <= LIBRARY_CORE.maxX + radius;
  if (nearFacade && (level !== 2 || !inDoor)) return null;

  if (inCore || inExtension) {
    if (
      level >= 2 &&
      level < 9 &&
      Math.abs(z - (LIBRARY_CORE.maxZ - 0.25)) < 0.28 + radius &&
      LIBRARY_STACK_POST_X.some((px) => Math.abs(x - px) < 0.25 + radius)
    )
      return null;

    const stair = LIBRARY_STAIRS;
    if (z > stair.topZ && z < stair.bottomZ) {
      if (
        Math.min(Math.abs(x - stair.minX), Math.abs(x - stair.maxX)) <
        radius + 0.1
      )
        return null;
      if (x > stair.minX && x < stair.maxX) {
        const rise =
          ((stair.bottomZ - z) / (stair.bottomZ - stair.topZ)) * LIBRARY_STOREY;
        const lower = nearestStorey(foot - rise);
        const y = libraryFloorY(lower) + rise;
        if (lower < minLevel || lower >= maxLevel || Math.abs(foot - y) > 0.42)
          return null;
        if (
          lower >= 2 &&
          lower < 8 &&
          Math.abs(x - stair.dividerX) < radius + 0.12
        )
          return null;
        return y;
      }
    }

    if (
      level === maxLevel &&
      inRect(x, z, LIBRARY_ROOF_VOID) &&
      z > LIBRARY_ROOF_VOID.minZ &&
      z < LIBRARY_ROOF_VOID.maxZ
    )
      return null;
    const y = libraryFloorY(level);
    // A player cannot step off a flight into a distant floor across its side.
    if (Math.abs(foot - y) > 0.42) return null;
    const fixtures = libraryFloorSolids(level);
    if (fixtures.some((box) => inRect(x, z, box, radius))) return null;
    if (libraryGalleryRailBlocks(level, x, z, radius)) return null;
    for (const [dx, dz] of bodySamples) {
      const px = x + dx,
        pz = z + dz;
      if (
        !inRect(px, pz, LIBRARY_CORE) &&
        !extensions.some((box) => inRect(px, pz, box)) &&
        !libraryGalleryContains(level, px, pz) &&
        !(level === 2 && inDoor && libraryConcourseContains(px, pz))
      )
        return null;
    }
    return y;
  }

  if (
    LIBRARY_CAFE_BAYS.some(
      (bay) =>
        Math.abs(x - bay.x) < 1.18 + radius &&
        Math.abs(z - bay.z) < 0.5 + radius,
    )
  )
    return null;
  if (
    LIBRARY_OUTER_PORTALS.some(
      (p) =>
        Math.abs(x - p.x) < radius + 0.12 &&
        (z < p.minZ + radius || z > p.maxZ - radius),
    )
  )
    return null;

  if (x > LIBRARY_OUTER_PORTALS[0].x && x < LIBRARY_OUTER_PORTALS[1].x) {
    for (const [dx, dz] of bodySamples) {
      if (
        !libraryConcourseContains(x + dx, z + dz) &&
        !(inDoor && inRect(x + dx, z + dz, LIBRARY_CORE))
      )
        return null;
    }
  }
  const y = libraryConcourseY(x, z);
  if (referenceY !== undefined && Math.abs(y - referenceY) > 0.45) return null;
  return y;
}

export function libraryWalkFoot(
  worldX: number,
  worldZ: number,
  referenceY?: number,
) {
  if (!nearLibrary(worldX, worldZ)) return undefined;
  const dx = worldX - centerX,
    dz = worldZ - centerZ;
  const y = libraryLocalFoot(
    cos * dx - sin * dz,
    sin * dx + cos * dz,
    referenceY === undefined ? undefined : referenceY - placement.baseY,
  );
  return typeof y === 'number' ? placement.baseY + y : y;
}

/** Only the open plazas beyond the two concourse portals meet ordinary city ground. */
export function libraryOpenPlaza(worldX: number, worldZ: number) {
  const x = cos * (worldX - centerX) - sin * (worldZ - centerZ);
  return x < LIBRARY_OUTER_PORTALS[0].x || x > LIBRARY_OUTER_PORTALS[1].x;
}

/** Preserve the unobstructed part of a diagonal joystick input along the
 * building's rotated aisles and handrails. Each candidate stays on the
 * current floor or adjoining part of the same flight. */
export function libraryWallSlide(
  x: number,
  y: number,
  z: number,
  dx: number,
  dz: number,
) {
  const along = cos * dx - sin * dz,
    across = sin * dx + cos * dz;
  function support(sx: number, sz: number) {
    if (Math.abs(sx) + Math.abs(sz) < 1e-6) return undefined;
    const toX = x + sx,
      toZ = z + sz,
      foot = libraryWalkFoot(toX, toZ, y);
    return typeof foot === 'number' ? { x: toX, y: foot, z: toZ } : undefined;
  }
  if (Math.abs(along) > Math.abs(across))
    return (
      support(cos * along, -sin * along) ?? support(sin * across, cos * across)
    );
  return (
    support(sin * across, cos * across) ?? support(cos * along, -sin * along)
  );
}

/** The bank opens toward +Z. Eligibility uses the visitor's supported
 * integer landing and body heading rather than the orbit camera position. */
export function libraryLiftFloor(x: number, y: number, z: number, yaw: number) {
  if (
    !nearLibrary(x, z) ||
    !Number.isFinite(yaw) ||
    Math.cos(yaw - placement.yaw) > -0.4
  )
    return null;
  const dx = x - centerX,
    dz = z - centerZ;
  const localX = cos * dx - sin * dz,
    localZ = sin * dx + cos * dz;
  const bank = LIBRARY_LIFT,
    front = bank.z + bank.depth / 2;
  if (
    Math.abs(localX - bank.x) > bank.width / 2 - radius ||
    localZ < front + radius ||
    localZ > front + 2.8
  )
    return null;
  const localY = y - placement.baseY,
    level = nearestStorey(localY);
  if (
    level < minLevel ||
    level > maxLevel ||
    Math.abs(libraryFloorY(level) - localY) > 0.1 ||
    libraryLocalFoot(localX, localZ, localY) !== libraryFloorY(level)
  )
    return null;
  return level;
}

export function libraryLiftDestination(x: number, z: number, level: number) {
  if (!Number.isInteger(level) || level < minLevel || level > maxLevel)
    return undefined;
  const target = placement.baseY + libraryFloorY(level);
  return libraryWalkFoot(x, z, target) === target ? target : undefined;
}
