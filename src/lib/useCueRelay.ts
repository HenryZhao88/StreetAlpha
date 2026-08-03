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
    // Bracket keys sit under the right hand, need no modifier on a Mac keyboard, and
    // are not bound anywhere in the app. Function keys would mean holding fn for every
    // advance, which is one more thing to think about mid-sentence.
    const keys: Record<string, string> = { ']': 'next', '[': 'prev', '\\': 'reset' };
    // Match on the physical key as well as the character, so a layout that puts these
    // somewhere else, or a browser that reports them oddly, still gets through.
    const codes: Record<string, string> = {
      BracketRight: 'next',
      BracketLeft: 'prev',
      Backslash: 'reset',
    };
    const onKey = (e: KeyboardEvent) => {
      const to = keys[e.key] ?? codes[e.code];
      // A search box owns its own keystrokes; do not steal them mid-word.
      if (!to || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el?.isContentEditable) return;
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
