/**
 * The start row is deleted, or comes back, under an open Loan form: a change of the amount, the
 * date or the tax is not put on another row, and what was not touched follows the row now first.
 */
import type { Statement } from '@/db';
import { entrySeed, loanRow } from '@/db/testing';
import type { CivilDate, LoanId } from '@/domain';
import { utcMillis } from '@/domain';
import { fireEvent, within } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CHANGED } from './helpers/loan-edit-app';
import { lockedAt, lockOf, shownAmount } from './helpers/loan-start-deleted';
import { openLoanTax, SEED, storedTax, till } from './helpers/loan-tax-app';
import { startClock } from './helpers/schedule-app';
import { SHOP } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

/** "Borrow more" of 200.00 on Dec 5; the start of 1,150.00 with a tax of 150.00 is on Dec 1. */
const MORE = entrySeed([
  loanRow('more', 'loan-1' as LoanId, 'loan-principal', 20000, {
    bookId: SHOP.id,
    accountId: null,
    direction: 'inflow',
    occurredOn: '2026-12-05' as CivilDate,
    createdAt: utcMillis(9_000_000),
  }),
]);
const DELETE_START: Statement = {
  sql: "DELETE FROM entries WHERE kind = 'loan-principal' AND id <> 'more'",
  params: [],
};

type Way = 'deleted' | 'back';

/** The Loan form, opened before the start row goes away (`deleted`) or comes back (`back`). */
async function openForm(way: Way) {
  const loan = till('CAD');
  const startInsert = loan.filter((one) => one.sql.includes('INSERT INTO entries'));
  const app = await openLoanTax([
    ...SEED,
    ...loan,
    storedTax(15000),
    ...MORE,
    ...(way === 'back' ? [DELETE_START] : []),
  ]);
  await app.press('More options');
  const startDate = () => within(app.editor().getByRole('group', { name: 'Start date' }));
  const rows = () =>
    app.query(
      `SELECT id, amount, occurred_on, tax_amount FROM entries
       WHERE loan_id = 'loan-1' ORDER BY occurred_on`,
    );
  const before = toast.getHistory().length;
  return {
    ...app,
    rows,
    move: () =>
      app.meanwhile(
        way === 'deleted' ? [DELETE_START] : [...startInsert, storedTax(15000), sameTaxOff],
      ),
    loan: async () => (await app.query(`SELECT name, principal FROM loans`))[0],
    pickDate: (value: string) => {
      fireEvent.change(startDate().getByLabelText('Pick a date'), { target: { value } });
    },
    shown: () => ({
      amount: shownAmount(app.editor()),
      date: app.editor().getByRole('group', { name: 'Start date' }).textContent,
      tax: app.editor().queryByLabelText<HTMLInputElement>(/^(Tax|HST) Amount$/)?.value ?? '',
    }),
    said: () =>
      toast
        .getHistory()
        .slice(before)
        .map((one) => ('title' in one ? one.title : '')),
  };
}
/** `storedTax` writes every Principal row: the "Borrow more" row carries none. */
const sameTaxOff: Statement = {
  sql: "UPDATE entries SET tax_amount = NULL, tax_is_manual = 0 WHERE id = 'more'",
  params: [],
};

type Form = Awaited<ReturnType<typeof openForm>>;

const CHANGES: readonly (readonly [string, (form: Form) => unknown])[] = [
  ['the amount', (form) => form.type('Loan amount', '250')],
  [
    'the Start date',
    (form) => {
      form.pickDate('2026-12-03');
    },
  ],
  ['the tax', (form) => form.press(/^HST/)],
];

const AFTER = {
  deleted: { amount: '200.00', day: 'Dec 5, 2026', tax: '' },
  back: { amount: '1150.00', day: 'Dec 1, 2026', tax: '150.00' },
} as const;

describe.each(['deleted', 'back'] as const)('the start row is %s under the open form', (way) => {
  // A form opened without the start row takes no new amount and no date: see the lock below.
  const taken = way === 'deleted' ? CHANGES : CHANGES.filter(([what]) => what === 'the tax');

  it.each(taken)('stores nothing when %s was changed', async (_, change) => {
    const form = await openForm(way);
    await change(form);
    await form.move();
    await form.lookAgain();
    const rows = await form.rows();
    await form.save();
    expect(await form.rows()).toEqual(rows);
    expect(await form.loan()).toEqual({ name: 'Till', principal: 115000 });
    expect(form.said()).toEqual([CHANGED('Till')]);
  });

  it('follows the row now first and saves a new name alone', async () => {
    const form = await openForm(way);
    await form.type('Loan name', 'Van');
    await form.move();
    await form.lookAgain();
    const { amount, date, tax } = form.shown();
    expect({ amount, tax }).toEqual({ amount: AFTER[way].amount, tax: AFTER[way].tax });
    expect(date).toContain(AFTER[way].day);
    const rows = await form.rows();
    await form.save();
    expect(await form.rows()).toMatchObject(
      rows.map(({ id, amount, occurred_on, tax_amount }) => ({
        id,
        amount,
        occurred_on,
        tax_amount,
      })),
    );
    expect(await form.loan()).toEqual({ name: 'Van', principal: 115000 });
  });

  it('stores nothing for a new name when the form has not read again', async () => {
    const form = await openForm(way);
    await form.type('Loan name', 'Van');
    await form.move();
    const rows = await form.rows();
    await form.save();
    expect(await form.rows()).toEqual(rows);
    expect(await form.loan()).toEqual({ name: 'Till', principal: 115000 });
    expect(form.said()).toEqual([CHANGED('Van')]);
  });
});

describe('the amount and the Start date around the start row', () => {
  it('turn read-only when the start is deleted under a typed amount', async () => {
    const form = await openForm('deleted');
    await form.type('Loan amount', '250');
    await form.type('Loan name', 'Van');
    await form.move();
    await form.lookAgain();
    expect(lockOf(form.editor())).toEqual(lockedAt('200.00'));
    const rows = await form.rows();
    await form.save();
    expect(await form.rows()).toEqual(rows);
    expect(await form.loan()).toEqual({ name: 'Till', principal: 115000 });
    expect(form.said()).toEqual([CHANGED('Van')]);
  });

  it('are locked in a form opened without the start, until the row is back', async () => {
    const form = await openForm('back');
    expect(lockOf(form.editor())).toEqual(lockedAt('200.00'));
    await form.move();
    await form.lookAgain();
    expect(form.shown().amount).toBe('1150.00');
    expect(lockOf(form.editor())).toMatchObject({ amount: null, dateDisabled: false, reasons: 0 });
  });
});

describe('the first row is deleted while a save waits', () => {
  it('writes nothing at the retry and says the loan changed', async () => {
    const form = await openForm('deleted');
    await form.type('Loan amount', '900');
    form.refuse();
    await form.save();
    await form.meanwhile([DELETE_START]);
    const rows = await form.rows();
    await form.mend();
    expect(await form.rows()).toEqual(rows);
    expect(await form.loan()).toEqual({ name: 'Till', principal: 115000 });
    expect(form.said()).toContain(CHANGED('Till'));
  });
});
