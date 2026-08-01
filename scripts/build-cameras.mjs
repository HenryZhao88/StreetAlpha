// Rebuilds the Manhattan camera list from the public NYC DOT camera directory.
//   node scripts/build-cameras.mjs
import { writeFile } from 'node:fs/promises';

const PRIORITY = new Set([
  '482e6d35-2a67-4bbf-b36f-fdf7e031d607', '7a7016c5-a086-40fd-9298-90f17f8b6cea',
  'e38fd7b8-c074-4b6e-bc52-4dd932145239', 'bff9cee2-1513-4af3-9838-ea7a35552049',
  '09d9335c-097e-47ef-af1d-122eb3206f7c', '1eb66413-6761-4eb0-bc04-e2533bb74b42',
  '1dddf912-4718-4b2a-94dd-1f793a9ed22c', '053e8995-f8cb-4d02-a659-70ac7c7da5db',
  'bca4a4b0-d73f-4937-9301-85ff8293bd94',
]);

// Cameras beside a pilot corridor count location, so the two can be compared.
const SERVES = {
  '482e6d35-2a67-4bbf-b36f-fdf7e031d607': '65',
  '7a7016c5-a086-40fd-9298-90f17f8b6cea': '65',
  'e38fd7b8-c074-4b6e-bc52-4dd932145239': '66',
  'bff9cee2-1513-4af3-9838-ea7a35552049': '66',
  '09d9335c-097e-47ef-af1d-122eb3206f7c': '66',
  '1eb66413-6761-4eb0-bc04-e2533bb74b42': '64',
  '1dddf912-4718-4b2a-94dd-1f793a9ed22c': '66',
};

const res = await fetch('https://webcams.nyctmc.org/api/cameras/', {
  headers: { Accept: 'application/json' },
});
const all = await res.json();

const tidy = (name) =>
  name.replace(/\s+/g, ' ').replace(/\bAVE\b/g, 'Ave').replace(/\bST\b/g, 'St').trim();

const cameras = all
  .filter((c) => c.area === 'Manhattan' && c.isOnline === 'true')
  .map((c) => ({
    id: c.id,
    name: tidy(c.name),
    lat: Number(c.latitude),
    lon: Number(c.longitude),
    observationId: SERVES[c.id] ?? null,
    priority: PRIORITY.has(c.id),
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

await writeFile(
  new URL('../src/data/cameras.json', import.meta.url),
  JSON.stringify({ retrieved: new Date().toISOString().slice(0, 10), cameras }, null, 0),
);
console.log(`${cameras.length} Manhattan cameras, ${cameras.filter((c) => c.priority).length} on the pilot corridor`);
