import type { CurrencyCode, UtcMillis } from '@/domain';
import type { QueryKey, UseMutationResult } from '@tanstack/react-query';

import type { DbError, ReadClient, Statement } from '../client/db-client';
import type { SaveKey } from '../save/save-keys';
import { useReadThenWrite } from './read-then-write';

/** `currency-kept`: the stored currency stayed, because something uses the row by now. */
export type CurrencyCheckedResult = 'saved' | 'currency-kept';

interface CurrencyRow<Id> {
  readonly id: Id;
  readonly currency: CurrencyCode;
}

/** How one kind of row is saved and read back. */
export interface CurrencyCheckedRow<Id, Row extends CurrencyRow<Id>> {
  readonly keyOf: (id: Id) => SaveKey;
  readonly statement: (row: Row, now: UtcMillis) => Statement;
  readonly readStored: (client: ReadClient, id: Id) => Promise<CurrencyRow<Id> | null | undefined>;
  readonly invalidate: readonly QueryKey[];
}

/**
 * The edit of a stored Account or Goal: written, then read back to see whether its currency stayed.
 * `onLate` hears the same of a change the Save Tracker kept, once it was saved after all.
 * `onUnchecked` hears, once, that the check of such a change keeps failing (`onLate` may still come
 * later), or that this tab stops saving before the check had an answer (nothing more comes).
 */
export function useCurrencyCheckedUpdate<Id, Row extends CurrencyRow<Id>>(
  { keyOf, statement, readStored, invalidate }: CurrencyCheckedRow<Id, Row>,
  onLate?: (result: CurrencyCheckedResult) => void,
  onUnchecked?: () => void,
): UseMutationResult<CurrencyCheckedResult, DbError, Row> {
  return useReadThenWrite<Row, CurrencyCheckedResult>(
    (_client, row, now) =>
      Promise.resolve({
        key: keyOf(row.id),
        statements: [statement(row, now)],
        result: 'saved',
      }),
    invalidate,
    async (client, row, _planned, { again, late, saidUnchecked }) => {
      const stored = await again(() => readStored(client, row.id)).catch((error: unknown) => {
        // The last try of a tab that hands over: without this, the form would wait for ever.
        if (late && !saidUnchecked()) onUnchecked?.();
        throw error;
      });
      return stored && stored.currency !== row.currency ? 'currency-kept' : 'saved';
    },
    onLate,
    onUnchecked,
  );
}
