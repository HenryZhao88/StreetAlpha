// Real Manhattan storefronts and real rents, from the NYC Department of Finance
// storefront registry. Run with: npm run build:rents
//
// Local Law 157 of 2019 makes owners of ground and second floor commercial premises
// file a registration statement with DOF every year, giving the unit, its size, its
// lease and its rent. That filing is the only citywide record of what shops actually
// pay, and it beats asking rents on a listing site, which are what a landlord hopes
// for rather than what a tenant signed.
//
// DOF publishes it as two datasets, and the split matters:
//   92iy-9c3n  every registered storefront, addressed and geocoded, no rent
//   dxru-eun8  rent and floor area, aggregated to census tract, no addresses
//
// So a rent here is the median actually paid per square foot in that storefront's own
// census tract, which in Manhattan is a few blocks. It is a real measured figure for a
// small area, not a quote for a specific unit, and it is carried through the app as
// such. Tracts with too few filings to publish are suppressed by DOF with an asterisk
// and stay empty here.
import { readFile, writeFile } from 'node:fs/promises';

const OUT = new URL('../src/data/', import.meta.url);
// The full storefront list is too big to bundle, so it is fetched when needed.
const PUBLIC = new URL('../public/', import.meta.url);
const RETRIEVED = new Date().toISOString().slice(0, 10);
const STOREFRONTS = '92iy-9c3n';
const STATS = 'dxru-eun8';

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res.json();
}

function query(id, params) {
  const u = new URL(`https://data.cityofnewyork.us/resource/${id}.json`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return getJson(u);
}

// DOF suppresses small cells with an asterisk and thousands-separates the rest.
const num = (s) => {
  if (!s || s.includes('*')) return null;
  const n = Number(String(s).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};

// Addresses are typed by the filer, so the same shopfront turns up as "825 Third Ave",
// "825 THIRD AVE T1" and "825 Third Avenue". Cut at the street type word, which drops
// the filer's own unit tag, then spell the type out so the three collapse into one.
const TYPES = {
  ave: 'Avenue', av: 'Avenue', avenue: 'Avenue',
  st: 'Street', str: 'Street', street: 'Street',
  pl: 'Place', place: 'Place',
  blvd: 'Boulevard', boulevard: 'Boulevard',
  rd: 'Road', road: 'Road',
  dr: 'Drive', drive: 'Drive',
  pkwy: 'Parkway', parkway: 'Parkway',
  sq: 'Square', square: 'Square',
  ter: 'Terrace', terrace: 'Terrace',
  ln: 'Lane', lane: 'Lane',
  broadway: 'Broadway', plaza: 'Plaza', way: 'Way', circle: 'Circle', walk: 'Walk',
};

const SMALL = new Set(['at', 'of', 'the', 'and']);
const ORDINAL = { 1: 'st', 2: 'nd', 3: 'rd' };

const ordinal = (d) => {
  const last2 = Number(d) % 100;
  return d + (last2 >= 11 && last2 <= 13 ? 'th' : ORDINAL[Number(d) % 10] || 'th');
};

// "640 Fifth Avenue" and "640 5th Avenue" are the same shopfront.
const WORD_ORDINAL = {
  first: '1st', second: '2nd', third: '3rd', fourth: '4th', fifth: '5th', sixth: '6th',
  seventh: '7th', eighth: '8th', ninth: '9th', tenth: '10th', eleventh: '11th', twelfth: '12th',
};

const caps = (w, i) => (i > 0 && SMALL.has(w) ? w : w[0].toUpperCase() + w.slice(1));

function tidy(s) {
  if (!s) return null;
  const words = s.toLowerCase().replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean);
  if (!words.length) return null;

  // Keep everything up to the street type word; the rest is the filer's unit tag.
  let cut = words.length;
  for (let i = words.length - 1; i >= 0; i -= 1) {
    if (TYPES[words[i]]) {
      cut = i + 1;
      break;
    }
  }
  const kept = words.slice(0, cut);
  const type = TYPES[kept.at(-1)];
  if (type) kept[kept.length - 1] = type;

  return kept
    .map((w, i) => {
      // A bare number before the street type is an avenue or a cross street, "5 Avenue".
      if (/^\d+$/.test(w) && i > 0 && i === kept.length - 2) return ordinal(w);
      if (/^\d+(st|nd|rd|th)$/.test(w)) return w;
      if (WORD_ORDINAL[w] && i > 0 && i === kept.length - 2) return WORD_ORDINAL[w];
      return /^[a-z]/.test(w) ? caps(w, i) : w;
    })
    .join(' ');
}

/** Latest year with a full round of filings. The current year is still coming in. */
async function latestCompleteYear() {
  const rows = await query(STATS, {
    $select: 'reporting_year,count(*)',
    $group: 'reporting_year',
  });
  return rows
    .map((r) => r.reporting_year)
    .filter((y) => /^\d{4}$/.test(y))
    .sort()
    .at(-1);
}

async function buildTracts(year) {
  const rows = await query(STATS, {
    $where: `reporting_year='${year}' AND upper(aggregate_level_citywide)='CENSUS TRACT'`,
    $limit: '10000',
  });

  const tracts = {};
  for (const r of rows) {
    const id = r.aggregate_level_id;
    // Manhattan ids are borough 1 followed by the six digit tract.
    if (!/^1\d{6}$/.test(id)) continue;
    tracts[id.slice(1)] = {
      rentPerSqFtMonth: num(r.median_monthly_rent_per_square),
      averageRentPerSqFtMonth: num(r.average_monthly_rent_per),
      medianSquareFeet: num(r.median_square_feet),
      storefronts: num(r.total_storefronts),
      leased: num(r.storefront_leased_to_tenants),
      medianLeaseYears: num(r.median_years_lease_term),
    };
  }
  return tracts;
}

async function buildStorefronts(year) {
  const rows = await query(STOREFRONTS, {
    $where: `borough='MANHATTAN' AND reporting_year='${year}'`,
    $select: [
      'bbl',
      'property_street_address_or',
      'property_street',
      'census_tract',
      'latitude',
      'longitude',
      'vacant_on_12_31',
      'nbhd',
    ].join(','),
    $limit: '40000',
  });

  // A building files one row per storefront, and most of them carry no unit number, so
  // twenty rows at 610 5 Avenue are twenty real shops rather than a duplicate. Group by
  // address and keep the count.
  const buildings = new Map();
  for (const r of rows) {
    if (!r.latitude || !r.longitude || !r.census_tract) continue;
    const key = `${r.bbl}|${tidy(r.property_street_address_or)}`;
    let b = buildings.get(key);
    if (!b) {
      b = {
        bbl: r.bbl,
        address: tidy(r.property_street_address_or),
        street: tidy(r.property_street),
        tract: r.census_tract,
        lat: Number(r.latitude),
        lon: Number(r.longitude),
        nbhd: r.nbhd ?? null,
        storefronts: 0,
        vacant: 0,
        known: 0,
      };
      buildings.set(key, b);
    }
    b.storefronts += 1;
    // Only the 31 December flag is a vacancy. The other field doubles as a sale date.
    const said = r.vacant_on_12_31;
    if (said) {
      b.known += 1;
      if (/^y/i.test(said)) b.vacant += 1;
    }
  }

  const out = [...buildings.values()].sort((a, b) => (a.address < b.address ? -1 : 1));
  return { out, filings: rows.length };
}

// Avenue names come in as "2nd Ave", "8 Ave", "Third Ave" and "Avenue of the Amer",
// so both sides are reduced to one key before matching.
const AVENUE_WORDS = {
  first: '1', second: '2', third: '3', fourth: '4', fifth: '5', sixth: '6', seventh: '7',
  eighth: '8', ninth: '9', tenth: '10', eleventh: '11', twelfth: '12',
};

function avenueKey(name) {
  if (!name) return null;
  let s = name.toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.startsWith('avenue of the amer')) return 'av 6';
  if (s.includes('broadway')) return 'broadway';
  for (const [word, digit] of Object.entries(AVENUE_WORDS)) {
    s = s.replace(new RegExp(`\\b${word}\\b`), digit);
  }
  const m = /^(\d+)(?:st|nd|rd|th)? (?:av|ave|avenue)\b/.exec(s);
  if (m) return `av ${m[1]}`;
  const named = /^(lexington|park|madison|amsterdam|columbus|riverside|west end)\b/.exec(s);
  if (named) return `av ${named[1]}`;
  return null;
}

const metres = (aLat, aLon, bLat, bLon) =>
  Math.hypot((aLat - bLat) * 111320, (aLon - bLon) * 84000);

// One entry per blockfront, not per address.
//
// Foot traffic is measured at a DOT screenline on one blockfront, and rent is published
// no finer than a census tract. Two shops on the same blockfront therefore carry exactly
// the same pair of numbers, so listing them separately would be ten real choices dressed
// up as forty-four. Each blockfront keeps the real addresses registered on it.
function buildListings(buildings, tracts, pilot, radius = 90) {
  const listings = [];
  for (const spot of pilot) {
    const want = avenueKey(spot.street);
    if (!want) continue;
    const here = buildings
      .filter((b) => avenueKey(b.street) === want && metres(spot.lat, spot.lon, b.lat, b.lon) <= radius)
      .sort((a, b) => (a.address < b.address ? -1 : 1));
    if (!here.length) continue;

    // A blockfront can straddle two tracts. Price it from the one holding most of it.
    const weight = new Map();
    for (const b of here) weight.set(b.tract, (weight.get(b.tract) ?? 0) + b.storefronts);
    const tractId = [...weight].sort((a, b) => b[1] - a[1])[0][0];
    const tract = tracts[tractId];

    const perSqFt = tract?.rentPerSqFtMonth ?? null;
    const squareFeet = tract?.medianSquareFeet ?? null;
    const known = here.reduce((n, b) => n + b.known, 0);
    const vacant = here.reduce((n, b) => n + b.vacant, 0);
    const storefronts = here.reduce((n, b) => n + b.storefronts, 0);

    listings.push({
      id: `bf-${spot.id}`,
      observationId: spot.id,
      blockfront: `${spot.street} between ${spot.fromStreet} and ${spot.toStreet}`,
      lat: spot.lat,
      lon: spot.lon,
      tract: tractId,
      tractsSpanned: [...weight.keys()].sort(),
      addresses: here.map((b) => b.address),
      storefronts,
      vacantStorefronts: known ? vacant : null,
      status: known && vacant > 0 ? `${vacant} of ${storefronts} reported vacant` : 'Fully let',
      squareFeet,
      squareFeetBasis: squareFeet ? 'Median registered storefront in this census tract' : null,
      rent:
        perSqFt && squareFeet
          ? {
              monthly: Math.round(perSqFt * squareFeet),
              perSquareFootMonth: perSqFt,
              basis: 'Median rent per square foot paid in this census tract, times the median size',
              provenance: 'nyc-dof-storefront-registry',
            }
          : null,
    });
  }
  return listings;
}

const year = await latestCompleteYear();
const [tracts, { out: storefronts, filings }] = await Promise.all([
  buildTracts(year),
  buildStorefronts(year),
]);

const shops = storefronts.reduce((n, s) => n + s.storefronts, 0);
const priced = storefronts.filter((s) => tracts[s.tract]?.rentPerSqFtMonth != null).length;

const source = {
  name: 'Storefront Registrations, NYC Department of Finance',
  publisher: 'City of New York, Department of Finance',
  url: 'https://data.cityofnewyork.us/City-Government/Storefronts-Reported-Vacant-or-Not/92iy-9c3n',
  statsUrl:
    'https://data.cityofnewyork.us/City-Government/Storefront-Registration-Class-2-and-4-Statistics/dxru-eun8',
  datasets: [`${STOREFRONTS} storefront locations`, `${STATS} rent and floor area by census tract`],
  law: 'Filed by owners under Local Law 157 of 2019',
  reportingYear: year,
  retrieved: RETRIEVED,
  measure:
    'Rent is the median rent per square foot per month actually paid by storefront tenants in that census tract, as filed with the Department of Finance. It is a measured figure for a few blocks, not a quote for one unit.',
};

const pilot = JSON.parse(
  await readFile(new URL('pedestrian.json', OUT), 'utf8'),
).locations.filter((l) => l.pilot);
const listings = buildListings(storefronts, tracts, pilot);

await writeFile(
  new URL('listings.json', OUT),
  `${JSON.stringify({ source: { ...source, provenance: 'measured' }, listings }, null, 2)}\n`,
);
await writeFile(
  new URL('rents.json', OUT),
  `${JSON.stringify({ source, tracts }, null, 2)}\n`,
);
await writeFile(
  new URL('storefronts.json', PUBLIC),
  `${JSON.stringify({ source, count: shops, storefronts })}\n`,
);

console.log(`year ${year}, ${filings} filings`);
console.log(`${shops} storefronts in ${storefronts.length} buildings, ${Object.keys(tracts).length} tracts`);
console.log(`${priced} buildings sit in a tract with a published rent`);
console.log(`${listings.length} pilot blockfronts, ${listings.reduce((n, l) => n + l.addresses.length, 0)} real addresses`);
