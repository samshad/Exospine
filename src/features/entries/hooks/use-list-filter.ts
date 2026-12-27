import { useFormatting } from '@/components/domain/formatting-context';
import { sessionInMarks } from '@/components/domain/session-in-marks';
import {
  EMPTY_FILTER,
  type EntryFilter,
  filterFromSearch,
  filterToSearch,
  hasBound,
  stampBounds,
} from '@/domain';
import { usePageHistoryKey } from '@/shared/hooks/use-page-history-key';
import type { ListSession } from '@/shared/lib/list-session';
import type { PageAddress } from '@/shared/lib/modal-route';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { readSession, writeSession } from './list-session-storage';

/** Where a list behind an editor dialog reads its filter: that page's query string and history key. */
export type ListAddress = PageAddress;

interface Held {
  readonly key: string | null;
  readonly session: ListSession;
  /** Set when this hook moved the address itself, so the session part follows to the new key. */
  readonly own: boolean;
}

export interface ListFilterState {
  /** The filter as the address and this tab's session hold it, ids not yet checked against the lists. */
  filter: EntryFilter;
  setFilter: (next: EntryFilter) => void;
}

/**
 * The Entries filter: ids, choices and dates live in the address; search words and amounts live in
 * this tab's session under the history key (ADR 0018). A tap on the Entries tab is a new history entry,
 * so it opens clean (Q23). Given an `address` the list is a background: it only reads.
 */
export function useListFilter(address?: ListAddress): ListFilterState {
  const location = useLocation();
  const navigate = useNavigate();
  const { marks, olderMarks } = useFormatting();
  // A fresh load gets its own key (Q23: a typed address opens clean); until then nothing is saved.
  const { key, search, readOnly } = usePageHistoryKey(address);

  const [held, setHeld] = useState<Held>(() => ({ key, session: readSession(key), own: false }));
  let current = held;
  if (held.key !== key) {
    // What was typed on a fresh load (held under no key yet) follows it to its own key.
    const carry = held.own || (!readOnly && held.key === null);
    current = { key, session: carry ? held.session : readSession(key), own: false };
    setHeld(current);
  }

  useEffect(() => {
    if (!readOnly && current.key !== null) writeSession(current.key, current.session);
  }, [readOnly, current.key, current.session]);

  // The held session stays as stored, with its own marks; only what the screen gets is in today's.
  const filter = useMemo<EntryFilter>(() => {
    const kept = sessionInMarks(current.session, marks, olderMarks);
    return {
      ...EMPTY_FILTER,
      ...filterFromSearch(search),
      search: kept.search,
      minAmount: kept.minAmount,
      maxAmount: kept.maxAmount,
    };
  }, [search, current.session, marks, olderMarks]);

  const setFilter = (next: EntryFilter) => {
    if (readOnly) return;
    // While nothing new is typed, a bound that stays is kept as stored, also when the other one is
    // cleared: the marks of today may not be read yet.
    const left: ListSession = {
      ...current.session,
      search: next.search,
      minAmount: next.minAmount === '' ? '' : current.session.minAmount,
      maxAmount: next.maxAmount === '' ? '' : current.session.maxAmount,
    };
    const nothingTyped =
      hasBound(left) &&
      ['', filter.minAmount].includes(next.minAmount) &&
      ['', filter.maxAmount].includes(next.maxAmount);
    const session = nothingTyped
      ? left
      : stampBounds<ListSession>(
          { search: next.search, minAmount: next.minAmount, maxAmount: next.maxAmount },
          marks,
        );
    const nextSearch = filterToSearch(next);
    if (nextSearch === filterToSearch(filter)) {
      setHeld({ ...current, session });
      return;
    }
    setHeld({ ...current, session, own: true });
    void navigate(
      { pathname: location.pathname, search: nextSearch === '' ? '' : `?${nextSearch}` },
      { replace: true },
    );
  };

  return { filter, setFilter };
}
