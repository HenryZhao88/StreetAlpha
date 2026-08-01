import { NO_DATA, money, num, shortDate, sqft } from '../lib/format';
import { MODES, MODE_LABELS, primaryPer1000, primaryValue } from '../lib/metrics';
import { pedestrian } from '../lib/data';
import type { RankMode } from '../lib/metrics';
import type { Row } from '../lib/rows';

type Field = {
  label: string;
  get: (r: Row) => string | null;
  best?: 'high' | 'low';
  value?: (r: Row) => number | null;
  text?: boolean;
};

const fieldsFor = (mode: RankMode): Field[] => [
  { label: 'Registered storefronts', get: (r) => String(r.listing.storefronts) },
  { label: 'Status', get: (r) => r.listing.status, text: true },
  {
    label: `${MODE_LABELS[mode].primary} (${MODE_LABELS[mode].unit})`,
    get: (r) => {
      const v = primaryValue(r.metrics, mode);
      return v === null ? null : num(v);
    },
    value: (r) => primaryValue(r.metrics, mode),
    best: 'high',
  },
  {
    label: MODE_LABELS[mode].per1000,
    get: (r) => {
      const v = primaryPer1000(r.metrics, mode);
      return v === null ? null : num(v);
    },
    value: (r) => primaryPer1000(r.metrics, mode),
    best: 'high',
  },
  {
    label: 'Monthly rent',
    get: (r) => (r.metrics.monthlyRent === null ? null : money(r.metrics.monthlyRent)),
    value: (r) => r.metrics.monthlyRent,
    best: 'low',
  },
  {
    label: 'Square feet',
    get: (r) => (r.listing.squareFeet === null ? null : sqft(r.listing.squareFeet)),
    value: (r) => r.listing.squareFeet,
  },
  {
    label: 'Annual rent per sq ft',
    get: (r) => (r.metrics.annualPsf === null ? null : money(r.metrics.annualPsf)),
    value: (r) => r.metrics.annualPsf,
    best: 'low',
  },
  {
    label: 'Busiest counted window',
    get: (r) =>
      r.metrics.peak === null
        ? null
        : `${r.metrics.peak.label}, ${num(r.metrics.peak.perHour)} per hour`,
    text: true,
  },
  { label: 'Last count round', get: (r) => r.metrics.season, text: true },
  {
    label: 'Pedestrian data source',
    get: () => 'NYC DOT Bi-Annual Pedestrian Counts',
    text: true,
  },
  {
    label: 'Rent source',
    get: (r) =>
      r.listing.rent === null
        ? null
        : r.listing.rent.provenance === 'user'
          ? 'Entered by you'
          : `Census tract ${r.listing.tract} median, NYC DOF storefront registry`,
    text: true,
  },
  {
    label: 'Data quality',
    get: (r) => `${r.metrics.quality.level}. ${r.metrics.quality.notes.join('; ')}.`,
    text: true,
  },
  {
    label: 'Missing fields',
    get: (r) => {
      const missing = [
        r.metrics.monthlyRent === null && 'rent',
        r.listing.squareFeet === null && 'square feet',
        r.metrics.annualPsf === null && 'rent per sq ft',
        primaryValue(r.metrics, mode) === null && MODE_LABELS[mode].primary.toLowerCase(),
      ].filter(Boolean) as string[];
      return missing.length ? missing.join(', ') : 'none';
    },
    text: true,
  },
];

export function CompareView({
  rows,
  mode,
  onClose,
  onRemove,
}: {
  rows: Row[];
  mode: RankMode;
  onClose: () => void;
  onRemove: (id: string) => void;
}) {
  const fields = fieldsFor(mode);
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>
            Comparing {rows.length} storefronts by {MODES.find((m) => m.id === mode)?.label.toLowerCase()}
          </h2>
          <button className="linkbtn" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="sheet-body">
          <table className="compare">
            <thead>
              <tr>
                <th />
                {rows.map((r) => (
                  <th key={r.listing.id}>
                    {r.listing.blockfront}
                    <div>
                      <button className="linkbtn" style={{ marginTop: 6 }} onClick={() => onRemove(r.listing.id)}>
                        Remove
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {fields.map((f) => {
                const values = rows.map((r) => (f.value ? f.value(r) : null));
                const finite = values.filter((v): v is number => v !== null);
                const target =
                  f.best && finite.length > 1
                    ? f.best === 'high'
                      ? Math.max(...finite)
                      : Math.min(...finite)
                    : null;
                return (
                  <tr key={f.label}>
                    <th scope="row">{f.label}</th>
                    {rows.map((r, i) => {
                      const text = f.get(r);
                      const isBest = target !== null && values[i] === target;
                      return (
                        <td
                          key={r.listing.id}
                          className={[f.text ? 'text' : '', isBest ? 'win' : ''].filter(Boolean).join(' ')}
                        >
                          {text === null ? <span className="none">{NO_DATA}</span> : text}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="muted" style={{ marginTop: 12 }}>
            Pedestrian counts retrieved {shortDate(pedestrian.source.retrieved)} from NYC Open Data.
            Highlighted cells are the best value in that row among the storefronts that have one.
            Storefronts stay in the table even when fields are missing.
          </p>
        </div>
      </div>
    </div>
  );
}
