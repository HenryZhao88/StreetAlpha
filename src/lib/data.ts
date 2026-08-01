import countersRaw from '../data/counters.json';
import listingsRaw from '../data/listings.json';
import rentsRaw from '../data/rents.json';
import pedestrianRaw from '../data/pedestrian.json';
import subwayRaw from '../data/subway.json';
import type { CounterSite, Listing, Observation, TractRent } from './types';

export const pedestrian = pedestrianRaw as unknown as {
  source: {
    name: string;
    publisher: string;
    url: string;
    datasetUpdated: string;
    retrieved: string;
    method: string;
    windows: Record<string, string>;
  };
  locations: Observation[];
};

export type RentSource = {
  name: string;
  publisher: string;
  url: string;
  statsUrl: string;
  datasets: string[];
  law: string;
  reportingYear: string;
  retrieved: string;
  measure: string;
};

export const listingsData = listingsRaw as unknown as {
  source: RentSource;
  listings: Listing[];
};

export const rentsData = rentsRaw as unknown as {
  source: RentSource;
  tracts: Record<string, TractRent>;
};

export const tractRent = (tract: string): TractRent | null => rentsData.tracts[tract] ?? null;

export const counters = countersRaw as unknown as {
  source: { name: string; publisher: string; url: string; window: string; granularity: string; retrieved: string };
  sites: CounterSite[];
};

export const subway = subwayRaw as unknown as {
  source: { name: string; publisher: string; url: string; retrieved: string };
  stations: { id: string; name: string; routes: string[]; lat: number; lon: number; ada: boolean }[];
};

export const observations = pedestrian.locations;
export const pilotObservations = observations.filter((o) => o.pilot);
export const observationById = new Map(observations.map((o) => [o.id, o]));

export const PILOT_NAME = 'Midtown Manhattan, 50th to 51st Street';

export function metersBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const lat = ((a.lat + b.lat) / 2) * (Math.PI / 180);
  const x = dLon * Math.cos(lat);
  return Math.round(Math.sqrt(dLat * dLat + x * x) * R);
}

export function nearestStations(point: { lat: number; lon: number }, limit = 3) {
  return subway.stations
    .map((s) => ({ ...s, meters: metersBetween(point, s) }))
    .sort((a, b) => a.meters - b.meters)
    .slice(0, limit);
}

export type UserRent = { monthly: number | null; squareFeet: number | null; enteredOn: string };

const STORE_KEY = 'streetalpha.userRents';

export function loadUserRents(): Record<string, UserRent> {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, UserRent>) : {};
  } catch {
    return {};
  }
}

export function saveUserRents(rents: Record<string, UserRent>) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(rents));
  } catch {
    // Storage can be unavailable in private windows. The entry still applies for this session.
  }
}

export function applyUserRents(rents: Record<string, UserRent>): Listing[] {
  return listingsData.listings.map((l) => {
    const entry = rents[l.id];
    if (!entry) return l;
    return {
      ...l,
      squareFeet: entry.squareFeet ?? l.squareFeet,
      squareFeetBasis: entry.squareFeet === null ? l.squareFeetBasis : 'Size you entered',
      rent:
        entry.monthly === null
          ? l.rent
          : { monthly: entry.monthly, basis: 'Rent you entered', provenance: 'user' as const },
    };
  });
}
