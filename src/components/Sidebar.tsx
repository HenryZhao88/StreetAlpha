import { useEffect, useState } from 'react';
import { FIT_WEIGHT_TOTAL, MODES, fitWeightsTotal } from '../lib/metrics';
import { PROFILES, WINDOWS } from '../lib/profiles';
import type { RankMode } from '../lib/metrics';
import type { Filters } from '../lib/rows';
import type { WindowId } from '../lib/types';

type Props = {
  mode: RankMode;
  onMode: (m: RankMode) => void;
  profileId: string;
  onProfile: (id: string) => void;
  weights: Record<WindowId, number>;
  onWeight: (id: WindowId, value: number) => void;
  enabled: Record<WindowId, boolean>;
  onEnabled: (id: WindowId, value: boolean) => void;
  fitWeights: Record<WindowId, number>;
  onFitWeights: (next: Record<WindowId, number>) => void;
  filters: Filters;
  onFilters: (next: Filters) => void;
  showCitywide: boolean;
  onCitywide: (v: boolean) => void;
  showTransit: boolean;
  onTransit: (v: boolean) => void;
  showCameras: boolean;
  onCameras: (v: boolean) => void;
  onReset: () => void;
};

export function Sidebar(props: Props) {
  const { mode, onMode, profileId, onProfile, weights, onWeight, enabled, onEnabled, filters, onFilters } = props;
  const profile = PROFILES.find((p) => p.id === profileId);

  return (
    <div>
      <div className="group">
        <h3>
          <span className="step">1</span> What are you opening?
        </h3>
        <select value={profileId} onChange={(e) => onProfile(e.target.value)}>
          {PROFILES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        {profile && <p className="profile-note">{profile.note}</p>}
      </div>

      <div className="group">
        <h3>
          <span className="step">2</span> What can you afford?
        </h3>
        <div className="field">
          <label htmlFor="maxrent">Most you would pay per month</label>
          <input
            id="maxrent"
            type="number"
            min={0}
            step={1000}
            placeholder="No limit"
            value={filters.maxRent ?? ''}
            onChange={(e) =>
              onFilters({ ...filters, maxRent: e.target.value === '' ? null : Number(e.target.value) })
            }
          />
        </div>
        <div className="field">
          <label htmlFor="minsqft">Smallest space you can use (sq ft)</label>
          <input
            id="minsqft"
            type="number"
            min={0}
            step={100}
            placeholder="No minimum"
            value={filters.minSqft ?? ''}
            onChange={(e) =>
              onFilters({ ...filters, minSqft: e.target.value === '' ? null : Number(e.target.value) })
            }
          />
        </div>
        <label className="toggle">
          <input
            type="checkbox"
            checked={filters.availableOnly}
            onChange={(e) => onFilters({ ...filters, availableOnly: e.target.checked })}
          />
          Only where a vacancy is reported
        </label>
        <label className="toggle">
          <input
            type="checkbox"
            checked={filters.keepMissingRent}
            onChange={(e) => onFilters({ ...filters, keepMissingRent: e.target.checked })}
          />
          Keep units with no rent data
        </label>
      </div>

      <div className="group">
        <h3>
          <span className="step">3</span> How should we rank them?
        </h3>
        <div className="segmented">
          {MODES.map((m) => (
            <button key={m.id} className={mode === m.id ? 'active' : ''} onClick={() => onMode(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
        <p className="profile-note">{MODES.find((m) => m.id === mode)?.question}</p>
      </div>

      {mode === 'weekly' ? (
        <details className="group advanced">
          <summary>
            Fine-tune the hours that count
            <span className="summary-state mono">
              {WINDOWS.map((w) => (enabled[w.id] ? weights[w.id].toFixed(1) : 'off')).join(' / ')}
            </span>
          </summary>
          {WINDOWS.map((w) => (
            <div key={w.id} className={`window-row${enabled[w.id] ? '' : ' off'}`}>
              <div className="window-head">
                <input
                  id={`win-${w.id}`}
                  type="checkbox"
                  checked={enabled[w.id]}
                  onChange={(e) => onEnabled(w.id, e.target.checked)}
                />
                <label htmlFor={`win-${w.id}`}>
                  {w.label}
                  <span className="clock">
                    {w.clock}, {w.days}
                  </span>
                </label>
              </div>
              <div className="weight-row">
                <span>Weight</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.1}
                  value={weights[w.id]}
                  disabled={!enabled[w.id]}
                  onChange={(e) => onWeight(w.id, Number(e.target.value))}
                />
                <span className="mono">{weights[w.id].toFixed(1)}</span>
              </div>
            </div>
          ))}
          <p className="profile-note">
            Counts are multiplied by the days each window happens in a week: five weekday mornings,
            five weekday evenings, one Saturday.
          </p>
        </details>
      ) : (
        <FitWeightEditor
          key={profileId}
          fitWeights={props.fitWeights}
          onFitWeights={props.onFitWeights}
          profileLabel={profile?.label ?? 'this business'}
          onResetWeights={() => profile && props.onFitWeights({ ...profile.fitWeights })}
        />
      )}

      <details className="group advanced">
        <summary>Map layers</summary>
        <label className="toggle">
          <input type="checkbox" checked={props.showCameras} onChange={(e) => props.onCameras(e.target.checked)} />
          Traffic cameras
        </label>
        <label className="toggle">
          <input type="checkbox" checked={props.showTransit} onChange={(e) => props.onTransit(e.target.checked)} />
          Subway stations
        </label>
        <label className="toggle">
          <input type="checkbox" checked={props.showCitywide} onChange={(e) => props.onCitywide(e.target.checked)} />
          Other DOT count locations citywide
        </label>
        <p className="profile-note">
          Storefront data covers the pilot corridor only. Cameras cover Manhattan but measure
          junctions, not blockfronts, so they are not part of the storefront comparison. The citywide
          layer shows where else NYC DOT counts pedestrians, with no storefront data attached.
        </p>
      </details>

      <div className="group">
        <button className="linkbtn" onClick={props.onReset}>
          Reset filters
        </button>
      </div>
    </div>
  );
}

// Edits are held locally so a part-finished total does not restate the rankings.
function FitWeightEditor({
  fitWeights,
  onFitWeights,
  profileLabel,
  onResetWeights,
}: {
  fitWeights: Record<WindowId, number>;
  onFitWeights: (next: Record<WindowId, number>) => void;
  profileLabel: string;
  onResetWeights: () => void;
}) {
  const [draft, setDraft] = useState<Record<WindowId, string>>(() => toDraft(fitWeights));

  useEffect(() => setDraft(toDraft(fitWeights)), [fitWeights]);

  const parsed = {
    am: Number(draft.am),
    pm: Number(draft.pm),
    sat: Number(draft.sat),
  } as Record<WindowId, number>;
  const anyBlank = WINDOWS.some((w) => draft[w.id].trim() === '' || Number.isNaN(parsed[w.id]));
  const total = anyBlank ? null : fitWeightsTotal(parsed);
  const valid = total === FIT_WEIGHT_TOTAL;

  const change = (id: WindowId, raw: string) => {
    const next = { ...draft, [id]: raw };
    setDraft(next);
    const numbers = {
      am: Number(next.am),
      pm: Number(next.pm),
      sat: Number(next.sat),
    } as Record<WindowId, number>;
    const usable = WINDOWS.every((w) => next[w.id].trim() !== '' && !Number.isNaN(numbers[w.id]));
    if (usable && fitWeightsTotal(numbers) === FIT_WEIGHT_TOTAL) onFitWeights(numbers);
  };

  return (
    <details className="group advanced" open={!valid}>
      <summary>
        Fine-tune the hours that count
        <span className="summary-state mono">
          {WINDOWS.map((w) => `${fitWeights[w.id]}%`).join(' / ')}
        </span>
      </summary>
      {WINDOWS.map((w) => (
        <div className="fit-row" key={w.id}>
          <label htmlFor={`fit-${w.id}`}>
            {w.label}
            <span className="clock">{w.clock}</span>
          </label>
          <div className="fit-input">
            <input
              id={`fit-${w.id}`}
              type="number"
              min={0}
              max={100}
              step={1}
              value={draft[w.id]}
              onChange={(e) => change(w.id, e.target.value)}
            />
            <span>%</span>
          </div>
        </div>
      ))}
      <div className={`fit-total${valid ? '' : ' bad'}`}>
        <span>Total</span>
        <span className="mono">{total === null ? '--' : `${total}%`}</span>
      </div>
      {!valid && (
        <p className="fit-warning">
          The three shares have to add up to 100. Rankings are still using the last valid set.
        </p>
      )}
      <button className="linkbtn" style={{ marginTop: 8 }} onClick={onResetWeights}>
        Reset to {profileLabel} defaults
      </button>
      <p className="profile-note">
        Each count is turned into people per hour first, so a two hour window and a three hour window
        can be compared. The shares say how much each hour matters to you.
      </p>
    </details>
  );
}

const toDraft = (w: Record<WindowId, number>) =>
  ({ am: String(w.am), pm: String(w.pm), sat: String(w.sat) }) as Record<WindowId, string>;
