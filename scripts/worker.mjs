// Joins a StreetAlpha collector running on another machine and counts people for it.
// Runs anywhere Node runs. Nothing is stored here; results go back to the coordinator.
//
//   npm run collect:worker -- http://192.168.1.20:5301 <token> [name]
import { hostname } from 'node:os';
import { pipeline, env } from '@huggingface/transformers';
import { countPeople } from './detect.mjs';

env.allowLocalModels = false;

const [base, token, name = hostname()] = process.argv.slice(2);
if (!base || !token) {
  console.error('usage: npm run collect:worker -- http://<host>:5301 <token> [name]');
  process.exit(1);
}

const url = (path, params = {}) => {
  const u = new URL(path, base);
  u.searchParams.set('token', token);
  u.searchParams.set('worker', name);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
  return u.toString();
};

console.log(`loading the model, this takes a moment the first time`);
const detector = await pipeline('object-detection', 'Xenova/detr-resnet-50');
console.log(`worker "${name}" ready, asking ${base} for cameras`);

let idle = 0;
let counted = 0;

for (;;) {
  try {
    const res = await fetch(url('/work', { n: 2 }));
    if (!res.ok) throw new Error(`coordinator said ${res.status}`);
    const { at, cameras } = await res.json();

    if (!cameras?.length) {
      idle += 1;
      if (idle % 30 === 1) console.log('nothing to do, waiting for the next pass');
      await new Promise((r) => setTimeout(r, 2000));
      continue;
    }
    idle = 0;

    const results = [];
    for (const cam of cameras) {
      try {
        const img = await fetch(`https://webcams.nyctmc.org/api/cameras/${cam.id}/image`, {
          signal: AbortSignal.timeout(20000),
        });
        if (!img.ok) throw new Error(`camera ${img.status}`);
        const bytes = Buffer.from(await img.arrayBuffer());
        if (bytes.length < 2000) throw new Error('no usable frame');
        const found = await countPeople(detector, bytes);
        results.push({
          t: at,
          cam: cam.id,
          n: found.boxes.length,
          w: found.whole,
          sat: found.saturated ? 1 : 0,
          s: found.boxes.length
            ? Number((found.boxes.reduce((a, b) => a + b.score, 0) / found.boxes.length).toFixed(3))
            : null,
          boxes: found.boxes,
          jpeg: bytes.toString('base64'),
        });
        counted += found.boxes.length;
      } catch {
        results.push({ t: at, cam: cam.id, n: null, w: null, sat: 0, s: null });
      }
    }

    await fetch(url('/result'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ results }),
    });
    process.stdout.write(`\rreported ${results.length} camera(s), ${counted} people counted in total   `);
  } catch (err) {
    // The coordinator may be restarting or the laptop may have slept. Keep trying.
    console.log(`\n${err.message}, retrying in 5s`);
    await new Promise((r) => setTimeout(r, 5000));
  }
}
