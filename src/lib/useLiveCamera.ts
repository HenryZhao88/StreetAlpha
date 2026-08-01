import { useEffect, useState } from 'react';
import { fetchLiveRollup } from './camera';
import type { LiveRollup } from './camera';

/** Polls the collector. Null means it is not running and the bundled snapshot applies. */
export function useLiveCamera(pollSeconds = 30) {
  const [live, setLive] = useState<LiveRollup | null>(null);

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      const next = await fetchLiveRollup();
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
