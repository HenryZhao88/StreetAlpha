import { PROFILES, WINDOWS } from '../lib/profiles';
import type { Filters } from '../lib/rows';
import type { WindowId } from '../lib/types';

type Props = {
  profileId: string;
  onProfile: (id: string) => void;
  weights: Record<WindowId, number>;
  onWeight: (id: WindowId, value: number) => void;
  enabled: Record<WindowId, boolean>;
  onEnabled: (id: WindowId, value: boolean) => void;
  filters: Filters;
  onFilters: (next: Filters) => void;
  showCitywide: boolean;
  onCitywide: (v: boolean) => void;
  showTransit: boolean;
  onTransit: (v: boolean) => void;
  onReset: () => void;
};

export function Sidebar(props: Props) {
  const { profileId, onProfile, weights, onWeight, enabled, onEnabled, filters, onFilters } = props;
  const profile = PROFILES.find((p) => p.id === profileId);

  return (
    <div>
      <div className="group">
        <h3>Business type</h3>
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
        <h3>Hours that matter to you</h3>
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
          These three windows are the only ones NYC DOT counts here. Hours outside them are not
          measured at these locations.
        </p>
      </div>

      <div className="group">
        <h3>Budget and space</h3>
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
          Available units only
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
        <h3>Map layers</h3>
        <label className="toggle">
          <input type="checkbox" checked={props.showTransit} onChange={(e) => props.onTransit(e.target.checked)} />
          Subway stations
        </label>
        <label className="toggle">
          <input type="checkbox" checked={props.showCitywide} onChange={(e) => props.onCitywide(e.target.checked)} />
          Other DOT count locations citywide
        </label>
        <p className="profile-note">
          Storefront data covers the pilot corridor only. The citywide layer shows where else NYC DOT
          counts pedestrians, with no storefront data attached.
        </p>
      </div>

      <div className="group">
        <button className="linkbtn" onClick={props.onReset}>
          Reset filters
        </button>
      </div>
    </div>
  );
}
