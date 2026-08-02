import { useEffect, useState } from 'react';
import { fetchLiveSummary } from './camera';
import type { LiveSummary } from './camera';

/**
 * Polls the collector summary. Null means it was asked and is not there, so the bundled
 * snapshot applies; undefined means it has not been asked yet. A deployed copy of the app
 * has no collector behind it, and the difference is what lets the interface stop offering
 * to count a frame it cannot count.
 */
export function useLiveCamera(pollSeconds = 30) {
  const [live, setLive] = useState<LiveSummary | null | undefined>(undefined);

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
