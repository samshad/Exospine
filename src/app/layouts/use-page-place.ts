import { historySession } from '@/shared/lib/history-session';
import { backgroundKeyOf } from '@/shared/lib/modal-route';
import { useLayoutEffect, useReducer, useRef } from 'react';
import { flushSync } from 'react-dom';
import { NavigationType, useLocation, useNavigationType } from 'react-router';

import { innerList, moveTo, type Place, placeOf, TOP } from './list-place';

/** Every typed address of a fresh load shares this key, so no place is kept under it. */
const SHARED_KEY = 'default';
/** The scroll rests once no scroll event came for this long. */
const REST_MS = 150;
const USER_MOVES = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

const store = historySession<Place>({
  prefix: 'page-place:',
  isValue: (value): value is Place =>
    Array.isArray(value) && value.length === TOP.length && value.every(Number.isFinite),
  empty: TOP,
  isEmpty: (place) => place.every((part) => part < 1),
});

/** Router state of a Workspace tab link: the history key of the page whose link was tapped. */
export function tabTapState(fromKey: string): { readonly tabFrom: string } {
  return { tabFrom: fromKey };
}

function tabFromOf(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('tabFrom' in state)) return null;
  return typeof state.tabFrom === 'string' ? state.tabFrom : null;
}

/** Follows the page on the screen, keeps its place and puts it back. `redraw` renders the shell. */
function createPlaceKeeper(redraw: () => void) {
  let page = '';
  /** An editor dialog is over the page: the user cannot scroll it. */
  let covered = false;
  /** The place still to be reached. */
  let wanted: Place | null = null;
  /** The place just reached, until the browser has measured its rows. */
  let reached: Place | null = null;
  let measured: ResizeObserver | null = null;
  /** Between Back or Forward and the new page: a scroll now belongs to neither. */
  let leaving = false;
  let list: HTMLElement | null = null;
  let rest: number | undefined;

  const keep = () => {
    const shown = innerList();
    if (shown === null || covered || leaving || wanted !== null || page === SHARED_KEY) return;
    store.write(page, placeOf(shown));
  };
  const save = () => {
    if (rest === undefined) return;
    window.clearTimeout(rest);
    rest = undefined;
    keep();
  };
  const saveSoon = () => {
    window.clearTimeout(rest);
    rest = window.setTimeout(save, REST_MS);
  };
  /**
   * The browser measures the rows right before the paint, so the list may then stand some px off.
   * An observer made after the list's own one hears of it later, still before the paint.
   */
  const checkOnceMeasured = (shown: HTMLElement) => {
    measured?.disconnect();
    measured = new ResizeObserver(() => {
      measured?.disconnect();
      if (reached === null) return;
      // React draws all that waits, the rows at their measured heights too, along with the shell.
      flushSync(redraw);
      moveTo(shown, reached);
      reached = null;
    });
    measured.observe(shown);
  };
  const settle = () => {
    const shown = innerList();
    // Rows of the search before, for a moment after Back: the right ones follow.
    if (shown === null || shown.dataset.rows === 'old') return;
    if (wanted !== null) {
      if (moveTo(shown, wanted)) {
        reached = wanted;
        wanted = null;
        checkOnceMeasured(shown);
      }
    } else if (shown !== list) {
      // Built anew for other rows (a new search): the old place is no longer true.
      saveSoon();
    }
    list = shown;
  };
  const listToTop = () => {
    wanted = null;
    const shown = innerList();
    if (shown !== null) shown.scrollTop = 0;
  };

  return {
    /** A new history entry is on the screen; `covers` is the key of the page behind a dialog. */
    show: (key: string, covers: string | null, how: 'first' | 'tab' | NavigationType) => {
      const samePage = page === (covers ?? key);
      page = covers ?? key;
      covered = covers !== null;
      leaving = false;
      reached = null;
      if (how === 'tab') {
        // Not window.scrollTo, which jsdom does not implement.
        document.documentElement.scrollTop = 0;
        listToTop();
      } else if (samePage || how === 'first' || how === NavigationType.Pop) {
        wanted = page === SHARED_KEY ? TOP : store.read(page);
        // Nothing kept: the list was at its top. The page's own place is the browser's work.
        if (wanted === TOP) listToTop();
        // Before the paint, once the rows of this commit are drawn.
        queueMicrotask(settle);
      } else {
        // A Replace (a filter) keeps a place still to be reached. Its new key gets the place at
        // once, as the page may be left right away, and again once the scroll rests.
        if (how === NavigationType.Push) wanted = null;
        else keep();
        saveSoon();
      }
    },
    /** Listens until the returned function is called. */
    watch: () => {
      const observer = new MutationObserver(settle);
      const main = document.querySelector('main');
      if (main !== null) {
        const attributeFilter = ['style', 'data-rows'];
        observer.observe(main, { childList: true, subtree: true, attributeFilter });
      }
      const ear = new AbortController();
      const listen = (names: readonly string[], hear: (event: Event) => void) => {
        for (const name of names) {
          window.addEventListener(name, hear, { capture: true, passive: true, signal: ear.signal });
        }
      };
      listen(['scroll'], ({ target }) => {
        if (wanted === null && (target === document || target === innerList())) saveSoon();
      });
      listen(USER_MOVES, () => {
        leaving = false;
        if (covered) return;
        wanted = null;
        reached = null;
      });
      // Before the page is left or hidden.
      listen(['click', 'pagehide', 'visibilitychange'], save);
      listen(['popstate'], () => {
        save();
        leaving = true;
      });
      return () => {
        ear.abort();
        observer.disconnect();
        measured?.disconnect();
        window.clearTimeout(rest);
        rest = undefined;
      };
    },
  };
}

/**
 * Keeps the place of a page with an inner list, in this browser tab only: after closing an editor
 * over it, on Back, Forward and Reload, the page and its list stand where they stood.
 *
 * A tap on a Workspace tab opens it at the top. The state names a page, not just "go to top":
 * pages that replace their address copy the state (a month step), and must not jump. So a tap is
 * a name other than the one shown last.
 */
export function usePagePlace(): void {
  const location = useLocation();
  const { key } = location;
  const covers = backgroundKeyOf(location.state);
  const tabFrom = tabFromOf(location.state);
  const navigationType = useNavigationType();
  const [, redraw] = useReducer((tick: number) => tick + 1, 0);
  const last = useRef<{ key: string; tabFrom: string | null } | null>(null);
  const keeper = useRef<ReturnType<typeof createPlaceKeeper> | null>(null);

  useLayoutEffect(() => {
    keeper.current ??= createPlaceKeeper(redraw);
    return keeper.current.watch();
  }, []);

  useLayoutEffect(() => {
    const previous = last.current;
    if (previous?.key === key) return;
    last.current = { key, tabFrom };
    // Forward to a page once opened by a tab tap is no tap. Not compared with the key shown last:
    // a replace may be drawn between the tap and its page.
    const tapped =
      navigationType !== NavigationType.Pop && tabFrom !== null && tabFrom !== previous?.tabFrom;
    const how = tapped ? 'tab' : navigationType;
    keeper.current?.show(key, covers, previous === null ? 'first' : how);
  }, [key, covers, tabFrom, navigationType]);
}
