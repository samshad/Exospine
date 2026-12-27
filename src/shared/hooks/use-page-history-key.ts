import type { PageAddress } from '@/shared/lib/modal-route';
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';

/** The key React Router gives the first entry of a fresh document load: shared by every typed address. */
const FRESH_LOAD_KEY = 'default';

export interface PageHistoryKey {
  /** The history entry a page's session part lives under; null on a fresh load until it gets its own. */
  readonly key: string | null;
  /** The page's query string: the dialog's background address when given, else the current one. */
  readonly search: string;
  /** True behind a dialog (`address` given): the page only reads its session part. */
  readonly readOnly: boolean;
}

/**
 * The history key a page keeps its session part under (ADR 0018). A fresh load replaces its address
 * once, in place, so it gets its own key; the browser Back button still leaves in one press.
 */
export function usePageHistoryKey(address?: PageAddress): PageHistoryKey {
  const location = useLocation();
  const navigate = useNavigate();
  const readOnly = address !== undefined;
  const fresh = !readOnly && location.key === FRESH_LOAD_KEY;

  // Reload and Back keep a history entry's key, so they restore the session part; a typed address does not.
  useEffect(() => {
    if (!fresh) return;
    void navigate(
      { pathname: location.pathname, search: location.search, hash: location.hash },
      { replace: true, state: location.state as unknown },
    );
  }, [fresh, navigate, location.pathname, location.search, location.hash, location.state]);

  if (readOnly) return { key: address.key, search: address.search, readOnly };
  return { key: fresh ? null : location.key, search: location.search, readOnly };
}
