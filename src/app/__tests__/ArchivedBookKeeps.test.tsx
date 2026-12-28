import type { Statement } from '@/db';
import { createEntryStatement } from '@/db/repositories/entries-repository';
import {
  accountStatement,
  bookSeed,
  loanStatement,
  testAccount,
  testBook,
  testLoan,
} from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import {
  type AccountId,
  BOOK_REFUSED_TEXT,
  type BookId,
  type BudgetId,
  type CategoryId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type DeleteTarget,
  type LoanId,
  type MinorUnits,
} from '@/domain';
import { focusManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { entryTarget, itemRow, lunch, NOW, renderBin, transferTarget } from './helpers/bin-app';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const OLD = 'old' as BookId;
/** The Book as it is after it was archived; what was deleted before still names it. */
const ARCHIVED = [
  ...bookSeed([
    testBook({ id: OLD, name: 'Old Shop' }),
    testBook({ id: 'shop' as BookId, name: 'Shop' }),
  ]),
  { sql: "UPDATE books SET is_archived = 1 WHERE id = 'old'" },
];
const loan = testLoan({
  id: 'l1' as LoanId,
  name: 'Loan to Sam',
  bookId: OLD,
  countedCategoryId: 'cat-transport' as CategoryId,
});
const principal = lunch('p', {
  kind: 'loan-principal',
  loanId: loan.id,
  accountId: null,
  categoryId: null,
  bookId: OLD,
  amount: 50000 as MinorUnits,
  occurredOn: '2026-12-01' as CivilDate,
});
const inOld = lunch('a', { bookId: OLD });
const LOAN_SEED = [loanStatement(loan), createEntryStatement(principal)];

/** The app on ordinary data, with the archived Book. */
function open(path: string, seed: readonly Statement[]) {
  const opened: Awaited<ReturnType<ReturnType<typeof memoryStart>>>[] = [];
  const base = memoryStart([...ONBOARDED, ...ARCHIVED, ...seed]);
  const start = async () => {
    const result = await base();
    opened.push(result);
    return result;
  };
  renderApp({ path, start });
  const rows = async (sql: string) => {
    const [first] = opened;
    return first?.kind === 'ready' ? first.database.client.query(sql) : [];
  };
  return { user: userEvent.setup(), rows };
}

describe('Restore into a Book archived after the delete', () => {
  const transfer = transferTarget('Chequing', 'Cash', 'chq', 'default');
  const [out, into] = transfer.halves;
  const moved: DeleteTarget = {
    ...transfer,
    halves: [
      { ...out, bookId: OLD },
      { ...into, bookId: OLD },
    ],
  };
  const deletedLoan: DeleteTarget = { type: 'loan', loan, entries: [principal] };

  it.each([
    ['Lunch a', entryTarget(inOld), 'Entry restored', ['a'], []],
    ['Chequing → Cash', moved, 'Transfer restored', ['Cash-in', 'Chequing-out'], []],
    ['Loan to Sam', deletedLoan, 'Loan restored', ['p'], LOAN_SEED],
  ])('brings back "%s" in that Book', async (title, target, toast, ids, seed) => {
    const { user, rows } = renderBin(
      [{ group: 'g', at: NOW - 1000, targets: [target] }],
      [...ARCHIVED, ...seed],
    );
    await user.click(within(await itemRow(title)).getByRole('button', { name: 'Restore' }));
    expect(await screen.findByText(toast)).toBeVisible();
    expect(await rows('SELECT id, book_id AS b FROM entries ORDER BY id')).toEqual(
      ids.map((id) => ({ id, b: OLD })),
    );
    expect(await rows('SELECT id FROM recently_deleted')).toEqual([]);
  });

  it('brings back a Loan payment without its Loan', async () => {
    const payment = lunch('m', {
      kind: 'loan-payment',
      loanId: loan.id,
      accountId: DEFAULT_ACCOUNT_ID,
      bookId: OLD,
    });
    const { user, rows } = renderBin(
      [
        { group: 'e', at: NOW - 2000, targets: [entryTarget(payment)] },
        { group: 'l', at: NOW - 1000, targets: [deletedLoan] },
      ],
      [...ARCHIVED, ...LOAN_SEED],
    );
    await user.click(within(await itemRow('Lunch m')).getByRole('button', { name: 'Restore' }));
    await user.click(await screen.findByRole('button', { name: 'Restore without loan' }));
    expect(await screen.findByText('Entry restored')).toBeVisible();
    expect(await rows('SELECT kind AS k, book_id AS b FROM entries')).toEqual([
      { k: 'standard', b: OLD },
    ]);
  });
});

describe('what is already in an archived Book', () => {
  it('an Entry can be changed, deleted and brought back with Undo', async () => {
    const { user, rows } = open('/entries/a', [createEntryStatement(inOld)]);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    const title = await within(dialog).findByLabelText('Title (optional)');
    await user.clear(title);
    await user.type(title, 'Late lunch');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await user.click(await screen.findByRole('checkbox', { name: /Late lunch/ }));
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await rows('SELECT title, book_id AS b FROM entries')).toEqual([
        { title: 'Late lunch', b: OLD },
      ]);
    });
  });

  it('a Loan still takes a payment from its page', async () => {
    const { user, rows } = open('/plan/loans/l1', LOAN_SEED);
    await user.click(await screen.findByRole('button', { name: 'Record Payment' }));
    const dialog = await screen.findByRole('dialog', { name: 'Collect payment' });
    await user.type(await within(dialog).findByLabelText('Amount'), '25');
    await user.click(within(dialog).getByRole('button', { name: 'Collect' }));
    expect(await screen.findByText('Payment recorded')).toBeVisible();
    expect(await rows("SELECT book_id AS b FROM entries WHERE kind = 'loan-payment'")).toEqual([
      { b: OLD },
    ]);
  });

  it('New Entry from its Budget saves in the normal Book', async () => {
    const { user, rows } = open('/plan/budgets/b1', [
      budgetStatement(
        testBudget({
          id: 'b1' as BudgetId,
          name: 'Stand',
          bookId: OLD,
          startDate: '2026-12-01' as CivilDate,
        }),
      ),
    ]);
    await user.click(await screen.findByRole('link', { name: 'New Entry' }));
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    await user.type(await within(dialog).findByLabelText('Amount'), '12');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await rows('SELECT book_id AS b FROM entries')).toEqual([{ b: 'home' }]);
    });
  });
});

describe('a Book archived while the form is open', () => {
  const chequing = accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' }));

  /** Opens the form, picks the Book "Shop" in each named picker, then archives it. */
  async function openThenArchive(path: string, pickers: readonly string[]) {
    const { user, rows } = open(path, [chequing]);
    const field = (name: string) => screen.findByRole('combobox', { name });
    const pick = async (name: string, option: string | RegExp) => {
      await user.click(await field(name));
      await user.click(await screen.findByRole('option', { name: option }));
    };
    for (const name of pickers) await pick(name, 'Shop');
    await user.type(screen.getByLabelText('Amount'), '12');
    await rows("UPDATE books SET is_archived = 1 WHERE id = 'shop'");
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    for (const name of pickers) {
      await waitFor(async () => {
        expect(await field(name)).toHaveTextContent('Shop · Archived');
      });
    }
    const save = () => user.click(screen.getByRole('button', { name: 'Save' }));
    return { user, rows, field, pick, save };
  }

  it('Save goes to Book, and the reason leaves with a new Account or Book', async () => {
    const { user, rows, field, pick, save } = await openThenArchive('/entries/new', ['Book']);
    await user.click(screen.getByRole('button', { name: 'Groceries' }));
    await save();
    expect(await field('Book')).toHaveFocus();
    expect(await field('Book')).toHaveAccessibleDescription(BOOK_REFUSED_TEXT);
    await pick('Account', /Chequing/);
    expect(screen.queryByText(BOOK_REFUSED_TEXT)).not.toBeInTheDocument();
    await save();
    expect(await field('Book')).toHaveAccessibleDescription(BOOK_REFUSED_TEXT);
    expect(await rows('SELECT id FROM entries')).toEqual([]);
    await pick('Book', 'Home');
    expect(screen.queryByText(BOOK_REFUSED_TEXT)).not.toBeInTheDocument();
    await save();
    await waitFor(async () => {
      expect(await rows('SELECT book_id AS b FROM entries')).toEqual([{ b: 'home' }]);
    });
  });

  it.each([['From Book'], ['To Book']])('Save of a Transfer goes to %s', async (name) => {
    const { rows, field, pick, save } = await openThenArchive('/entries/new?mode=transfer', [name]);
    await pick('To', /Chequing/);
    await save();
    expect(await field(name)).toHaveFocus();
    expect(await field(name)).toHaveAccessibleDescription(BOOK_REFUSED_TEXT);
    expect(await rows('SELECT id FROM entries')).toEqual([]);
  });
});
