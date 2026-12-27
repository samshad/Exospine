import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';

/** The history state flag that marks the entry pushed while a search is open. */
const SEARCH_MARK = 'searchOpen';

function isRecord(state: unknown): state is Record<string, unknown> {
  return typeof state === 'object' && state !== null;
}

function isMarked(state: unknown): boolean {
  return isRecord(state) && SEARCH_MARK in state;
}

/**
 * While `search` is not empty, Back clears it before the page is left. The first non-empty search
 * pushes the same address once with a state marker; the Back that returns to the unmarked entry
 * calls `clear`. Emptying the search by hand steps back off the marked entry, so the next Back
 * leaves the page.
 */
export function useBackClearsSearch(search: string, clear: () => void): void {
  const location = useLocation();
  const navigate = useNavigate();
  const marked = isMarked(location.state);
  const phase = useRef<'idle' | 'pushing' | 'armed' | 'popping'>('idle');
  const latestClear = useRef(clear);
  const open = search !== '';

  useEffect(() => {
    latestClear.current = clear;
  });

  useEffect(() => {
    if (phase.current === 'popping') {
      if (marked) return;
      phase.current = 'idle';
    }
    if (!open) {
      if (marked && phase.current === 'armed') {
        phase.current = 'popping';
        void navigate(-1);
      } else {
        phase.current = 'idle';
      }
    } else if (marked) {
      phase.current = 'armed';
    } else if (phase.current === 'armed') {
      phase.current = 'idle';
      latestClear.current();
    } else if (phase.current === 'idle') {
      phase.current = 'pushing';
      const base: Record<string, unknown> = isRecord(location.state) ? location.state : {};
      void navigate(
        { pathname: location.pathname, search: location.search, hash: location.hash },
        { state: { ...base, [SEARCH_MARK]: true } },
      );
    }
  }, [open, marked, navigate, location.pathname, location.search, location.hash, location.state]);
}
