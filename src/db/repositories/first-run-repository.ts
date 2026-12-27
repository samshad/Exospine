import type { CurrencyCode, UtcMillis } from '@/domain';

import type { Statement } from '../client/db-client';
import { createDefaultAccountStatement } from './accounts-repository';
import { starterCategoriesStatements } from './categories-repository';
import { setMainCurrencyStatement } from './settings-repository';

/**
 * Saves the Main Currency, creates the "Cash" Account and the Starter
 * Categories, as one all-or-nothing batch.
 */
export function confirmMainCurrencyStatements(code: CurrencyCode, now: UtcMillis): Statement[] {
  return [
    setMainCurrencyStatement(code, now),
    createDefaultAccountStatement(code, now),
    ...starterCategoriesStatements(now),
  ];
}
