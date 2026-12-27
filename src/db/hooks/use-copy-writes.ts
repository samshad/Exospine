import type { Entry } from '@/domain';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { insertEntryOnceStatement } from '../repositories/repeat-statements';
import { saveKeys } from '../save/save-keys';
import { type PlannedWrite, voidWrite } from './planned-write';
import { LEDGER_REFRESH } from './ledger-refresh';
import { useReadThenWrite } from './read-then-write';

/**
 * Writes a copy of an Entry as one new Entry in a single batch, then refreshes lists and balances.
 * Asks first when the copy lands in a filed period.
 */
export function useCopyEntry(): UseMutationResult<void, DbError, Entry> {
  return useReadThenWrite(
    (_client, copy: Entry) =>
      Promise.resolve<PlannedWrite<void>>({
        ...voidWrite(saveKeys.entry(copy.id), [insertEntryOnceStatement(copy)]),
        filed: { verb: 'copy', before: [], after: [copy], total: 1 },
      }),
    LEDGER_REFRESH,
  );
}
