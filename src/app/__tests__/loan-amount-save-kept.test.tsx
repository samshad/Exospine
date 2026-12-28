/** #707 rows 8 to 10 and 12: a corrected amount of an account Loan is written whole and once. */
import { act, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AMOUNT,
  FOUR,
  holding,
  openAccountLoan,
  stamps,
  stored,
} from './helpers/loan-amount-save-setup';
import { EDIT_CHECK, SAVED, UNCHECKED } from './helpers/loan-edit-app';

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

const each = (cents: number) => [cents, cents, cents, cents];
const OLD = holding(5000000, each(1250000));
const NEW = holding(500000, each(125000));

/** The editor of the $50,000.00 Installments Loan with `value` typed as its amount. */
async function typed(value = '5000') {
  const app = await openAccountLoan(FOUR);
  expect(await stored(app)).toEqual(OLD);
  await app.type(AMOUNT, value);
  return app;
}

describe('row 8: storage refuses the save, then recovers', () => {
  it('stores nothing, then the whole edit once', async () => {
    const app = await typed();
    app.refuse();
    await app.save();
    await app.close();
    expect(await stored(app)).toEqual(OLD);

    await app.mend();
    expect(await stored(app)).toEqual(NEW);
    expect(app.said()).toEqual([]);
    expect(app.unsaved()).toBe(0);
    const once = await stamps(app);
    await app.retry();
    expect(await stamps(app)).toEqual(once);
  });
});

describe('row 9: the answer is lost', () => {
  it('stores the edit once, with one set of Installments', async () => {
    const app = await typed();
    app.loseAnswer();
    await app.save();
    expect(await stored(app)).toEqual(NEW);
    const once = await stamps(app);

    await app.retry();
    expect(await stored(app)).toEqual(NEW);
    expect(await stamps(app)).toEqual(once);
    expect(app.unsaved()).toBe(0);
  });

  // Plan section 3, "Money-write cases": the person reads it "as saved".
  it('reads as saved: the editor closes with "Saved."', async () => {
    const app = await typed();
    app.loseAnswer();
    await app.save();
    await app.retry();
    await app.closed();
    expect(app.said()).toEqual([SAVED]);
  });
});

describe('row 10: the check after the save fails', () => {
  it('says so once, and writes nothing twice', async () => {
    const app = await typed();
    app.failNext(3, EDIT_CHECK);
    await app.save();
    await waitFor(
      () => {
        expect(app.said()).toEqual([UNCHECKED('Car loan')]);
      },
      { timeout: 4000 },
    );
    expect(await stored(app)).toEqual(NEW);
    const once = await stamps(app);
    await app.retry();
    await app.finish();
    expect(await stamps(app)).toEqual(once);
    expect(app.said()).toEqual([UNCHECKED('Car loan')]);
  });
});

describe('row 12: the amount is saved more than once', () => {
  it('opened again and saved with another amount: one start row, the last amount', async () => {
    const app = await typed();
    await app.save();
    await app.closed();
    expect(await stored(app)).toEqual(NEW);

    await app.go('/plan/loans/l1/edit');
    await waitFor(() => {
      expect(app.editor().getByLabelText(AMOUNT)).toHaveValue('5000.00');
    });
    await app.settle();
    await app.type(AMOUNT, '6000');
    await app.save();
    await app.closed();
    expect(await stored(app)).toEqual(holding(600000, each(150000)));
    expect(app.said()).toEqual([SAVED, SAVED]);
  });

  it('two quick presses on Save: written once', async () => {
    const app = await typed();
    const calls = app.countCalls();
    const button = app.editor().getByRole('button', { name: /^Save$/ });
    act(() => {
      button.click();
      button.click();
    });
    await app.settle();
    await app.closed();
    expect(calls().writes).toBe(1);
    expect(await stored(app)).toEqual(NEW);
    expect(app.said()).toEqual([SAVED]);
  });

  it('pressed again while the first is kept, and after opening again: the last one', async () => {
    const app = await typed();
    app.refuse();
    await app.save();
    await app.type(AMOUNT, '6000');
    await app.save();
    await app.close();
    await app.go('/plan/loans/l1/edit');
    await waitFor(() => {
      expect(app.editor().getByLabelText(AMOUNT)).toHaveValue('50000.00');
    });
    await app.settle();
    await app.type(AMOUNT, '7000');
    app.work();
    await app.save();
    await app.closed();
    await app.retry();
    expect(await stored(app)).toEqual(holding(700000, each(175000)));
    expect(app.said()).toEqual([SAVED]);
    expect(app.unsaved()).toBe(0);
  });
});
