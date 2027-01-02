/**
 * Business Costs in bulk change, the Loan editor, a payment with interest and Forgive, with and
 * without a business Book (R22, R23, #987). Today is 2 January 2027.
 */
import type { Statement } from '@/db';
import { entrySeed, loanRow, loanStatement, testEntry, testLoan } from '@/db/testing';
import { type BookId, type CategoryId, HOME_BOOK_ID, type Loan, type LoanId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  BUSINESS,
  inMore,
  ofBusiness,
  searched,
  USUAL,
  WITHOUT_BUSINESS,
} from './helpers/business-costs';
import {
  type App,
  choice,
  FULL_PERSON,
  onToday,
  openApp,
  STUDIO,
  used,
  WITH_STUDIO,
} from './helpers/category-picker';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const LOAN = 'l1' as LoanId;
const INTEREST = 'Count interest and fees under';

/** A Loan of 1,000.00 in `book`. */
const loanSeed = (book: BookId, over: Partial<Loan>): Statement[] => [
  loanStatement(testLoan({ id: LOAN, name: 'Loan to Sam', bookId: book, ...over })),
  ...entrySeed([loanRow('p1', LOAN, 'loan-principal', 100000, { bookId: book })]),
];
const PURCHASE = { direction: 'borrowed' } as const;
const TO_ACCOUNT = {
  direction: 'borrowed',
  startMode: 'account',
  accountId: 'default' as Loan['accountId'],
} as const;

const titled = async (name: string) => {
  const form = await screen.findByRole('dialog', { name });
  await within(form).findByRole('searchbox', { name: 'Search categories' });
  return form;
};

interface Form {
  form: string;
  path: string;
  label: string;
  seed: (book: BookId) => Statement[];
  open: (app: App) => Promise<HTMLElement>;
}

const FORMS: readonly Form[] = [
  {
    form: 'bulk change',
    path: '/entries',
    label: 'Category',
    seed: (book) => entrySeed([testEntry({ title: 'Costco run', bookId: book })]),
    open: async (app) => {
      await app.user.click(await screen.findByRole('checkbox', { name: 'Select Costco run' }));
      await app.user.click(await screen.findByRole('button', { name: 'Category' }));
      return titled('Change category · 1 of 1');
    },
  },
  {
    form: 'the Loan editor, Category',
    path: '/plan/loans/l1/edit',
    label: 'Category',
    seed: (book) => loanSeed(book, PURCHASE),
    open: () => titled('Edit loan'),
  },
  {
    form: 'the Loan editor, interest Category',
    path: '/plan/loans/l1/edit',
    label: INTEREST,
    seed: (book) => loanSeed(book, TO_ACCOUNT),
    open: () => titled('Edit loan'),
  },
  {
    form: 'a loan payment with interest',
    path: '/plan/loans/l1',
    label: INTEREST,
    seed: (book) => loanSeed(book, TO_ACCOUNT),
    open: async (app) => {
      await app.user.click(await screen.findByRole('button', { name: 'Record Payment' }));
      const form = await screen.findByRole('dialog', { name: 'Pay loan' });
      await app.user.type(await within(form).findByLabelText('Amount'), '50');
      await app.user.type(within(form).getByLabelText('Interest or fees in this payment'), '5');
      return titled('Pay loan');
    },
  },
  {
    form: 'Forgive with "Count as expense"',
    path: '/plan/loans/l1',
    label: 'Category',
    seed: (book) => loanSeed(book, { direction: 'lent' }),
    open: async (app) => {
      await app.user.click(await screen.findByRole('button', { name: 'Forgive remaining' }));
      const form = await screen.findByRole('dialog', { name: 'Forgive remaining' });
      await app.user.click(within(form).getByRole('radio', { name: 'Count as expense' }));
      return titled('Forgive remaining');
    },
  },
];

async function openForm({ path, seed, open, label }: Form, book: BookId, extra: Statement[]) {
  const app = openApp(path, [...FULL_PERSON, ...extra, ...seed(book)]);
  const place = await open(app);
  return { app, place, category: choice(place, label) };
}

describe.each(FORMS)('$form', (row) => {
  it('has Business Costs nowhere without a business Book, though it is the most used (R22)', async () => {
    const { app, place, category } = await openForm(row, HOME_BOOK_ID, used(BUSINESS, 5));
    expect(category.shown()).toEqual(USUAL);
    expect(await inMore(app.user, place)).toEqual(WITHOUT_BUSINESS);
    expect(ofBusiness(await searched(app.user, category, 'business costs'))).toEqual([]);
    expect(ofBusiness(await searched(app.user, category, 'advertising'))).toEqual([]);
    expect(await searched(app.user, category, 'dentist')).toContain('Dentist, in Health');
  });

  it('has Business Costs in "More" and the search with the Book Studio, beside the usual first choices (R22, R23)', async () => {
    const { app, place, category } = await openForm(row, STUDIO, [...WITH_STUDIO]);
    expect(category.shown()).toEqual(USUAL);
    expect(await inMore(app.user, place)).toContain('Business Costs');
    expect(await searched(app.user, category, 'business costs')).toContain('Business Costs');
    expect(await searched(app.user, category, 'advertising')).toContain(
      'Advertising, in Business Costs',
    );
  });
});

describe('a Loan stored with Business Costs, without a business Book', () => {
  it('shows it, and keeps it when the name is changed, also after a Reload (R22)', async () => {
    const app = openApp('/plan/loans/l1/edit', [
      ...FULL_PERSON,
      ...loanSeed(HOME_BOOK_ID, { ...PURCHASE, countedCategoryId: BUSINESS as CategoryId }),
    ]);
    const form = await titled('Edit loan');
    expect(choice(form).chosen()).toEqual(['Business Costs']);
    await app.user.type(within(form).getByDisplayValue('Loan to Sam'), ' B');
    await app.user.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await app.query('SELECT name, counted_category_id FROM loans')).toEqual([
        { name: 'Loan to Sam B', counted_category_id: BUSINESS },
      ]);
    });
    app.reload('/plan/loans/l1/edit');
    expect(choice(await titled('Edit loan')).chosen()).toEqual(['Business Costs']);
  });
});
