import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  categorySeed,
  entrySeed,
  loanRow,
  loanStatement,
  testCategory,
  testEntry,
  testLoan,
} from '@/db/testing';
import type * as Writes from '@/db/repositories/loan-writes-repository';
import {
  type CategoryId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type EntryId,
  type LoanId,
  type MinorUnits,
} from '@/domain';

import { openFiled } from './helpers/filed-app';
import { openKeptApp } from './helpers/kept-app';
import { CATALOG, INCOME, savedLoan } from './helpers/loan-editor-setup';
import { ONBOARDED } from './helpers/render-app';
import { startClock } from './helpers/schedule-app';
import { SHOP, taxSeed } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

/** How often the save read the Loan's paid rows. */
const paidReads = vi.hoisted(() => ({ calls: 0 }));
vi.mock('@/db/repositories/loan-writes-repository', async (original) => {
  const real = await original<typeof Writes>();
  return {
    ...real,
    readLoanPaidRows: (...args: Parameters<typeof real.readLoanPaidRows>) => {
      paidReads.calls += 1;
      return real.readLoanPaidRows(...args);
    },
  };
});
vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock); // today is 2026-12-12
afterEach(() => {
  paidReads.calls = 0;
  vi.useRealTimers();
});

const TITLE = 'Change a filed return?';
/** A counted Category whose Kind was switched to Expense after the payments came in. */
const SWITCHED = testCategory({ id: 'cat-old' as CategoryId, name: 'Old share', kind: 'expense' });

const EDITOR = '/plan/loans/loan-1/edit';

/** A payment received on the Loan, by default in the filed quarter. */
const payment = (id: string, counted: CategoryId, occurredOn = '2026-08-10') =>
  testEntry({
    id: id as EntryId,
    kind: 'loan-payment',
    loanId: 'loan-1',
    bookId: SHOP.id,
    direction: 'inflow',
    categoryId: counted,
    amount: 1000 as MinorUnits,
    occurredOn: occurredOn as CivilDate,
  });

/** A Lent Loan of the Shop with two payments received in the filed quarter, counted under `counted`. */
const filedLoan = (counted: CategoryId) =>
  taxSeed(
    taxFiling('q3'),
    ...CATALOG,
    ...categorySeed([SWITCHED]),
    ...savedLoan({ bookId: SHOP.id, countedCategoryId: counted }),
    ...entrySeed([payment('pay-1', counted), payment('pay-2', counted)]),
  );

function open(counted: CategoryId) {
  const app = openFiled(EDITOR, filedLoan(counted));
  const counts = async () =>
    (
      await app.rows<{ category_id: string }>(
        "SELECT category_id FROM entries WHERE kind = 'loan-payment' ORDER BY id",
      )
    ).map((row) => row.category_id);
  const editor = async () => {
    const found = await screen.findByRole('dialog', { name: 'Edit loan' });
    await screen.findByDisplayValue('Loan to Sam');
    return found;
  };
  return { ...app, counts, editor };
}

/** Picks "Gifts back" and saves. */
async function recount(app: ReturnType<typeof open>) {
  const editor = await app.editor();
  await app.user.click(within(editor).getByRole('button', { name: 'Gifts back' }));
  await app.user.click(within(editor).getByRole('button', { name: /^Save$/ }));
  return editor;
}

describe('a new counted Category that moves payments of a filed period (story 167)', () => {
  it('asks once for all of them; "Go back" keeps the editor as it was', async () => {
    const app = open(SWITCHED.id);
    const editor = await recount(app);
    const asked = await screen.findByRole('dialog', { name: TITLE });
    expect(asked).toHaveTextContent('2 entries are dated inside Q3 2026');
    await app.user.click(within(asked).getByRole('button', { name: 'Go back' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
    });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(editor).toBeInTheDocument();
    expect(within(editor).getByRole('button', { name: 'Gifts back' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByText(/Saved\.|Couldn't|try again/)).toBeNull();
    expect(await app.counts()).toEqual(['cat-old', 'cat-old']);

    await app.user.click(within(editor).getByRole('button', { name: /^Save$/ }));
    await app.user.click(await screen.findByRole('button', { name: 'Save anyway' }));
    expect(await screen.findByText('Saved.')).toBeVisible();
    expect(await app.counts()).toEqual(['cat-in2', 'cat-in2']);
  });

  it('asks nothing when the new Category keeps them on the same side', async () => {
    const app = open(INCOME.id);
    await recount(app);
    expect(await screen.findByText('Saved.')).toBeVisible();
    expect(await app.counts()).toEqual(['cat-in2', 'cat-in2']);
    expect(paidReads.calls).toBeGreaterThan(0);
  });

  it('reads no paid rows when the counted Category stays', async () => {
    const app = open(SWITCHED.id);
    const editor = await app.editor();
    const name = within(editor).getByDisplayValue('Loan to Sam');
    await app.user.type(name, ' again');
    await app.user.click(within(editor).getByRole('button', { name: /^Save$/ }));
    expect(await screen.findByText('Saved.')).toBeVisible();
    expect(paidReads.calls).toBe(0);
  });
});

it('row 26: a payment that came in while the edit waited follows it, and nothing is asked again', async () => {
  // `openKeptApp` seeds the first start itself.
  const app = await openKeptApp(EDITOR, filedLoan(SWITCHED.id).slice(ONBOARDED.length));
  await screen.findByDisplayValue('Loan to Sam');
  await app.settle();
  const counts = () =>
    app.query("SELECT id, category_id FROM entries WHERE kind = 'loan-payment' ORDER BY id");
  const editor = within(screen.getByRole('dialog', { name: 'Edit loan' }));
  await app.user.click(editor.getByRole('button', { name: 'Gifts back' }));
  app.refuse();
  await app.user.click(editor.getByRole('button', { name: /^Save$/ }));
  await app.user.click(await screen.findByRole('button', { name: 'Save anyway' }));
  await app.settle();
  expect(app.unsaved()).toBe(1);

  await app.meanwhile(entrySeed([payment('pay-3', SWITCHED.id, '2026-12-05')]));
  expect(await counts()).toEqual([
    { id: 'pay-1', category_id: 'cat-old' },
    { id: 'pay-2', category_id: 'cat-old' },
    { id: 'pay-3', category_id: 'cat-old' },
  ]);
  await app.mend();
  await waitFor(async () => {
    expect(await counts()).toEqual([
      { id: 'pay-1', category_id: 'cat-in2' },
      { id: 'pay-2', category_id: 'cat-in2' },
      { id: 'pay-3', category_id: 'cat-in2' },
    ]);
  });
  await app.settle();
  expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
  expect(app.unsaved()).toBe(0);
});

describe('interest of a payment of a filed period, in the Entry editor (stories 77, 78)', () => {
  const FIELD = 'Interest or fees in this payment';

  /** The editor on a 880.00 payment of 10 Aug, with `interest` stored. */
  async function openPaymentWith(interest: number | null) {
    const app = openFiled(
      '/entries/pay-1',
      taxSeed(
        taxFiling('q3'),
        loanStatement(
          testLoan({
            bookId: SHOP.id,
            direction: 'borrowed',
            startMode: 'account',
            accountId: DEFAULT_ACCOUNT_ID,
            interestCategoryId: 'cat-other-expense' as CategoryId,
          }),
        ),
        ...entrySeed([
          loanRow('p0', 'loan-1' as LoanId, 'loan-principal', 100000, {
            bookId: SHOP.id,
            direction: 'inflow',
            occurredOn: '2026-07-01' as CivilDate,
          }),
          testEntry({
            id: 'pay-1' as EntryId,
            title: 'Repayment',
            kind: 'loan-payment',
            loanId: 'loan-1',
            bookId: SHOP.id,
            categoryId: interest === null ? null : ('cat-other-expense' as CategoryId),
            amount: 88000 as MinorUnits,
            loanInterestAmount: interest as MinorUnits | null,
            occurredOn: '2026-08-10' as CivilDate,
          }),
        ]),
      ),
    );
    const editor = within(await screen.findByRole('dialog', { name: 'Edit entry' }));
    await editor.findByLabelText('Amount');
    const stored = () =>
      app.rows("SELECT title, loan_interest_amount AS interest FROM entries WHERE id = 'pay-1'");
    const save = () => app.user.click(editor.getByRole('button', { name: 'Save' }));
    return { ...app, editor, stored, save };
  }

  it.each([
    ['added', null, '46.67', 4667],
    ['changed', 4667, '50', 5000],
    ['removed', 4667, '0', null],
  ])('asks when it is %s, and only then writes', async (_, before, typed, after) => {
    const app = await openPaymentWith(before);
    const field = await app.editor.findByLabelText(FIELD);
    await app.user.clear(field);
    await app.user.type(field, typed);
    await app.save();
    const asked = await screen.findByRole('dialog', { name: TITLE });
    expect(await app.stored()).toEqual([{ title: 'Repayment', interest: before }]);
    await app.user.click(within(asked).getByRole('button', { name: 'Save anyway' }));
    await waitFor(async () => {
      expect(await app.stored()).toEqual([{ title: 'Repayment', interest: after }]);
    });
  });

  it.each([
    ['only the title of a payment with interest', 4667],
    ['a payment without interest', null],
  ])('asks nothing for %s', async (_, before) => {
    const app = await openPaymentWith(before);
    const title = app.editor.getByDisplayValue('Repayment');
    await app.user.clear(title);
    await app.user.type(title, 'August');
    await app.save();
    await waitFor(async () => {
      expect(await app.stored()).toEqual([{ title: 'August', interest: before }]);
    });
    expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
  });
});

describe('the Loan editor dialog', () => {
  it('keeps its width with a long Book name', async () => {
    const app = open(INCOME.id);
    expect(await app.editor()).toHaveClass('grid-cols-1');
  });
});
