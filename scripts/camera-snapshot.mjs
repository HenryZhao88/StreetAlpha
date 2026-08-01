// Promotes what the collector has gathered into the bundled snapshot the app ships
// with, so the demo shows real camera counts without the service running.
//
//   npm run collect:snapshot
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { CAMERAS } from './cameras.mjs';

const DATA = new URL('../data/', import.meta.url);
const LIVE_FRAMES = new URL('../public/camera-frames/', import.meta.url);
const SNAP_FRAMES = new URL('../public/camera-snapshot/', import.meta.url);
const OUT = new URL('../src/data/camera.json', import.meta.url);

const MAX_SAMPLES_PER_CAMERA = 240;

const rollup = JSON.parse(await readFile(new URL('rollup.json', DATA), 'utf8'));
await mkdir(SNAP_FRAMES, { recursive: true });

const frames = [];
for (const cam of CAMERAS) {
  // Prefer the busiest frame seen, since an empty night frame shows nothing useful.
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
}

const observations = [];
for (const cam of CAMERAS) {
  const entry = rollup.cameras?.[cam.id];
  for (const s of (entry?.samples ?? []).slice(-MAX_SAMPLES_PER_CAMERA)) {
    observations.push({ camera: s.cam, at: s.t, people: s.n, meanScore: s.s });
  }
}
observations.sort((a, b) => (a.at < b.at ? -1 : 1));

await writeFile(
  OUT,
  JSON.stringify(
    {
      source: {
        name: 'NYC DOT traffic cameras, pedestrians counted by StreetAlpha',
        publisher: 'Camera stills from New York City Department of Transportation',
        url: 'https://webcams.nyctmc.org/',
        model: rollup.status?.model ?? 'Xenova/detr-resnet-50',
        threshold: rollup.status?.threshold ?? 0.5,
        intervalSeconds: rollup.status?.intervalSeconds ?? 60,
        measures: 'Number of people visible in a single still frame.',
        limits:
          'Frames are 352x240. Distant and small pedestrians are missed, and darkness or rain lowers the count further, so each figure is a floor rather than a total. Nothing is identified or tracked between frames.',
        capturedFrom: observations[0]?.at ?? null,
        capturedTo: observations.at(-1)?.at ?? null,
        retrieved: new Date().toISOString().slice(0, 10),
      },
      cameras: CAMERAS,
      frames,
      observations,
    },
    null,
    0,
  ),
);

console.log(
  `snapshot written: ${frames.length} frames, ${observations.length} samples from ${observations[0]?.at ?? 'nothing'} to ${observations.at(-1)?.at ?? ''}`,
);
