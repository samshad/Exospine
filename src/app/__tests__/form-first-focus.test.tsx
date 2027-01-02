/** Where the focus is once the fields of a form with a Category choice are there (#987). */
import type { Statement } from '@/db';
import {
  accountStatement,
  entrySeed,
  loanStatement,
  testAccount,
  testEntry,
  testLoan,
  testTransfer,
} from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { AccountId, CategoryId, EntryId, GoalId, LoanId } from '@/domain';
import { act, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { onToday } from './helpers/category-picker';
import { openCounting } from './helpers/held-count';
import { loanRow } from './helpers/loan-seed';
import { ONBOARDED } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const LOAN = 'l1' as LoanId;
const STORED: readonly Statement[] = [
  ...ONBOARDED,
  accountStatement(testAccount({ id: 'sav' as AccountId, name: 'Savings', sortOrder: 6 })),
  ...entrySeed([
    testEntry({ id: 'lunch' as EntryId, title: 'Lunch' }),
    testEntry({
      id: 'wages' as EntryId,
      title: 'Wages',
      direction: 'inflow',
      categoryId: 'cat-salary' as CategoryId,
    }),
    ...testTransfer('move', 'default' as AccountId, 'sav' as AccountId),
  ]),
  loanStatement(testLoan({ id: LOAN, countedCategoryId: 'cat-transport' as CategoryId })),
  ...entrySeed([loanRow('p1', LOAN, 'loan-principal', 100000)]),
  goalStatement(testGoal({ id: 'g1' as GoalId, name: 'Trip' })),
];

type Role = 'tab' | 'textbox' | 'combobox' | 'radio';
interface Row {
  form: string;
  path: string;
  /** The button of the page that opens the dialog. */
  press?: string;
  dialog?: string;
  role: Role;
  focused: string;
  /** Whether the fields wait for the count. */
  waits: boolean;
}

const ROWS: readonly Row[] = [
  {
    form: 'a new Expense',
    path: '/entries/new',
    dialog: 'New entry',
    role: 'tab',
    focused: 'Expense',
    waits: true,
  },
  {
    form: 'a stored Expense',
    path: '/entries/lunch',
    dialog: 'Edit entry',
    role: 'tab',
    focused: 'Expense',
    waits: true,
  },
  {
    form: 'a stored Income',
    path: '/entries/wages',
    dialog: 'Edit entry',
    role: 'tab',
    focused: 'Income',
    waits: true,
  },
  {
    form: 'a new Transfer',
    path: '/entries/new?mode=transfer&from=default',
    dialog: 'New entry',
    role: 'tab',
    focused: 'Transfer',
    waits: false,
  },
  {
    form: 'a stored Transfer',
    path: '/entries/move-out',
    dialog: 'Edit entry',
    role: 'combobox',
    focused: 'From',
    waits: false,
  },
  {
    form: 'the Loan editor',
    path: '/plan/loans/new',
    role: 'textbox',
    focused: 'Loan name',
    waits: true,
  },
  {
    form: 'a Loan payment',
    path: `/plan/loans/${LOAN}`,
    press: 'Record Payment',
    dialog: 'Collect payment',
    role: 'textbox',
    focused: 'Amount',
    waits: true,
  },
  {
    form: 'Forgive',
    path: `/plan/loans/${LOAN}`,
    press: 'Forgive remaining',
    dialog: 'Forgive remaining',
    role: 'radio',
    focused: "Don't count it",
    waits: false,
  },
  {
    form: 'a recurring contribution',
    path: '/plan/goals/g1',
    press: 'Recurring contribution',
    dialog: 'Recurring contribution',
    role: 'radio',
    focused: 'Transfer',
    waits: false,
  },
];

async function openRow(row: Row, held: boolean) {
  const app = openCounting(row.path, STORED, { held });
  if (row.press !== undefined) {
    await app.user.click(await screen.findByRole('button', { name: row.press }));
  }
  const place = async () =>
    row.dialog === undefined
      ? document.body
      : await screen.findByRole('dialog', { name: row.dialog });
  const target = async () => within(await place()).findByRole(row.role, { name: row.focused });
  return { app, place, target };
}

/** The focus is there, and still there a moment later. */
async function staysFocused(element: HTMLElement) {
  await vi.waitFor(() => {
    expect(element).toHaveFocus();
  });
  await act(() => new Promise<void>((done) => setTimeout(done, 100)));
  expect(element).toHaveFocus();
}

describe.each(ROWS)('the first focus of $form (#987)', (row) => {
  it(`is on "${row.focused}" when the count is not held`, async () => {
    const { target } = await openRow(row, false);

    await staysFocused(await target());
  });

  it(`is on "${row.focused}" when the count answers late`, async () => {
    const { app, place, target } = await openRow(row, true);
    if (row.waits) {
      await vi.waitFor(() => {
        expect(app.waiting()).toBeGreaterThan(0);
      });
      const loading = within(await place());
      expect(loading.queryByRole(row.role, { name: row.focused })).not.toBeInTheDocument();
    } else {
      await staysFocused(await target());
    }

    await app.answer();

    await staysFocused(await target());
  });
});

describe('an Entry form that is still loading (#987)', () => {
  it.each([
    ['a new Entry', '/entries/new', 'New entry'],
    ['a stored Expense', '/entries/lunch', 'Edit entry'],
  ])('keeps the focus where the person moved it, in %s', async (_name, path, dialog) => {
    const app = openCounting(path, STORED);
    await vi.waitFor(() => {
      expect(app.waiting()).toBeGreaterThan(0);
    });
    const form = await screen.findByRole('dialog', { name: dialog });
    const close = within(form).getByRole('button', { name: 'Close editor' });
    for (let step = 0; step < 5 && document.activeElement !== close; step += 1) {
      await app.user.tab();
    }
    expect(close).toHaveFocus();

    await app.answer();

    await within(form).findByRole('searchbox', { name: 'Search categories' });
    await staysFocused(close);
  });
});
