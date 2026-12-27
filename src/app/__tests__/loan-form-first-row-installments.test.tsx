/** Waiting Installments of a Loan whose start row is deleted, through a save of the form. */
import { entrySeed, loanRow } from '@/db/testing';
import { type CivilDate, type LoanId, utcMillis } from '@/domain';
import { fireEvent, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installmentLoanSeed } from './helpers/installment-seed';
import { openLoanEdit } from './helpers/loan-edit-app';
import { startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const borrowed = (id: string, amount: number, on: string, created: number) =>
  loanRow(id, 'l1' as LoanId, 'loan-principal', amount, {
    accountId: null,
    direction: 'inflow',
    occurredOn: on as CivilDate,
    createdAt: utcMillis(created),
  });

/**
 * Four monthly Installments of 250.00. The start of 1,000.00 is deleted; "Borrow more" of 200.00
 * (now first) and of 300.00 are left, and nothing is paid.
 */
const SEED = [
  ...installmentLoanSeed(),
  ...entrySeed([
    borrowed('more1', 20000, '2026-11-15', 2),
    borrowed('more2', 30000, '2026-11-20', 3),
  ]),
  { sql: "DELETE FROM entries WHERE id = 'i1'", params: [] },
];

async function open() {
  const app = await openLoanEdit(SEED);
  const installments = () =>
    app.query<{ id: string; occurred_on: string; due_on: string; amount: number }>(
      `SELECT id, occurred_on, due_on, amount FROM entries
       WHERE loan_id = 'l1' AND status = 'scheduled' ORDER BY occurred_on`,
    );
  return { ...app, installments };
}

describe('the waiting Installments while the start row is deleted', () => {
  it('keep their ids, dates and amounts through a new name', async () => {
    const app = await open();
    const before = await app.installments();
    expect(before.map((row) => row.id)).toEqual(['i2', 'i3', 'i4', 'i5']);
    await app.type('Loan name', 'Van loan');
    await app.save();
    expect(await app.installments()).toEqual(before);
    expect(await app.loan()).toMatchObject({ name: 'Van loan', principal: 100000 });
  });

  it('are split again over what is left after the typed amount', async () => {
    const app = await open();
    await app.type('Loan amount', '600');
    await app.save();
    // 600.00 typed over the 200.00 shown, plus the 300.00 borrowed later, nothing paid: 900.00
    // left, in four of 225.00.
    expect((await app.installments()).map((row) => row.amount)).toEqual([
      22500, 22500, 22500, 22500,
    ]);
    expect(await app.loan()).toMatchObject({ principal: 60000 });
  });
});

describe('the Start date while the start row is deleted', () => {
  it('may not pass the later "Borrow more" row, and may move up to it', async () => {
    const app = await open();
    await app.user.click(app.editor().getByRole('button', { name: 'More options' }));
    const pick = async (value: string) => {
      const group = within(app.editor().getByRole('group', { name: 'Start date' }));
      fireEvent.change(group.getByLabelText('Pick a date'), { target: { value } });
      await app.settle();
    };
    const dates = async () =>
      (
        await app.query<{ occurred_on: string }>(
          `SELECT occurred_on FROM entries WHERE loan_id = 'l1' AND kind = 'loan-principal'
           ORDER BY occurred_on`,
        )
      ).map((row) => row.occurred_on);

    await pick('2026-11-25');
    expect(
      app
        .editor()
        .getByText('Pick a start date on or before Nov 20, 2026, when you borrowed more.'),
    ).toBeVisible();
    expect(app.editor().getByRole('button', { name: /^Save$/ })).toBeDisabled();
    expect(await dates()).toEqual(['2026-11-15', '2026-11-20']);

    await pick('2026-11-18');
    await app.save();
    expect(await dates()).toEqual(['2026-11-18', '2026-11-20']);
  });
});
