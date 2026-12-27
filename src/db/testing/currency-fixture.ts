import {
  buildDeleteBundle,
  type CurrencyCode,
  type DeleteTarget,
  type Entry,
  type EntryId,
  utcMillis,
} from '@/domain';

import type { DbClient } from '../client/db-client';
import {
  listCustomCurrencies,
  upsertCustomCurrencyStatement,
} from '../repositories/custom-currency-repository';
import { deleteCustomCurrencyStatements } from '../repositories/custom-currency-delete';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { testEntry } from './entry-fixture';

export const XYZ = 'XYZ' as CurrencyCode;

/** Saves the Custom Currency `cc-1`, as the dialog does. */
export const saveCurrency = (
  client: Pick<DbClient, 'transaction'>,
  code: string,
  exponent: number,
  at: number,
) =>
  client.transaction([
    upsertCustomCurrencyStatement(
      { id: 'cc-1', code: code as CurrencyCode, name: 'Coin', symbol: 'X', exponent },
      utcMillis(at),
    ),
  ]);

/** Sends the delete of `cc-1`; returns the currencies left and the Delete Markers there are. */
export async function deleteCurrency(client: DbClient, at = 9500) {
  await client.transaction(deleteCustomCurrencyStatements('cc-1', utcMillis(at)));
  return {
    left: (await listCustomCurrencies(client)).map((currency) => currency.code),
    markers: await client.query('SELECT table_name, row_id FROM delete_markers'),
  };
}

export const currencyEntry = (over: Partial<Entry>): Entry =>
  testEntry({ id: 'e1' as EntryId, categoryId: null, ...over });

/** Moves `target` to Recently Deleted, stored before or not. */
export const binTarget = (client: Pick<DbClient, 'transaction'>, target: DeleteTarget) =>
  client.transaction(deleteBundleStatements(buildDeleteBundle([target], utcMillis(9000), 'g')));
