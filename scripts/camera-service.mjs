// Long running collector. Samples public NYC DOT traffic camera stills on a fixed
// interval, counts the people in each frame, and keeps the results on disk.
//
// Counts people and nothing else. No faces, no identities, no demographics, no
// vehicles or plates, and no attempt to follow anyone between frames or cameras.
// Only a count per frame is stored. Frames are kept only as two examples per camera
// so the app has something real to show without live access.
//
//   npm run collect            foreground
//   npm run collect:bg         background, logs to data/service.log
//   npm run collect:status     is it alive, and how far behind
//   npm run collect:stop
import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { RawImage, pipeline, env } from '@huggingface/transformers';
import { CAMERAS } from './cameras.mjs';

env.allowLocalModels = false;

const MODEL = 'Xenova/detr-resnet-50';
const THRESHOLD = 0.5;
const INTERVAL_SECONDS = Number(process.env.INTERVAL_SECONDS ?? 60);
const KEEP_SAMPLES = 720; // per camera, roughly 12 hours at one a minute
const KEEP_HOURS = 24 * 90;
const STOP_AT = process.env.STOP_AT ? new Date(process.env.STOP_AT).getTime() : null;

const DATA = new URL('../data/', import.meta.url);
const LOG = new URL('samples.jsonl', DATA);
const ROLLUP = new URL('rollup.json', DATA);
const ROLLUP_TMP = new URL('rollup.json.tmp', DATA);
const FRAME_DIR = new URL('../public/camera-frames/', import.meta.url);

const imageUrl = (id) => `https://webcams.nyctmc.org/api/cameras/${id}/image`;
const hourKey = (iso) => iso.slice(0, 13);

/** In-memory state, rebuilt from the log on start so restarts do not lose history. */
const state = new Map(
  CAMERAS.map((c) => [c.id, { samples: [], hourly: new Map(), best: 0 }]),
);

async function replayLog() {
  let lines = 0;
  try {
    const rl = createInterface({ input: createReadStream(LOG), crlfDelay: Infinity });
    for await (const line of rl) {
      if (!line.trim()) continue;
      try {
        const s = JSON.parse(line);
        record(s, false);
        lines += 1;
      } catch {
        // A torn final line from a hard kill is expected. Skip it.
      }
    }
  } catch {
    // No log yet.
  }
  return lines;
}

function record(sample, isNew = true) {
  const entry = state.get(sample.cam);
  if (!entry) return;
  entry.samples.push(sample);
  if (entry.samples.length > KEEP_SAMPLES) entry.samples.splice(0, entry.samples.length - KEEP_SAMPLES);
  if (sample.n !== null) {
    const key = hourKey(sample.t);
    const bucket = entry.hourly.get(key) ?? { n: 0, sum: 0, max: 0 };
    bucket.n += 1;
    bucket.sum += sample.n;
    bucket.max = Math.max(bucket.max, sample.n);
    entry.hourly.set(key, bucket);
    if (isNew && sample.n > entry.best) entry.best = sample.n;
  }
}

function buildRollup(status) {
  const cameras = {};
  for (const cam of CAMERAS) {
    const entry = state.get(cam.id);
    const counted = entry.samples.filter((s) => s.n !== null);
    const values = counted.map((s) => s.n);
    const sorted = [...values].sort((a, b) => a - b);
    const hourly = [...entry.hourly.entries()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .slice(-KEEP_HOURS)
      .map(([hour, b]) => ({ hour, samples: b.n, mean: Math.round(b.sum / b.n), max: b.max }));

    cameras[cam.id] = {
      samples: entry.samples.slice(-KEEP_SAMPLES),
      hourly,
      stats: counted.length
        ? {
            samples: counted.length,
            unavailable: entry.samples.length - counted.length,
            mean: Math.round(values.reduce((a, b) => a + b, 0) / values.length),
            median: sorted[Math.floor(sorted.length / 2)],
            max: Math.max(...values),
            from: counted[0].t,
            to: counted.at(-1).t,
          }
        : null,
    };
  }
  return { status, cameras };
}

async function writeRollup(status) {
  const body = JSON.stringify(buildRollup(status));
  await writeFile(ROLLUP_TMP, body);
  await rename(ROLLUP_TMP, ROLLUP); // atomic, so a reader never sees half a file
}

// A single bad cycle must never end the run. Log and carry on; the supervisor is the
// backstop if the process itself dies.
for (const event of ['uncaughtException', 'unhandledRejection']) {
  process.on(event, (err) => {
    console.error(`${new Date().toISOString()} ${event}:`, err?.message ?? err);
  });
}

async function main() {
  await mkdir(DATA, { recursive: true });

  // Refuse to run twice: two collectors would double the sample rate on one log.
  const pidFile = new URL('service.pid', DATA);
  const existing = await readFile(pidFile, 'utf8')
    .then((p) => Number(p.trim()))
    .catch(() => null);
  if (existing && existing !== process.pid) {
    try {
      process.kill(existing, 0);
      console.error(`another collector is already running with pid ${existing}. Stop it first.`);
      process.exit(1);
    } catch {
      // Stale pid file.
    }
  }
  await writeFile(pidFile, String(process.pid));
  await mkdir(FRAME_DIR, { recursive: true });

  const replayed = await replayLog();
  console.log(`replayed ${replayed} samples from the log`);

  const detector = await pipeline('object-detection', MODEL);
  console.log(`model ready, sampling ${CAMERAS.length} cameras every ${INTERVAL_SECONDS}s`);

  const startedAt = new Date().toISOString();
  let cycles = 0;
  let failures = 0;
  let running = true;

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      console.log(`\n${signal} received, finishing the current cycle then stopping`);
      running = false;
    });
  }

  while (running) {
    if (STOP_AT && Date.now() >= STOP_AT) {
      console.log('deadline reached, stopping');
      break;
    }
    const cycleStart = Date.now();
    const at = new Date().toISOString();
    const batch = [];

    try {
    for (const cam of CAMERAS) {
      let sample = { t: at, cam: cam.id, n: null, s: null };
      try {
        const res = await fetch(imageUrl(cam.id), { signal: AbortSignal.timeout(20000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const bytes = Buffer.from(await res.arrayBuffer());
        if (bytes.length < 2000) throw new Error('no usable frame');

        const image = await RawImage.fromBlob(new Blob([bytes], { type: 'image/jpeg' }));
        const found = await detector(image, { threshold: THRESHOLD });
        const people = found.filter((o) => o.label === 'person');
        const scores = people.map((p) => p.score);
        sample = {
          t: at,
          cam: cam.id,
          n: people.length,
          s: scores.length ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(3)) : null,
        };

        await keepFrames(cam, bytes, people, at);
      } catch (err) {
        failures += 1;
        console.log(`  ${cam.name}: unavailable (${err.message})`);
      }
      batch.push(sample);
      record(sample);
    }

    await appendFile(LOG, batch.map((s) => JSON.stringify(s)).join('\n') + '\n');
    cycles += 1;
    await writeRollup({
      startedAt,
      lastCycleAt: at,
      cycles,
      failures,
      intervalSeconds: INTERVAL_SECONDS,
      model: MODEL,
      threshold: THRESHOLD,
      cameras: CAMERAS.length,
    });

    const counted = batch.filter((s) => s.n !== null);
    const total = counted.reduce((a, b) => a + b.n, 0);
    console.log(
      `${at.slice(11, 19)} cycle ${cycles}: ${total} people across ${counted.length}/${CAMERAS.length} cameras`,
    );
    } catch (err) {
      failures += 1;
      console.error(`${at.slice(11, 19)} cycle failed, continuing: ${err.message}`);
    }

    if (!running) break;
    const wait = Math.max(0, INTERVAL_SECONDS * 1000 - (Date.now() - cycleStart));
    await new Promise((r) => setTimeout(r, wait));
  }

  console.log('collector stopped');
}

/** Keep the newest frame, and the busiest one seen, for each camera. */
async function keepFrames(cam, bytes, people, at) {
  const entry = state.get(cam.id);
  const boxes = people.map((p) => ({
    score: Number(p.score.toFixed(3)),
    xmin: Math.round(p.box.xmin),
    ymin: Math.round(p.box.ymin),
    xmax: Math.round(p.box.xmax),
    ymax: Math.round(p.box.ymax),
  }));
  const meta = { camera: cam.id, at, people: people.length, boxes };

  await writeFile(new URL(`${cam.id}-latest.jpg`, FRAME_DIR), bytes);
  await writeFile(new URL(`${cam.id}-latest.json`, FRAME_DIR), JSON.stringify(meta));

  if (people.length > 0 && people.length >= entry.best) {
    await writeFile(new URL(`${cam.id}-best.jpg`, FRAME_DIR), bytes);
    await writeFile(new URL(`${cam.id}-best.json`, FRAME_DIR), JSON.stringify(meta));
  }
}

main().catch((err) => {
  console.error('collector failed:', err);
  process.exit(1);
});
