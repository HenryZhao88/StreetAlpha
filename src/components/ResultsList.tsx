import { NO_DATA, money, num } from '../lib/format';
import { MISSING_COLOR, RAMP } from '../lib/scale';
import type { Row, SortKey } from '../lib/rows';
import { SORTS } from '../lib/rows';

type Props = {
  rows: Row[];
  total: number;
  sort: SortKey;
  onSort: (k: SortKey) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
};

export function ResultsList({ rows, total, sort, onSort, selectedId, onSelect }: Props) {
  const finite = rows.map((r) => r.metrics.footfallPer1000).filter((v): v is number => v !== null);
  const max = finite.length ? Math.max(...finite) : 0;

  return (
    <>
      <div className="panel-head">
        <h2>
          {rows.length} of {total} storefronts
        </h2>
        <select value={sort} onChange={(e) => onSort(e.target.value as SortKey)} aria-label="Sort by">
          {SORTS.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <div className="scroll">
        {rows.length === 0 && (
          <p style={{ padding: '18px 14px' }} className="muted">
            No storefronts match these filters. Try raising the rent limit or lowering the space
            requirement.
          </p>
        )}
        {rows.map((row) => {
          const { listing, metrics } = row;
          const value = metrics.footfallPer1000;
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
                Unit {listing.id}, {listing.side}
              </div>
              <div className="result-stats">
                <div className="stat">
                  <span className="k">Footfall per $1k</span>
                  <span className={`v${value === null ? ' none' : ''}`}>
                    {value === null ? 'No data' : num(value)}
                  </span>
                </div>
                <div className="stat">
                  <span className="k">Relevant traffic</span>
                  <span className={`v${metrics.relevantWeekly === null ? ' none' : ''}`}>
                    {metrics.relevantWeekly === null ? 'No data' : num(metrics.relevantWeekly)}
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
            Footfall per $1,000 divides relevant weekly pedestrians by monthly rent in thousands.
            Units showing {NO_DATA.toLowerCase()} are kept in the list rather than dropped.
          </p>
        )}
      </div>
    </>
  );
}
