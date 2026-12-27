/** The Undo of a Loan payment beside another payment or Undo of the same Loan, all kept. */
import { loanUndoRefusedText } from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loanAmounts } from './helpers/loan-amounts';
import { openPayment, type Way } from './helpers/payment-app';
import { FAULTS } from './helpers/payment-faults';
import { startClock } from './helpers/schedule-app';

/** Drops what the app of the test kept, so that no hold reaches the next test. */
let stopApp = () => Promise.resolve();

beforeEach(startClock);
afterEach(async () => {
  await stopApp();
  vi.useRealTimers();
});

const TWO_KEPT = '2 changes not saved. Retrying…';
const CHANGED = loanUndoRefusedText('changed');

async function open(way: Way) {
  const app = await openPayment(way);
  stopApp = app.stop;
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const undoButtons = () => screen.queryAllByRole('button', { name: 'Undo' });
  /** Runs `press` and gives the Undo of the toast it brings. */
  const undoOf = async (press: () => Promise<unknown>): Promise<HTMLElement> => {
    const before = undoButtons();
    await press();
    return vi.waitFor(() => {
      const [added] = undoButtons().filter((one) => !before.includes(one));
      if (added === undefined) throw new Error('no Undo yet');
      return added;
    });
  };
  /** Does each of `presses` while storage refuses writes, then storage works and all is tried again. */
  const keptThenSaved = async (presses: readonly (() => Promise<unknown>)[]) => {
    const mend = FAULTS['the write, at once'](app.storage);
    for (const press of presses) {
      await press();
      await app.settle();
    }
    expect(app.said()).toContain(TWO_KEPT);
    app.forget();
    mend();
    await app.retry();
    await app.settle();
  };
  return { ...app, user, undoOf, keptThenSaved };
}

describe('An Undo and a payment of 200.00 on the same Loan, both kept', () => {
  /** 200.00 is paid already, so the last Installment asks 300.00. */
  async function paidOnce() {
    const app = await open('Record payment');
    const { user } = app;
    const type200 = async () => {
      const dialog = await screen.findByRole('dialog', { name: 'Pay loan' });
      const amount = await within(dialog).findByLabelText('Amount');
      await user.clear(amount);
      await user.type(amount, '200');
    };
    await type200();
    const undo = await app.undoOf(app.press);
    expect(await loanAmounts(app.storage.writes)).toEqual({
      paid: [20000],
      waiting: [25000, 25000, 30000],
    });
    app.forget();
    const pay = async () => {
      await user.click(await screen.findByRole('button', { name: 'Record Payment' }));
      await type200();
      expect(await app.press()).toBe('pressed');
      await app.settle();
      await user.keyboard('{Escape}');
    };
    return { ...app, pay, type200, pressUndo: () => user.click(undo) };
  }

  it('the Undo first: Pay waits for it, then pays the Loan as the Undo left it', async () => {
    const { storage, user, press, type200, pressUndo, settle, retry, forget, said } =
      await paidOnce();
    const mend = FAULTS['the write, at once'](storage);
    await pressUndo();
    await settle();
    await user.click(await screen.findByRole('button', { name: 'Record Payment' }));
    await type200();
    const dialog = screen.getByRole('dialog', { name: 'Pay loan' });
    expect(await press()).toBe('off');
    expect(within(dialog).getByText('1 change not saved. Retrying…')).toBeDefined();
    // Nothing of a second payment: the Loan is still as the first one left it.
    const before = { paid: [20000], waiting: [25000, 25000, 30000] };
    expect(await loanAmounts(storage.writes)).toEqual(before);
    forget();
    mend();
    await retry();
    await settle();
    expect(await loanAmounts(storage.writes)).toEqual({
      paid: [],
      waiting: [25000, 25000, 25000, 25000],
    });
    expect(said()).toEqual([]);
    expect(screen.getByRole('dialog', { name: 'Pay loan' })).toBe(dialog);
    expect(await press()).toBe('pressed');
    await settle();
    expect(await loanAmounts(storage.writes)).toEqual(before);
  });

  it('the payment first: it moved an Installment the Undo puts back, so the Undo says why', async () => {
    const { storage, keptThenSaved, pay, pressUndo, said } = await paidOnce();
    await keptThenSaved([pay, pressUndo]);
    expect(await loanAmounts(storage.writes)).toEqual({
      paid: [20000, 20000],
      waiting: [25000, 35000],
    });
    expect(said()).toEqual([CHANGED]);
  });
});

it.each([
  ['first', true],
  ['last', false],
])('Two Undos on one page, the changed payment %s: each has its own check', async (_, first) => {
  const { storage, press, user, undoOf, keptThenSaved, forget, said } = await open('Pay now');
  const { writes } = storage;
  const undoDecember = await undoOf(press);
  // Marks the payment of 5 Dec, to tell the two apart.
  await writes.transaction([{ sql: "UPDATE entries SET note = 'Dec' WHERE status = 'posted'" }]);
  const undoJanuary = await undoOf(async () => {
    const all = await screen.findAllByRole('button', { name: 'Pay now' });
    const january = all.find((one) => one.closest('li')?.textContent.includes('Jan 5'));
    if (january === undefined) throw new Error('fixture');
    await user.click(january);
  });
  expect(await loanAmounts(writes)).toEqual({ paid: [25000, 25000], waiting: [25000, 25000] });
  forget();
  const both = [() => user.click(undoDecember), () => user.click(undoJanuary)];
  const change = { sql: "UPDATE entries SET updated_at = updated_at + 1 WHERE note = 'Dec'" };
  const works = writes.transaction.bind(writes);
  await keptThenSaved([
    ...(first ? both : both.reverse()),
    // Another tab changes the payment of 5 Dec after both presses.
    () => works([change]),
  ]);
  const paid = await writes.query<{ note: string }>(
    "SELECT note FROM entries WHERE kind = 'loan-payment' AND status = 'posted'",
  );
  expect(paid).toEqual([{ note: 'Dec' }]);
  expect(await loanAmounts(writes)).toEqual({ paid: [25000], waiting: [25000, 25000, 25000] });
  expect(said()).toEqual([CHANGED]);
});
