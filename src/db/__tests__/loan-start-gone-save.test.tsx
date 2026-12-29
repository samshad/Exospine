/** A Loan edit while the start entry is deleted, read back from the stored rows (#700). */
import type { CivilDate, Loan } from '@/domain';
import { describe, expect, it } from 'vitest';

import { amountOf, FEB_15, MARCH_1, openGoneApp, REFUSED } from './loan-start-gone-setup';
import { financedLoan } from './store-financed-save-setup';

const INSTALLMENTS = financedLoan({
  planKind: 'installments',
  installmentCount: 4,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: '2026-04-10' as CivilDate,
  monthlyPayment: amountOf(28750),
});

const PLANS = [
  ['a Flexible Loan', financedLoan(), 1],
  // The 100.00 paid back and the one Installment that still waits once the start is deleted.
  ['a Loan with Installments', INSTALLMENTS, 2],
] as const;

/** What the form sends: the first row's amount, date and id, with what the person changed. */
type Changed = readonly [what: string, amount: number, on: CivilDate];
const CHANGES: readonly Changed[] = [
  ['a new amount', 25000, MARCH_1],
  ['a new Start date', 20000, FEB_15],
  ['a new amount and Start date', 25000, FEB_15],
];

async function startGone(loan: Loan) {
  const app = await openGoneApp(loan);
  await app.deleteStart();
  const press = (amount: number, on: CivilDate, name = loan.name) =>
    app.save({ ...loan, name, principal: amountOf(amount) }, undefined, on, 'more');
  return { app, press };
}

describe.each(PLANS)('%s whose start entry is deleted', (_, loan, payments) => {
  it('keeps its own amount and the later row through a rename', async () => {
    const { app, press } = await startGone(loan);
    expect(await press(20000, MARCH_1, 'Till')).toEqual({ kind: 'saved' });
    expect(await app.loanNow()).toMatchObject({ name: 'Till', principal: 115000 });
    expect(await app.rows()).toEqual([{ id: 'more', amount: 20000, occurred_on: MARCH_1 }]);
    expect((await app.stored()).entries).toHaveLength(payments + 1);
  });

  it.each(CHANGES)('refuses %s and writes nothing', async (_what, amount, on) => {
    const { app, press } = await startGone(loan);
    const before = await app.stored();
    expect(before.entries).toHaveLength(payments + 1);
    expect(await press(amount, on)).toEqual(REFUSED);
    expect(await app.stored()).toEqual(before);
    expect(app.disk.writes).toBe(0);
  });
});
