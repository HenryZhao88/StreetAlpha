import { MODE_LABELS, computeMetrics, primaryPer1000, primaryValue } from './metrics';
import { WINDOWS } from './profiles';
import type { Metrics, RankMode } from './metrics';
import type { Listing, Observation, WindowId } from './types';

export type Row = { listing: Listing; obs: Observation | undefined; metrics: Metrics };

export type Filters = {
  maxRent: number | null;
  minSqft: number | null;
  availableOnly: boolean;
  keepMissingRent: boolean;
};

export type SortKey = 'value' | 'traffic' | 'rent' | 'psf';

export function sortsFor(mode: RankMode): { key: SortKey; label: string }[] {
  return [
    { key: 'value', label: MODE_LABELS[mode].per1000 },
    { key: 'traffic', label: MODE_LABELS[mode].primary },
    { key: 'rent', label: 'Monthly rent, lowest first' },
    { key: 'psf', label: 'Annual rent per sq ft, lowest first' },
  ];
}

export function buildRows(
  listings: Listing[],
  observationById: Map<string, Observation>,
  weights: Record<WindowId, number>,
  enabled: Record<WindowId, boolean>,
  fitWeights: Record<WindowId, number>,
): Row[] {
  return listings.map((listing) => {
    const obs = observationById.get(listing.observationId);
    return { listing, obs, metrics: computeMetrics(listing, obs, weights, enabled, fitWeights) };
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

export function sortRows(rows: Row[], key: SortKey, mode: RankMode): Row[] {
  const value = (r: Row) =>
    key === 'value'
      ? primaryPer1000(r.metrics, mode)
      : key === 'traffic'
        ? primaryValue(r.metrics, mode)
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
  fitWeights: Record<WindowId, number>,
  mode: RankMode,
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
      if (count === null) continue;
      if (mode === 'weekly') {
        if (!enabled[w.id]) continue;
        total = (total ?? 0) + count * w.daysPerWeek * weights[w.id];
      } else {
        total = (total ?? 0) + (count / w.hours) * (fitWeights[w.id] / 100);
      }
    }
    out.set(id, total === null ? null : Math.round(total));
  }
  return out;
}
