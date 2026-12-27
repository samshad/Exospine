import { type CurrencyCode, EMPTY_CLOSE_PLAN } from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { closeAccountStatements } from '../repositories/account-close-statements';
import { createAccountStatements } from '../repositories/accounts-repository';
import { createBookStatement } from '../repositories/books-repository';
import { createCategoryStatement } from '../repositories/categories-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { confirmMainCurrencyStatements } from '../repositories/first-run-repository';
import { getMainCurrency } from '../repositories/settings-repository';
import { saveKeys } from '../save/save-keys';
import type { SaveTracker } from '../save/save-tracker';
import { ACC, DEMO_ACCOUNTS, DEMO_BOOKS, DEMO_CATEGORIES, DEMO_NOW } from './demo-data';
import { DEMO_ENTRIES } from './demo-entries';

/** Everything the demo needs, in one batch: first run, Books, Categories, Accounts, Entries, then the closing. */
export function demoSeedStatements(): Statement[] {
  const closed = DEMO_ACCOUNTS.find((account) => account.id === ACC.old);
  return [
    ...confirmMainCurrencyStatements('CAD' as CurrencyCode, DEMO_NOW),
    ...DEMO_BOOKS.map((book) => createBookStatement(book, DEMO_NOW)),
    ...DEMO_CATEGORIES.map((category) => createCategoryStatement(category, DEMO_NOW)),
    ...DEMO_ACCOUNTS.flatMap((account) => createAccountStatements(account, null, DEMO_NOW)),
    ...DEMO_ENTRIES.map(createEntryStatement),
    ...(closed === undefined
      ? []
      : closeAccountStatements(closed, null, EMPTY_CLOSE_PLAN, DEMO_NOW, 'demo-close')),
  ];
}

/** Fills a database that has not been through first run; any other database, a seeded one included, is left as it is. */
export async function seedDemoData(client: ReadClient, tracker: SaveTracker): Promise<void> {
  if ((await getMainCurrency(client)) !== null) return;
  await tracker.write(saveKeys.preference('demo-seed'), demoSeedStatements());
}
