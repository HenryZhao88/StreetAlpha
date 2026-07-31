import { computeMetrics } from './metrics';
import { WINDOWS } from './profiles';
import type { Metrics } from './metrics';
import type { Listing, Observation, WindowId } from './types';

export type Row = { listing: Listing; obs: Observation | undefined; metrics: Metrics };

export type Filters = {
  maxRent: number | null;
  minSqft: number | null;
  availableOnly: boolean;
  keepMissingRent: boolean;
};

export type SortKey = 'footfall' | 'traffic' | 'rent' | 'psf';

export const SORTS: { key: SortKey; label: string }[] = [
  { key: 'footfall', label: 'Footfall per $1,000 rent' },
  { key: 'traffic', label: 'Relevant traffic' },
  { key: 'rent', label: 'Monthly rent, lowest first' },
  { key: 'psf', label: 'Annual rent per sq ft, lowest first' },
];

export function buildRows(
  listings: Listing[],
  observationById: Map<string, Observation>,
  weights: Record<WindowId, number>,
  enabled: Record<WindowId, boolean>,
): Row[] {
  return listings.map((listing) => {
    const obs = observationById.get(listing.observationId);
    return { listing, obs, metrics: computeMetrics(listing, obs, weights, enabled) };
  });
}

export function applyFilters(rows: Row[], f: Filters): Row[] {
  return rows.filter(({ listing, metrics }) => {
    if (f.availableOnly && listing.status !== 'Available') return false;
    if (metrics.monthlyRent === null) {
      if (!f.keepMissingRent) return false;
    } else if (f.maxRent !== null && metrics.monthlyRent > f.maxRent) return false;
    if (f.minSqft !== null && listing.squareFeet !== null && listing.squareFeet < f.minSqft) return false;
    return true;
  });
}

export function sortRows(rows: Row[], key: SortKey): Row[] {
  const value = (r: Row) =>
    key === 'footfall'
      ? r.metrics.footfallPer1000
      : key === 'traffic'
        ? r.metrics.relevantWeekly
        : key === 'rent'
          ? r.metrics.monthlyRent
          : r.metrics.annualPsf;
  const ascending = key === 'rent' || key === 'psf';
  // Rows with a missing value always sort last so they stay visible.
  return [...rows].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va === null && vb === null) return a.listing.id.localeCompare(b.listing.id);
    if (va === null) return 1;
    if (vb === null) return -1;
    return ascending ? va - vb : vb - va;
  });
}

export function observationTraffic(
  observationById: Map<string, Observation>,
  weights: Record<WindowId, number>,
  enabled: Record<WindowId, boolean>,
): Map<string, number | null> {
  const out = new Map<string, number | null>();
  for (const [id, obs] of observationById) {
    const latest = obs.latest;
    if (!latest) {
      out.set(id, null);
      continue;
    }
    let total: number | null = null;
    for (const w of WINDOWS) {
      const count = latest[w.field];
      if (count === null || !enabled[w.id]) continue;
      total = (total ?? 0) + count * w.daysPerWeek * weights[w.id];
    }
    out.set(id, total === null ? null : Math.round(total));
  }
  return out;
}
