// Samples one camera repeatedly to make a short clip, then tracks people through it.
//   node scripts/burst.mjs "Central Park @ 72nd St Post 37" [frames] [intervalMs]
import { readFile } from 'node:fs/promises';
import { pipeline, env } from '@huggingface/transformers';
import { MODEL, countPeople } from './detect.mjs';
import { classify, track } from './tracker.mjs';
import { CAMERAS } from './cameras.mjs';

env.allowLocalModels = false;

const imageUrl = (id) => `https://webcams.nyctmc.org/api/cameras/${id}/image`;

/** Fetches `frames` distinct stills, then tracks through them. */
export async function burstCount(detector, cameraId, { frames = 14, intervalMs = 2200 } = {}) {
  const heights = await readFile(new URL(`../data/heights/${cameraId}.json`, import.meta.url), 'utf8')
    .then((h) => JSON.parse(h))
    .catch(() => null);

  const perFrame = [];
  const counts = [];
  let lastLength = 0;
  for (let i = 0; i < frames; i += 1) {
    try {
      const res = await fetch(imageUrl(cameraId), { signal: AbortSignal.timeout(15000) });
      const bytes = Buffer.from(await res.arrayBuffer());
      // Skip a repeat of the previous still rather than treat it as a new moment.
      if (bytes.length !== lastLength) {
        lastLength = bytes.length;
        const found = await countPeople(detector, bytes, { heights });
        perFrame.push(found.boxes);
        counts.push(found.boxes.length);
      }
    } catch {
      // A dropped frame just means one fewer observation.
    }
    if (i < frames - 1) await new Promise((r) => setTimeout(r, intervalMs));
  }

  const tracks = track(perFrame);
  const result = classify(tracks);
  return {
    ...result,
    frames: perFrame.length,
    seconds: Math.round((perFrame.length * intervalMs) / 1000),
    perFrameCounts: counts,
    perFrameMedian: counts.length ? [...counts].sort((a, b) => a - b)[Math.floor(counts.length / 2)] : 0,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const name = process.argv[2];
  const cam = CAMERAS.find((c) => c.name === name);
  if (!cam) {
    console.error(`no camera called "${name}"`);
    process.exit(1);
  }
  const detector = await pipeline('object-detection', MODEL);
  const r = await burstCount(detector, cam.id, {
    frames: Number(process.argv[3] ?? 14),
    intervalMs: Number(process.argv[4] ?? 2200),
  });
  console.log(`${cam.name}`);
  console.log(`  per frame counts: ${r.perFrameCounts.join(', ')} (median ${r.perFrameMedian})`);
  console.log(`  tracked over ${r.frames} frames, ${r.seconds}s`);
  console.log(`  people who moved: ${r.people}`);
  console.log(`  things that never moved: ${r.fixed}`);
  console.log(`  one-frame flickers ignored: ${r.fleeting}`);
}
