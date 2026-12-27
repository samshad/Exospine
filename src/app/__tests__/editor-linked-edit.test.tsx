/** A stored payment on a Loan of 100.00, changed in the real editor and refused: what is stored and what is said. */
import { entrySeed } from '@/db/testing';
import { loanRow, loanStatement, testLoan } from '@/db/testing/loan-fixture';
import type { LoanId } from '@/domain';
import { lateChangeRefusalText } from '@/domain/loans/loan-pay-text';
import { screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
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

const TOO_MUCH = lateChangeRefusalText('above-remaining');
const NOT_SAVED = lateChangeRefusalText('not-recorded');
const CAR = 'l-car' as LoanId;
const COUNTED = { categoryId: 'cat-transport' as never };

/** Another tab pays 50.00, once, however often it is written. */
const PAID_ELSEWHERE = {
  sql: `INSERT OR IGNORE INTO entries
      (id, kind, direction, status, amount, currency, occurred_on, title, note, book_id, loan_id,
        category_id, created_at, updated_at)
    VALUES ('p2', 'loan-payment', 'outflow', 'posted', 5000, 'CAD', '2026-12-02', '', '', 'home',
      'l-car', 'cat-transport', 1, 1)`,
};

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

/** The editor on the payment of 20.00, with 60.00 typed. */
async function open() {
  const app = await openKeptApp('/entries', [
    loanStatement(
      testLoan({
        id: CAR,
        name: 'Car loan',
        direction: 'borrowed',
        principal: 10000 as never,
        countedCategoryId: 'cat-transport' as never,
      }),
    ),
    ...entrySeed([loanRow('p1', CAR, 'loan-payment', 2000, COUNTED)]),
  ]);
  opened = app;
  await screen.findByRole('navigation', { name: 'Workspaces' });
  await app.go('/entries/p1');
  await screen.findByRole('dialog', { name: 'Edit entry' });
  await inEditor().findByLabelText('Amount');
  await app.settle();
  await typeAmount(app, '60');
  return app;
}

const stored = async (app: KeptApp) =>
  (
    await app.query<{ amount: number }>(
      "SELECT amount FROM entries WHERE loan_id = 'l-car' ORDER BY id",
    )
  ).map((row) => row.amount);

it.each([
  [
    'at the press',
    async (app: KeptApp) => {
      app.changeBefore(PAID_ELSEWHERE);
      await press(app);
    },
  ],
  [
    'after it waited',
    async (app: KeptApp) => {
      app.refuse();
      await press(app);
      await app.meanwhile([PAID_ELSEWHERE]);
      await app.mend();
    },
  ],
])(
  'Refused %s: the form says why and keeps what was typed, and a smaller amount saves',
  async (_, refused) => {
    const app = await open();
    await refused(app);
    expect(await stored(app)).toEqual([2000, 5000]);
    expect(inEditor().getByText(TOO_MUCH)).toHaveAttribute('role', 'alert');
    expect(screen.queryAllByText(TOO_MUCH)).toHaveLength(1);
    expect(amountField()).toHaveValue('60');
    expect(app.unsaved()).toBe(0);

    app.work();
    await typeAmount(app, '40');
    await press(app);
    expect(await stored(app)).toEqual([4000, 5000]);
    expect(queryEditor()).toBeNull();
  },
);

it('Refused after its editor was left: one toast says why', async () => {
  const app = await open();
  app.refuse();
  await press(app);
  await app.user.click(button('Cancel'));
  await app.settle();
  await app.meanwhile([PAID_ELSEWHERE]);
  await app.mend();
  expect(await stored(app)).toEqual([2000, 5000]);
  expect(screen.queryAllByText(TOO_MUCH)).toHaveLength(1);
});

it('Changed by somebody else since the editor opened: not overwritten, and the next press saves', async () => {
  const app = await open();
  await app.meanwhile([
    { sql: "UPDATE entries SET amount = 3000, updated_at = updated_at + 1 WHERE id = 'p1'" },
  ]);
  await press(app);
  expect(await stored(app)).toEqual([3000]);
  expect(inEditor().getByText(NOT_SAVED)).toHaveAttribute('role', 'alert');
  expect(amountField()).toHaveValue('60');

  await press(app);
  expect(await stored(app)).toEqual([6000]);
  expect(queryEditor()).toBeNull();
});
