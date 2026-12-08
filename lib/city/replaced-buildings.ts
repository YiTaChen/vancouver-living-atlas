import { SEABUS_REPLACED_IDS } from './seabus-layout';
import { CIVIC_LANDMARK_SITES, LIBRARY_RETAIL_PARTS } from './civic-landmark-sites';
/** Whole measured structures replaced by original landmark geometry. Keep source data for navigation. */
export function replacedBuilding(properties: Record<string, unknown>) {
  const key = String(
    properties.structureId ?? properties.buildingId ?? properties.id,
  );
  return (
    key === CIVIC_LANDMARK_SITES['central-library'].structure ||
    LIBRARY_RETAIL_PARTS.has(Number(properties.id)) ||
    SEABUS_REPLACED_IDS.has(String(properties.id)) ||
    key === 'osm-structure-67' ||
    key === 'osm-structure-14' ||
    key === 'osm-structure-19' ||
    key === '152366'
  );
}
