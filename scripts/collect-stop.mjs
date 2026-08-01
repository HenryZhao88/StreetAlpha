// Stops the supervisor first so it does not restart the collector, then the collector.
import { readFile, writeFile } from 'node:fs/promises';

const DATA = new URL('../data/', import.meta.url);
let stopped = 0;

for (const name of ['supervisor.pid', 'service.pid']) {
  const file = new URL(name, DATA);
  const pid = await readFile(file, 'utf8').then((p) => Number(p.trim())).catch(() => null);
  if (!pid) continue;
  try {
    process.kill(pid, 'SIGTERM');
    console.log(`stopped ${name.replace('.pid', '')} (pid ${pid})`);
    stopped += 1;
  } catch {
    console.log(`${name.replace('.pid', '')} was not running`);
  }
  await writeFile(file, '').catch(() => undefined);
}

if (!stopped) console.log('nothing was running');
