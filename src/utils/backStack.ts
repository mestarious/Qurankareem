/**
 * A global stack of hardware-BACK interceptors.
 *
 * The app router treats each footer tab as one screen, so it can't know that a
 * tab has its own internal navigation (Journal: list → read → write, Block:
 * main → select-apps, Alarm: list → form) or that a full-screen modal is open
 * over a tab. Without help, pressing the hardware/gesture BACK button on any of
 * those jumps straight to Home (or minimises the app) instead of stepping back
 * one level.
 *
 * Components register a handler here while they have somewhere to go back TO.
 * On BACK the router runs the most-recently-registered handler first; if it
 * returns true the press is consumed and the default tab/minimise behaviour is
 * skipped. When a component is at its own root it unregisters, so BACK falls
 * through to the normal behaviour.
 */
export type BackHandler = () => boolean;

const handlers: BackHandler[] = [];

/** Register a BACK interceptor. Returns an unregister function. */
export function pushBackHandler(h: BackHandler): () => void {
  handlers.push(h);
  return () => {
    const i = handlers.lastIndexOf(h);
    if (i >= 0) handlers.splice(i, 1);
  };
}

/** True while some screen, sheet or reader is open that BACK would step out of. */
export const hasBackHandlers = () => handlers.length > 0;

/** Run handlers most-recent-first; stop at the first that consumes the press. */
export function runBackHandlers(): boolean {
  for (let i = handlers.length - 1; i >= 0; i--) {
    try { if (handlers[i]()) return true; } catch { /* ignore, try the next */ }
  }
  return false;
}
