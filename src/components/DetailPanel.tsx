import { useState } from 'react';
import { DayStrip } from './DayStrip';
import { NO_DATA, money, num, shortDate, sqft } from '../lib/format';
import { MODE_LABELS, primaryPer1000, primaryValue } from '../lib/metrics';
import { listingsData, nearestStations } from '../lib/data';
import { blockfrontFor, cameraWindows } from '../lib/cameraWindows';
import { camera } from '../lib/camera';
import type { RankMode } from '../lib/metrics';
import type { Row } from '../lib/rows';
import type { UserRent } from '../lib/data';

type Props = {
  row: Row;
  scaleMax: number;
  mode: RankMode;
  onBack: () => void;
  inCompare: boolean;
  onCompare: () => void;
  userRent: UserRent | undefined;
  onUserRent: (entry: UserRent | null) => void;
};

const Value = ({ children }: { children: React.ReactNode }) =>
  children === null || children === undefined ? <span className="none">{NO_DATA}</span> : <>{children}</>;

export function DetailPanel({ row, scaleMax, mode, onBack, inCompare, onCompare, userRent, onUserRent }: Props) {
  const { listing, obs, metrics } = row;
  const [editing, setEditing] = useState(false);
  const block = blockfrontFor(listing.observationId);
  const stations = nearestStations(listing, 3);
  const labels = MODE_LABELS[mode];
  const primary = primaryValue(metrics, mode);
  const perThousand = primaryPer1000(metrics, mode);
  const contributing = metrics.windows.filter((w) => w.enabled && w.count !== null);
  const skipped = metrics.windows.filter((w) => w.enabled && w.count === null);
  const fitCounted = metrics.windows.filter((w) => w.count !== null);
  const fitMissing = metrics.windows.filter((w) => w.count === null && w.fitWeight > 0);

  return (
    <div className="detail">
      <button className="back" onClick={onBack}>
        Back to list
      </button>
      <h2>{listing.blockfront}</h2>
      <p className="sub">
        {listing.storefronts} registered storefront{listing.storefronts === 1 ? '' : 's'}.{' '}
        {listing.status}.
      </p>
      <div className="verdict">
        <div>
          <span className="k">{labels.per1000Short}</span>
          <span className={`v${perThousand === null ? ' none' : ''}`}>
            {perThousand === null ? 'No data' : num(perThousand)}
          </span>
        </div>
        <div>
          <span className="k">{labels.primaryShort}</span>
          <span className={`v${primary === null ? ' none' : ''}`}>
            {primary === null ? 'No data' : num(primary)}
          </span>
        </div>
        <div>
          <span className="k">Monthly rent</span>
          <span className={`v${metrics.monthlyRent === null ? ' none' : ''}`}>
            {metrics.monthlyRent === null ? 'No data' : money(metrics.monthlyRent)}
          </span>
        </div>
      </div>
      <p className="verdict-note">
        {perThousand === null
          ? 'Without a rent we cannot work out what the traffic costs, so this one is shown for its traffic only.'
          : mode === 'weekly'
            ? `${num(perThousand)} people walk past for every $1,000 of rent you pay a month.`
            : `${num(perThousand)} weighted people an hour for every $1,000 of rent you pay a month.`}
      </p>

      <div style={{ display: 'flex', gap: 8, marginBottom: 4 }}>
        <button className="btn" onClick={onCompare}>
          {inCompare ? 'Remove from comparison' : 'Add to comparison'}
        </button>
      </div>
      <details className="block">
        <summary>The storefront, in full</summary>
      <dl className="kv">
        <dt>Blockfront</dt>
        <dd className="text">{listing.blockfront}</dd>
        <dt>Census tract</dt>
        <dd>{listing.tractsSpanned.join(', ')}</dd>
        <dt>Registered storefronts</dt>
        <dd>
          {listing.storefronts}
          {listing.vacantStorefronts === null
            ? ''
            : `, ${listing.vacantStorefronts} reported vacant`}
        </dd>
        <dt>Addresses here</dt>
        <dd className="text">{listing.addresses.join(', ')}</dd>
        <dt>Monthly rent</dt>
        <dd>
          <Value>{metrics.monthlyRent === null ? null : money(metrics.monthlyRent)}</Value>{' '}
          {listing.rent && (
            <span className={`chip ${listing.rent.provenance === 'user' ? 'user' : 'calc'}`}>
              {listing.rent.provenance === 'user' ? 'You entered this' : 'Census tract median'}
            </span>
          )}
        </dd>
        <dt>Square feet</dt>
        <dd>
          <Value>{listing.squareFeet === null ? null : sqft(listing.squareFeet)}</Value>
        </dd>
        {listing.squareFeetBasis && (
          <>
            <dt>Size basis</dt>
            <dd className="text">{listing.squareFeetBasis}</dd>
          </>
        )}
        <dt>Annual rent per sq ft</dt>
        <dd>
          <Value>{metrics.annualPsf === null ? null : `${money(metrics.annualPsf)} per sq ft`}</Value>
        </dd>
        <dt>Rent source</dt>
        <dd className="text">
          {listing.rent === null ? (
            <span className="none">{NO_DATA}</span>
          ) : listing.rent.provenance === 'user' ? (
            'Entered by you in this browser'
          ) : (
            `${listing.rent.basis}, census tract ${listing.tract}, ${listingsData.source.reportingYear} filings`
          )}
        </dd>
      </dl>

      {editing ? (
        <RentForm
          initial={userRent ?? { monthly: metrics.monthlyRent, squareFeet: listing.squareFeet, enteredOn: '' }}
          onCancel={() => setEditing(false)}
          onSave={(entry) => {
            onUserRent(entry);
            setEditing(false);
          }}
        />
      ) : (
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="linkbtn" onClick={() => setEditing(true)}>
            {userRent ? 'Edit the rent you entered' : 'Enter a rent you have verified'}
          </button>
          {userRent && (
            <button className="linkbtn" onClick={() => onUserRent(null)}>
              Clear
            </button>
          )}
        </div>
      )}
      </details>

      <h3 className="section-title">Camera traffic</h3>
      {obs ? (
        <>
          <p className="muted" style={{ marginTop: 0 }}>
            Measured by {block?.cameras.length ?? 0} traffic cameras within{' '}
            {cameraWindows.source.radiusMeters} m of this blockfront, counting the people in every
            frame they send.
          </p>
          <DayStrip windows={metrics.windows} scaleMax={scaleMax} />
          <p className="calc-note">
            Filled blocks are hours the cameras have sampled. Hatched blocks are hours with no
            readings yet, so there is no figure for them.
          </p>
          <dl className="kv">
            <dt>{labels.primary}</dt>
            <dd>
              <Value>{primary === null ? null : `${num(primary)} ${labels.unit}`}</Value>
            </dd>
            <dt>Busiest window</dt>
            <dd className="text">
              <Value>
                {metrics.peak === null
                  ? null
                  : `${metrics.peak.label}, about ${num(metrics.peak.perHour)} people an hour`}
              </Value>
            </dd>
            <dt>{labels.per1000}</dt>
            <dd>
              <Value>{perThousand === null ? null : num(perThousand)}</Value>
            </dd>
            <dt>Data type</dt>
            <dd className="text">
              <span className="chip observed">Directly observed</span> camera counts, with a{' '}
              <span className="chip calc">calculated</span> weekly total
            </dd>
            <dt>Data source</dt>
            <dd className="text">
              <a href={camera.source.url} target="_blank" rel="noreferrer">
                NYC DOT traffic cameras
              </a>
              , counted by this app
            </dd>
            <dt>Readings</dt>
            <dd className="text">
              {cameraWindows.source.readings.toLocaleString()} across{' '}
              {cameraWindows.source.cameras} cameras
            </dd>
            <dt>Measured to</dt>
            <dd>{shortDate(cameraWindows.source.built.slice(0, 10))}</dd>
            <dt>Data quality</dt>
            <dd className="text">
              {metrics.quality.level}. {metrics.quality.notes.join('; ')}.
            </dd>
          </dl>

          <h3 className="section-title">How {labels.primary.toLowerCase()} is calculated</h3>
          {mode === 'fit' ? (
            <div className="calc">
              {fitCounted.map((w) => (
                <div className="calc-line" key={w.id}>
                  <span className="label">
                    {w.label} ({w.clock})
                  </span>
                  <span>
                    {num(w.count)} / {w.hours} h = {num(w.perHour)} per hour x {w.fitWeight}% ={' '}
                    {num(Math.round(w.fitShare ?? 0))}
                  </span>
                </div>
              ))}
              {fitMissing.map((w) => (
                <div className="calc-line" key={w.id}>
                  <span className="label">{w.label}</span>
                  <span className="none">no readings yet</span>
                </div>
              ))}
              {metrics.fit === null ? (
                <p className="none" style={{ margin: 0 }}>
                  A window this business relies on was not counted here, so there is no fit to report.
                </p>
              ) : (
                <div className="calc-line total">
                  <span className="label">Business-hour fit</span>
                  <span>{num(metrics.fit)} weighted people per hour</span>
                </div>
              )}
              {metrics.monthlyRent !== null && metrics.fit !== null && (
                <div className="calc-line total">
                  <span className="label">Divided by rent in thousands</span>
                  <span>
                    {num(metrics.fit)} / {(metrics.monthlyRent / 1000).toFixed(1)} ={' '}
                    {num(metrics.fitPer1000)}
                  </span>
                </div>
              )}
              <p className="calc-note">
                Each window is already a rate, people an hour, so the three are averaged using the
                shares you set. The result is a rate, not a weekly total.
              </p>
            </div>
          ) : (
          <div className="calc">
            {contributing.map((w) => (
              <div className="calc-line" key={w.id}>
                <span className="label">
                  {w.label} ({w.clock})
                </span>
                <span>
                  {num(w.perHour)}/h x {w.hours} h x {w.weeklyOccurrences}{' '}
                  {w.weeklyOccurrences === 1 ? 'day' : 'days'} x {w.weight.toFixed(1)} ={' '}
                  {num(Math.round(w.weightedWeekly ?? 0))}
                </span>
              </div>
            ))}
            {skipped.map((w) => (
              <div className="calc-line" key={w.id}>
                <span className="label">{w.label}</span>
                <span className="none">not counted here</span>
              </div>
            ))}
            {contributing.length === 0 && (
              <p className="none" style={{ margin: 0 }}>
                No window is selected, so there is nothing to total.
              </p>
            )}
            {contributing.length > 0 && (
              <div className="calc-line total">
                <span className="label">People per week</span>
                <span>{num(metrics.relevantWeekly)}</span>
              </div>
            )}
            {metrics.monthlyRent !== null && metrics.relevantWeekly !== null && (
              <div className="calc-line total">
                <span className="label">Divided by rent in thousands</span>
                <span>
                  {num(metrics.relevantWeekly)} / {(metrics.monthlyRent / 1000).toFixed(1)} ={' '}
                  {num(metrics.footfallPer1000)}
                </span>
              </div>
            )}
            <p className="calc-note">
              A camera reading is how many people are in view at that moment. The corridor cameras
              also track people through a burst of frames and count each one once, so the same burst
              measures both how many are standing there and how many walk past. Across{' '}
              {cameraWindows.source.flow?.bursts ?? 0} bursts that ratio came out at{' '}
              {cameraWindows.source.flow?.perMinutePerInView ?? 0} people a minute for every person
              in view, and it is what turns occupancy into the counts above.
            </p>
          </div>
          )}
        </>
      ) : (
        <p className="none">No cameras are near enough to measure this blockfront.</p>
      )}

      <details className="block">
        <summary>Nearby subway</summary>
      <dl className="kv">
        {stations.map((s) => (
          <div key={s.id} style={{ display: 'contents' }}>
            <dt>{s.name}</dt>
            <dd className="text">
              {s.routes.join(', ')} lines, {s.meters} m walk
            </dd>
          </div>
        ))}
      </dl>
      <p className="calc-note">
        Straight-line distance from MTA station coordinates, not walking directions.
      </p>
      </details>

      <details className="block">
        <summary>Where these numbers come from</summary>
        <p className="muted">{listingsData.source.measure}</p>
      </details>
    </div>
  );
}


function RentForm({
  initial,
  onSave,
  onCancel,
}: {
  initial: UserRent;
  onSave: (entry: UserRent) => void;
  onCancel: () => void;
}) {
  const [monthly, setMonthly] = useState(initial.monthly?.toString() ?? '');
  const [feet, setFeet] = useState(initial.squareFeet?.toString() ?? '');

  return (
    <div className="calc" style={{ marginTop: 10 }}>
      <div className="field">
        <label htmlFor="user-rent">Monthly rent you have verified</label>
        <input
          id="user-rent"
          type="number"
          min={0}
          value={monthly}
          onChange={(e) => setMonthly(e.target.value)}
          placeholder="Leave blank to keep it unknown"
        />
      </div>
      <div className="field">
        <label htmlFor="user-sqft">Square feet</label>
        <input id="user-sqft" type="number" min={0} value={feet} onChange={(e) => setFeet(e.target.value)} />
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          className="btn"
          onClick={() =>
            onSave({
              monthly: monthly === '' ? null : Number(monthly),
              squareFeet: feet === '' ? null : Number(feet),
              enteredOn: new Date().toISOString().slice(0, 10),
            })
          }
        >
          Save
        </button>
        <button className="btn ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
      <p className="calc-note">
        Saved in this browser only and labelled as your figure wherever it appears.
      </p>
    </div>
  );
}
