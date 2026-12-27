import type { Statement } from '@/db';
import { bookSeed, entrySeed, loanRow, loanStatement, testBook, testLoan } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import {
  ALL_BOOKS_SCOPE,
  type BookId,
  type BookScope,
  type BudgetId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  EMPTY_FILTER,
  type Entry,
  filterFromSearch,
  HOME_BOOK_ID,
  type LoanId,
} from '@/domain';
import { mockMediaWidth } from '@/test/mock-media-width';
import { screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { dec } from './helpers/ledger-seed';
import { ONBOARDED } from './helpers/render-app';
import { endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';
import { TAX_ON } from './helpers/tax-entry-seed';
import { HALF, huge } from './helpers/too-large-data';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SHOP = testBook({ id: 'shop' as BookId, name: 'Beta Shop' });
/** A second business Book, so that the top bar offers each one by itself. */
const SALON = bookSeed([testBook({ id: 'salon' as BookId, name: 'Salon', sortOrder: 2 })]);
const HOME: BookScope = { kind: 'one', bookId: HOME_BOOK_ID };
const AT_SHOP: BookScope = { kind: 'one', bookId: SHOP.id };
const BIG = ['big-a', 'big-b'].map((id) => ({ ...huge(id), bookId: SHOP.id, taxAmount: HALF }));

/** A small Entry in Home, and the large ones in the Shop. */
const seedOf = (entries: readonly Entry[], shop = SHOP, more: readonly Statement[] = []) => [
  ...ONBOARDED,
  TAX_ON,
  ...bookSeed([shop]),
  ...more,
  ...entrySeed([dec('Coffee', '2026-12-03'), ...entries]),
];
const FOOD = budgetStatement(
  testBudget({
    id: 'food' as BudgetId,
    name: 'Food',
    bookId: SHOP.id,
    startDate: '2026-10-01' as CivilDate,
  }),
);

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(endSummaryDay);

function open(path: string, scope: BookScope, seed: readonly Statement[] = seedOf(BIG)) {
  useBookScopeStore.setState({ scope });
  return openSummary(path, seed);
}

/** Presses the first notice's link, then waits until a large amount leads the list. */
async function pressLargest(user: UserEvent, nth = 0) {
  const links = await screen.findAllByRole('link', { name: 'Show largest amounts' });
  const link = links[nth];
  if (link === undefined) throw new Error('no link');
  await user.click(link);
  await waitFor(() => {
    const rows = within(screen.getByRole('main')).getAllByRole('button', { name: /big-|Coffee/ });
    expect(rows[0]).toHaveAccessibleName(/big-/);
  });
}
const topBar = () => useBookScopeStore.getState().scope;

describe('Show largest amounts, with the top bar on a Book without them', () => {
  it.each([
    ['Overview', '/overview'],
    ['Accounts', '/accounts'],
    ['Account details', `/accounts/${DEFAULT_ACCOUNT_ID}?period=all`],
    ['the Monthly Ledger of one Account', `/reports/ledger/${DEFAULT_ACCOUNT_ID}?month=2026-12`],
    ['Account Year', '/reports/account-year'],
    ['the Tax Report', '/reports/tax?period=2026-Q4&book=all'],
    ['a Budget', '/plan/budgets/food'],
    ['the Custom Report list', '/reports/custom?period=rp-this-month&view=list'],
    ['the Custom Report Breakdown', '/reports/custom?period=rp-this-month&view=breakdown'],
    ['the Custom Report Compare', '/reports/custom?period=rp-this-month&view=compare'],
    ['the Custom Report Trend', '/reports/custom?period=rp-this-month&view=trend'],
  ])('%s opens every Book', async (_name, path) => {
    const { user } = open(path, HOME, seedOf(BIG, SHOP, [FOOD]));
    await pressLargest(user);
    expect(topBar()).toEqual(ALL_BOOKS_SCOPE);
  });

  it.each([
    ['Account details', `/accounts/${DEFAULT_ACCOUNT_ID}?period=all`],
    ['Account Year', '/reports/account-year'],
  ])('%s keeps its Account and no dates', async (_name, path) => {
    const { user, router } = open(path, HOME);
    await pressLargest(user);
    const filter = filterFromSearch(router.state.location.search);
    expect({ ...EMPTY_FILTER, ...filter }).toEqual({
      ...EMPTY_FILTER,
      accountIds: [DEFAULT_ACCOUNT_ID],
      sort: 'largest',
    });
  });

  it('the second card of a Budget opens every Book too', async () => {
    const { user } = open('/plan/budgets/food', HOME, seedOf(BIG, SHOP, [FOOD]));
    await waitFor(() => {
      expect(screen.getAllByRole('link', { name: 'Show largest amounts' })).toHaveLength(2);
    });
    await pressLargest(user, 1);
    expect(topBar()).toEqual(ALL_BOOKS_SCOPE);
  });

  it('the Monthly Ledger switched to the business Book opens that Book', async () => {
    const { user } = open('/reports?month=2026-12', HOME);
    const main = within(await screen.findByRole('main'));
    const books = within(await main.findByRole('radiogroup', { name: 'Book' }));
    await user.click(books.getByRole('radio', { name: 'Beta Shop' }));
    await pressLargest(user);
    expect(topBar()).toEqual({ kind: 'all-except', bookId: HOME_BOOK_ID });
  });

  it.each([
    ['the Monthly Ledger', '/reports?month=2026-12'],
    ['the Category tab', '/reports/category'],
  ])('%s opens the Books it was switched to', async (_name, path) => {
    const { user } = open(path, HOME);
    const main = within(await screen.findByRole('main'));
    const books = within(await main.findByRole('radiogroup', { name: 'Book' }));
    const [all] = books.getAllByRole('radio');
    if (all === undefined) throw new Error('no Books');
    await user.click(all);
    await pressLargest(user);
    expect(topBar()).toEqual(ALL_BOOKS_SCOPE);
  });

  it('the Tax Report of one Book opens that Book', async () => {
    const { user } = open('/reports/tax?period=2026-Q4&book=shop', HOME, seedOf(BIG, SHOP, SALON));
    await pressLargest(user);
    expect(topBar()).toEqual(AT_SHOP);
  });

  it('falls back to every Book when the only business Book is archived', async () => {
    const archived = { sql: "UPDATE books SET is_archived = 1 WHERE id = 'shop'", params: [] };
    const seed = [...seedOf(BIG), archived];
    const { user } = open('/reports/tax?period=2026-Q4&book=business', HOME, seed);
    await pressLargest(user);
    expect(topBar()).toEqual(ALL_BOOKS_SCOPE);
  });
});

describe('Show largest amounts on Summary', () => {
  const lent = ['Sam', 'Ann'].map((name) => ({
    loan: loanStatement(testLoan({ id: name as LoanId, name, bookId: SHOP.id })),
    row: loanRow(`big-${name}`, name as LoanId, 'loan-principal', HALF, {
      title: `big-${name}`,
      bookId: SHOP.id,
      occurredOn: '2026-03-01' as CivilDate,
    }),
  }));
  const LOANS = seedOf(
    lent.map((l) => l.row),
    SHOP,
    [...SALON, ...lent.map((l) => l.loan)],
  );

  it.each([
    [
      'keeps the dates for a figure of the period',
      seedOf(BIG, SHOP, SALON),
      '2026-12-01',
      '2026-12-31',
    ],
    ['leaves the dates out for a Loan older than the period', LOANS, null, null],
  ])('%s, and keeps the Book', async (_name, seed, from, to) => {
    const { user, router } = open('/reports/summary', AT_SHOP, seed);
    await pressLargest(user);
    expect(topBar()).toEqual(AT_SHOP);
    const search = new URLSearchParams(router.state.location.search);
    expect([search.get('from'), search.get('to')]).toEqual([from, to]);
  });
});
