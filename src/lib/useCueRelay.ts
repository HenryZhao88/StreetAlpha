import { useEffect } from 'react';

/**
 * Relays cue-card keys to the prompter window while recording a demo.
 *
 * The window being recorded has to keep focus, so the prompter on the other monitor
 * never receives a keystroke of its own. Both pages come from this dev server, so a
 * broadcast channel carries the key across without anything leaving the screen: no
 * clicking away, no cursor wandering off the recorded monitor mid-take.
 *
 * Development only. It compiles out of the production build, so a deployed copy has no
 * listener and no channel.
 */
export function useCueRelay() {
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const relay = new BroadcastChannel('cue');
    const keys: Record<string, string> = { F8: 'next', F7: 'prev', F9: 'reset' };
    const onKey = (e: KeyboardEvent) => {
      const to = keys[e.key];
      // Leave typing alone: these are function keys, but a search box still owns them.
      if (!to || e.target instanceof HTMLInputElement) return;
      e.preventDefault();
      relay.postMessage(to);
    };
    window.addEventListener('keydown', onKey);
    // A first beat so the prompter can show it is connected before a take starts.
    relay.postMessage('hello');
    return () => {
      window.removeEventListener('keydown', onKey);
      relay.close();
    };
  }, []);
}
