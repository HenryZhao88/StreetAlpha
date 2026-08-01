import { LngLatBounds, Map as MlMap, Marker, NavigationControl } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import type { ErrorEvent, GeoJSONSource, StyleSpecification } from 'maplibre-gl';
import { observations, subway } from '../lib/data';
import { stationSites } from '../lib/timeseries';
import { cameras } from '../lib/camera';
import { primaryPer1000 } from '../lib/metrics';
import { MISSING_COLOR, RAMP } from '../lib/scale';
import type { RankMode } from '../lib/metrics';
import type { Row } from '../lib/rows';

const BASEMAP = 'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png';

// maplibre mutates the style it is given, so build a fresh one per map instance.
function baseStyle(): StyleSpecification {
  return {
    version: 8,
    sources: {
      basemap: {
        type: 'raster',
        tiles: [BASEMAP],
        tileSize: 256,
        maxzoom: 19,
        attribution:
          '<a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, <a href="https://carto.com/attributions">CARTO</a>',
      },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#eceae4' } },
      { id: 'basemap', type: 'raster', source: 'basemap', paint: { 'raster-opacity': 0.82 } },
    ],
  };
}

type Props = {
  rows: Row[];
  obsTraffic: Map<string, number | null>;
  selectedId: string | null;
  compareIds: string[];
  onSelect: (id: string) => void;
  showCitywide: boolean;
  showTransit: boolean;
  fitToken: number;
  mode: RankMode;
  onPickObservation: (id: string) => void;
  onPickStation: (id: string) => void;
  onPickCamera: (id: string) => void;
  showCameras: boolean;
  cameraCounts: Map<string, number | null>;
  selectedCameraId: string | null;
  onPickPoint: (lngLat: { lng: number; lat: number }) => void;
  selectedObservationId: string | null;
  flyTo: { lat: number; lon: number; token: number } | null;
};

export function MapView(props: Props) {
  const {
    rows, obsTraffic, selectedId, compareIds, onSelect, showCitywide, showTransit, fitToken, mode,
    onPickObservation, onPickStation, onPickCamera, onPickPoint, selectedObservationId, flyTo, showCameras,
    cameraCounts, selectedCameraId,
  } = props;
  const handlers = useRef({ onPickObservation, onPickStation, onPickCamera, onPickPoint });
  handlers.current = { onPickObservation, onPickStation, onPickCamera, onPickPoint };
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const [ready, setReady] = useState(false);
  const [styled, setStyled] = useState(false);
  const [tilesFailed, setTilesFailed] = useState(false);
  const [zoom, setZoom] = useState(14.1);

  useEffect(() => {
    if (!container.current) return;
    const m = new MlMap({
      container: container.current,
      style: baseStyle(),
      center: [-73.977, 40.7585],
      zoom: 14.1,
      minZoom: 9,
      maxZoom: 18,
      attributionControl: { compact: true },
    });
    m.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    m.on('zoomend', () => setZoom(m.getZoom()));
    m.on('error', (e: ErrorEvent) => {
      if (String(e?.error?.message ?? '').includes('tile')) setTilesFailed(true);
    });
    m.on('style.load', () => {
      m.addSource('citywide', {
        type: 'geojson',
        data: featureCollection(
          observations
            .filter((o) => !o.pilot)
            .map((o) => point([o.lon, o.lat], { id: o.id, street: o.street })),
        ),
      });
      m.addLayer({
        id: 'citywide',
        type: 'circle',
        source: 'citywide',
        paint: {
          'circle-radius': 3.5,
          'circle-color': '#6f7b80',
          'circle-opacity': 0.65,
          'circle-stroke-width': 1,
          'circle-stroke-color': '#ffffff',
        },
      });
      m.addSource('cams', { type: 'geojson', data: featureCollection([]) });
      m.addLayer({
        id: 'cams',
        type: 'circle',
        source: 'cams',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['get', 'scaled'], 0, 4, 1, 15],
          'circle-color': [
            'case',
            ['==', ['get', 'n'], -1],
            '#b9b4ac',
            ['interpolate', ['linear'], ['get', 'scaled'], 0, '#d9d3e8', 0.5, '#9b74c4', 1, '#5b2d8e'],
          ],
          'circle-opacity': 0.85,
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#ffffff',
        },
      });
      m.addLayer({
        id: 'cams-selected',
        type: 'circle',
        source: 'cams',
        filter: ['==', ['get', 'id'], '__none__'],
        paint: {
          'circle-radius': 17,
          'circle-color': 'transparent',
          'circle-stroke-width': 3,
          'circle-stroke-color': '#15181b',
        },
      });
      m.on('click', 'cams', (e) => {
        const id = e.features?.[0]?.properties?.id;
        if (typeof id === 'string') {
          e.preventDefault();
          handlers.current.onPickCamera(id);
        }
      });
      m.on('mouseenter', 'cams', () => (m.getCanvas().style.cursor = 'pointer'));
      m.on('mouseleave', 'cams', () => (m.getCanvas().style.cursor = ''));

      m.addSource('obs', { type: 'geojson', data: featureCollection([]) });
      m.addLayer({
        id: 'obs-halo',
        type: 'circle',
        source: 'obs',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['get', 'scaled'], 0, 9, 1, 44],
          'circle-color': '#0e7360',
          'circle-opacity': 0.13,
          'circle-stroke-width': 1,
          'circle-stroke-color': '#0e7360',
          'circle-stroke-opacity': 0.35,
        },
      });
      m.addLayer({
        id: 'obs-dot',
        type: 'circle',
        source: 'obs',
        paint: { 'circle-radius': 3, 'circle-color': '#0e7360' },
      });
      m.addLayer({
        id: 'obs-selected',
        type: 'circle',
        source: 'obs',
        filter: ['==', ['get', 'id'], '__none__'],
        paint: {
          'circle-radius': 13,
          'circle-color': 'transparent',
          'circle-stroke-width': 3,
          'circle-stroke-color': '#15181b',
        },
      });
      m.on('click', 'obs-halo', (e) => {
        const id = e.features?.[0]?.properties?.id;
        if (typeof id === 'string') {
          e.preventDefault();
          handlers.current.onPickObservation(id);
        }
      });
      m.on('click', 'citywide', (e) => {
        const id = e.features?.[0]?.properties?.id;
        if (typeof id === 'string') {
          e.preventDefault();
          handlers.current.onPickObservation(id);
        }
      });
      for (const layer of ['obs-halo', 'citywide']) {
        m.on('mouseenter', layer, () => (m.getCanvas().style.cursor = 'pointer'));
        m.on('mouseleave', layer, () => (m.getCanvas().style.cursor = ''));
      }
      m.on('click', (e) => {
        if (e.defaultPrevented) return;
        handlers.current.onPickPoint(e.lngLat);
      });
      setStyled(true);
    });
    map.current = m;
    setReady(true);
    return () => {
      m.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m || !styled) return;
    m.setLayoutProperty('citywide', 'visibility', showCitywide ? 'visible' : 'none');
  }, [showCitywide, styled]);

  useEffect(() => {
    const m = map.current;
    if (!m || !styled) return;
    const pilot = observations.filter((o) => o.pilot);
    const values = pilot.map((o) => obsTraffic.get(o.id) ?? 0);
    const max = Math.max(1, ...values);
    const src = m.getSource('obs') as GeoJSONSource | undefined;
    src?.setData(
      featureCollection(
        pilot.map((o) =>
          point([o.lon, o.lat], { id: o.id, scaled: Math.sqrt((obsTraffic.get(o.id) ?? 0) / max) }),
        ),
      ),
    );
  }, [obsTraffic, styled]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    for (const marker of markers.current) marker.remove();
    markers.current = [];

    const finite = rows.map((r) => primaryPer1000(r.metrics, mode)).filter((v): v is number => v !== null);
    const max = finite.length ? Math.max(...finite) : 0;

    for (const row of zoom >= 12.5 ? rows : []) {
      const el = document.createElement('button');
      el.type = 'button';
      const value = primaryPer1000(row.metrics, mode);
      el.className = [
        'm-listing',
        selectedId === row.listing.id ? 'sel' : '',
        compareIds.includes(row.listing.id) ? 'cmp' : '',
        value === null ? 'nodata' : '',
      ]
        .filter(Boolean)
        .join(' ');
      el.style.background =
        value === null ? MISSING_COLOR : RAMP[Math.min(RAMP.length - 1, Math.floor((value / (max || 1)) * RAMP.length))];
      el.title = `${row.listing.blockfront}, unit ${row.listing.id}`;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onSelect(row.listing.id);
      });
      markers.current.push(new Marker({ element: el }).setLngLat([row.listing.lon, row.listing.lat]).addTo(m));
    }

    if (showTransit && zoom >= 13.5) {
      const measured = new Set(stationSites.map((s) => `${s.lat.toFixed(3)},${s.lon.toFixed(3)}`));
      for (const site of stationSites) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'm-station';
        el.textContent = site.name;
        el.title = `${site.fullName}, hourly riders`;
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          handlers.current.onPickStation(site.id);
        });
        markers.current.push(new Marker({ element: el }).setLngLat([site.lon, site.lat]).addTo(m));
      }
      for (const s of subway.stations) {
        if (measured.has(`${s.lat.toFixed(3)},${s.lon.toFixed(3)}`)) continue;
        const el = document.createElement('div');
        el.className = 'm-subway';
        el.textContent = s.routes.join('');
        el.title = `${s.name} (${s.routes.join(' ')})`;
        markers.current.push(new Marker({ element: el }).setLngLat([s.lon, s.lat]).addTo(m));
      }
    }
  }, [rows, selectedId, compareIds, showTransit, ready, onSelect, mode, zoom]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const pilot = observations.filter((o) => o.pilot);
    const bounds = new LngLatBounds();
    for (const o of pilot) bounds.extend([o.lon, o.lat]);
    m.fitBounds(bounds, { padding: 70, duration: 600, maxZoom: 15.4 });
  }, [fitToken, ready]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !selectedId) return;
    const row = rows.find((r) => r.listing.id === selectedId);
    if (row) m.easeTo({ center: [row.listing.lon, row.listing.lat], duration: 450 });
  }, [selectedId, ready, rows]);

  useEffect(() => {
    const m = map.current;
    if (!m || !styled) return;
    m.setFilter('obs-selected', ['==', ['get', 'id'], selectedObservationId ?? '__none__']);
  }, [selectedObservationId, styled]);

  useEffect(() => {
    const m = map.current;
    if (!m || !styled) return;
    m.setLayoutProperty('cams', 'visibility', showCameras ? 'visible' : 'none');
    m.setLayoutProperty('cams-selected', 'visibility', showCameras ? 'visible' : 'none');
  }, [showCameras, styled]);

  useEffect(() => {
    const m = map.current;
    if (!m || !styled) return;
    const values = [...cameraCounts.values()].filter((v): v is number => v !== null);
    const max = Math.max(1, ...values);
    const src = m.getSource('cams') as GeoJSONSource | undefined;
    src?.setData(
      featureCollection(
        cameras.map((c) => {
          const n = cameraCounts.get(c.id) ?? null;
          return point([c.lon, c.lat], {
            id: c.id,
            n: n ?? -1,
            scaled: n === null ? 0 : Math.sqrt(n / max),
          });
        }),
      ),
    );
  }, [cameraCounts, styled]);

  useEffect(() => {
    const m = map.current;
    if (!m || !styled) return;
    m.setFilter('cams-selected', ['==', ['get', 'id'], selectedCameraId ?? '__none__']);
  }, [selectedCameraId, styled]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !flyTo) return;
    m.easeTo({ center: [flyTo.lon, flyTo.lat], zoom: Math.max(m.getZoom(), 15.5), duration: 700 });
  }, [flyTo, ready]);

  return (
    <>
      <div ref={container} style={{ position: 'absolute', inset: 0 }} />
      {tilesFailed && (
        <div className="map-fallback">
          Base map tiles did not load, so the street background is missing. The count locations and
          storefronts below are bundled with the app and still work.
        </div>
      )}
    </>
  );
}

function point(coordinates: [number, number], properties: Record<string, unknown>) {
  return { type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates }, properties };
}

function featureCollection(features: ReturnType<typeof point>[]) {
  return { type: 'FeatureCollection' as const, features };
}
