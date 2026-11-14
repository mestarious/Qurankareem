import { useEffect, useRef } from 'react';
import { pushBackHandler } from '../utils/backStack';

/**
 * While `active` is true, intercept the hardware/gesture BACK button: `handler`
 * runs (performing the in-component back navigation) and the press is consumed,
 * so the app router does NOT fall through to switching tabs or minimising the
 * app. When `active` is false the component is at its own root and BACK proceeds
 * with the default behaviour.
 *
 * `handler` is read through a ref, so it always sees the latest state without
 * re-registering on every render.
 */
export function useBackHandler(active: boolean, handler: () => void): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!active) return;
    return pushBackHandler(() => { ref.current(); return true; });
  }, [active]);
}
