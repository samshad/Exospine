import { buildDeleteBundle, type TaxFilingId, type UtcMillis } from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { listBooks } from './books-repository';
import { guardedBundleStatements, unchangedSinceNow } from './guarded-delete-statements';
import { listTaxFilings } from './tax-filings-repository';

/**
 * Reads the live filing and its Book's name (archived Books too), and plans the unmark: the filing
 * moves to Recently Deleted with its Delete Marker. Null when it is gone. Every statement runs only
 * while the filing is still there and as it was read, so an unmark that lost a race writes nothing.
 */
export async function planUnmarkTaxFiling(
  client: ReadClient,
  id: TaxFilingId,
  now: UtcMillis,
  groupId: string,
): Promise<Statement[] | null> {
  const unchanged = await unchangedSinceNow(client, 'tax_filings', id);
  const filing = (await listTaxFilings(client)).find((live) => live.id === id);
  if (filing === undefined) return null;
  const book = (await listBooks(client)).find((listed) => listed.id === filing.bookId);
  return guardedBundleStatements(
    buildDeleteBundle([{ type: 'tax-filing', filing, bookName: book?.name ?? null }], now, groupId),
    unchanged,
    now,
  );
}
