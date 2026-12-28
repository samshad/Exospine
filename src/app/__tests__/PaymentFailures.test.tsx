import { installmentInterestStatements } from '@/db/testing';
import { INTEREST_LABEL } from '@/domain/loans/loan-interest-text';
import {
  PAYMENT_ALREADY_PAID_TEXT,
  PAYMENT_FAILED_TEXT,
  PAYMENT_RECORDED_TEXT,
  PAYMENT_UNCHECKED_TEXT,
} from '@/domain/loans/loan-pay-text';
import { act, cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openFiled } from './helpers/filed-app';
import { installmentLoanSeed } from './helpers/installment-seed';
import { openPayment, type Way, WAYS } from './helpers/payment-app';
import { ONBOARDED } from './helpers/render-app';
import { FAULTS, type FaultName } from './helpers/payment-faults';
import { startClock } from './helpers/schedule-app';

let stopApp: (() => Promise<void>) | undefined;
beforeEach(startClock);
afterEach(async () => {
  // A test that ends early leaves a kept payment, and the module keeps its Loan held.
  await stopApp?.();
  vi.useRealTimers();
});

type Word = 'done' | 'failed' | 'already' | 'unchecked' | 'kept' | 'one' | 'two' | 'held';
const SAVING = {
  kept: 'Could not save your changes. Retrying…',
  one: '1 change not saved. Retrying…',
  two: '2 changes not saved. Retrying…',
};
const LOUD = {
  ...SAVING,
  failed: "Couldn't mark it paid. Nothing was changed.",
  already: PAYMENT_ALREADY_PAID_TEXT,
  unchecked: PAYMENT_UNCHECKED_TEXT,
};
/** What each way says; a word left out is not said. Auto-pay is quiet: nobody pressed anything. */
const TEXTS: Record<Way, Partial<Record<Word, string>>> = {
  'Pay now': { ...LOUD, done: PAYMENT_RECORDED_TEXT },
  'Mark paid': { ...LOUD, done: PAYMENT_RECORDED_TEXT },
  'Pay all due': { ...LOUD, done: 'Paid 1 entry.', held: 'Paid 0 entries. 1 could not be paid.' },
  'Record payment': { ...LOUD, done: PAYMENT_RECORDED_TEXT, failed: PAYMENT_FAILED_TEXT },
  'Auto-pay': { ...SAVING, done: 'Paid 1 scheduled entry automatically.' },
};

interface Row {
  /** Payments stored after the first press, after the second, and once storage works again. */
  readonly paid: readonly [number, number, number];
  /** What each of the three says. */
  readonly says: readonly [readonly Word[], readonly Word[], readonly Word[]];
}
const SAVED: Row = { paid: [1, 1, 1], says: [['done'], [], []] };
const REFUSED: Row = { paid: [0, 0, 1], says: [['kept', 'one'], ['two'], ['already']] };

const TABLE: Record<FaultName, Row> = {
  'a read before the write': { paid: [0, 1, 1], says: [['failed'], ['done'], []] },
  'the write, at once': REFUSED,
  'the write, halfway': REFUSED,
  'only the answer of a saved write': {
    paid: [1, 1, 1],
    says: [['kept', 'one'], ['already', 'one'], []],
  },
  'everything from a saved write on': {
    paid: [1, 1, 1],
    says: [['kept', 'one'], ['failed', 'one'], []],
  },
  'the check, once': SAVED,
  'the check, three times': { paid: [1, 1, 1], says: [['unchecked'], [], []] },
  'every read after the check': SAVED,
  'every read after the run': SAVED,
};

/** What `way` does differently from the table, and why. */
function rowOf(way: Way, fault: FaultName): Row {
  const row = TABLE[fault];
  // Save is off while the payment is kept, so there is no second payment to hold back.
  if (way === 'Record payment' && row.says[0].includes('kept')) {
    return { ...row, says: [row.says[0], ['one'], []] };
  }
  // A run holds the Loan of a kept payment, so the second leaves it out: nothing more is unsaved.
  if ((way === 'Pay all due' || way === 'Auto-pay') && row.says[0].includes('kept')) {
    return { ...row, says: [row.says[0], ['held', 'one'], []] };
  }
  // The editor waits for its payment, and says it once that is stored.
  if (way === 'Mark paid' && row.says[0].includes('kept')) {
    return { ...row, says: [row.says[0], ['one'], ['done']] };
  }
  // The paid row stays on the screen when the lists cannot be read: a second press reads and fails.
  const unread = fault === 'every read after the check' || fault === 'every read after the run';
  if (way === 'Pay all due' && unread) {
    return { ...row, says: [['done'], ['failed'], []] };
  }
  // The run ends at the read that asks what else is due.
  if (way === 'Auto-pay' && fault === 'every read after the check') {
    return { ...row, says: [[], [], []] };
  }
  return row;
}

const CASES = WAYS.flatMap((way) =>
  (Object.keys(FAULTS) as FaultName[]).map((fault) => [way, fault] as const),
);

describe('Paying an Installment, then pressing again, while storage fails', () => {
  it.each(CASES)('%s, failing: %s', async (way, fault) => {
    const app = await openPayment(way);
    const { storage, press, said, forget, counts, retry, settle } = app;
    stopApp = app.stop;
    const { paid, says } = rowOf(way, fault);
    const step = async (index: 0 | 1 | 2) => {
      const texts = says[index].flatMap((word) => TEXTS[way][word] ?? []);
      // The three tries of a check take 1.5 s.
      await vi.waitFor(
        () => {
          expect(said()).toEqual(texts);
        },
        { timeout: 4000 },
      );
      await settle();
      expect(said()).toEqual(texts);
      expect(await counts()).toEqual({ paid: paid[index], waiting: 4 - paid[index] });
      forget();
    };

    const mend = FAULTS[fault](storage);
    expect(await press()).toBe('pressed');
    // Quiet, so no text tells that the three tries of the check (1.5 s) are over.
    if (way === 'Auto-pay' && fault === 'the check, three times') await settle(1800);
    await step(0);
    const again = await press();
    if (way === 'Record payment' && says[0].includes('kept')) expect(again).toBe('off');
    await step(1);
    mend();
    await retry();
    await step(2);

    // Pressed once more with storage working: still one payment.
    await press();
    await settle();
    expect(await counts()).toEqual({ paid: 1, waiting: 3 });
  });
});

/** The answers of a payment dialog whose Loan is an Account Loan, with interest of 40.00 typed. */
async function openWithInterest() {
  const app = await openPayment('Record payment', installmentInterestStatements('l1', 'i2'));
  stopApp = app.stop;
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const field = screen.getByLabelText(INTEREST_LABEL);
  await user.clear(field);
  await user.type(field, '40');
  const stored = () =>
    app.storage.writes.query<{ amount: number; loan_interest_amount: number; category_id: string }>(
      `SELECT amount, loan_interest_amount, category_id FROM entries
       WHERE loan_id = 'l1' AND kind = 'loan-payment' AND status = 'posted'`,
    );
  return { ...app, stored };
}

describe('Record payment with interest while storage fails (#811)', () => {
  it.each(Object.keys(FAULTS) as FaultName[])('failing: %s', async (fault) => {
    const { storage, press, said, forget, counts, retry, settle, stored } =
      await openWithInterest();
    const { paid, says } = rowOf('Record payment', fault);
    const step = async (index: 0 | 1 | 2) => {
      const texts = says[index].flatMap((word) => TEXTS['Record payment'][word] ?? []);
      await vi.waitFor(
        () => {
          expect(said()).toEqual(texts);
        },
        { timeout: 4000 },
      );
      await settle();
      expect(await counts()).toEqual({ paid: paid[index], waiting: 4 - paid[index] });
      forget();
    };
    const mend = FAULTS[fault](storage);
    await press();
    await step(0);
    await press();
    await step(1);
    mend();
    await retry();
    await step(2);
    await press();
    await settle();
    expect(await stored()).toEqual([
      { amount: 25000, loan_interest_amount: 4000, category_id: 'cat-other-expense' },
    ]);
  });
});

describe('Back and Reload in the payment dialog (#811)', () => {
  const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 200)));

  /** What Reload and Back do to an open dialog where `label` was given `typed` (or nothing). */
  async function leave(label: string | null) {
    const app = openFiled('/plan/loans/l1', [
      ...ONBOARDED,
      ...installmentLoanSeed(),
      ...installmentInterestStatements('l1', 'i2'),
    ]);
    const { user } = app;
    await user.click(await screen.findByRole('button', { name: 'Record Payment' }));
    await screen.findByLabelText('Amount');
    await settle();
    if (label !== null) await user.type(screen.getByLabelText(label), '1');
    const unload = new Event('beforeunload', { cancelable: true });
    act(() => {
      window.dispatchEvent(unload);
    });
    await act(() => app.router.navigate(-1));
    await settle();
    return {
      warns: unload.defaultPrevented,
      dialogs: screen.queryAllByRole('dialog').length,
      asks: screen.queryByRole('alertdialog') !== null,
    };
  }

  it('does for typed interest what it does for a typed amount', async () => {
    const amount = await leave('Amount');
    cleanup();
    expect(await leave(INTEREST_LABEL)).toEqual(amount);
  });

  it('lets an untouched form go without a question', async () => {
    expect(await leave(null)).toMatchObject({ warns: false, asks: false });
  });
});
