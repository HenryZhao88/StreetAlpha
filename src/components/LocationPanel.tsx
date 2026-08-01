import { useMemo, useState } from 'react';
import { Chart } from './Chart';
import { NO_DATA, num, shortDate } from '../lib/format';
import { pedestrian } from '../lib/data';
import { WINDOWS } from '../lib/profiles';
import {
  GRAINS,
  RANGES,
  dailySeries,
  daysInRange,
  hourLabel,
  intradayAverage,
  monthlyAverage,
  stationsForObservation,
  summarise,
  timeseries,
  weekdayAverage,
} from '../lib/timeseries';
import type { Grain, RangeKey, StationSite } from '../lib/timeseries';
import type { Observation } from '../lib/types';

/** Hourly ridership chart with the time-range controls. Reused by station and storefront panels. */
export function StationSeries({ site, compact = false }: { site: StationSite; compact?: boolean }) {
  const [range, setRange] = useState<RangeKey>('90d');
  const [grain, setGrain] = useState<Grain>('intraday');

  const days = useMemo(() => daysInRange(site, range), [site, range]);
  const stats = useMemo(() => summarise(days), [days]);

  const series = useMemo(() => {
    if (grain === 'intraday') {
      return intradayAverage(days).map((value, h) => ({ label: hourLabel(h), value }));
    }
    if (grain === 'daily') return dailySeries(days);
    if (grain === 'weekday') return weekdayAverage(days);
    return monthlyAverage(days);
  }, [days, grain]);

  const caption = {
    intraday: 'Average riders entering per hour, across every day in the range.',
    daily: 'Total riders entering per day.',
    weekday: 'Average riders per day, grouped by day of the week.',
    monthly: 'Average riders per day, by month.',
  }[grain];

  return (
    <>
      <div className="controls">
        <select value={range} onChange={(e) => setRange(e.target.value as RangeKey)} aria-label="Time range">
          {RANGES.map((r) => (
            <option key={r.key} value={r.key}>
              {r.label}
            </option>
          ))}
        </select>
        <div className="seg-small">
          {GRAINS.map((g) => (
            <button key={g.key} className={grain === g.key ? 'active' : ''} onClick={() => setGrain(g.key)}>
              {g.label}
            </button>
          ))}
        </div>
      </div>

      <Chart
        data={series}
        kind={grain === 'daily' ? 'line' : 'bar'}
        colorByValue={grain !== 'daily'}
        height={compact ? 160 : 190}
      />
      <p className="calc-note">{caption}</p>

      {stats && !compact && (
        <dl className="kv">
          <dt>Range</dt>
          <dd className="text">
            {shortDate(stats.from)} to {shortDate(stats.to)}, {num(stats.days)} days
          </dd>
          <dt>Average day</dt>
          <dd>{num(stats.meanDaily)} riders</dd>
          <dt>Median day</dt>
          <dd>{num(stats.medianDaily)} riders</dd>
          <dt>Busiest day</dt>
          <dd className="text">
            {shortDate(stats.busiestDate)}, {num(stats.busiestTotal)}
          </dd>
          <dt>Busiest hour</dt>
          <dd className="text">
            {hourLabel(stats.peakHour)}, about {num(stats.peakHourValue)} riders
          </dd>
        </dl>
      )}
      {stats && compact && (
        <p className="muted">
          Busiest hour {hourLabel(stats.peakHour)}, about {num(stats.peakHourValue)} riders. Average day{' '}
          {num(stats.meanDaily)}.
        </p>
      )}
    </>
  );
}

export function StationSourceNote() {
  return (
    <p className="calc-note">
      <a href={timeseries.source.url} target="_blank" rel="noreferrer">
        {timeseries.source.name}
      </a>
      , {timeseries.source.publisher}, retrieved {shortDate(timeseries.source.retrieved)}.{' '}
      {timeseries.source.measure} It is the densest real measure of activity on this corridor, but it is
      not a footfall count and it is never mixed into the footfall figures.
    </p>
  );
}

export function StationPanel({ site, onBack }: { site: StationSite; onBack: () => void }) {
  return (
    <div className="detail">
      <button className="back" onClick={onBack}>
        Back
      </button>
      <h2>{site.fullName}</h2>
      <p className="sub">
        Subway station entries, counted every hour since {shortDate(site.first)}.
      </p>
      <span className="chip observed">Directly observed, hourly</span>

      <h3 className="section-title">Riders over time</h3>
      <StationSeries site={site} />
      <h3 className="section-title">Source</h3>
      <StationSourceNote />
    </div>
  );
}

export function ObservationPanel({ obs, onBack }: { obs: Observation; onBack: () => void }) {
  const [field, setField] = useState<'am' | 'pm' | 'md'>('pm');
  const stations = stationsForObservation(obs.id);

  const series = obs.seasons.map((s) => ({ label: s.label, value: s[field] }));
  const window = WINDOWS.find((w) => w.field === field)!;
  const latest = obs.latest;

  return (
    <div className="detail">
      <button className="back" onClick={onBack}>
        Back
      </button>
      <h2>
        {obs.street} between {obs.fromStreet} and {obs.toStreet}
      </h2>
      <p className="sub">{obs.borough}. NYC DOT screenline count location.</p>
      <span className="chip observed">Sidewalk count, twice a year</span>

      <h3 className="section-title">Counted windows, {latest?.label ?? NO_DATA}</h3>
      <div className="window-grid">
        {WINDOWS.map((w) => (
          <div key={w.id} className="window-cell">
            <span className="k">{w.label}</span>
            <span className="v mono">{latest?.[w.field] === null ? 'No data' : num(latest?.[w.field])}</span>
            <span className="c">{w.clock}</span>
          </div>
        ))}
      </div>

      <h3 className="section-title">Sidewalk counts over time</h3>
      <div className="controls">
        <div className="seg-small">
          {WINDOWS.map((w) => (
            <button key={w.id} className={field === w.field ? 'active' : ''} onClick={() => setField(w.field)}>
              {w.label}
            </button>
          ))}
        </div>
      </div>
      <Chart data={series} kind="bar" colorByValue tickEvery={1} height={190} />
      <p className="calc-note">
        Each bar is one counting round, {window.clock.toLowerCase()} on a {window.days.toLowerCase()}.
        NYC DOT counts this sidewalk twice a year, so this is the full resolution that exists. There is
        no daily or hourly sidewalk record for any street in the city.
      </p>

      {stations.length > 0 && (
        <>
          <h3 className="section-title">Hourly activity nearby</h3>
          <p className="muted" style={{ marginTop: 0 }}>
            {stations[0].fullName}
          </p>
          <StationSeries site={stations[0]} compact />
          <StationSourceNote />
        </>
      )}

      <h3 className="section-title">Sidewalk count source</h3>
      <p className="muted">
        <a href={pedestrian.source.url} target="_blank" rel="noreferrer">
          {pedestrian.source.name}
        </a>
        , {pedestrian.source.publisher}. Retrieved {shortDate(pedestrian.source.retrieved)}.
      </p>
    </div>
  );
}
