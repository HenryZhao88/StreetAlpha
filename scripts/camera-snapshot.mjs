// Folds what the collector gathered into the bundled snapshot the app ships with,
// so the demo shows real camera counts without the service running.
//   npm run collect:snapshot
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { CAMERAS } from './cameras.mjs';

const DATA = new URL('../data/', import.meta.url);
const LIVE_FRAMES = new URL('../public/camera-frames/', import.meta.url);
const SNAP_FRAMES = new URL('../public/camera-snapshot/', import.meta.url);
const OUT = new URL('../src/data/camera.json', import.meta.url);

// A deployed copy has no collector behind it, so whatever ships here is all a visitor
// can ever see. Every camera gets its still, or clicking most of the map shows nothing.
// The per-camera history is the expensive part, so that stays with the busiest handful
// plus the pilot corridor.
const DETAIL_CAMERAS = 24;

const rollup = JSON.parse(await readFile(new URL('rollup.json', DATA), 'utf8'));
const reliability = await readFile(new URL('reliability.json', DATA), 'utf8')
  .then((r) => JSON.parse(r))
  .catch(() => null);
await mkdir(SNAP_FRAMES, { recursive: true });

const ranked = [...CAMERAS].sort((a, b) => {
  if (a.priority !== b.priority) return a.priority ? -1 : 1;
  return (rollup.cameras[b.id]?.stats?.max ?? 0) - (rollup.cameras[a.id]?.stats?.max ?? 0);
});
const featured = new Set(ranked.slice(0, DETAIL_CAMERAS).map((c) => c.id));

const frames = [];
const detail = {};
for (const cam of ranked) {
  for (const kind of ['best', 'latest']) {
    try {
      const meta = JSON.parse(await readFile(new URL(`${cam.id}-${kind}.json`, LIVE_FRAMES), 'utf8'));
      if (!meta.people) continue;
      await copyFile(new URL(`${cam.id}-${kind}.jpg`, LIVE_FRAMES), new URL(`${cam.id}.jpg`, SNAP_FRAMES));
      frames.push({ ...meta, file: `camera-snapshot/${cam.id}.jpg` });
      break;
    } catch {
      // No frame of that kind yet.
    }
  }
  if (!featured.has(cam.id)) continue;
  try {
    const d = JSON.parse(await readFile(new URL(`detail/${cam.id}.json`, DATA), 'utf8'));
    detail[cam.id] = { samples: d.samples.slice(-120), hourly: d.hourly, stats: d.stats };
  } catch {
    // No detail yet.
  }
}

const times = Object.values(rollup.cameras)
  .map((c) => c.stats)
  .filter(Boolean);

await writeFile(
  OUT,
  JSON.stringify({
    source: {
      name: 'NYC DOT traffic cameras, pedestrians counted by StreetAlpha',
      publisher: 'Camera stills from New York City Department of Transportation',
      url: 'https://webcams.nyctmc.org/',
      model: rollup.status?.model ?? 'Xenova/detr-resnet-50',
      threshold: rollup.status?.threshold ?? 0.5,
      intervalSeconds: rollup.status?.intervalSeconds ?? 60,
      sweepSeconds: rollup.status?.sweepSeconds ?? 600,
      measures: 'Number of people visible in a single still frame.',
      limits:
        'Frames are 352x240. Distant and small pedestrians are missed, and darkness or rain lowers the count further, so each figure is a floor rather than a total. Nothing is identified or tracked between frames.',
      capturedFrom: times.map((s) => s.from).sort()[0] ?? null,
      capturedTo: times.map((s) => s.to).sort().at(-1) ?? null,
      retrieved: new Date().toISOString().slice(0, 10),
    },
    frames,
    summary: rollup.cameras,
    detail,
    reliability,
  }),
);

const kb = Math.round(JSON.stringify(rollup.cameras).length / 1024);
console.log(
  `snapshot: ${Object.keys(rollup.cameras).length} camera summaries (${kb}KB), ` +
    `${frames.length} stills, ${Object.keys(detail).length} with detail`,
);
