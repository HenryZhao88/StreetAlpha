import { WINDOWS } from './profiles';
import type { Listing, Observation, WindowId } from './types';

export type RankMode = 'weekly' | 'fit';

export const MODES: { id: RankMode; label: string; question: string }[] = [
  {
    id: 'weekly',
    label: 'Weekly opportunity',
    question: 'How many pedestrians pass during the counted periods in a typical week?',
  },
  {
    id: 'fit',
    label: 'Business-hour fit',
    question: 'How well does the counted traffic match the hours this business trades in?',
  },
];

export const MODE_LABELS: Record<RankMode, { primary: string; primaryShort: string; per1000: string; per1000Short: string; unit: string }> = {
  weekly: {
    primary: 'Relevant traffic',
    primaryShort: 'Relevant traffic',
    per1000: 'Footfall per $1,000 of rent',
    per1000Short: 'Footfall per $1k',
    unit: 'pedestrians per week',
  },
  fit: {
    primary: 'Business-hour fit',
    primaryShort: 'Business-hour fit',
    per1000: 'Business fit per $1,000 of rent',
    per1000Short: 'Fit per $1k',
    unit: 'weighted pedestrians per hour',
  },
};

export type WindowResult = {
  id: WindowId;
  label: string;
  clock: string;
  days: string;
  count: number | null;
  perHour: number | null;
  hours: number;
  weight: number;
  enabled: boolean;
  weeklyOccurrences: number;
  weightedWeekly: number | null;
  fitWeight: number;
  fitShare: number | null;
};

export type Quality = {
  level: 'Good' | 'Partial' | 'None';
  notes: string[];
};

export type Metrics = {
  windows: WindowResult[];
  relevantWeekly: number | null;
  footfallPer1000: number | null;
  fit: number | null;
  fitPer1000: number | null;
  peak: { id: WindowId; label: string; perHour: number } | null;
  annualPsf: number | null;
  monthlyRent: number | null;
  squareFeet: number | null;
  quality: Quality;
  season: string | null;
};

export const FIT_WEIGHT_TOTAL = 100;

export const fitWeightsTotal = (w: Record<WindowId, number>) =>
  WINDOWS.reduce((sum, win) => sum + (Number.isFinite(w[win.id]) ? w[win.id] : 0), 0);

export const fitWeightsValid = (w: Record<WindowId, number>) => fitWeightsTotal(w) === FIT_WEIGHT_TOTAL;

export function primaryValue(m: Metrics, mode: RankMode) {
  return mode === 'weekly' ? m.relevantWeekly : m.fit;
}

export function primaryPer1000(m: Metrics, mode: RankMode) {
  return mode === 'weekly' ? m.footfallPer1000 : m.fitPer1000;
}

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
  fitWeights: Record<WindowId, number>,
): Metrics {
  const latest = obs?.latest ?? null;

  const windows: WindowResult[] = WINDOWS.map((w) => {
    const count = latest?.[w.field] ?? null;
    const weight = weights[w.id];
    const fitWeight = fitWeights[w.id];
    return {
      id: w.id,
      label: w.label,
      clock: w.clock,
      days: w.days,
      count,
      perHour: count === null ? null : Math.round(count / w.hours),
      hours: w.hours,
      weight,
      enabled: enabled[w.id],
      weeklyOccurrences: w.daysPerWeek,
      weightedWeekly: count === null || !enabled[w.id] ? null : count * w.daysPerWeek * weight,
      fitWeight,
      fitShare: count === null ? null : (count / w.hours) * (fitWeight / 100),
    };
  });

  const contributing = windows.filter((w) => w.weightedWeekly !== null);
  const relevantWeekly = contributing.length
    ? Math.round(contributing.reduce((sum, w) => sum + (w.weightedWeekly ?? 0), 0))
    : null;

  // A missing count only blocks the fit when that window actually carries weight.
  const fitBlocked = windows.some((w) => w.count === null && w.fitWeight > 0);
  const fit = fitBlocked
    ? null
    : Math.round(windows.reduce((sum, w) => sum + (w.fitShare ?? 0), 0));

  const counted = windows.filter((w) => w.perHour !== null);
  const peakWindow = counted.length
    ? counted.reduce((best, w) => ((w.perHour ?? 0) > (best.perHour ?? 0) ? w : best))
    : null;

  const monthlyRent = listing.rent?.monthly ?? null;
  const squareFeet = listing.squareFeet;
  const perThousand = (value: number | null) =>
    value !== null && monthlyRent ? Math.round(value / (monthlyRent / 1000)) : null;

  return {
    windows,
    relevantWeekly,
    footfallPer1000: perThousand(relevantWeekly),
    fit,
    fitPer1000: perThousand(fit),
    peak: peakWindow ? { id: peakWindow.id, label: peakWindow.label, perHour: peakWindow.perHour ?? 0 } : null,
    annualPsf: monthlyRent !== null && squareFeet ? Math.round((monthlyRent * 12) / squareFeet) : null,
    monthlyRent,
    squareFeet,
    quality: assessQuality(obs),
    season: latest?.label ?? null,
  };
}
