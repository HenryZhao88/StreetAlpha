// Which cameras are actually measuring pedestrians?
//
// Some cameras point at a row of bollards, a construction site or a stretch of railing.
// At this resolution the model reads those as people and no amount of thresholding
// separates them, because a bollard genuinely does look like a person eight pixels wide.
//
// What gives them away is the clock. Real pedestrian traffic across Manhattan follows a
// strong daily rhythm: quiet at four in the morning, busy at lunchtime. A camera whose
// readings ignore that rhythm, or run against it, is not counting people. We do not try
// to correct those readings, we mark the camera so the app can say so.
//
//   npm run collect:reliability
import { readFile, writeFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { CAMERAS } from './cameras.mjs';

const DATA = new URL('../data/', import.meta.url);
const MIN_HOURS = 8;

const byCamera = new Map(CAMERAS.map((c) => [c.id, new Map()]));
const cityByHour = new Map();

const rl = createInterface({ input: createReadStream(new URL('samples.jsonl', DATA)), crlfDelay: Infinity });
for await (const line of rl) {
  if (!line.trim()) continue;
  let s;
  try {
    s = JSON.parse(line);
  } catch {
    continue;
  }
  if (s.n === null || s.n === undefined) continue;
  const hour = new Date(s.t).getUTCHours();
  const cam = byCamera.get(s.cam);
  if (!cam) continue;
  if (!cam.has(hour)) cam.set(hour, []);
  cam.get(hour).push(s.n);
  if (!cityByHour.has(hour)) cityByHour.set(hour, []);
  cityByHour.get(hour).push(s.n);
}

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const city = new Map([...cityByHour].map(([h, v]) => [h, mean(v)]));

function correlation(a, b) {
  const n = a.length;
  if (n < 3) return null;
  const ma = mean(a);
  const mb = mean(b);
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i += 1) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  const den = Math.sqrt(da * db);
  return den === 0 ? null : num / den;
}

const results = [];
for (const cam of CAMERAS) {
  const hours = [...byCamera.get(cam.id)].sort(([a], [b]) => a - b);
  if (hours.length < MIN_HOURS) {
    results.push({ id: cam.id, name: cam.name, hours: hours.length, agreement: null, verdict: 'not enough data yet' });
    continue;
  }
  const mine = hours.map(([, v]) => mean(v));
  const theirs = hours.map(([h]) => city.get(h));
  const r = correlation(mine, theirs);
  const flat = Math.max(...mine) - Math.min(...mine) < 1;
  const verdict =
    r === null || flat ? 'flat, probably fixed objects' : r < 0 ? 'runs against the city rhythm' : r < 0.3 ? 'weak agreement' : 'tracks the city rhythm';
  results.push({ id: cam.id, name: cam.name, hours: hours.length, agreement: r === null ? null : Number(r.toFixed(2)), verdict });
}

const suspect = results.filter((r) => r.agreement !== null && (r.agreement < 0.3 || r.verdict.startsWith('flat')));
await writeFile(
  new URL('reliability.json', DATA),
  JSON.stringify(
    {
      computedAt: new Date().toISOString(),
      hoursOfData: city.size,
      note: 'Agreement is the correlation between a camera hourly average and the Manhattan wide hourly average. Low or negative agreement means the camera is not tracking pedestrian activity.',
      cameras: Object.fromEntries(results.map((r) => [r.id, { agreement: r.agreement, hours: r.hours, verdict: r.verdict }])),
    },
    null,
    0,
  ),
);

results.sort((a, b) => (a.agreement ?? 9) - (b.agreement ?? 9));
console.log(`${city.size} hours of data, ${results.filter((r) => r.agreement !== null).length} cameras scored`);
console.log(`${suspect.length} look like they are not counting people:\n`);
for (const r of results.slice(0, 12)) {
  console.log(`${String(r.agreement ?? '-').padStart(6)}  ${r.verdict.padEnd(28)} ${r.name}`);
}
console.log('\nbest agreement:');
for (const r of results.filter((x) => x.agreement !== null).slice(-5)) {
  console.log(`${String(r.agreement).padStart(6)}  ${r.verdict.padEnd(28)} ${r.name}`);
}
