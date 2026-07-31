// Rebuilds the bundled datasets in src/data from public NYC/MTA open data.
// Run with: npm run build:data
import { writeFile } from 'node:fs/promises';

const OUT = new URL('../src/data/', import.meta.url);
const RETRIEVED = new Date().toISOString().slice(0, 10);

// The 50th/51st Street screenline in Midtown Manhattan (DOT location ids 60-70).
const PILOT_IDS = ['60', '61', '62', '63', '64', '65', '66', '67', '68', '69', '70'];

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res.json();
}

const SEASON = /^(may|sept|june|oct)_?(\d{2})_?(am|md|p_m|pm)$/;

// The published street names have the letters "nd" stripped out. Repair the ones
// that appear in this dataset so the labels read correctly.
const NAME_FIXES = [
  [/\bSeco\b/g, 'Second'],
  [/\bGra Concourse\b/g, 'Grand Concourse'],
  [/\bGra Street\b/g, 'Grand Street'],
  [/\bVaerbilt\b/g, 'Vanderbilt'],
  [/\bUerhill\b/g, 'Underhill'],
  [/\bNostra Avenue\b/g, 'Nostrand Avenue'],
  [/\bVaike\b/g, 'Van Dyke'],
  [/\b(\d*[2379]2) Street\b/g, '$1nd Street'],
  [/\bAlexaer\b/g, 'Alexander'],
];

const fixName = (s) => (s ? NAME_FIXES.reduce((acc, [re, to]) => acc.replace(re, to), s.trim()) : s);

function parseSeasons(row) {
  const seasons = {};
  for (const [key, value] of Object.entries(row)) {
    const m = SEASON.exec(key);
    if (!m) continue;
    const [, month, yy, rawPeriod] = m;
    const period = rawPeriod === 'p_m' ? 'pm' : rawPeriod;
    const id = `20${yy}-${month}`;
    const monthLabel = { may: 'May', sept: 'Sept', june: 'June', oct: 'Oct' }[month];
    seasons[id] ??= { id, label: `${monthLabel} 20${yy}`, am: null, pm: null, md: null };
    const n = Number(value);
    seasons[id][period] = Number.isFinite(n) ? n : null;
  }
  return Object.values(seasons)
    .filter((s) => s.am !== null || s.pm !== null || s.md !== null)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
}

async function buildPedestrian() {
  const [rows, meta] = await Promise.all([
    getJson('https://data.cityofnewyork.us/resource/cqsj-cfgu.json?$limit=500'),
    getJson('https://data.cityofnewyork.us/api/views/cqsj-cfgu.json'),
  ]);

  const locations = rows
    .filter((r) => r.the_geom?.coordinates)
    .map((r) => {
      const [lon, lat] = r.the_geom.coordinates;
      const seasons = parseSeasons(r);
      return {
        id: r.loc,
        borough: r.borough,
        street: fixName(r.street_nam),
        fromStreet: fixName(r.from_stree) ?? null,
        toStreet: fixName(r.to_street) ?? null,
        lat,
        lon,
        pilot: PILOT_IDS.includes(r.loc),
        seasons: seasons.slice(-8),
        latest: [...seasons].reverse().find((s) => s.am !== null || s.pm !== null || s.md !== null) ?? null,
      };
    })
    .sort((a, b) => Number(a.id) - Number(b.id));

  return {
    source: {
      name: 'NYC DOT Bi-Annual Pedestrian Counts',
      publisher: 'New York City Department of Transportation',
      url: 'https://data.cityofnewyork.us/Transportation/Bi-Annual-Pedestrian-Counts/cqsj-cfgu',
      datasetUpdated: new Date(meta.rowsUpdatedAt * 1000).toISOString().slice(0, 10),
      retrieved: RETRIEVED,
      method:
        'Screenline counts on the sidewalk, mid-block, both sides of the street. Counted twice a year in May and September/October.',
      windows: {
        am: 'Weekday 7:00-9:00 am',
        pm: 'Weekday 4:00-7:00 pm',
        md: 'Saturday 12:00-2:00 pm',
      },
    },
    locations,
  };
}

async function buildCounters() {
  const sensors = await getJson(
    "https://data.cityofnewyork.us/resource/6up2-gnw8.json?$where=travelmodes like '%25ped%25'&$limit=100",
  );
  const params = new URLSearchParams({
    $select:
      'sensor_id,date_extract_hh(timestamp) as hh,date_extract_dow(timestamp) as dow,sum(counts) as total',
    $where:
      "travelmode='pedestrian' AND timestamp >= '2026-04-01T00:00:00' AND timestamp < '2026-07-01T00:00:00'",
    $group: 'sensor_id,hh,dow',
    $limit: '20000',
  });
  const rows = await getJson(`https://data.cityofnewyork.us/resource/ct66-47at.json?${params}`);

  const byId = new Map();
  for (const r of rows) {
    const g = byId.get(r.sensor_id) ?? { grid: Array.from({ length: 7 }, () => Array(24).fill(0)), total: 0 };
    const value = Number(r.total) || 0;
    g.grid[Number(r.dow)][Number(r.hh)] = value;
    g.total += value;
    byId.set(r.sensor_id, g);
  }

  const seen = new Set();
  const sites = [];
  // The catalog lists each site twice: a combined bike+pedestrian sensor and a
  // pedestrian-only one that report the same pedestrian flow. Keep one per location.
  for (const s of sensors.filter((s) => /peds/i.test(s.name))) {
    const g = byId.get(s.id);
    const place = `${Number(s.lat).toFixed(4)},${Number(s.lon).toFixed(4)}`;
    if (!g || g.total < 1000 || seen.has(place)) continue;
    seen.add(place);
    sites.push({
      id: s.id,
      name: s.name,
      lat: Number(s.lat),
      lon: Number(s.lon),
      grid: g.grid,
      total: g.total,
    });
  }

  return {
    source: {
      name: 'NYC DOT Bicycle and Pedestrian Counts (automated counters)',
      publisher: 'New York City Department of Transportation',
      url: 'https://data.cityofnewyork.us/Transportation/Bicycle-and-Pedestrian-Counts/ct66-47at',
      window: 'April 1 2026 through June 30 2026',
      granularity: '15-minute counts, summed to hour of day by day of week',
      retrieved: RETRIEVED,
    },
    sites: sites.sort((a, b) => b.total - a.total),
  };
}

async function buildSubway() {
  const where =
    'gtfs_latitude between 40.7525 and 40.7675 and gtfs_longitude between -73.9935 and -73.9625';
  const rows = await getJson(
    `https://data.ny.gov/resource/39hk-dx4f.json?$where=${encodeURIComponent(where)}&$limit=200`,
  );
  const stations = rows.map((r) => ({
    id: r.gtfs_stop_id,
    name: r.stop_name,
    routes: (r.daytime_routes ?? '').split(' ').filter(Boolean),
    lat: Number(r.gtfs_latitude),
    lon: Number(r.gtfs_longitude),
    ada: r.ada === '1',
  }));
  return {
    source: {
      name: 'MTA Subway Stations',
      publisher: 'Metropolitan Transportation Authority',
      url: 'https://data.ny.gov/Transportation/MTA-Subway-Stations/39hk-dx4f',
      retrieved: RETRIEVED,
    },
    stations,
  };
}

const jobs = [
  ['pedestrian.json', buildPedestrian],
  ['counters.json', buildCounters],
  ['subway.json', buildSubway],
];

for (const [file, fn] of jobs) {
  const data = await fn();
  await writeFile(new URL(file, OUT), JSON.stringify(data, null, 1));
  console.log(`wrote ${file}`);
}
