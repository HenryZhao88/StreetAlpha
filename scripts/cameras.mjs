import { readFileSync } from 'node:fs';

const { cameras } = JSON.parse(
  readFileSync(new URL('../src/data/cameras.json', import.meta.url), 'utf8'),
);

export const CAMERAS = cameras;
export const PRIORITY_CAMERAS = cameras.filter((c) => c.priority);
