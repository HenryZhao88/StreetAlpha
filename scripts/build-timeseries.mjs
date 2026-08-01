// Pulls hourly MTA subway ridership for the stations serving the pilot corridor and
// stores it as hourly totals per date. Run with: npm run build:data
import { writeFile } from 'node:fs/promises';

const OUT = new URL('../src/data/', import.meta.url);
const RETRIEVED = new Date().toISOString().slice(0, 10);
const FROM = '2025-01-01';

// Station complexes that serve the avenues between 50th and 51st Street.
const STATIONS = [
  { id: '612', short: 'Lexington Av/51-53 Sts', serves: ['61', '62'] },
  { id: '276', short: '5 Av/53 St', serves: ['64', '65'] },
  { id: '225', short: '47-50 Sts-Rockefeller Ctr', serves: ['66'] },
  { id: '10', short: '49 St', serves: ['67', '68'] },
  { id: '316', short: '50 St (1)', serves: ['68'] },
  { id: '162', short: '50 St (C,E)', serves: ['69'] },
  { id: '277', short: '7 Av', serves: ['67'] },
];

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

async function hourlyByDate(stationId) {
  const rows = [];
  const pageSize = 20000;
  for (let offset = 0; ; offset += pageSize) {
    const params = new URLSearchParams({
      $select:
        'date_trunc_ymd(transit_timestamp) as day,date_extract_hh(transit_timestamp) as hh,sum(ridership) as total',
      $where: `station_complex_id='${stationId}' AND transit_timestamp>='${FROM}'`,
      $group: 'day,hh',
      $order: 'day,hh',
      $limit: String(pageSize),
      $offset: String(offset),
    });
    const page = await getJson(`https://data.ny.gov/resource/5wq4-mkjj.json?${params}`);
    rows.push(...page);
    if (page.length < pageSize) break;
  }

  const byDay = new Map();
  for (const r of rows) {
    const date = r.day.slice(0, 10);
    if (!byDay.has(date)) byDay.set(date, Array(24).fill(0));
    byDay.get(date)[Number(r.hh)] = Math.round(Number(r.total) || 0);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, hours]) => ({ date, hours }));
}

async function meta() {
  const params = new URLSearchParams({
    $select: 'station_complex,station_complex_id,latitude,longitude',
    $where: `transit_timestamp>='${FROM}' AND station_complex_id in(${STATIONS.map((s) => `'${s.id}'`).join(',')})`,
    $group: 'station_complex,station_complex_id,latitude,longitude',
    $limit: '50',
  });
  const rows = await getJson(`https://data.ny.gov/resource/5wq4-mkjj.json?${params}`);
  return new Map(rows.map((r) => [r.station_complex_id, r]));
}

const info = await meta();
const sites = [];
for (const station of STATIONS) {
  const days = await hourlyByDate(station.id);
  const m = info.get(station.id);
  const total = days.reduce((sum, d) => sum + d.hours.reduce((a, b) => a + b, 0), 0);
  sites.push({
    id: station.id,
    name: station.short,
    fullName: m?.station_complex ?? station.short,
    serves: station.serves,
    lat: Number(m?.latitude),
    lon: Number(m?.longitude),
    days,
    total,
    first: days[0]?.date ?? null,
    last: days.at(-1)?.date ?? null,
  });
  console.log(`${station.short}: ${days.length} days, ${total.toLocaleString('en-US')} riders`);
}

await writeFile(
  new URL('timeseries.json', OUT),
  JSON.stringify(
    {
      source: {
        name: 'MTA Subway Hourly Ridership',
        publisher: 'Metropolitan Transportation Authority',
        url: 'https://data.ny.gov/d/5wq4-mkjj',
        granularity: 'Hourly station entries',
        measure: 'People entering the station, not people walking past a storefront.',
        retrieved: RETRIEVED,
      },
      sites,
    },
    null,
    0,
  ),
);
console.log('wrote timeseries.json');
