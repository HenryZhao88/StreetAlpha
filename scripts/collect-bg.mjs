// Starts the collector detached and records its real pid so it can be stopped again.
import { spawn } from 'node:child_process';
import { openSync, mkdirSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const DATA = new URL('../data/', import.meta.url);
mkdirSync(fileURLToPath(DATA), { recursive: true });

const pidFile = new URL('service.pid', DATA);
const existing = await readFile(pidFile, 'utf8').then((p) => Number(p.trim())).catch(() => null);
if (existing) {
  try {
    process.kill(existing, 0);
    console.log(`collector is already running with pid ${existing}. Stop it first with: npm run collect:stop`);
    process.exit(1);
  } catch {
    // Stale pid file, safe to overwrite.
  }
}

const log = openSync(fileURLToPath(new URL('service.log', DATA)), 'a');
const child = spawn(process.execPath, [fileURLToPath(new URL('camera-service.mjs', import.meta.url))], {
  detached: true,
  stdio: ['ignore', log, log],
});
await writeFile(pidFile, String(child.pid));
child.unref();
console.log(`collector started, pid ${child.pid}, logging to data/service.log`);
