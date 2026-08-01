// Vite dev middleware: fetches a live NYC DOT camera still, counts the people in it,
// and returns the frame with boxes. Detection runs here so the browser does not have
// to download a model, and because the camera host sends no CORS headers.
import { readFile } from 'node:fs/promises';
import { pipeline, env } from '@huggingface/transformers';
import { MODEL, THRESHOLD, countPeople } from './detect.mjs';

env.allowLocalModels = false;


let detectorPromise = null;
const getDetector = () => (detectorPromise ??= pipeline('object-detection', MODEL));

export function detectApi() {
  return {
    name: 'streetalpha-detect-api',
    configureServer(server) {
      // What the long running collector has gathered. Absent means it is not running,
      // and the app falls back to the snapshot bundled at build time.
      server.middlewares.use('/api/camera-live', async (_req, res) => {
        try {
          const raw = await readFile(new URL('../data/rollup.json', import.meta.url), 'utf8');
          const body = JSON.parse(raw);
          // The file outlives the process, so say how old it is rather than let the
          // app present a stopped collector as live.
          const age = Math.round((Date.now() - new Date(body.status.lastCycleAt).getTime()) / 1000);
          body.status.ageSeconds = age;
          // A full sweep takes minutes, so liveness comes from the heartbeat rather
          // than from when data last landed.
          body.reliability = await readFile(new URL('../data/reliability.json', import.meta.url), 'utf8')
            .then((r) => JSON.parse(r))
            .catch(() => null);
          const beat = await readFile(new URL('../data/heartbeat.json', import.meta.url), 'utf8')
            .then((b) => JSON.parse(b))
            .catch(() => null);
          const beatAge = beat ? Math.round((Date.now() - new Date(beat.at).getTime()) / 1000) : null;
          body.status.heartbeatAgeSeconds = beatAge;
          body.status.sweeping = Boolean(beat?.sweeping);
          body.status.sweepProgress = beat ? { done: beat.done, target: beat.target } : null;
          body.status.stale = beatAge === null || beatAge > 180;
          res.statusCode = 200;
          res.setHeader('content-type', 'application/json');
          res.setHeader('cache-control', 'no-store');
          res.end(JSON.stringify(body));
        } catch {
          res.statusCode = 204;
          res.end();
        }
      });

      // Per camera detail, so the browser never loads all 377 at once.
      // Tracked flow for the corridor cameras.
      server.middlewares.use('/api/camera-flow', async (req, res) => {
        const id = new URL(req.url ?? '/', 'http://localhost').searchParams.get('camera');
        if (!id || !/^[a-f0-9-]{36}$/i.test(id)) {
          res.statusCode = 400;
          res.end('{"error":"camera is required"}');
          return;
        }
        try {
          const body = await readFile(new URL(`../data/flow/${id}.json`, import.meta.url), 'utf8');
          res.statusCode = 200;
          res.setHeader('content-type', 'application/json');
          res.setHeader('cache-control', 'no-store');
          res.end(body);
        } catch {
          res.statusCode = 204;
          res.end();
        }
      });

      server.middlewares.use('/api/camera-detail', async (req, res) => {
        const id = new URL(req.url ?? '/', 'http://localhost').searchParams.get('camera');
        if (!id || !/^[a-f0-9-]{36}$/i.test(id)) {
          res.statusCode = 400;
          res.end('{"error":"camera is required"}');
          return;
        }
        try {
          const body = await readFile(new URL(`../data/detail/${id}.json`, import.meta.url), 'utf8');
          res.statusCode = 200;
          res.setHeader('content-type', 'application/json');
          res.setHeader('cache-control', 'no-store');
          res.end(body);
        } catch {
          res.statusCode = 204;
          res.end();
        }
      });

      server.middlewares.use('/api/detect', async (req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        const id = url.searchParams.get('camera');
        const send = (code, body) => {
          res.statusCode = code;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(body));
        };
        if (!id) return send(400, { error: 'camera is required' });

        try {
          const upstream = await fetch(`https://webcams.nyctmc.org/api/cameras/${id}/image`);
          if (!upstream.ok) return send(502, { error: `camera returned ${upstream.status}` });
          const bytes = Buffer.from(await upstream.arrayBuffer());
          if (bytes.length < 2000) return send(502, { error: 'camera sent no usable frame' });

          const detector = await getDetector();
          const heights = await readFile(new URL(`../data/heights/${id}.json`, import.meta.url), 'utf8')
            .then((h) => JSON.parse(h))
            .catch(() => null);
          const mask = await readFile(new URL(`../data/masks/${id}.json`, import.meta.url), 'utf8')
            .then((m) => JSON.parse(m).mask)
            .catch(() => null);
          const found = await countPeople(detector, bytes, { mask, heights });

          send(200, {
            at: new Date().toISOString(),
            width: found.width,
            height: found.height,
            people: found.boxes.length,
            whole: found.whole,
            saturated: found.saturated,
            lowLight: found.lowLight,
            brightness: found.brightness,
            model: MODEL,
            threshold: THRESHOLD,
            image: `data:image/jpeg;base64,${bytes.toString('base64')}`,
            boxes: found.boxes,
          });
        } catch (err) {
          send(500, { error: err.message });
        }
      });
    },
  };
}
