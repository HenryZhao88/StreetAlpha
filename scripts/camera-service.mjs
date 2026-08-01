// Long running collector. Samples public NYC DOT traffic camera stills across
// Manhattan and counts the people in each frame.
//
// Counts people and nothing else. No faces, no identities, no demographics, no
// vehicles or plates, and no attempt to follow anyone between frames or cameras.
// Only a count per frame is stored.
//
// Two tiers: every Manhattan camera on a full sweep, and the pilot corridor cameras
// far more often, because that is where the storefront comparison happens.
//
//   npm run collect            foreground
//   npm run collect:bg         background, logs to data/service.log
//   npm run collect:status     is it alive, and how far behind
//   npm run collect:stop
import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { RawImage, pipeline, env } from '@huggingface/transformers';
import { CAMERAS, PRIORITY_CAMERAS } from './cameras.mjs';

env.allowLocalModels = false;

const MODEL = 'Xenova/detr-resnet-50';
const THRESHOLD = 0.5;
const SWEEP_SECONDS = Number(process.env.SWEEP_SECONDS ?? 600);
const PRIORITY_SECONDS = Number(process.env.PRIORITY_SECONDS ?? 60);
const CONCURRENCY = Number(process.env.CONCURRENCY ?? 4);
const KEEP_SAMPLES = 360;
const KEEP_HOURS = 24 * 30;
const STOP_AT = process.env.STOP_AT ? new Date(process.env.STOP_AT).getTime() : null;

const DATA = new URL('../data/', import.meta.url);
const DETAIL = new URL('detail/', DATA);
const LOG = new URL('samples.jsonl', DATA);
const ROLLUP = new URL('rollup.json', DATA);
const HEARTBEAT = new URL('heartbeat.json', DATA);
const FRAME_DIR = new URL('../public/camera-frames/', import.meta.url);

const imageUrl = (id) => `https://webcams.nyctmc.org/api/cameras/${id}/image`;
const hourKey = (iso) => iso.slice(0, 13);

const state = new Map(
  CAMERAS.map((c) => [c.id, { samples: [], hourly: new Map(), best: 0, dirty: true }]),
);

for (const event of ['uncaughtException', 'unhandledRejection']) {
  process.on(event, (err) =>
    console.error(`${new Date().toISOString()} ${event}:`, err?.message ?? err),
  );
}

async function replayLog() {
  let lines = 0;
  try {
    const rl = createInterface({ input: createReadStream(LOG), crlfDelay: Infinity });
    for await (const line of rl) {
      if (!line.trim()) continue;
      try {
        record(JSON.parse(line), false);
        lines += 1;
      } catch {
        // A torn final line from a hard kill is expected.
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
  if (entry.samples.length > KEEP_SAMPLES) {
    entry.samples.splice(0, entry.samples.length - KEEP_SAMPLES);
  }
  entry.dirty = true;
  if (sample.n !== null) {
    const key = hourKey(sample.t);
    const b = entry.hourly.get(key) ?? { n: 0, sum: 0, max: 0 };
    b.n += 1;
    b.sum += sample.n;
    b.max = Math.max(b.max, sample.n);
    entry.hourly.set(key, b);
    if (isNew && sample.n > entry.best) entry.best = sample.n;
  }
}

function statsFor(entry) {
  const counted = entry.samples.filter((s) => s.n !== null);
  if (!counted.length) return null;
  const values = counted.map((s) => s.n);
  const sorted = [...values].sort((a, b) => a - b);
  return {
    samples: counted.length,
    unavailable: entry.samples.length - counted.length,
    mean: Math.round(values.reduce((a, b) => a + b, 0) / values.length),
    median: sorted[Math.floor(sorted.length / 2)],
    max: Math.max(...values),
    from: counted[0].t,
    to: counted.at(-1).t,
  };
}

const hourlyFor = (entry) =>
  [...entry.hourly.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .slice(-KEEP_HOURS)
    .map(([hour, b]) => ({ hour, samples: b.n, mean: Math.round(b.sum / b.n), max: b.max }));

async function writeJson(url, value) {
  const tmp = new URL(`${url.href.split('/').pop()}.tmp`, url);
  await writeFile(tmp, JSON.stringify(value));
  await rename(tmp, url); // atomic, so a reader never sees half a file
}

/** Small enough for the app to poll: one line per camera, no raw samples. */
async function writeSummary(status) {
  const cameras = {};
  for (const cam of CAMERAS) {
    const entry = state.get(cam.id);
    const last = entry.samples.at(-1) ?? null;
    cameras[cam.id] = { last: last ? { t: last.t, n: last.n } : null, stats: statsFor(entry) };
  }
  await writeJson(ROLLUP, { status, cameras });
}

/** Per camera detail, fetched only when a camera panel is opened. */
async function writeDetail() {
  let written = 0;
  for (const cam of CAMERAS) {
    const entry = state.get(cam.id);
    if (!entry.dirty) continue;
    await writeJson(new URL(`${cam.id}.json`, DETAIL), {
      samples: entry.samples,
      hourly: hourlyFor(entry),
      stats: statsFor(entry),
    });
    entry.dirty = false;
    written += 1;
  }
  return written;
}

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

let beatState = null;
async function beat(extra = {}) {
  if (!beatState) return;
  try {
    await writeFile(HEARTBEAT, JSON.stringify({ at: new Date().toISOString(), ...beatState, ...extra }));
  } catch {
    // A failed heartbeat must never stop collection.
  }
}

async function sampleCamera(detector, cam, at) {
  try {
    const res = await fetch(imageUrl(cam.id), { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length < 2000) throw new Error('no usable frame');
    const image = await RawImage.fromBlob(new Blob([bytes], { type: 'image/jpeg' }));
    const found = await detector(image, { threshold: THRESHOLD });
    const people = found.filter((o) => o.label === 'person');
    const scores = people.map((p) => p.score);
    await keepFrames(cam, bytes, people, at);
    return {
      t: at,
      cam: cam.id,
      n: people.length,
      s: scores.length
        ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(3))
        : null,
    };
  } catch {
    return { t: at, cam: cam.id, n: null, s: null };
  }
}

/** Runs `worker` over the list, at most CONCURRENCY at a time. */
async function pool(items, worker) {
  const out = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await worker(items[i]);
      }
    }),
  );
  return out;
}

async function main() {
  await mkdir(DATA, { recursive: true });
  await mkdir(DETAIL, { recursive: true });
  await mkdir(FRAME_DIR, { recursive: true });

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

  console.log(`replayed ${await replayLog()} samples from the log`);
  const detector = await pipeline('object-detection', MODEL);
  console.log(
    `model ready. ${CAMERAS.length} Manhattan cameras every ${SWEEP_SECONDS}s, ` +
      `${PRIORITY_CAMERAS.length} corridor cameras every ${PRIORITY_SECONDS}s, ` +
      `${CONCURRENCY} at a time`,
  );

  const startedAt = new Date().toISOString();
  let sweeps = 0;
  let passes = 0;
  let failures = 0;
  let lastSweep = 0;
  let lastSweepSeconds = null;
  let running = true;

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      console.log(`\n${signal} received, finishing the current pass then stopping`);
      running = false;
    });
  }

  while (running) {
    if (STOP_AT && Date.now() >= STOP_AT) {
      console.log('deadline reached, stopping');
      break;
    }
    const passStart = Date.now();
    const at = new Date().toISOString();
    const fullSweep = passStart - lastSweep >= SWEEP_SECONDS * 1000;
    const targets = fullSweep ? CAMERAS : PRIORITY_CAMERAS;

    beatState = { sweeping: fullSweep, target: targets.length, done: 0 };
    await beat();
    try {
      let done = 0;
      const batch = await pool(targets, async (cam) => {
        const out = await sampleCamera(detector, cam, at);
        done += 1;
        beatState.done = done;
        // Cheap enough to write every few cameras, and it keeps liveness honest
        // during a sweep that takes minutes.
        if (done % 10 === 0) await beat();
        return out;
      });
      for (const s of batch) {
        record(s);
        if (s.n === null) failures += 1;
      }
      await appendFile(LOG, batch.map((s) => JSON.stringify(s)).join('\n') + '\n');

      passes += 1;
      if (fullSweep) {
        sweeps += 1;
        lastSweep = passStart;
        lastSweepSeconds = Math.round((Date.now() - passStart) / 1000);
      }
      await writeDetail();
      await writeSummary({
        startedAt,
        lastCycleAt: at,
        lastSweepAt: lastSweep ? new Date(lastSweep).toISOString() : null,
        lastSweepSeconds,
        cycles: passes,
        sweeps,
        failures,
        intervalSeconds: PRIORITY_SECONDS,
        sweepSeconds: SWEEP_SECONDS,
        model: MODEL,
        threshold: THRESHOLD,
        cameras: CAMERAS.length,
      });

      const counted = batch.filter((s) => s.n !== null);
      const total = counted.reduce((a, b) => a + b.n, 0);
      console.log(
        `${at.slice(11, 19)} ${fullSweep ? 'sweep' : 'corridor'} ${sweeps}/${passes}: ` +
          `${total} people across ${counted.length}/${targets.length} cameras` +
          (fullSweep ? ` in ${lastSweepSeconds}s` : ''),
      );
    } catch (err) {
      failures += 1;
      console.error(`${at.slice(11, 19)} pass failed, continuing: ${err.message}`);
    }

    if (!running) break;
    const wait = Math.max(0, PRIORITY_SECONDS * 1000 - (Date.now() - passStart));
    await new Promise((r) => setTimeout(r, wait));
  }

  console.log('collector stopped');
}

main().catch((err) => {
  console.error('collector failed:', err);
  process.exit(1);
});
