// Foot traffic per blockfront, measured by the cameras around it, split by time of day.
//   npm run build:windows
//
// The collector logs every reading it takes, so the whole log can be replayed into the
// three windows the app compares: weekday morning, weekday evening, Saturday midday.
// Those windows exist because a business cares about when people are there, not just
// how many. A coffee shop lives on the morning and a boutique lives on Saturday, and a
// single daily average hides the difference completely.
//
// A camera reading is people visible in one frame, so the average across a window is an
// occupancy: how many people are in view at any moment during those hours. Multiplied by
// the length of the window it becomes person-hours, which is the quantity worth dividing
// by rent, and every blockfront is measured the same way so they compare cleanly.
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { CAMERAS } from './cameras.mjs';

const DATA = new URL('../data/', import.meta.url);
const OUT = new URL('../src/data/', import.meta.url);

/** How far around a blockfront to look. Roughly two Manhattan blocks each way. */
const RADIUS_M = 400;
/** Below this a camera does not follow the city's daily rhythm, so it is not pedestrians. */
const MIN_AGREEMENT = 0.3;
/** New York is four hours behind UTC through the counting season. */
const TZ_OFFSET = -4;

const WINDOWS = [
  { id: 'am', weekdays: [1, 2, 3, 4, 5], from: 7, to: 9 },
  { id: 'pm', weekdays: [1, 2, 3, 4, 5], from: 16, to: 19 },
  { id: 'sat', weekdays: [6], from: 12, to: 14 },
];

const metres = (aLat, aLon, bLat, bLon) =>
  Math.hypot((aLat - bLat) * 111320, (aLon - bLon) * 84000);

function windowOf(iso) {
  const t = new Date(iso);
  const local = new Date(t.getTime() + TZ_OFFSET * 3600 * 1000);
  const hour = local.getUTCHours();
  const day = local.getUTCDay();
  return WINDOWS.find((w) => w.weekdays.includes(day) && hour >= w.from && hour < w.to)?.id ?? null;
}

/**
 * How many people pass per minute for each person standing in view.
 *
 * A frame count is an occupancy: how many people are in the picture at that moment. What
 * a shop cares about is a flow: how many go past in an hour. On the corridor cameras the
 * collector measures both, because it tracks people through a burst of frames and counts
 * each one once, so every burst is a pair of the two quantities. The median across every
 * burst converts one into the other, and it is measured here rather than assumed.
 */
async function calibrate() {
  const dir = new URL('flow/', DATA);
  const files = await readdir(dir).catch(() => []);
  const ratios = [];
  for (const f of files) {
    if (!f.endsWith('.json')) continue;
    const d = JSON.parse(await readFile(new URL(f, dir), 'utf8'));
    for (const r of [d.latest, ...(d.history ?? [])].filter(Boolean)) {
      // A burst with nobody in it says nothing about the ratio either way.
      if (r.perMinute > 0 && r.perFrameMedian > 0) ratios.push(r.perMinute / r.perFrameMedian);
    }
  }
  if (!ratios.length) return null;
  ratios.sort((a, b) => a - b);
  return {
    perMinutePerInView: Number(ratios[ratios.length >> 1].toFixed(2)),
    bursts: ratios.length,
    spread: [Number(ratios[Math.floor(ratios.length * 0.25)].toFixed(2)),
             Number(ratios[Math.floor(ratios.length * 0.75)].toFixed(2))],
  };
}

const flow = await calibrate();

const reliability = await readFile(new URL('reliability.json', DATA), 'utf8')
  .then((r) => JSON.parse(r).cameras ?? {})
  .catch(() => ({}));

const usable = (id) => {
  const score = reliability[id]?.agreement;
  // No score means too few hours to judge yet, which is not a reason to throw it out.
  return score === null || score === undefined || score >= MIN_AGREEMENT;
};

// Sum readings per camera per window in one pass; the log runs to six figures of lines.
const perCamera = new Map();
const rl = createInterface({
  input: createReadStream(new URL('samples.jsonl', DATA)),
  crlfDelay: Infinity,
});
let read = 0;
for await (const line of rl) {
  if (!line.trim()) continue;
  let s;
  try {
    s = JSON.parse(line);
  } catch {
    continue;
  }
  if (s.n === null || s.n === undefined) continue;
  // A frame the model could not see into is not a quiet street.
  if (s.dark) continue;
  const win = windowOf(s.t);
  if (!win) continue;
  read += 1;
  let cam = perCamera.get(s.cam);
  if (!cam) {
    cam = { am: { sum: 0, n: 0 }, pm: { sum: 0, n: 0 }, sat: { sum: 0, n: 0 } };
    perCamera.set(s.cam, cam);
  }
  cam[win].sum += s.n;
  cam[win].n += 1;
}

const mean = (b) => (b.n ? b.sum / b.n : null);

const pedestrian = JSON.parse(await readFile(new URL('pedestrian.json', OUT), 'utf8'));
const pilot = pedestrian.locations.filter((l) => l.pilot);

const blockfronts = {};
for (const spot of pilot) {
  const near = CAMERAS.map((c) => ({ c, meters: Math.round(metres(spot.lat, spot.lon, c.lat, c.lon)) }))
    .filter((x) => x.meters <= RADIUS_M && usable(x.c.id) && perCamera.has(x.c.id))
    .sort((a, b) => a.meters - b.meters);

  const windows = {};
  for (const w of WINDOWS) {
    const vals = near.map((x) => mean(perCamera.get(x.c.id)[w.id])).filter((v) => v !== null);
    const samples = near.reduce((n, x) => n + perCamera.get(x.c.id)[w.id].n, 0);
    windows[w.id] = vals.length
      ? { perFrame: Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2)), cameras: vals.length, samples }
      : { perFrame: null, cameras: 0, samples: 0 };
  }

  blockfronts[spot.id] = {
    street: spot.street,
    windows,
    cameras: near.slice(0, 12).map((x) => ({ id: x.c.id, name: x.c.name, meters: x.meters })),
  };
}

const first = [...perCamera.keys()].length;
await writeFile(
  new URL('camera-windows.json', OUT),
  `${JSON.stringify(
    {
      source: {
        name: 'Pedestrians counted by StreetAlpha from NYC DOT traffic cameras',
        measure:
          'Average number of people visible in a camera frame during each window, across every usable camera within 400 m of the blockfront. Cameras whose daily rhythm does not match the city are excluded.',
        radiusMeters: RADIUS_M,
        windows: {
          am: 'Weekday 7:00 to 9:00 am',
          pm: 'Weekday 4:00 to 7:00 pm',
          sat: 'Saturday 12:00 to 2:00 pm',
        },
        readings: read,
        cameras: first,
        flow: flow ?? null,
        built: new Date().toISOString(),
      },
      blockfronts,
    },
    null,
    2,
  )}\n`,
);

console.log(`${read} readings in window, ${first} cameras`);
if (flow) {
  console.log(
    `flow calibration: ${flow.perMinutePerInView} people a minute for each person in view ` +
      `(${flow.bursts} tracked bursts, middle half ${flow.spread[0]} to ${flow.spread[1]})`,
  );
}
for (const [id, b] of Object.entries(blockfronts)) {
  const w = b.windows;
  console.log(
    `${b.street.padEnd(22)} am ${String(w.am.perFrame ?? '-').padStart(6)}  pm ${String(w.pm.perFrame ?? '-').padStart(6)}  sat ${String(w.sat.perFrame ?? '-').padStart(6)}  (${w.pm.cameras} cams)`,
  );
}
