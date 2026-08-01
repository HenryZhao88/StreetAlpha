import timeseriesRaw from '../data/timeseries.json';

export type CounterDay = { date: string; hours: number[] };

export type StationSite = {
  id: string;
  name: string;
  fullName: string;
  /** DOT count location ids this station serves. */
  serves: string[];
  lat: number;
  lon: number;
  days: CounterDay[];
  total: number;
  first: string | null;
  last: string | null;
};

export const timeseries = timeseriesRaw as unknown as {
  source: {
    name: string;
    publisher: string;
    url: string;
    granularity: string;
    measure: string;
    retrieved: string;
  };
  sites: StationSite[];
};

export const stationSites = timeseries.sites;
export const stationById = new Map(stationSites.map((s) => [s.id, s]));

/** Stations whose entrances serve a given DOT count location. */
export const stationsForObservation = (obsId: string) =>
  stationSites.filter((s) => s.serves.includes(obsId));

export type RangeKey = '30d' | '90d' | '180d' | '365d' | 'all';

export const RANGES: { key: RangeKey; label: string; days: number | null }[] = [
  { key: '30d', label: 'Last 30 days', days: 30 },
  { key: '90d', label: 'Last 3 months', days: 90 },
  { key: '180d', label: 'Last 6 months', days: 180 },
  { key: '365d', label: 'Last 12 months', days: 365 },
  { key: 'all', label: 'All recorded', days: null },
];

export type Grain = 'intraday' | 'daily' | 'weekday' | 'monthly';

export const GRAINS: { key: Grain; label: string }[] = [
  { key: 'intraday', label: 'Hour of day' },
  { key: 'daily', label: 'Day by day' },
  { key: 'weekday', label: 'Day of week' },
  { key: 'monthly', label: 'Month by month' },
];

/** Days within the range, counted back from the last day the counter reported. */
export function daysInRange(site: StationSite, range: RangeKey): CounterDay[] {
  const span = RANGES.find((r) => r.key === range)?.days ?? null;
  if (span === null || !site.last) return site.days;
  const end = new Date(`${site.last}T12:00:00`);
  const start = new Date(end);
  start.setDate(start.getDate() - span + 1);
  const from = start.toISOString().slice(0, 10);
  return site.days.filter((d) => d.date >= from);
}

const dayTotal = (d: CounterDay) => d.hours.reduce((a, b) => a + b, 0);

/** Mean pedestrians per hour of day across the selected days. */
export function intradayAverage(days: CounterDay[]) {
  const sums = Array(24).fill(0);
  for (const d of days) for (let h = 0; h < 24; h += 1) sums[h] += d.hours[h];
  return sums.map((s) => (days.length ? Math.round(s / days.length) : 0));
}

export function dailySeries(days: CounterDay[]) {
  return days.map((d) => ({ label: d.date, value: dayTotal(d) }));
}

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function weekdayAverage(days: CounterDay[]) {
  const sums = Array(7).fill(0);
  const counts = Array(7).fill(0);
  for (const d of days) {
    const i = new Date(`${d.date}T12:00:00`).getDay();
    sums[i] += dayTotal(d);
    counts[i] += 1;
  }
  return DOW.map((label, i) => ({ label, value: counts[i] ? Math.round(sums[i] / counts[i]) : 0 }));
}

export function monthlyAverage(days: CounterDay[]) {
  const byMonth = new Map<string, { sum: number; n: number }>();
  for (const d of days) {
    const key = d.date.slice(0, 7);
    const entry = byMonth.get(key) ?? { sum: 0, n: 0 };
    entry.sum += dayTotal(d);
    entry.n += 1;
    byMonth.set(key, entry);
  }
  return [...byMonth.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([month, { sum, n }]) => ({ label: month, value: Math.round(sum / n) }));
}

export function summarise(days: CounterDay[]) {
  if (!days.length) return null;
  const totals = days.map(dayTotal);
  const sorted = [...totals].sort((a, b) => a - b);
  const busiest = days[totals.indexOf(Math.max(...totals))];
  const hourly = intradayAverage(days);
  const peakHour = hourly.indexOf(Math.max(...hourly));
  return {
    days: days.length,
    total: totals.reduce((a, b) => a + b, 0),
    meanDaily: Math.round(totals.reduce((a, b) => a + b, 0) / days.length),
    medianDaily: sorted[Math.floor(sorted.length / 2)],
    busiestDate: busiest.date,
    busiestTotal: Math.max(...totals),
    peakHour,
    peakHourValue: hourly[peakHour],
    from: days[0].date,
    to: days.at(-1)!.date,
  };
}

export function hourLabel(h: number) {
  const suffix = h < 12 ? 'am' : 'pm';
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}${suffix}`;
}
