// @vitest-environment node
import {
  type AccountId,
  type Budget,
  budgetCounts,
  type BudgetId,
  type CategoryId,
  DEFAULT_ACCOUNT_ID,
  EMPTY_FILTER,
  type Entry,
  type EntryFilter,
  HOME_BOOK_ID,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { scopeOnlyContext } from '../repositories/entry-filter-sql';
import { listFilteredPage } from '../repositories/filtered-entries';
import { testBudget } from '../testing/budget-fixture';
import { made, openLedger } from './overview-fixture';

/** $880.00 with $46.67 of interest under its interest Category. */
const PAYMENT = made('pay', '2026-12-05', {
  kind: 'loan-payment',
  loanId: 'loan-1',
  categoryId: 'cat-bank' as CategoryId,
  amount: 88000 as Entry['amount'],
  loanInterestAmount: 4667 as Entry['amount'],
});

let client: DbClient;
afterEach(async () => {
  await client.close();
});

/** "Loan entries" on, so both parts of the payment count. */
const both = testBudget({ id: 'b1' as BudgetId, countLoanEntries: true });
/** Excludes the interest Category, so only the Loan part counts. */
const loanPartOnly = testBudget({
  id: 'b1' as BudgetId,
  countLoanEntries: true,
  excludedCategoryIds: ['cat-bank' as CategoryId],
});

async function listed(
  budget: Budget,
  over: Partial<EntryFilter>,
  entries: readonly Entry[] = [PAYMENT, made('plain', '2026-11-30')],
): Promise<string[]> {
  client = await openLedger(entries);
  const context = { ...scopeOnlyContext({ kind: 'one', bookId: HOME_BOOK_ID }), budgets: [budget] };
  const page = await listFilteredPage(client, { ...EMPTY_FILTER, ...over }, context, null);
  return page.entries.map((e) => e.id as string);
}

describe('the "Budget" filter and a loan payment with interest (stories 72, 73)', () => {
  it('lists the payment once, though both of its parts count', async () => {
    expect(await listed(both, { budgetIds: [both.id] })).toEqual(['pay', 'plain']);
  });

  it('leaves it out of "No budget" when only its Loan part counts', async () => {
    expect(await listed(loanPartOnly, { noBudget: true })).toEqual([]);
  });
});

describe('"No budget" lists an Entry the Budget does not count, also with an empty field', () => {
  const uncounted = (budget: Budget, entries: readonly Entry[]) =>
    entries.filter((e) => !budgetCounts(budget, e, 'expense', 'realized')).map((e) => e.id);

  it('shows an Entry with no Budget link beside a Manual Budget', async () => {
    const manual = testBudget({ id: 'b1' as BudgetId, kind: 'manual' });
    const entries = [
      made('no-link', '2026-12-05'),
      made('linked', '2026-12-04', { manualBudgetId: manual.id }),
    ];
    expect(uncounted(manual, entries)).toEqual(['no-link']);
    expect(await listed(manual, { noBudget: true }, entries)).toEqual(['no-link']);
  });

  it('shows an Entry with no Account beside a Budget with an Account list', async () => {
    const accountIds: AccountId[] = [DEFAULT_ACCOUNT_ID];
    const cashOnly = testBudget({ id: 'b1' as BudgetId, accountIds });
    const entries = [
      made('no-account', '2026-12-05', { accountId: null }),
      made('in-cash', '2026-12-04'),
    ];
    expect(uncounted(cashOnly, entries)).toEqual(['no-account']);
    expect(await listed(cashOnly, { noBudget: true }, entries)).toEqual(['no-account']);
  });
});
