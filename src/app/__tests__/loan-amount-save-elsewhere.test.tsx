/** #707 rows 11a to 11c: the account Loan changes elsewhere while a new amount is typed. */
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AMOUNT, FOUR, holding, openAccountLoan, stored } from './helpers/loan-amount-save-setup';
import { CHANGED, GONE, paid, SAVED } from './helpers/loan-edit-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

/** The editor with 5,000 typed over 50,000; nothing saved yet. */
async function typed(plan = {}) {
  const app = await openAccountLoan(plan);
  await app.type(AMOUNT, '5000');
  return app;
}

const payments = (app: Awaited<ReturnType<typeof typed>>) =>
  app.query<{ amount: number }>(
    `SELECT amount FROM entries WHERE loan_id = 'l1' AND kind = 'loan-payment' AND status = 'posted'`,
  );
const sum = (amounts: number[]) => amounts.reduce((total, amount) => total + amount, 0);

describe('row 11a: a payment of 250 is added elsewhere and fits under the typed amount', () => {
  it('a Flexible Loan saves once, with 4,750 left', async () => {
    const app = await typed();
    await app.meanwhile(paid(25000));
    await app.save();
    await app.closed();
    expect(app.said()).toEqual([SAVED]);
    expect(await stored(app)).toEqual(holding(500000, []));
    expect(await payments(app)).toEqual([{ amount: 25000 }]);
    await app.go('/plan/loans/l1');
    expect(await screen.findByRole('button', { name: /Balance Left/ })).toHaveTextContent(
      '$4,750.00 CAD',
    );
  });

  it('an Installments Loan: the waiting ones add up to 4,750', async () => {
    const app = await typed(FOUR);
    await app.meanwhile(paid(25000));
    await app.save();
    await app.closed();
    expect(app.said()).toEqual([SAVED]);
    const now = await stored(app);
    expect(now.starts).toEqual([[500000, '2026-12-01']]);
    expect(now.principal).toBe(500000);
    expect(sum(now.waiting)).toBe(475000);
    expect(await payments(app)).toEqual([{ amount: 25000 }]);
  });
});

describe('row 11b: a payment of 6,000 is added elsewhere', () => {
  it.each([
    ['Flexible', {}, []],
    ['Installments', FOUR, [1250000, 1250000, 1250000, 1250000]],
  ])('%s: nothing is stored, CHANGED, the typed amount stays', async (_, plan, waiting) => {
    const app = await typed(plan);
    await app.meanwhile(paid(600000));
    await app.save();
    expect(app.said()).toEqual([CHANGED('Car loan')]);
    expect(await stored(app)).toEqual(holding(5000000, waiting));
    expect(app.editor().getByLabelText(AMOUNT)).toHaveValue('5000');
  });
});

describe('row 11c: deleted elsewhere before Save', () => {
  it('the Loan: GONE, and nothing is stored', async () => {
    const app = await typed(FOUR);
    await app.meanwhile([
      { sql: "DELETE FROM entries WHERE loan_id = 'l1'" },
      { sql: "DELETE FROM loans WHERE id = 'l1'" },
    ]);
    await app.save();
    expect(app.said()).toEqual([GONE('Car loan')]);
    expect(await stored(app)).toEqual({ principal: undefined, starts: [], waiting: [] });
  });

  it('the start row: CHANGED, nothing is stored, the typed amount stays', async () => {
    const app = await typed(FOUR);
    await app.meanwhile([{ sql: "DELETE FROM entries WHERE id = 's1'" }]);
    await app.save();
    expect(app.said()).toEqual([CHANGED('Car loan')]);
    expect(await stored(app)).toEqual({
      principal: 5000000,
      starts: [],
      waiting: [1250000, 1250000, 1250000, 1250000],
    });
    expect(app.editor().getByLabelText(AMOUNT)).toHaveValue('5000');
  });
});
