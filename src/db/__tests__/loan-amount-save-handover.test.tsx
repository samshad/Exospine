/** #707 row 13: "Use here" in another tab while a corrected amount of an account Loan is held. */
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { type AccountId, type CivilDate, type MinorUnits } from '@/domain';

import { accountStatement, testAccount } from '../testing/account-fixture';
import { testLoan } from '../testing/loan-fixture';
import { openSaveApp } from './store-financed-save-setup';

const loan = testLoan({
  direction: 'borrowed',
  principal: 5000000 as MinorUnits,
  startMode: 'account',
  accountId: 'acc-bank' as AccountId,
  planKind: 'installments',
  installmentCount: 4,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: '2027-01-05' as CivilDate,
  monthlyPayment: 1250000 as MinorUnits,
});
const corrected = { ...loan, principal: 500000 as MinorUnits };

/** A created Loan, and its corrected amount that the storage refused and the tracker keeps. */
async function held() {
  const app = await openSaveApp([
    accountStatement(testAccount({ id: 'acc-bank' as AccountId, name: 'Bank' })),
  ]);
  await app.create(loan);
  app.disk.failing = true;
  await expect(app.save(corrected)).rejects.toThrow('Not saved yet');
  app.disk.writes = 0;
  /** The Loan, its start row and its waiting Installments as stored. */
  const stored = async () => ({
    principal: (await app.loanNow(loan.id)).principal,
    start: (await app.start(loan.id)).amount,
    waiting: (
      await app.client.query<{ amount: number }>(
        `SELECT amount FROM entries WHERE loan_id = ? AND status = 'scheduled'`,
        [loan.id],
      )
    ).map((row) => row.amount),
  });
  return { ...app, stored };
}

const OLD = { principal: 5000000, start: 5000000, waiting: [1250000, 1250000, 1250000, 1250000] };
const NEW = { principal: 500000, start: 500000, waiting: [125000, 125000, 125000, 125000] };

describe('a held correction of the Loan amount when this tab ends', () => {
  it('is written whole and once by the last try of "Use here"', async () => {
    const app = await held();
    expect(await app.stored()).toEqual(OLD);
    app.disk.failing = false;
    await app.handOver();
    expect(await app.stored()).toEqual(NEW);
    await act(() => app.tracker.flush());
    expect(app.disk.writes).toBe(1);
    expect(await app.stored()).toEqual(NEW);
  });

  it('changes nothing, then or later, once "Use here" gave it up', async () => {
    const app = await held();
    await app.handOver();
    app.disk.failing = false;
    await act(() => app.tracker.flush());
    expect(app.disk.writes).toBe(0);
    expect(await app.stored()).toEqual(OLD);
  });
});
