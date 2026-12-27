// The HTML and the runtime should start exactly the same first batch.
export const OVERVIEW_LANES = 4;
type Asset = { file: string };
export type OverviewAsset = Asset & { split?: { tail: Asset[] } };

export function overviewPreloads(overview?: OverviewAsset | null) {
  if (!overview) return [];
  return [overview, ...(overview.split?.tail ?? [])]
    .slice(0, OVERVIEW_LANES)
    .map(({ file }) => '/data/startup/' + file);
}
