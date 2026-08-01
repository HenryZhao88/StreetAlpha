// Keeps the collector alive until a deadline. If the collector exits for any reason
// the supervisor restarts it, backing off so a persistent fault does not spin.
// Everything already gathered stays on disk, and the collector replays its log on
// start, so a restart never loses history.
//
//   npm run collect:until 2026-08-04           run until midnight local on that date
//   node scripts/collect-supervisor.mjs --fg   stay in the foreground
import { spawn } from 'node:child_process';
import { openSync, mkdirSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const DATA = new URL('../data/', import.meta.url);
mkdirSync(fileURLToPath(DATA), { recursive: true });

const args = process.argv.slice(2).filter((a) => a !== '--fg');
const until = args[0] ? new Date(args[0]) : new Date(Date.now() + 24 * 60 * 60 * 1000);
if (Number.isNaN(until.getTime())) {
  console.error(`could not read "${args[0]}" as a date`);
  process.exit(1);
}

const pidFile = new URL('supervisor.pid', DATA);
const existing = await readFile(pidFile, 'utf8').then((p) => Number(p.trim())).catch(() => null);
if (existing) {
  try {
    process.kill(existing, 0);
    console.log(`a supervisor is already running with pid ${existing}. Stop it with: npm run collect:stop`);
    process.exit(1);
  } catch {
    // Stale pid file.
  }
}
await writeFile(pidFile, String(process.pid));

const log = openSync(fileURLToPath(new URL('service.log', DATA)), 'a');
const child = fileURLToPath(new URL('camera-service.mjs', import.meta.url));

let restarts = 0;
let stopping = false;
let current = null;

const note = (line) => {
  const stamp = new Date().toISOString().slice(11, 19);
  console.log(`${stamp} supervisor: ${line}`);
};

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    stopping = true;
    note(`${signal} received, stopping the collector`);
    current?.kill('SIGTERM');
  });
}

function runOnce() {
  return new Promise((done) => {
    current = spawn(process.execPath, [child], {
      stdio: ['ignore', log, log],
      env: { ...process.env, STOP_AT: until.toISOString() },
    });
    current.on('exit', (code, signal) => done({ code, signal }));
    current.on('error', () => done({ code: 1, signal: null }));
  });
}

note(`collecting until ${until.toISOString()} (${until.toLocaleString()})`);

while (!stopping && Date.now() < until.getTime()) {
  const { code, signal } = await runOnce();
  if (stopping || Date.now() >= until.getTime()) {
    note(`collector exited (${signal ?? code}) at the deadline`);
    break;
  }
  restarts += 1;
  // 10s, 20s, 40s ... capped at 5 minutes.
  const backoff = Math.min(300, 10 * 2 ** Math.min(restarts - 1, 5));
  note(`collector exited (${signal ?? code}), restart ${restarts} in ${backoff}s`);
  await new Promise((r) => setTimeout(r, backoff * 1000));
}

await writeFile(pidFile, '').catch(() => undefined);
note(`finished after ${restarts} restart(s)`);
process.exit(0);
