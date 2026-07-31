import { WINDOWS } from './profiles';
import type { Listing, Observation, WindowId } from './types';

export type WindowResult = {
  id: WindowId;
  label: string;
  clock: string;
  days: string;
  count: number | null;
  perHour: number | null;
  weight: number;
  enabled: boolean;
  weeklyOccurrences: number;
  weightedWeekly: number | null;
};

export type Quality = {
  level: 'Good' | 'Partial' | 'None';
  notes: string[];
};

export type Metrics = {
  windows: WindowResult[];
  relevantWeekly: number | null;
  peak: { id: WindowId; label: string; perHour: number } | null;
  annualPsf: number | null;
  footfallPer1000: number | null;
  monthlyRent: number | null;
  squareFeet: number | null;
  quality: Quality;
  season: string | null;
};

export function assessQuality(obs: Observation | undefined): Quality {
  if (!obs || !obs.latest) return { level: 'None', notes: ['No count location matched to this storefront.'] };
  const notes: string[] = [];
  const missing = WINDOWS.filter((w) => obs.latest![w.field] === null);
  if (missing.length) notes.push(`${missing.map((w) => w.label.toLowerCase()).join(' and ')} not counted in the latest round`);
  if (obs.seasons.length < 4) notes.push(`only ${obs.seasons.length} count rounds on record`);
  notes.push(`${obs.seasons.length} count rounds on record, latest ${obs.latest.label}`);
  return { level: missing.length ? 'Partial' : 'Good', notes };
}

export function computeMetrics(
  listing: Listing,
  obs: Observation | undefined,
  weights: Record<WindowId, number>,
  enabled: Record<WindowId, boolean>,
): Metrics {
  const latest = obs?.latest ?? null;

  const windows: WindowResult[] = WINDOWS.map((w) => {
    const count = latest?.[w.field] ?? null;
    const weight = weights[w.id];
    return {
      id: w.id,
      label: w.label,
      clock: w.clock,
      days: w.days,
      count,
      perHour: count === null ? null : Math.round(count / w.hours),
      weight,
      enabled: enabled[w.id],
      weeklyOccurrences: w.daysPerWeek,
      weightedWeekly: count === null || !enabled[w.id] ? null : count * w.daysPerWeek * weight,
    };
  });

  const contributing = windows.filter((w) => w.weightedWeekly !== null);
  const relevantWeekly = contributing.length
    ? Math.round(contributing.reduce((sum, w) => sum + (w.weightedWeekly ?? 0), 0))
    : null;

  const counted = windows.filter((w) => w.perHour !== null);
  const peakWindow = counted.length
    ? counted.reduce((best, w) => ((w.perHour ?? 0) > (best.perHour ?? 0) ? w : best))
    : null;

  const monthlyRent = listing.rent?.monthly ?? null;
  const squareFeet = listing.squareFeet;

  return {
    windows,
    relevantWeekly,
    peak: peakWindow ? { id: peakWindow.id, label: peakWindow.label, perHour: peakWindow.perHour ?? 0 } : null,
    annualPsf: monthlyRent !== null && squareFeet ? Math.round((monthlyRent * 12) / squareFeet) : null,
    footfallPer1000:
      relevantWeekly !== null && monthlyRent ? Math.round(relevantWeekly / (monthlyRent / 1000)) : null,
    monthlyRent,
    squareFeet,
    quality: assessQuality(obs),
    season: latest?.label ?? null,
  };
}
