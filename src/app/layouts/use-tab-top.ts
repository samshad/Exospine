import { useLayoutEffect, useRef } from 'react';
import { NavigationType, useLocation, useNavigationType } from 'react-router';

/** Router state of a Workspace tab link: the history key of the page the tap came from. */
export function tabTapState(fromKey: string): { readonly tabFrom: string } {
  return { tabFrom: fromKey };
}

function tabFromOf(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('tabFrom' in state)) return null;
  return typeof state.tabFrom === 'string' ? state.tabFrom : null;
}

/**
 * Puts the page and its inner lists at the top after a tap on a Workspace tab. Never on Back,
 * Forward, Reload or first load. The state names the page left, not just "go to top": pages that
 * replace their address copy the state (a month step), and must not jump.
 */
export function useTabTop(): void {
  const location = useLocation();
  const { key } = location;
  const tabFrom = tabFromOf(location.state);
  const navigationType = useNavigationType();
  const shownKey = useRef(key);

  // After the commit, not on the click: the browser has stored the old page's place for Back.
  useLayoutEffect(() => {
    const previousKey = shownKey.current;
    if (previousKey === key) return;
    shownKey.current = key;
    if (navigationType === NavigationType.Pop || tabFrom !== previousKey) return;
    // Not window.scrollTo, which jsdom does not implement.
    document.documentElement.scrollTop = 0;
    for (const list of document.querySelectorAll('main [data-virtual-scroll]')) list.scrollTop = 0;
  }, [key, tabFrom, navigationType]);
}
