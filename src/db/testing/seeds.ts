import { type CurrencyCode, type Entry, utcMillis } from '@/domain';

import type { Statement } from '../client/db-client';
import { createEntryStatement } from '../repositories/entries-repository';
import { confirmMainCurrencyStatements } from '../repositories/first-run-repository';

/** What first run saves: the Main Currency, the Cash Account and the Starter Categories. */
export function firstRunSeed(code: CurrencyCode): Statement[] {
  return confirmMainCurrencyStatements(code, utcMillis(0));
}

/** One insert per Entry, for tests that need rows already stored. */
export function entrySeed(entries: readonly Entry[]): Statement[] {
  return entries.map(createEntryStatement);
}
