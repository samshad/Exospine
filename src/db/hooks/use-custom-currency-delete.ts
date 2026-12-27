import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { deleteCustomCurrencyStatements } from '../repositories/custom-currency-delete';
import {
  countCustomCurrencyUsage,
  currencyEditOf,
  listCustomCurrencies,
} from '../repositories/custom-currency-repository';
import { saveKeys } from '../save/save-keys';
import { useDatabase } from './database-context';
import { notDeleted } from './delete-again-when-held';
import { voidWrite } from './planned-write';
import { queryKeys } from './query-keys';
import { useGuardedDelete } from './read-then-write';

/**
 * Deletes a Custom Currency unless anything uses it. A used one is refused before any write, and a
 * waiting edit stays as it is. Otherwise the delete takes the place of a waiting edit in the Save
 * Tracker and carries it in front of itself, in one batch: the statements hold the delete back for
 * a use that starts after the read, and the edit is saved all the same. Under the press that says
 * so; a kept delete held back later ends without a word. An edit pressed after the delete replaces
 * both.
 */
export function useDeleteCustomCurrency(): UseMutationResult<void, DbError, string> {
  const { tracker } = useDatabase();
  return useGuardedDelete(
    async (client, id: string, now) => {
      const key = saveKeys.customCurrency(id);
      const target = (await listCustomCurrencies(client)).find((c) => c.id === id);
      if (target === undefined) return voidWrite(key, []);
      if ((await countCustomCurrencyUsage(client, target.code)) > 0) throw notDeleted();
      const edit = currencyEditOf(tracker.waiting(key) ?? []);
      return voidWrite(key, [...edit, ...deleteCustomCurrencyStatements(id, now)]);
    },
    async (client, id) => (await listCustomCurrencies(client)).some((c) => c.id === id),
    [queryKeys.customCurrencies, queryKeys.entries],
  );
}
