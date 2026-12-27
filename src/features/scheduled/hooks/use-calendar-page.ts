import { useDeviceToday } from '@/components/domain';
import { addMonths, type BookScope, type CivilDate, isWithin } from '@/domain';
import {
  useAccounts,
  useBooks,
  useCategories,
  useFormattingSettings,
  useMainCurrency,
  useMonthRows,
  useWaitingEntries,
} from '@/db';
import { usePageHistoryKey } from '@/shared/hooks/use-page-history-key';
import { weekStartFor } from '@/shared/lib/first-day-of-week';
import { loadState } from '@/shared/lib/load-status';
import type { PageAddress } from '@/shared/lib/modal-route';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { type CalendarPicked, readPicked, writePicked } from './calendar-session-storage';
import { buildDay, type CalendarDayPage } from '../model/calendar-day';
import { buildMonth, defaultSelected, monthRangeOf } from '../model/calendar-month';

/**
 * Container for the Calendar: the month's Posted rows and waiting Entries in the Book scope. The month, the
 * tapped day and the chip are picked by the person; until then the month and day follow today across midnight.
 */
export function useCalendarPage(scope: BookScope, address?: PageAddress): CalendarDayPage {
  const today = useDeviceToday();
  const { picked, setPicked } = usePicked(address);
  const range = useMemo(() => monthRangeOf(picked.month ?? today), [picked.month, today]);
  const rows = useMonthRows(range, scope);
  const waiting = useWaitingEntries({ scope, dueBy: range.to, kinds: null, accountId: null });
  const main = useMainCurrency();
  const categories = useCategories();
  const accounts = useAccounts();
  const books = useBooks();
  const formatting = useFormattingSettings();
  const model = useMemo(
    () =>
      buildMonth({
        range,
        rows: rows.data ?? [],
        waiting: waiting.data ?? [],
        categories: categories.data ?? [],
        main: main.data ?? null,
        chip: picked.chip,
        weekStart: weekStartFor(formatting.data?.firstDayOfWeek ?? -1),
      }),
    [
      range,
      rows.data,
      waiting.data,
      categories.data,
      main.data,
      picked.chip,
      formatting.data?.firstDayOfWeek,
    ],
  );
  const selected =
    picked.day !== null && isWithin(picked.day, range.from, range.to)
      ? picked.day
      : defaultSelected(range, today);
  const day = useMemo(
    () =>
      buildDay({
        date: selected,
        today,
        cell: model.cells.find((cell) => cell?.date === selected) ?? null,
        currency: model.currency,
        rows: rows.data ?? [],
        waiting: waiting.data ?? [],
        categories: categories.data ?? [],
        accounts: accounts.data ?? [],
      }),
    [selected, today, model, rows.data, waiting.data, categories.data, accounts.data],
  );
  const goTo = useCallback(
    (month: CivilDate) => {
      setPicked((current) => ({ ...current, month, day: null }));
    },
    [setPicked],
  );
  return {
    ...loadState([rows, waiting, categories, accounts, books]),
    day,
    books: books.data ?? [],
    today,
    month: range.from,
    selected,
    model,
    previousMonth: () => {
      goTo(addMonths(range.from, -1));
    },
    nextMonth: () => {
      goTo(addMonths(range.from, 1));
    },
    goToday: () => {
      setPicked((current) => ({ ...current, month: null, day: null }));
    },
    pickMonth: goTo,
    selectDay: (day) => {
      setPicked((current) => ({ ...current, day }));
    },
    selectCurrency: (chip) => {
      setPicked((current) => ({ ...current, chip }));
    },
  };
}

interface Held {
  readonly key: string | null;
  readonly picked: CalendarPicked;
}

/**
 * The picks live in this tab's session under the history key (ADR 0018), so an editor opened over the Calendar
 * and closed again leave them be. Behind a dialog (`address` given) the page only reads them.
 */
function usePicked(address?: PageAddress) {
  const { key, readOnly } = usePageHistoryKey(address);
  const [held, setHeld] = useState<Held>(() => ({ key, picked: readPicked(key) }));
  let current = held;
  if (held.key !== key) {
    // A fresh load's picks (held under no key yet) follow it to its own key.
    current = { key, picked: !readOnly && held.key === null ? held.picked : readPicked(key) };
    setHeld(current);
  }

  useEffect(() => {
    if (!readOnly && current.key !== null) writePicked(current.key, current.picked);
  }, [readOnly, current.key, current.picked]);

  const setPicked = useCallback(
    (update: (before: CalendarPicked) => CalendarPicked) => {
      if (readOnly) return;
      setHeld((before) => ({ ...before, picked: update(before.picked) }));
    },
    [readOnly],
  );
  return { picked: current.picked, setPicked };
}
