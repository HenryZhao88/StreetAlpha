import { readFile } from 'node:fs/promises';

const DATA = new URL('../data/', import.meta.url);
try {
  const { status } = JSON.parse(await readFile(new URL('rollup.json', DATA), 'utf8'));
  const pid = await readFile(new URL('service.pid', DATA), 'utf8').then((p) => p.trim()).catch(() => null);
  let alive = false;
  if (pid) {
    try {
      process.kill(Number(pid), 0);
      alive = true;
    } catch {
      alive = false;
    }
  }
  const behind = Math.round((Date.now() - new Date(status.lastCycleAt).getTime()) / 1000);
  console.log(`collector: ${alive ? `running, pid ${pid}` : 'not running'}`);
  console.log(`last cycle: ${status.lastCycleAt} (${behind}s ago)`);
  console.log(`cycles: ${status.cycles}, camera failures: ${status.failures}`);
  console.log(`interval: ${status.intervalSeconds}s across ${status.cameras} cameras`);
} catch {
  // No completed pass yet. The heartbeat still says whether it is working.
  try {
    const beat = JSON.parse(await readFile(new URL('heartbeat.json', DATA), 'utf8'));
    const age = Math.round((Date.now() - new Date(beat.at).getTime()) / 1000);
    console.log(`collector: running, no pass finished yet (heartbeat ${age}s ago)`);
    console.log(`progress: ${beat.done} of ${beat.target} cameras${beat.sweeping ? ' on a full sweep' : ''}`);
    if (typeof beat.counted === 'number') console.log(`people counted so far this pass: ${beat.counted}`);
  } catch {
    console.log('collector has not written anything yet. Start it with: npm run collect:bg');
  }
}
