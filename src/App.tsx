import { useCallback, useEffect, useMemo, useState } from 'react';
import { CompareView } from './components/CompareView';
import { DetailPanel } from './components/DetailPanel';
import { MapView } from './components/MapView';
import { ResultsList } from './components/ResultsList';
import { Sidebar } from './components/Sidebar';
import { SourcesPanel } from './components/SourcesPanel';
import { Welcome } from './components/Welcome';
import { ObservationPanel, StationPanel } from './components/LocationPanel';
import { CameraPanel } from './components/CameraPanel';
import { camera as cameraSnapshot, cameraById, cameras } from './lib/camera';
import { useLiveCamera } from './lib/useLiveCamera';
import { useCueRelay } from './lib/useCueRelay';
import { cameraWindows } from './lib/cameraWindows';
import { SearchBox, type Hit } from './components/SearchBox';
import { stationById, stationSites } from './lib/timeseries';
import {
  PILOT_NAME,
  applyUserRents,
  loadUserRents,
  metersBetween,
  observationById,
  observations,
  saveUserRents,
} from './lib/data';
import { MODE_LABELS } from './lib/metrics';
import { PROFILES, WINDOWS } from './lib/profiles';
import { MISSING_COLOR, RAMP } from './lib/scale';
import { applyFilters, buildRows, observationTraffic, sortRows } from './lib/rows';
import type { RankMode } from './lib/metrics';
import type { Filters, SortKey } from './lib/rows';
import type { UserRent } from './lib/data';
import type { WindowId } from './lib/types';

const DEFAULT_FILTERS: Filters = {
  maxRent: null,
  minSqft: null,
  availableOnly: false,
  keepMissingRent: true,
};

const DEMO = {
  profileId: 'coffee',
  mode: 'fit' as RankMode,
  filters: { ...DEFAULT_FILTERS, availableOnly: true },
  compare: ['3A-01', 'LX-02', '5A-01'],
};

export default function App() {
  const [mode, setMode] = useState<RankMode>('weekly');
  const [profileId, setProfileId] = useState('coffee');
  const [weights, setWeights] = useState<Record<WindowId, number>>(PROFILES[0].weights);
  const [fitWeights, setFitWeights] = useState<Record<WindowId, number>>(PROFILES[0].fitWeights);
  const [enabled, setEnabled] = useState<Record<WindowId, boolean>>({ am: true, pm: true, sat: true });
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [sort, setSort] = useState<SortKey>('value');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [showCompare, setShowCompare] = useState(false);
  const [showSources, setShowSources] = useState(false);
  const [showWelcome, setShowWelcome] = useState(() => {
    try {
      return localStorage.getItem('streetalpha.seenWelcome') !== 'yes';
    } catch {
      return true;
    }
  });
  const [showCitywide, setShowCitywide] = useState(false);
  const [showTransit, setShowTransit] = useState(true);
  const [userRents, setUserRents] = useState<Record<string, UserRent>>(() => loadUserRents());
  const [mobileView, setMobileView] = useState<'filters' | 'map' | 'list'>('map');
  const [fitToken, setFitToken] = useState(0);
  const [observationId, setObservationId] = useState<string | null>(null);
  const [stationId, setStationId] = useState<string | null>(null);
  const [cameraId, setCameraId] = useState<string | null>(null);
  const [showCameras, setShowCameras] = useState(true);
  const liveCamera = useLiveCamera();
  useCueRelay();

  // Latest count per camera, live when the collector is up, otherwise from the bundle.
  const cameraCounts = useMemo(() => {
    const summary = liveCamera?.cameras ?? cameraSnapshot.summary;
    const out = new Map<string, number | null>();
    for (const cam of cameras) out.set(cam.id, summary?.[cam.id]?.last?.n ?? null);
    return out;
  }, [liveCamera]);
  const [flyTo, setFlyTo] = useState<{ lat: number; lon: number; token: number } | null>(null);
  const [nearNote, setNearNote] = useState<string | null>(null);

  useEffect(() => saveUserRents(userRents), [userRents]);

  const listings = useMemo(() => applyUserRents(userRents), [userRents]);
  const allRows = useMemo(
    () => buildRows(listings, observationById, weights, enabled, fitWeights),
    [listings, weights, enabled, fitWeights],
  );
  const rows = useMemo(
    () => sortRows(applyFilters(allRows, filters), sort, mode),
    [allRows, filters, sort, mode],
  );
  const obsTraffic = useMemo(
    () => observationTraffic(observationById, weights, enabled, fitWeights, mode),
    [weights, enabled, fitWeights, mode],
  );

  const scaleMax = useMemo(() => {
    const perHour = allRows.flatMap((r) => r.metrics.windows.map((w) => w.perHour ?? 0));
    return Math.max(1, ...perHour);
  }, [allRows]);

  const selected = rows.find((r) => r.listing.id === selectedId) ?? null;
  const compareRows = compareIds
    .map((id) => allRows.find((r) => r.listing.id === id))
    .filter((r): r is NonNullable<typeof r> => Boolean(r));

  const chooseProfile = (id: string) => {
    setProfileId(id);
    const p = PROFILES.find((x) => x.id === id);
    if (!p) return;
    setWeights(p.weights);
    setFitWeights({ ...p.fitWeights });
  };

  const onSelect = useCallback((id: string) => {
    setSelectedId(id);
    setObservationId(null);
    setStationId(null);
    setCameraId(null);
    setNearNote(null);
    setMobileView((v) => (v === 'filters' ? 'list' : v));
  }, []);

  const pickObservation = useCallback((id: string) => {
    setObservationId(id);
    setStationId(null);
    setCameraId(null);
    setSelectedId(null);
    setNearNote(null);
    setMobileView((v) => (v === 'filters' ? 'list' : v));
  }, []);

  const pickStation = useCallback((id: string) => {
    setStationId(id);
    setObservationId(null);
    setCameraId(null);
    setSelectedId(null);
    setNearNote(null);
    setMobileView((v) => (v === 'filters' ? 'list' : v));
  }, []);

  const pickCamera = useCallback((id: string) => {
    setCameraId(id);
    setStationId(null);
    setObservationId(null);
    setSelectedId(null);
    setNearNote(null);
    setMobileView((v) => (v === 'filters' ? 'list' : v));
  }, []);

  // Clicking bare map picks whichever measured point is closest, and says how far away it is.
  const pickPoint = useCallback((lngLat: { lng: number; lat: number }) => {
    const here = { lat: lngLat.lat, lon: lngLat.lng };
    const nearestObs = observations
      .map((o) => ({ o, m: metersBetween(here, o) }))
      .sort((a, b) => a.m - b.m)[0];
    const nearestCamera = cameras
      .map((c) => ({ c, m: metersBetween(here, c) }))
      .sort((a, b) => a.m - b.m)[0];
    const nearestStation = stationSites
      .map((c) => ({ c, m: metersBetween(here, c) }))
      .sort((a, b) => a.m - b.m)[0];

    if (nearestCamera && nearestCamera.m < nearestObs.m && nearestCamera.m < nearestStation.m) {
      pickCamera(nearestCamera.c.id);
      setNearNote(`Nearest camera to where you clicked, about ${nearestCamera.m} m away.`);
      return;
    }
    if (nearestStation && nearestStation.m < nearestObs.m) {
      pickStation(nearestStation.c.id);
      setNearNote(`Nearest measured point to where you clicked, about ${nearestStation.m} m away.`);
      return;
    }
    pickObservation(nearestObs.o.id);
    setNearNote(`Nearest sidewalk count to where you clicked, about ${nearestObs.m} m away.`);
  }, [pickStation, pickObservation, pickCamera]);

  const pickHit = useCallback((hit: Hit) => {
    setFlyTo({ lat: hit.lat, lon: hit.lon, token: Date.now() });
    if (hit.kind === 'listing') onSelect(hit.id);
    else if (hit.kind === 'observation') pickObservation(hit.id);
    else if (hit.kind === 'camera') pickCamera(hit.id);
    else pickStation(hit.id);
  }, [onSelect, pickStation, pickObservation, pickCamera]);

  const toggleCompare = (id: string) =>
    setCompareIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : ids.length >= 4 ? ids : [...ids, id]));

  const dismissWelcome = () => {
    setShowWelcome(false);
    try {
      localStorage.setItem('streetalpha.seenWelcome', 'yes');
    } catch {
      // Private windows just see it again next time.
    }
  };

  const runDemo = () => {
    chooseProfile(DEMO.profileId);
    setMode(DEMO.mode);
    setEnabled({ am: true, pm: true, sat: true });
    setFilters(DEMO.filters);
    setSort('value');
    setCompareIds(DEMO.compare);
    setSelectedId(DEMO.compare[0]);
    setShowCompare(true);
    setFitToken((t) => t + 1);
    dismissWelcome();
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <b>StreetAlpha</b>
          <span>Foot traffic per dollar of rent, {PILOT_NAME}</span>
        </div>
        <div className="spacer" />
        <button className="linkbtn" onClick={() => setShowWelcome(true)}>
          How this works
        </button>
        <button className="linkbtn" onClick={runDemo}>
          Run the demo
        </button>
        <button className="linkbtn" onClick={() => setShowSources(true)}>
          Data and sources
        </button>
      </header>

      <div className="mobile-tabs">
        {(['filters', 'map', 'list'] as const).map((v) => (
          <button key={v} className={mobileView === v ? 'active' : ''} onClick={() => setMobileView(v)}>
            {v === 'filters' ? 'Filters' : v === 'map' ? 'Map' : 'Storefronts'}
          </button>
        ))}
      </div>

      <div className="main" data-view={mobileView}>
        <aside className="col left">
          <Sidebar
            mode={mode}
            onMode={setMode}
            profileId={profileId}
            onProfile={chooseProfile}
            weights={weights}
            onWeight={(id, value) => setWeights((w) => ({ ...w, [id]: value }))}
            enabled={enabled}
            onEnabled={(id, value) => setEnabled((e) => ({ ...e, [id]: value }))}
            fitWeights={fitWeights}
            onFitWeights={setFitWeights}
            filters={filters}
            onFilters={setFilters}
            showCitywide={showCitywide}
            onCitywide={setShowCitywide}
            showTransit={showTransit}
            onTransit={setShowTransit}
            showCameras={showCameras}
            onCameras={setShowCameras}
            onReset={() => {
              setFilters(DEFAULT_FILTERS);
              setEnabled({ am: true, pm: true, sat: true });
              chooseProfile(profileId);
            }}
          />
        </aside>

        <div className="mapwrap">
          <MapView
            rows={rows}
            obsTraffic={obsTraffic}
            selectedId={selectedId}
            compareIds={compareIds}
            onSelect={onSelect}
            showCitywide={showCitywide}
            showTransit={showTransit}
            fitToken={fitToken}
            mode={mode}
            onPickObservation={pickObservation}
            onPickStation={pickStation}
            onPickCamera={pickCamera}
            showCameras={showCameras}
            cameraCounts={cameraCounts}
            selectedCameraId={cameraId}
            onPickPoint={pickPoint}
            selectedObservationId={observationId}
            flyTo={flyTo}
          />
          <SearchBox onPick={pickHit} />
          <div className="maptools">
            <button
              className="linkbtn home"
              onClick={() => setFitToken((t) => t + 1)}
              title="Back to the covered blocks"
              aria-label="Back to the covered blocks"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M3 11.2 12 4l9 7.2V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinejoin="round"
                />
              </svg>
              Home
            </button>
          </div>
          <Legend mode={mode} />
        </div>

        <aside className="col right">
          {cameraId && cameraById.get(cameraId) ? (
            <div className="scroll">
              {nearNote && <p className="near-note">{nearNote}</p>}
              <CameraPanel cam={cameraById.get(cameraId)!} collector={liveCamera} onBack={() => setCameraId(null)} />
            </div>
          ) : stationId && stationById.get(stationId) ? (
            <div className="scroll">
              {nearNote && <p className="near-note">{nearNote}</p>}
              <StationPanel site={stationById.get(stationId)!} onBack={() => setStationId(null)} />
            </div>
          ) : observationId && observationById.get(observationId) ? (
            <div className="scroll">
              {nearNote && <p className="near-note">{nearNote}</p>}
              <ObservationPanel
                obs={observationById.get(observationId)!}
                onBack={() => setObservationId(null)}
              />
            </div>
          ) : selected ? (
            <div className="scroll">
              <DetailPanel
                row={selected}
                scaleMax={scaleMax}
                mode={mode}
                onBack={() => setSelectedId(null)}
                inCompare={compareIds.includes(selected.listing.id)}
                onCompare={() => toggleCompare(selected.listing.id)}
                userRent={userRents[selected.listing.id]}
                onUserRent={(entry) =>
                  setUserRents((r) => {
                    const next = { ...r };
                    if (entry === null) delete next[selected.listing.id];
                    else next[selected.listing.id] = entry;
                    return next;
                  })
                }
              />
            </div>
          ) : (
            <ResultsList
              rows={rows}
              total={allRows.length}
              sort={sort}
              onSort={setSort}
              selectedId={selectedId}
              onSelect={onSelect}
              mode={mode}
              profileId={profileId}
            />
          )}
          <div className="tray">
            <div className="items">
              {compareIds.length === 0 && <span className="muted">Add storefronts to compare them side by side.</span>}
              {compareRows.map((r) => (
                <span className="tray-item" key={r.listing.id}>
                  {r.listing.id}
                  <button onClick={() => toggleCompare(r.listing.id)} aria-label={`Remove ${r.listing.id}`}>
                    x
                  </button>
                </span>
              ))}
            </div>
            <button className="btn" disabled={compareRows.length < 2} onClick={() => setShowCompare(true)}>
              Compare {compareRows.length > 0 ? compareRows.length : ''}
            </button>
          </div>
        </aside>
      </div>

      {showCompare && compareRows.length > 0 && (
        <CompareView
          rows={compareRows}
          mode={mode}
          onClose={() => setShowCompare(false)}
          onRemove={toggleCompare}
        />
      )}
      {showSources && <SourcesPanel onClose={() => setShowSources(false)} />}
      {showWelcome && <Welcome onDemo={runDemo} onClose={dismissWelcome} />}
    </div>
  );
}

function Legend({ mode }: { mode: RankMode }) {
  return (
    <div className="legend">
      <h4>{MODE_LABELS[mode].per1000}</h4>
      <div className="ramp">
        {RAMP.map((c) => (
          <i key={c} style={{ background: c }} />
        ))}
      </div>
      <div className="ends">
        <span>less traffic per dollar</span>
        <span>more</span>
      </div>
      <div className="legend-item">
        <span className="swatch" style={{ background: MISSING_COLOR }} />
        No rent data, so no ratio
      </div>
      <div className="legend-item">
        <span className="swatch" style={{ background: 'rgba(14,115,96,0.25)', borderColor: '#0e7360' }} />
        Blockfront, sized by {MODE_LABELS[mode].primary.toLowerCase()} from nearby cameras
      </div>
      <h4 style={{ marginTop: 10 }}>Camera counts, people per frame</h4>
      <div className="ramp">
        {['#d9d3e8', '#b79ad6', '#9b74c4', '#7a4fa8', '#5b2d8e'].map((c) => (
          <i key={c} style={{ background: c }} />
        ))}
      </div>
      <div className="ends">
        <span>quieter</span>
        <span>busier</span>
      </div>
      <div className="legend-item muted" style={{ marginTop: 6 }}>
        {cameras.length} Manhattan traffic cameras counting people in every frame. Traffic on each
        blockfront is the average of the cameras within {cameraWindows.source.radiusMeters} m, across{' '}
        {WINDOWS.map((w) => w.clock).join(', ')}.
      </div>
    </div>
  );
}
