import camera from '../data/camera.json';
import camerasRaw from '../data/cameras.json';
import { observations } from './data';

/**
 * Foot traffic for a blockfront, measured by the cameras around it.
 *
 * This is the number the comparison runs on. A single camera watches one junction, but
 * a block is surrounded by several, and averaging them gives a figure for the area
 * rather than for one corner. Cameras whose daily rhythm does not match the city are
 * left out, because a camera pointed at a motorway or a line of bollards produces a
 * number that is not pedestrians.
 *
 * The unit is people visible per frame, averaged over every reading the collector has
 * taken. It is an index rather than a census, and it is the same index everywhere, so
 * dividing it by rent compares like with like.
 */

type Cam = { id: string; name: string; lat: number; lon: number; priority?: boolean };
type Stats = { mean?: number | null; max?: number | null; samples?: number | null };

const cameras = ((camerasRaw as unknown as { cameras?: Cam[] }).cameras ??
  (camerasRaw as unknown as Cam[])) as Cam[];

const snapshot = camera as unknown as {
  summary: Record<string, { stats: Stats | null }>;
  detail: Record<string, { hourly: { hour: string; mean: number; samples: number }[] }>;
  reliability: { cameras: Record<string, { agreement: number | null }> } | null;
};

/** How far around a blockfront to look. Roughly two Manhattan blocks in each direction. */
const RADIUS_M = 400;
/** Below this, a camera's readings do not follow the city's daily rhythm. */
const MIN_AGREEMENT = 0.3;

const metres = (aLat: number, aLon: number, bLat: number, bLon: number) =>
  Math.hypot((aLat - bLat) * 111320, (aLon - bLon) * 84000);

function usable(id: string) {
  const score = snapshot.reliability?.cameras?.[id]?.agreement;
  // No score yet means not enough hours to judge, which is not a reason to exclude it.
  return score === null || score === undefined || score >= MIN_AGREEMENT;
}

export type CameraTraffic = {
  /** People per frame, averaged across the cameras around this blockfront. */
  perFrame: number | null;
  /** How many cameras that average is built from. */
  cameras: number;
  /** Nearest first, for showing which ones. */
  used: { id: string; name: string; meters: number; mean: number }[];
  /** Mean people per frame by hour of day, where the collector has kept enough detail. */
  byHour: (number | null)[] | null;
};

function hourlyFor(ids: string[]): (number | null)[] | null {
  const totals = Array.from({ length: 24 }, () => ({ sum: 0, n: 0 }));
  let any = false;
  for (const id of ids) {
    for (const row of snapshot.detail?.[id]?.hourly ?? []) {
      const hour = Number(row.hour.slice(11, 13));
      if (!Number.isFinite(hour)) continue;
      totals[hour].sum += row.mean;
      totals[hour].n += 1;
      any = true;
    }
  }
  if (!any) return null;
  return totals.map((t) => (t.n ? t.sum / t.n : null));
}

function compute(point: { lat: number; lon: number }): CameraTraffic {
  const near = cameras
    .map((c) => ({ c, meters: Math.round(metres(point.lat, point.lon, c.lat, c.lon)) }))
    .filter((x) => x.meters <= RADIUS_M && usable(x.c.id))
    .map((x) => ({ ...x, mean: snapshot.summary?.[x.c.id]?.stats?.mean }))
    .filter((x): x is typeof x & { mean: number } => typeof x.mean === 'number')
    .sort((a, b) => a.meters - b.meters);

  if (!near.length) return { perFrame: null, cameras: 0, used: [], byHour: null };

  const perFrame = near.reduce((n, x) => n + x.mean, 0) / near.length;
  return {
    perFrame,
    cameras: near.length,
    used: near.map((x) => ({ id: x.c.id, name: x.c.name, meters: x.meters, mean: x.mean })),
    byHour: hourlyFor(near.map((x) => x.c.id)),
  };
}

const cache = new Map<string, CameraTraffic>();

/** Camera-measured traffic for a blockfront, by its observation id. */
export function cameraTraffic(observationId: string): CameraTraffic {
  const hit = cache.get(observationId);
  if (hit) return hit;
  const obs = observations.find((o) => o.id === observationId);
  const value = obs
    ? compute(obs)
    : { perFrame: null, cameras: 0, used: [], byHour: null };
  cache.set(observationId, value);
  return value;
}

/**
 * Weekly people per frame: the measured rate carried across a week of trading hours.
 * The cameras sample around the clock, so this is a rate rather than a headcount, and
 * it is only ever compared against other blockfronts measured the same way.
 */
export const weeklyIndex = (t: CameraTraffic) =>
  t.perFrame === null ? null : Math.round(t.perFrame * 24 * 7);

/** The same rate restricted to the hours a business actually trades in. */
export function tradingIndex(t: CameraTraffic, openHours: number[]) {
  if (t.perFrame === null) return null;
  if (!t.byHour) return Math.round(t.perFrame * openHours.length * 7);
  const vals = openHours.map((h) => t.byHour?.[h]).filter((v): v is number => v != null);
  if (!vals.length) return Math.round(t.perFrame * openHours.length * 7);
  return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * openHours.length * 7);
}
