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
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { pipeline, env } from '@huggingface/transformers';
import { MODEL, THRESHOLD, countPeople } from './detect.mjs';
import { CAMERAS, PRIORITY_CAMERAS } from './cameras.mjs';
import { createQueue } from './queue.mjs';
import { buildMask, remember } from './static-mask.mjs';
import { fitHeights, observe } from './height-model.mjs';
import { burstCount } from './burst.mjs';

env.allowLocalModels = false;

const SWEEP_SECONDS = Number(process.env.SWEEP_SECONDS ?? 600);
const PRIORITY_SECONDS = Number(process.env.PRIORITY_SECONDS ?? 60);
const CONCURRENCY = Number(process.env.CONCURRENCY ?? 1);
const BURST_SECONDS = Number(process.env.BURST_SECONDS ?? 900);
const BURST_FRAMES = Number(process.env.BURST_FRAMES ?? 12);
const PORT = Number(process.env.PORT ?? 5301);
const LOCAL_WORKER = process.env.LOCAL_WORKER !== 'off';
const KEEP_SAMPLES = 360;
const KEEP_HOURS = 24 * 30;
const STOP_AT = process.env.STOP_AT ? new Date(process.env.STOP_AT).getTime() : null;

const DATA = new URL('../data/', import.meta.url);
const DETAIL = new URL('detail/', DATA);
const MASKS = new URL('masks/', DATA);
const HEIGHTS = new URL('heights/', DATA);
const FLOW = new URL('flow/', DATA);
const LOG = new URL('samples.jsonl', DATA);
const ROLLUP = new URL('rollup.json', DATA);
const HEARTBEAT = new URL('heartbeat.json', DATA);
const FRAME_DIR = new URL('../public/camera-frames/', import.meta.url);

const imageUrl = (id) => `https://webcams.nyctmc.org/api/cameras/${id}/image`;
const byId = new Map(CAMERAS.map((c) => [c.id, c]));
const hourKey = (iso) => iso.slice(0, 13);

const state = new Map(
  CAMERAS.map((c) => [
    c.id,
    { samples: [], hourly: new Map(), best: 0, dirty: true, history: [], mask: [], rows: {}, heights: null },
  ]),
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
  const dark = counted.filter((s) => s.dark).length;
  const values = counted.map((s) => s.n);
  const sorted = [...values].sort((a, b) => a - b);
  return {
    samples: counted.length,
    unavailable: entry.samples.length - counted.length,
    mean: Math.round(values.reduce((a, b) => a + b, 0) / values.length),
    median: sorted[Math.floor(sorted.length / 2)],
    max: Math.max(...values),
    dark,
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

async function keepFrames(cam, bytes, found, at) {
  const entry = state.get(cam.id);
  const boxes = found.boxes;
  const meta = {
    camera: cam.id,
    at,
    people: boxes.length,
    saturated: found.saturated,
    lowLight: found.lowLight,
    fixedObjects: found.fixedObjects,
    boxes,
  };
  await writeFile(new URL(`${cam.id}-latest.jpg`, FRAME_DIR), bytes);
  await writeFile(new URL(`${cam.id}-latest.json`, FRAME_DIR), JSON.stringify(meta));
  if (boxes.length > 0 && boxes.length >= entry.best) {
    await writeFile(new URL(`${cam.id}-best.jpg`, FRAME_DIR), bytes);
    await writeFile(new URL(`${cam.id}-best.json`, FRAME_DIR), JSON.stringify(meta));
  }
}

let runningCount = 0;
let doneThisPass = 0;
let failures = 0;
const pending = [];
const workers = new Map();

/** Accepts a reading from the local loop or from a machine that joined. */
async function acceptResult(out, jpeg) {
  queue.done(out.cam);
  record(out);
  doneThisPass += 1;
  if (out.n === null) failures += 1;
  else runningCount += out.n;
  pending.push(out);
  if (jpeg && out.n !== null) {
    const cam = byId.get(out.cam);
    if (cam) await keepFrames(cam, Buffer.from(jpeg, 'base64'), { boxes: out.boxes ?? [], saturated: Boolean(out.sat) }, out.t);
  }
  delete out.boxes;
  if (doneThisPass % 10 === 0) {
    beatState && (beatState.done = doneThisPass, beatState.counted = runningCount);
    await beat();
    await flushPending();
  }
}
async function flushPending() {
  if (!pending.length) return;
  const chunk = pending.splice(0, pending.length);
  await appendFile(LOG, chunk.map((x) => JSON.stringify(x)).join('\n') + '\n');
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

/** Learns where this camera's fixed objects are, and keeps the mask on disk. */
async function updateMask(cam, rawBoxes) {
  const entry = state.get(cam.id);
  if (!entry) return;
  const before = entry.history.length;
  remember(entry.history, rawBoxes);
  if (entry.history.length === before) return; // too soon to be independent evidence
  const mask = buildMask(entry.history);
  entry.mask = mask;
  try {
    await writeFile(new URL(`${cam.id}.json`, MASKS), JSON.stringify({ at: new Date().toISOString(), frames: entry.history.length, mask }));
  } catch {
    // A mask that fails to save is rebuilt next time round.
  }
}

/** Learns how tall a person looks in each part of this camera's picture. */
async function updateHeights(cam, boxes, frameHeight) {
  const entry = state.get(cam.id);
  if (!entry || !boxes.length) return;
  observe(entry.rows, boxes, frameHeight);
  const model = fitHeights(entry.rows, frameHeight);
  if (!model) return;
  entry.heights = model;
  try {
    await writeFile(new URL(`${cam.id}.json`, HEIGHTS), JSON.stringify(model));
  } catch {
    // Rebuilt next time round.
  }
}

async function sampleCamera(detector, cam, at) {
  try {
    const res = await fetch(imageUrl(cam.id), { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length < 2000) throw new Error('no usable frame');
    const entry = state.get(cam.id);
    const found = await countPeople(detector, bytes, { mask: entry?.mask ?? null });
    await updateMask(cam, found.raw);
    await keepFrames(cam, bytes, found, at);
    return {
      t: at,
      cam: cam.id,
      n: found.boxes.length,
      w: found.whole,
      sat: found.saturated ? 1 : 0,
      dark: found.lowLight ? 1 : 0,
      fx: found.fixedObjects,
      s: found.boxes.length
        ? Number((found.boxes.reduce((a, b) => a + b.score, 0) / found.boxes.length).toFixed(3))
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

const queue = createQueue({ leaseSeconds: 120 });

const lanAddress = () =>
  Object.values(networkInterfaces())
    .flat()
    .find((n) => n && n.family === 'IPv4' && !n.internal)?.address ?? 'localhost';

/** Lets other machines pull cameras and hand back counts. */
function startWorkServer(token) {
  const readBody = (req) =>
    new Promise((done, fail) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => done(Buffer.concat(chunks).toString()));
      req.on('error', fail);
    });

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const json = (code, body) => {
      res.writeHead(code, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (url.searchParams.get('token') !== token) return json(403, { error: 'bad token' });

    const name = url.searchParams.get('worker') ?? 'unnamed';
    const w = workers.get(name) ?? { name, done: 0, seen: 0 };
    w.seen = Date.now();
    workers.set(name, w);

    try {
      if (url.pathname === '/work') {
        const want = Math.min(8, Number(url.searchParams.get('n') ?? 2));
        const cams = queue.take(name, want);
        return json(200, {
          at: queue.at,
          threshold: THRESHOLD,
          cameras: cams.map((c) => ({ id: c.id })),
        });
      }
      if (url.pathname === '/result' && req.method === 'POST') {
        const body = JSON.parse(await readBody(req));
        for (const r of body.results ?? []) {
          w.done += 1;
          await acceptResult(
            { t: r.t, cam: r.cam, n: r.n, w: r.w, sat: r.sat, s: r.s, boxes: r.boxes },
            r.jpeg,
          );
        }
        return json(200, { ok: true });
      }
      return json(404, { error: 'unknown' });
    } catch (err) {
      return json(500, { error: err.message });
    }
  });
  server.listen(PORT, '0.0.0.0');
  return server;
}

async function main() {
  await mkdir(DATA, { recursive: true });
  await mkdir(DETAIL, { recursive: true });
  await mkdir(MASKS, { recursive: true });
  await mkdir(HEIGHTS, { recursive: true });
  await mkdir(FLOW, { recursive: true });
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

  let token = await readFile(new URL('worker-token', DATA), 'utf8').catch(() => null);
  if (!token) {
    token = randomBytes(8).toString('hex');
    await writeFile(new URL('worker-token', DATA), token);
  }
  token = token.trim();
  startWorkServer(token);
  console.log(
    `work server on port ${PORT}. Other machines join with:\n` +
      `  npm run collect:worker -- http://${lanAddress()}:${PORT} ${token}`,
  );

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
  let lastSweep = 0;
  let lastBurst = 0;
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

    runningCount = 0;
    doneThisPass = 0;
    beatState = { sweeping: fullSweep, target: targets.length, done: 0, counted: 0 };
    queue.start(targets, at, fullSweep);
    await beat();
    try {
      // The local loop is just another worker. Remote machines drain the same queue.
      const local = LOCAL_WORKER
        ? (async () => {
            while (queue.queued > 0 && running) {
              const [cam] = queue.take('local', 1);
              if (!cam) break;
              const full = byId.get(cam.id) ?? cam;
              await acceptResult(await sampleCamera(detector, full, at));
            }
          })()
        : Promise.resolve();

      await local;
      // Wait for anything handed to other machines, reclaiming abandoned leases.
      while (running && queue.remaining > 0) {
        await new Promise((r) => setTimeout(r, 1000));
        const lost = queue.reclaim();
        if (lost) console.log(`  requeued ${lost} camera(s) from a worker that went quiet`);
        if (queue.queued > 0 && LOCAL_WORKER) {
          const [cam] = queue.take('local', 1);
          if (cam) await acceptResult(await sampleCamera(detector, byId.get(cam.id) ?? cam, at));
        }
      }
      await flushPending();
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
        workers: [...workers.values()].map((w) => ({ name: w.name, done: w.done, seen: w.seen })),
        intervalSeconds: PRIORITY_SECONDS,
        sweepSeconds: SWEEP_SECONDS,
        model: MODEL,
        threshold: THRESHOLD,
        cameras: CAMERAS.length,
      });

      const helpers = [...workers.entries()].filter(([, w]) => Date.now() - w.seen < 120000);
      console.log(
        `${at.slice(11, 19)} ${fullSweep ? 'sweep' : 'corridor'} ${sweeps}/${passes}: ` +
          `${runningCount} people across ${doneThisPass}/${targets.length} cameras` +
          (fullSweep ? ` in ${lastSweepSeconds}s` : '') +
          (helpers.length ? `, ${helpers.length} machine(s) helping` : ''),
      );
    } catch (err) {
      failures += 1;
      console.error(`${at.slice(11, 19)} pass failed, continuing: ${err.message}`);
    }

    // Every so often, follow people through a burst of frames on the corridor cameras.
    // A count of boxes in one still cannot tell one person from four boxes, nor a
    // pedestrian from a bollard. Tracking can, and it measures flow rather than a
    // snapshot, which is what a shop actually cares about.
    if (running && Date.now() - lastBurst >= BURST_SECONDS * 1000) {
      lastBurst = Date.now();
      for (const cam of PRIORITY_CAMERAS) {
        if (!running) break;
        try {
          const flow = await burstCount(detector, cam.id, { frames: BURST_FRAMES });
          const perMinute = flow.seconds ? Math.round((flow.people / flow.seconds) * 60) : null;
          const record = {
            at: new Date().toISOString(),
            people: flow.people,
            fixed: flow.fixed,
            fleeting: flow.fleeting,
            frames: flow.frames,
            seconds: flow.seconds,
            perMinute,
            perFrameMedian: flow.perFrameMedian,
          };
          const file = new URL(`${cam.id}.json`, FLOW);
          const prior = await readFile(file, 'utf8').then((x) => JSON.parse(x)).catch(() => ({ history: [] }));
          prior.history = [...(prior.history ?? []), record].slice(-96);
          prior.latest = record;
          await writeJson(file, prior);
          console.log(
            `  flow ${cam.name}: ${flow.people} people in ${flow.seconds}s (${perMinute}/min), ` +
              `${flow.fixed} fixed objects ignored`,
          );
        } catch (err) {
          console.error(`  flow ${cam.name} failed: ${err.message}`);
        }
      }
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
