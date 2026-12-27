import type { Statement } from '@/db';
import { taxFilingStatement, testTaxFiling } from '@/db/testing/tax-filing-fixture';
import type { TaxFiling } from '@/domain';

/**
 * A stored Tax Filing for a test's seed, one per id: `taxSeed(taxFiling('q3'), ...)`. The defaults
 * and what `over` may change are those of `testTaxFiling`.
 */
export const taxFiling = (id: string, over: Partial<TaxFiling> = {}): Statement =>
  taxFilingStatement(testTaxFiling(id, over));
