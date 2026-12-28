/** A new Entry linked to a Loan of 100.00 whose save waits, in the real editor: what is stored and what is said. */
import { heldLoanActions } from '@/components/domain/held-loan-actions';
import { WAITING_OF_LOAN } from '@/db/repositories/loan-statements';
import { createLoanStatements } from '@/db/repositories/loan-writes-repository';
import { entrySeed, PAYMENT_CHECK, testEntry, testTransfer } from '@/db/testing';
import { loanStatement, testLoan } from '@/db/testing/loan-fixture';
import {
  type AccountId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type EntryId,
  type LoanId,
  utcMillis,
} from '@/domain';
import {
  lateRefusalText,
  LOAN_UNCHECKED_TEXT,
  PAYMENT_NOT_RECORDED_TEXT,
} from '@/domain/loans/loan-pay-text';
import { REFUSED_WRITE_TEXT } from '@/domain/refused-write';
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE, openKeptApp } from './helpers/kept-app';
import {
  amountField,
  button,
  inEditor,
  type KeptApp,
  press,
  queryEditor,
  typeAmount,
} from './helpers/kept-editor';
import { startClock } from './helpers/schedule-app';

const ADD_ANOTHER = 'Save & add another';
const GENERAL_PROBLEM_TEXT = 'Something is wrong with this entry. Check it and try again.';
const TOO_MUCH = lateRefusalText('above-remaining');
const CAR = testLoan({
  id: 'l-car' as LoanId,
  name: 'Car loan',
  direction: 'borrowed',
  principal: 10000 as never,
  countedCategoryId: 'cat-transport' as never,
});

/** Its one waiting Installment, of all 100.00. */
const DUE = entrySeed([
  testEntry({
    id: 'i1' as EntryId,
    kind: 'loan-payment',
    loanId: 'l-car',
    categoryId: 'cat-transport' as never,
    amount: 10000 as never,
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: '2027-01-20' as CivilDate,
    dueOn: '2027-01-20' as CivilDate,
  }),
]);

let opened: KeptApp | undefined;
// The first load of the lazy Loan code takes longer than `settle` waits.
beforeAll(async () => {
  await import('@/db/hooks/save-linked-entry');
});
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

async function open(loan = CAR, rows = entrySeed([])) {
  const app = await openKeptApp('/entries', [loanStatement(loan), ...rows]);
  opened = app;
  await screen.findByRole('navigation', { name: 'Workspaces' });
  return app;
}

/** A new Entry of `amount` linked to the Loan, not saved yet. */
async function linked(app: KeptApp, amount: string) {
  await app.go('/entries/new');
  await within(await screen.findByRole('dialog', { name: 'New entry' })).findByLabelText('Amount');
  await app.settle();
  await typeAmount(app, amount);
  await app.user.click(button('Groceries'));
  await app.user.click(await inEditor().findByRole('combobox', { name: 'Loan' }));
  await app.user.click(await screen.findByRole('option', { name: 'Car loan' }));
}

const leave = async (app: KeptApp) => {
  await app.user.click(button('Cancel'));
  await app.settle();
};

const stored = async (app: KeptApp, status = 'posted') =>
  (
    await app.query<{ amount: number }>(
      `SELECT amount FROM entries WHERE loan_id = 'l-car' AND status = '${status}' ORDER BY amount`,
    )
  ).map((row) => row.amount);

/** What the Loan still asks for: the principal less its stored payments. */
const leftToPay = async (app: KeptApp) =>
  (
    await app.query<{ rest: number }>(
      `SELECT principal - (SELECT COALESCE(SUM(amount), 0) FROM entries
         WHERE loan_id = 'l-car' AND kind = 'loan-payment' AND status = 'posted') AS rest
       FROM loans WHERE id = 'l-car'`,
    )
  )[0]?.rest;

const times = (text: string) => screen.queryAllByText(text).length;
/** The toast of a Save that closed, and that of "Save & add another". */
const savedSaid = () => times(SAVED_TEXT) + times('Entry saved');

/** 60.00 was kept and its editor left; 50.00 for the same Loan is filled in, so Save waits. */
async function secondWaits(name = 'Save') {
  const app = await open();
  await linked(app, '60');
  app.refuse();
  await press(app);
  await leave(app);
  await linked(app, '50');
  await app.settle();
  expect(button(name)).toBeDisabled();
  expect(inEditor().getByText(KEPT_LINE)).toBeVisible();
  expect(app.unsaved()).toBe(1);
  return app;
}

describe('A linked save waits for the kept one of the same Loan', () => {
  it.each(['Save', ADD_ANOTHER])(
    '%s comes on by itself, keeps what was typed, and a smaller amount saves',
    async (name) => {
      const app = await secondWaits(name);
      await app.mend();
      expect(await stored(app)).toEqual([6000]);
      expect(button(name)).toBeEnabled();
      expect(amountField()).toHaveValue('50');
      expect(inEditor().getByRole('combobox', { name: 'Loan' })).toHaveTextContent('Car loan');
      // It no longer fits what is left: the form says so and stores nothing.
      await press(app, name);
      expect(await stored(app)).toEqual([6000]);
      expect(amountField()).toHaveValue('50');

      await typeAmount(app, '40');
      await press(app, name);
      expect(await stored(app)).toEqual([4000, 6000]);
      expect(savedSaid()).toBe(2);
      if (name === 'Save') expect(queryEditor()).toBeNull();
      else expect(amountField()).toHaveValue('');
    },
  );

  it('left before it could be saved: only the first is stored and said', async () => {
    const app = await secondWaits();
    await leave(app);
    await app.mend();
    await app.retry();
    expect(await stored(app)).toEqual([6000]);
    expect(times(TOO_MUCH)).toBe(0);
    expect(savedSaid()).toBe(1);
    expect(app.unsaved()).toBe(0);
  });
});

it('The answer is lost: one row, one "Entry saved", nothing unsaved', async () => {
  const app = await open();
  // With its own row counted, only 40.00 would be left for it.
  await linked(app, '60');
  app.loseAnswer();
  await press(app);
  await app.retry();
  expect(await stored(app)).toEqual([6000]);
  expect(queryEditor()).toBeNull();
  expect(savedSaid()).toBe(1);
  expect(app.unsaved()).toBe(0);
  expect(app.unsavedAtNextStart()).toBe('0');
});

it('Storage refuses, then recovers: row, interest, Category, the Loan and Installments together', async () => {
  let count = 0;
  const car = testLoan({
    ...CAR,
    principal: 1_000_000 as never,
    startMode: 'account',
    accountId: DEFAULT_ACCOUNT_ID,
    countedCategoryId: null,
    planKind: 'installments',
    installmentCount: 12,
    intervalCount: 1,
    intervalUnit: 'monthly',
    firstDueDate: '2027-01-05' as CivilDate,
  });
  const app = await openKeptApp(
    '/entries',
    createLoanStatements(
      car,
      '2026-11-01' as CivilDate,
      () => `i${String((count += 1))}` as EntryId,
      utcMillis(1),
    ),
  );
  opened = app;
  await screen.findByRole('navigation', { name: 'Workspaces' });
  await linked(app, '880');
  await app.user.type(inEditor().getByLabelText('Interest or fees in this payment'), '46.67');
  await app.user.click(
    within(inEditor().getByRole('group', { name: 'Count interest and fees under' })).getByRole(
      'button',
      { name: 'Transport' },
    ),
  );
  const all = () =>
    app.query(
      `SELECT
        (SELECT COUNT(*) FROM entries WHERE kind = 'loan-payment' AND status = 'posted') AS paid,
        (SELECT loan_interest_amount FROM entries
          WHERE kind = 'loan-payment' AND status = 'posted') AS interest,
        (SELECT category_id FROM entries
          WHERE kind = 'loan-payment' AND status = 'posted') AS category,
        (SELECT interest_category_id FROM loans) AS loan,
        (SELECT COUNT(*) FROM entries WHERE status = 'scheduled') AS waiting`,
    );
  app.refuse();
  await press(app);
  expect(await all()).toEqual([
    { paid: 0, interest: null, category: null, loan: null, waiting: 12 },
  ]);
  expect(inEditor().getByText(KEPT_LINE)).toBeVisible();
  expect(inEditor().getByLabelText('Interest or fees in this payment')).toHaveValue('46.67');
  await app.mend();
  expect(await all()).toEqual([
    { paid: 1, interest: 4667, category: 'cat-transport', loan: 'cat-transport', waiting: 11 },
  ]);
});

it('Refused while the press is open: the editor says so and keeps what was typed', async () => {
  const app = await open();
  await linked(app, '60');
  // Archived right before the write, so the guard holds it back.
  app.changeBefore({ sql: 'UPDATE loans SET is_archived = 1, updated_at = updated_at + 1' });
  await press(app);
  expect(await stored(app)).toEqual([]);
  expect(inEditor().getByText(GENERAL_PROBLEM_TEXT)).toHaveAttribute('role', 'alert');
  expect(amountField()).toHaveValue('60');
  expect(savedSaid()).toBe(0);
});

it('Another currency by then: the open editor says that it was not recorded', async () => {
  const app = await open();
  await linked(app, '60');
  app.changeBefore({ sql: "UPDATE loans SET currency = 'USD', updated_at = updated_at + 1" });
  await press(app);
  expect(await stored(app)).toEqual([]);
  expect(inEditor().getByText(PAYMENT_NOT_RECORDED_TEXT)).toHaveAttribute('role', 'alert');
  expect(savedSaid()).toBe(0);
});

it('A failed read before the write: the open editor says that it was not saved', async () => {
  const app = await open();
  await linked(app, '60');
  app.failNext(1, WAITING_OF_LOAN);
  await press(app);
  expect(await stored(app)).toEqual([]);
  expect(inEditor().getByText("Couldn't save.")).toHaveAttribute('role', 'alert');
  await press(app);
  expect(await stored(app)).toEqual([6000]);
});

it.each([false, true])(
  'Held back, then refused by a rule of the storage (editor left: %s): says why, once',
  async (isLeft) => {
    const transfer = testTransfer('mv', 'other' as AccountId, DEFAULT_ACCOUNT_ID);
    const app = await open(CAR, entrySeed(transfer));
    await linked(app, '60');
    app.refuse();
    await press(app);
    if (isLeft) await leave(app);
    await app.meanwhile([{ sql: "UPDATE loans SET name = 'Car', updated_at = updated_at + 1" }]);
    // The first try is held back, so it breaks nothing; the next plan writes the payment, and then
    // the same write breaks the Transfer.
    app.changeWithin({
      sql: `UPDATE entries SET amount = amount + 1 WHERE id = 'mv-in'
        AND EXISTS (SELECT 1 FROM entries WHERE loan_id = 'l-car')`,
    });
    await app.retry();
    expect(await stored(app)).toEqual([]);
    expect(screen.queryAllByText(new RegExp(REFUSED_WRITE_TEXT['transfer-broken']))).toHaveLength(
      1,
    );
    expect(savedSaid()).toBe(0);
  },
);

describe('Written, but the check keeps failing', () => {
  const held = () => heldLoanActions.holdsAny(['pay:l-car' as `pay:${LoanId}`]);
  const checkFails = (app: KeptApp, tries: number) => {
    app.failNext(tries, PAYMENT_CHECK);
  };
  /** Three tries of a check take about 1.5 s. */
  const threeTries = async (app: KeptApp) => {
    for (let waited = 0; waited < 12; waited += 1) await app.settle();
  };
  const expectUnsure = async (app: KeptApp) => {
    expect(queryEditor()).toBeNull();
    expect(times(LOAN_UNCHECKED_TEXT)).toBe(1);
    expect(savedSaid()).toBe(0);
    expect(await stored(app)).toEqual([6000]);
  };

  it.each(['Save', ADD_ANOTHER])(
    '%s, press open: the editor closes and says so, and the next Entry is one of its own',
    async (name) => {
      const app = await open({ ...CAR, planKind: 'installments', installmentCount: 1 }, DUE);
      await linked(app, '60');
      checkFails(app, 3);
      await press(app, name);
      await threeTries(app);
      await expectUnsure(app);
      // Paid short: the Installment goes, and with no later one the rest stays owed.
      expect(await stored(app, 'scheduled')).toEqual([]);
      expect(await leftToPay(app)).toBe(4000);

      await linked(app, '10');
      await press(app);
      expect(await stored(app)).toEqual([1000, 6000]);
      expect(await stored(app, 'scheduled')).toEqual([]);
    },
  );

  it.each([
    ['Save', false],
    ['Save', true],
    [ADD_ANOTHER, false],
  ])('%s that waited (editor left: %s): the same, once', async (name, isLeft) => {
    const app = await open();
    await linked(app, '60');
    app.refuse();
    await press(app, name);
    if (isLeft) await leave(app);
    checkFails(app, 3);
    await app.mend();
    await threeTries(app);
    await expectUnsure(app);
    // The check that goes on finds the row: nothing more is said.
    await app.finish();
    await app.settle();
    await expectUnsure(app);
    expect(held()).toBe(false);
  });

  it('found not written after that: says that it was not recorded', async () => {
    const app = await open();
    await linked(app, '60');
    app.refuse();
    await press(app);
    // Every try from here on is held back: the Loan is changed right before it.
    app.work();
    app.changeBefore({ sql: 'UPDATE loans SET updated_at = updated_at + 1' });
    checkFails(app, 3);
    await app.retry();
    await threeTries(app);
    expect(times(LOAN_UNCHECKED_TEXT)).toBe(1);
    expect(queryEditor()).toBeNull();
    expect(times(PAYMENT_NOT_RECORDED_TEXT)).toBe(0);
    await app.finish();
    await app.settle();
    expect(times(PAYMENT_NOT_RECORDED_TEXT)).toBe(1);
    expect(await stored(app)).toEqual([]);
    expect(savedSaid()).toBe(0);
    expect(held()).toBe(false);
  });
});

it('A plain Entry that waits is locked, then closes with its toast', async () => {
  const app = await open();
  await app.go('/entries/new');
  await within(await screen.findByRole('dialog', { name: 'New entry' })).findByLabelText('Amount');
  await app.settle();
  await typeAmount(app, '10');
  await app.user.click(button('Groceries'));
  app.refuse();
  await press(app);
  expect(inEditor().getByText(KEPT_LINE)).toBeVisible();
  await app.mend();
  expect(queryEditor()).toBeNull();
  expect(savedSaid()).toBe(1);
  expect(await app.query('SELECT amount FROM entries')).toEqual([{ amount: 1000 }]);
});
