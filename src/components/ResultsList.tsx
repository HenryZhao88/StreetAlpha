import { NO_DATA, money, num } from '../lib/format';
import { PROFILES } from '../lib/profiles';
import { MODE_LABELS, primaryPer1000, primaryValue } from '../lib/metrics';
import { MISSING_COLOR, RAMP } from '../lib/scale';
import type { RankMode } from '../lib/metrics';
import type { Row, SortKey } from '../lib/rows';
import { sortsFor } from '../lib/rows';

type Props = {
  rows: Row[];
  total: number;
  sort: SortKey;
  onSort: (k: SortKey) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  mode: RankMode;
  profileId: string;
};

export function ResultsList({ rows, total, sort, onSort, selectedId, onSelect, mode, profileId }: Props) {
  const labels = MODE_LABELS[mode];
  const business = PROFILES.find((p) => p.id === profileId)?.label.toLowerCase() ?? 'this business';
  // The one sentence a first time visitor needs: who wins, and by what measure.
  const best = rows.find((r) => primaryPer1000(r.metrics, mode) !== null) ?? null;
  const finite = rows.map((r) => primaryPer1000(r.metrics, mode)).filter((v): v is number => v !== null);
  const max = finite.length ? Math.max(...finite) : 0;

  return (
    <>
      <div className="panel-head">
        <h2>
          {rows.length} of {total} storefronts
        </h2>
        <select value={sort} onChange={(e) => onSort(e.target.value as SortKey)} aria-label="Sort by">
          {sortsFor(mode).map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <div className="scroll">
        {best && (
          <button className="answer" onClick={() => onSelect(best.listing.id)}>
            <span className="answer-label">Best value for a {business}</span>
            <b>{best.listing.blockfront}</b>
            <span className="answer-why">
              {num(primaryPer1000(best.metrics, mode))}{' '}
              {mode === 'weekly'
                ? 'people a week for every $1,000 of rent'
                : 'weighted people an hour for every $1,000 of rent'}
              {best.metrics.monthlyRent !== null && `, at ${money(best.metrics.monthlyRent)} a month`}.
            </span>
            <span className="answer-more">See the numbers</span>
          </button>
        )}
        {rows.length === 0 && (
          <p style={{ padding: '18px 14px' }} className="muted">
            No storefronts match these filters. Try raising the rent limit or lowering the space
            requirement.
          </p>
        )}
        {rows.map((row) => {
          const { listing, metrics } = row;
          const value = primaryPer1000(metrics, mode);
          const primary = primaryValue(metrics, mode);
          const color =
            value === null
              ? MISSING_COLOR
              : RAMP[Math.min(RAMP.length - 1, Math.floor((value / (max || 1)) * RAMP.length))];
          return (
            <button
              key={listing.id}
              className={`result${selectedId === listing.id ? ' selected' : ''}`}
              onClick={() => onSelect(listing.id)}
            >
              <div className="result-top">
                <h4>
                  <span className="swatch" style={{ background: color }} />
                  {listing.blockfront}
                </h4>
                <span className="chip">{listing.status}</span>
              </div>
              <div className="result-sub">
                {listing.storefronts} registered storefront
                {listing.storefronts === 1 ? '' : 's'}
              </div>
              <div className="result-stats">
                <div className="stat">
                  <span className="k">{labels.per1000Short}</span>
                  <span className={`v${value === null ? ' none' : ''}`}>
                    {value === null ? 'No data' : num(value)}
                  </span>
                </div>
                <div className="stat">
                  <span className="k">{labels.primaryShort}</span>
                  <span className={`v${primary === null ? ' none' : ''}`}>
                    {primary === null ? 'No data' : num(primary)}
                  </span>
                </div>
                <div className="stat">
                  <span className="k">Monthly rent</span>
                  <span className={`v${metrics.monthlyRent === null ? ' none' : ''}`}>
                    {metrics.monthlyRent === null ? 'No data' : money(metrics.monthlyRent)}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
        {rows.length > 0 && (
          <p style={{ padding: '12px 14px' }} className="muted">
            {mode === 'weekly'
              ? 'Footfall per $1,000 divides relevant weekly pedestrians by monthly rent in thousands.'
              : 'Business-hour fit is a weighted average of people per hour, not a weekly headcount. Per $1,000 divides it by monthly rent in thousands.'}{' '}
            Units showing {NO_DATA.toLowerCase()} are kept in the list rather than dropped.
          </p>
        )}
      </div>
    </>
  );
}
