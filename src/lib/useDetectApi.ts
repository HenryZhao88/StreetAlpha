import { useEffect, useState } from 'react';

/**
 * Is there a counting endpoint behind this copy of the app?
 *
 * It exists in the dev server and as a function on the deployed site, but not if the
 * page is opened from a plain file server, so the interface asks rather than assumes.
 * Called with no camera the endpoint rejects the request, and that refusal is the proof
 * it is there: a 404 means nothing is listening. Undefined means it has not answered yet.
 */
export function useDetectApi() {
  const [available, setAvailable] = useState<boolean | undefined>(undefined);

  useEffect(() => {
    let stop = false;
    fetch('/api/detect', { cache: 'no-store' })
      .then((res) => !stop && setAvailable(res.status === 400))
      .catch(() => !stop && setAvailable(false));
    return () => {
      stop = true;
    };
  }, []);

  return available;
}
