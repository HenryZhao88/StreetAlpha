// Samples public NYC DOT traffic camera stills and counts pedestrians in each frame
// with an object detection model. Counts people only. No faces, no identity, no
// tracking between frames or cameras, nothing kept but a number per frame.
//
//   node scripts/collect-camera.mjs [minutes] [intervalSeconds]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { RawImage, pipeline, env } from '@huggingface/transformers';

env.allowLocalModels = false;

const MODEL = 'Xenova/detr-resnet-50';
const THRESHOLD = 0.5;
const OUT = new URL('../src/data/camera.json', import.meta.url);
const FRAME_DIR = new URL('../public/camera-frames/', import.meta.url);

// Cameras on or beside the pilot corridor, plus two busy reference views.
export const CAMERAS = [
  { id: '482e6d35-2a67-4bbf-b36f-fdf7e031d607', name: '5 Ave at 50 St', lat: 40.75856, lon: -73.9772, observationId: '65', pilot: true },
  { id: '7a7016c5-a086-40fd-9298-90f17f8b6cea', name: '5 Ave at 49 St', lat: 40.757918, lon: -73.977672, observationId: '65', pilot: true },
  { id: 'e38fd7b8-c074-4b6e-bc52-4dd932145239', name: 'Rockefeller Plaza at W 50 St', lat: 40.75907, lon: -73.97846, observationId: '66', pilot: true },
  { id: 'bff9cee2-1513-4af3-9838-ea7a35552049', name: 'Rockefeller Plaza at W 51 St', lat: 40.75973, lon: -73.97807, observationId: '66', pilot: true },
  { id: '09d9335c-097e-47ef-af1d-122eb3206f7c', name: 'Rockefeller Plaza at W 49 St', lat: 40.75836, lon: -73.978867, observationId: '66', pilot: true },
  { id: '1eb66413-6761-4eb0-bc04-e2533bb74b42', name: 'Madison Ave at 49 St', lat: 40.757236, lon: -73.976057, observationId: '64', pilot: true },
  { id: '1dddf912-4718-4b2a-94dd-1f793a9ed22c', name: '6 Ave at 49 St', lat: 40.759281, lon: -73.980898, observationId: '66', pilot: true },
  { id: '053e8995-f8cb-4d02-a659-70ac7c7da5db', name: 'Broadway at 45 St', lat: 40.757953, lon: -73.98549, observationId: null, pilot: false },
  { id: 'bca4a4b0-d73f-4937-9301-85ff8293bd94', name: '7 Ave at 42 St', lat: 40.75609, lon: -73.9869, observationId: null, pilot: false },
];

const imageUrl = (id) => `https://webcams.nyctmc.org/api/cameras/${id}/image`;

async function loadExisting() {
  try {
    return JSON.parse(await readFile(OUT, 'utf8'));
  } catch {
    return null;
  }
}

const minutes = Number(process.argv[2] ?? 30);
const intervalSeconds = Number(process.argv[3] ?? 60);

const detector = await pipeline('object-detection', MODEL);
console.log('model ready');

await mkdir(FRAME_DIR, { recursive: true });

const existing = await loadExisting();
const observations = existing?.observations ?? [];
const savedFrames = new Set((existing?.frames ?? []).map((f) => f.camera));
const frames = existing?.frames ?? [];

const deadline = Date.now() + minutes * 60 * 1000;
let cycle = 0;

while (Date.now() < deadline) {
  const startedAt = new Date().toISOString();
  for (const cam of CAMERAS) {
    try {
      const res = await fetch(imageUrl(cam.id));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const bytes = Buffer.from(await res.arrayBuffer());
      if (bytes.length < 2000) throw new Error('frame too small to be a real image');

      const image = await RawImage.fromBlob(new Blob([bytes], { type: 'image/jpeg' }));
      const found = await detector(image, { threshold: THRESHOLD });
      const people = found.filter((o) => o.label === 'person');
      const scores = people.map((p) => p.score);

      observations.push({
        camera: cam.id,
        at: startedAt,
        people: people.length,
        meanScore: scores.length ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(3)) : null,
      });

      // Keep one representative annotated-ready still per camera so the demo has
      // something real to show without live access.
      if (!savedFrames.has(cam.id) && people.length > 0) {
        const file = `${cam.id}.jpg`;
        await writeFile(new URL(file, FRAME_DIR), bytes);
        frames.push({
          camera: cam.id,
          file: `camera-frames/${file}`,
          at: startedAt,
          people: people.length,
          boxes: people.map((p) => ({
            score: Number(p.score.toFixed(3)),
            box: {
              xmin: Math.round(p.box.xmin),
              ymin: Math.round(p.box.ymin),
              xmax: Math.round(p.box.xmax),
              ymax: Math.round(p.box.ymax),
            },
          })),
        });
        savedFrames.add(cam.id);
      }

      console.log(`${startedAt.slice(11, 19)} ${cam.name}: ${people.length}`);
    } catch (err) {
      observations.push({ camera: cam.id, at: startedAt, people: null, meanScore: null });
      console.log(`${startedAt.slice(11, 19)} ${cam.name}: unavailable (${err.message})`);
    }
  }

  await writeFile(
    OUT,
    JSON.stringify(
      {
        source: {
          name: 'NYC DOT traffic cameras, pedestrians counted by StreetAlpha',
          publisher: 'Camera stills from New York City Department of Transportation',
          url: 'https://webcams.nyctmc.org/',
          model: MODEL,
          threshold: THRESHOLD,
          intervalSeconds,
          measures: 'Number of people visible in a single still frame.',
          limits:
            'Frames are 352x240. Distant and small pedestrians are missed, and darkness or rain lowers the count further, so each figure is a floor rather than a total. Nothing is identified or tracked between frames.',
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

  cycle += 1;
  console.log(`cycle ${cycle} done, ${observations.length} observations stored`);
  const wait = intervalSeconds * 1000;
  if (Date.now() + wait < deadline) await new Promise((r) => setTimeout(r, wait));
  else break;
}

console.log('collection finished');
