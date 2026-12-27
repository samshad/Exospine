/** A payment of 250.00 that is held back because its Loan changed: what is stored, and what is said. */
import {
  lateRefusalText,
  PAYMENT_NOT_RECORDED_TEXT,
  PAYMENT_RECORDED_TEXT,
} from '@/domain/loans/loan-pay-text';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { loanAmounts } from './helpers/loan-amounts';
import { openPayment, WAYS } from './helpers/payment-app';
import { FAULTS, type Storage } from './helpers/payment-faults';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const DUE = [25000, 25000, 25000, 25000];
const PRESSED = WAYS.filter((way) => way !== 'Auto-pay');

const setAmount = (id: string, amount: number) => ({
  sql: 'UPDATE entries SET amount = ?, updated_at = updated_at + 1 WHERE id = ?',
  params: [amount, id],
});

it.each(PRESSED)('%s of 250.00 keeps its amount when the Loan changed meanwhile', async (way) => {
  const { storage, press, forget, said, retry, settle } = await openPayment(way);
  const { writes } = storage;
  const works = writes.transaction.bind(writes);
  const mend = FAULTS['the write, at once'](storage);
  await press();
  await settle();
  forget();
  // Another tab moves 50.00 from the due Installment to the last one.
  await works([setAmount('i2', 20000), setAmount('i5', 30000)]);
  mend();
  await retry();
  await settle();
  // 750.00 is left, and the waiting ones ask exactly that.
  expect(await loanAmounts(writes)).toEqual({ paid: [25000], waiting: [25000, 25000, 25000] });
  // Only the editor waits for its payment, so only it says that it is stored.
  expect(said()).toEqual(way === 'Mark paid' ? [PAYMENT_RECORDED_TEXT] : []);
});

it('Record payment kept, then more than what is left: the reason is said on the screen', async () => {
  const { storage, press, forget, said, retry, settle } = await openPayment('Record payment');
  const { writes } = storage;
  const works = writes.transaction.bind(writes);
  const mend = FAULTS['the write, at once'](storage);
  await press();
  await settle();
  forget();
  // Another tab lowers the Loan to 200.00, all of it due now.
  await works([
    { sql: "DELETE FROM entries WHERE loan_id = 'l1' AND status = 'scheduled' AND id <> 'i2'" },
    setAmount('i2', 20000),
    { sql: "UPDATE entries SET amount = 20000 WHERE loan_id = 'l1' AND kind = 'loan-principal'" },
    { sql: "UPDATE loans SET principal = 20000, updated_at = updated_at + 1 WHERE id = 'l1'" },
  ]);
  mend();
  await retry();
  await settle();
  expect(await loanAmounts(writes)).toEqual({ paid: [], waiting: [20000] });
  expect(said()).toEqual([lateRefusalText('above-remaining')]);
});

it('Auto-pay of 250.00 writes nothing once the Installment is 200.00; the next run pays 200.00', async () => {
  const { storage, press, forget, said, retry, settle } = await openPayment('Auto-pay');
  const { writes } = storage;
  const works = writes.transaction.bind(writes);
  const mend = FAULTS['the write, at once'](storage);
  await press();
  await settle();
  expect(said()).toContain('1 change not saved. Retrying…');
  forget();
  await works([setAmount('i2', 20000), setAmount('i5', 30000)]);
  mend();
  await retry();
  await settle();
  expect(await loanAmounts(writes)).toEqual({ paid: [], waiting: [20000, 25000, 25000, 30000] });
  // No "not saved" line stays, and nobody is told: nobody pressed anything.
  expect(said()).toEqual([]);

  await press();
  await settle();
  expect(await loanAmounts(writes)).toEqual({ paid: [20000], waiting: [25000, 25000, 30000] });
  expect(said()).toEqual(['Paid 1 scheduled entry automatically.']);
});

it.each([
  [
    'Loan',
    [
      { sql: "DELETE FROM entries WHERE loan_id = 'l1' AND status = 'scheduled'" },
      { sql: "DELETE FROM loans WHERE id = 'l1'" },
    ],
    [],
  ],
  ['Installment', [{ sql: "DELETE FROM entries WHERE id = 'i2'" }], DUE.slice(1)],
])(
  'Auto-pay kept while the %s was deleted writes nothing and says nothing',
  async (_what, gone, waiting) => {
    const { storage, press, forget, said, retry, settle } = await openPayment('Auto-pay');
    const { writes } = storage;
    const works = writes.transaction.bind(writes);
    const mend = FAULTS['the write, at once'](storage);
    await press();
    await settle();
    expect(said()).toContain('1 change not saved. Retrying…');
    forget();
    await works(gone);
    mend();
    await retry();
    await settle();
    expect(await loanAmounts(writes)).toEqual({ paid: [], waiting });
    expect(said()).toEqual([]);
  },
);

const LOAN_SAVED = { sql: "UPDATE loans SET updated_at = updated_at + 1 WHERE id = 'l1'" };

/** Another tab saves `change` right before each try to write a payment, the first `times` tries. */
function changeBeforeEachPayment(
  { writes }: Storage,
  change: Parameters<Storage['writes']['transaction']>[0] = [LOAN_SAVED],
  times = Infinity,
) {
  const works = writes.transaction.bind(writes);
  let tries = 0;
  writes.transaction = async (statements) => {
    if (statements.some(({ sql }) => sql.includes('INSERT INTO entries'))) {
      tries += 1;
      if (tries <= times) await works(change);
    }
    await works(statements);
  };
  return {
    tries: () => tries,
    stop: () => {
      writes.transaction = works;
    },
  };
}

it('Pay all due held back at its first write, the Installment still waiting: paid once', async () => {
  const { storage, press, said, settle } = await openPayment('Pay all due');
  const moved = [setAmount('i2', 20000), setAmount('i5', 30000)];
  const other = changeBeforeEachPayment(storage, moved, 1);
  await press();
  await settle();
  expect(other.tries()).toBe(2);
  expect(await loanAmounts(storage.writes)).toEqual({
    paid: [25000],
    waiting: [25000, 25000, 25000],
  });
  expect(said()).toEqual(['Paid 1 entry.']);
});

it.each(WAYS.flatMap((way) => [[way, 'at once'] as const, [way, 'after it was kept'] as const]))(
  '%s held back %s: 5 plans, then it is not recorded, said once',
  async (way, when) => {
    const { storage, press, forget, said, retry, settle, openAgain } = await openPayment(way);
    const kept = when === 'after it was kept';
    if (kept) {
      const mend = FAULTS['the write, at once'](storage);
      await press();
      await settle();
      mend();
      forget();
    }
    const other = changeBeforeEachPayment(storage);
    await (kept ? retry() : press());
    await vi.waitFor(() => {
      expect(other.tries()).toBe(5);
    });
    await settle();
    expect(other.tries()).toBe(5);
    expect(await loanAmounts(storage.writes)).toEqual({ paid: [], waiting: DUE });
    const inDialog = way === 'Record payment' && !kept;
    expect(said()).toEqual([
      // Nobody pressed Auto-pay, so nobody is told; the Installment stays due.
      ...(way === 'Auto-pay' || inDialog ? [] : [PAYMENT_NOT_RECORDED_TEXT]),
      // The run that was waited for also counts, as it does for every refusal.
      ...(way === 'Pay all due' && !kept ? ['Paid 0 entries. 1 could not be paid.'] : []),
    ]);
    if (inDialog) expect(screen.getAllByText(PAYMENT_NOT_RECORDED_TEXT)).toHaveLength(1);

    // Nothing waits any more, and the next press on a quiet Loan records it once.
    other.stop();
    await retry();
    await settle();
    expect(await loanAmounts(storage.writes)).toEqual({ paid: [], waiting: DUE });
    if (way === 'Mark paid') {
      // The editor closed, so that the person looks at the payments before they open it again.
      expect(screen.queryByRole('dialog', { name: 'Edit entry' })).toBeNull();
      await openAgain();
    }
    const again = await press();
    if (way === 'Record payment' && kept) {
      // The dialog closed when nothing was kept any more.
      expect(again).toBe('gone');
      return;
    }
    await settle();
    expect(await loanAmounts(storage.writes)).toEqual({ paid: [25000], waiting: DUE.slice(1) });
  },
);
