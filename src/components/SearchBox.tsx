import { useMemo, useState } from 'react';
import { listingsData, observations } from '../lib/data';
import { stationSites } from '../lib/timeseries';
import { cameras } from '../lib/camera';

export type Hit = {
  kind: 'listing' | 'observation' | 'station' | 'camera';
  id: string;
  title: string;
  detail: string;
  lat: number;
  lon: number;
};

const INDEX: Hit[] = [
  ...listingsData.listings.map((l) => ({
    kind: 'listing' as const,
    id: l.id,
    title: `${l.blockfront}, ${l.side}`,
    detail: `Storefront, unit ${l.id}`,
    lat: l.lat,
    lon: l.lon,
  })),
  ...observations.map((o) => ({
    kind: 'observation' as const,
    id: o.id,
    title: `${o.street} between ${o.fromStreet} and ${o.toStreet}`,
    detail: `Count location, ${o.borough}`,
    lat: o.lat,
    lon: o.lon,
  })),
  ...cameras.map((c) => ({
    kind: 'camera' as const,
    id: c.id,
    title: c.name,
    detail: 'Traffic camera, people counted at this junction',
    lat: c.lat,
    lon: c.lon,
  })),
  ...stationSites.map((c) => ({
    kind: 'station' as const,
    id: c.id,
    title: c.fullName,
    detail: 'Subway station, hourly riders',
    lat: c.lat,
    lon: c.lon,
  })),
];

export function SearchBox({ onPick }: { onPick: (hit: Hit) => void }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);

  const hits = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (needle.length < 2) return [];
    return INDEX.filter(
      (h) => h.title.toLowerCase().includes(needle) || h.detail.toLowerCase().includes(needle),
    ).slice(0, 8);
  }, [q]);

  return (
    <div className="search">
      <input
        value={q}
        placeholder="Search a street, storefront, camera or station"
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        aria-label="Search locations"
      />
      {open && q.trim().length >= 2 && (
        <div className="search-results">
          {hits.length === 0 ? (
            <p className="none">
              Nothing here matches. StreetAlpha only holds data where NYC DOT counts pedestrians.
            </p>
          ) : (
            hits.map((h) => (
              <button
                key={`${h.kind}-${h.id}`}
                onMouseDown={() => {
                  onPick(h);
                  setQ('');
                  setOpen(false);
                }}
              >
                <b>{h.title}</b>
                <span>{h.detail}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
