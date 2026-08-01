import { useEffect, useState } from 'react';
import { fetchLiveSummary } from './camera';
import type { LiveSummary } from './camera';

/** Polls the collector summary. Null means it never ran and the snapshot applies. */
export function useLiveCamera(pollSeconds = 30) {
  const [live, setLive] = useState<LiveSummary | null>(null);

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      const next = await fetchLiveSummary();
      if (!stop) setLive(next);
    };
    tick();
    const id = setInterval(tick, pollSeconds * 1000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [pollSeconds]);

  return live;
}
