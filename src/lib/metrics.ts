import { WINDOWS } from './profiles';
import { blockfrontFor, cameraWindows, passing } from './cameraWindows';
import type { CameraWindow } from './cameraWindows';
import type { Listing, Observation, WindowId } from './types';

export type RankMode = 'weekly' | 'fit';

export const MODES: { id: RankMode; label: string; question: string }[] = [
  {
    id: 'weekly',
    label: 'Weekly opportunity',
    question: 'How many people are in view of the cameras during a typical week?',
  },
  {
    id: 'fit',
    label: 'Business-hour fit',
    question: 'How well does the camera traffic match the hours this business trades in?',
  },
];

export const MODE_LABELS: Record<RankMode, { primary: string; primaryShort: string; per1000: string; per1000Short: string; unit: string }> = {
  weekly: {
    primary: 'Camera traffic',
    primaryShort: 'Camera traffic',
    per1000: 'Camera traffic per $1,000 of rent',
    per1000Short: 'Traffic per $1k',
    unit: 'people per week',
  },
  fit: {
    primary: 'Business-hour fit',
    primaryShort: 'Business-hour fit',
    per1000: 'Business fit per $1,000 of rent',
    per1000Short: 'Fit per $1k',
    unit: 'weighted people per week',
  },
};

export type WindowResult = {
  id: WindowId;
  label: string;
  clock: string;
  days: string;
  /** People the cameras saw pass during this window. */
  count: number | null;
  /** People in view of the cameras at any moment during this window. */
  perFrame: number | null;
  /** People passing per hour, the in-view figure carried through the flow ratio. */
  /** How many cameras and readings the figure rests on. */
  cameras: number;
  samples: number;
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

/** What the cameras measured for one blockfront, or supplied directly in a test. */
export type Measured = Record<WindowId, CameraWindow>;

const NOTHING: CameraWindow = { perFrame: null, cameras: 0, samples: 0 };

export function assessQuality(block: Measured | null): Quality {
  const anywhere = block && WINDOWS.some((w) => block[w.id]?.cameras);
  if (!anywhere) return { level: 'None', notes: ['No cameras near enough to measure this blockfront.'] };
  const notes: string[] = [];
  const missing = WINDOWS.filter((w) => block[w.id]?.perFrame === null);
  if (missing.length) {
    notes.push(`${missing.map((w) => w.label.toLowerCase()).join(' and ')} not sampled yet`);
  }
  const cameras = Math.max(...WINDOWS.map((w) => block[w.id]?.cameras ?? 0));
  const samples = WINDOWS.reduce((n, w) => n + (block[w.id]?.samples ?? 0), 0);
  notes.push(`${cameras} cameras within ${cameraWindows.source.radiusMeters} m, ${samples.toLocaleString()} readings`);
  // Two cameras can agree by accident; a handful around a block cannot.
  const level = missing.length ? 'Partial' : cameras >= 3 ? 'Good' : 'Partial';
  return { level, notes };
}

export function computeMetrics(
  listing: Listing,
  obs: Observation | undefined,
  weights: Record<WindowId, number>,
  enabled: Record<WindowId, boolean>,
  fitWeights: Record<WindowId, number>,
  // Tests supply the measurement directly; the app looks it up from the blockfront.
  supplied?: Measured | null,
): Metrics {
  const latest = obs?.latest ?? null;
  const block =
    supplied !== undefined ? supplied : (blockfrontFor(listing.observationId)?.windows ?? null);

  const windows: WindowResult[] = WINDOWS.map((w) => {
    const measured = block?.[w.id] ?? NOTHING;
    // People in view converted to people passing, using the ratio measured by tracking
    // individuals through bursts on the corridor cameras.
    const count = passing(measured.perFrame, w.hours);
    const weight = weights[w.id];
    const fitWeight = fitWeights[w.id];
    return {
      id: w.id,
      label: w.label,
      clock: w.clock,
      days: w.days,
      count,
      perFrame: measured.perFrame,
      cameras: measured.cameras,
      samples: measured.samples,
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
    quality: assessQuality(block),
    season: latest?.label ?? null,
  };
}
