// @vitest-environment node
import { type CivilDate, type Entry, type EntryId, type LoanId, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { saveLinked, saveLinkedEdit } from '../repositories/loan-write-request';
import { loanRow } from '../testing/loan-fixture';
import { LOAN, loanRows, openLoan, TODAY, waitingAmounts } from './loan-action-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const NOW = utcMillis(100);
const env = { nextId: () => 'unused' as EntryId, groupId: 'g', now: NOW, stamp: 'now' as const };
const payment = (amount: number, over: Partial<Entry> = {}): Entry =>
  loanRow('pay', LOAN, 'loan-payment', amount, {
    direction: 'inflow',
    occurredOn: TODAY,
    accountId: null,
    updatedAt: NOW,
    ...over,
  });

/** What the editor asks for with a new payment. */
const link = (amount: number, date: CivilDate = TODAY, loanId: LoanId = LOAN) => {
  const pay = { type: 'loan-pay', loanId, amount, date, today: TODAY, accountId: null } as const;
  const entry = payment(amount, { occurredOn: date, loanId });
  return saveLinked(client, { pay, entry, next: [], learned: [] }, env);
};

describe('the save of an Entry linked to a Loan', () => {
  it('a new payment row trims the waiting Installments in the same statements (story 82)', async () => {
    client = await openLoan();
    const planned = await link(30000);
    if (!planned.ok) throw new Error(planned.error);
    await client.transaction(planned.value.statements);
    expect(await waitingAmounts(client)).toEqual([25000, 25000, 20000]);
    const posted = (await loanRows(client)).filter((row) => row.status === 'posted');
    expect(posted.map((row) => row.amount).sort()).toEqual([100000, 30000]);
  });

  it('a saved payment edited down follows: the waiting Installments grow back to what is left', async () => {
    client = await openLoan();
    const planned = await link(30000);
    if (!planned.ok) throw new Error(planned.error);
    await client.transaction(planned.value.statements);
    const entry = payment(10000, { updatedAt: utcMillis(200) });
    const edited = await saveLinkedEdit(
      client,
      {
        request: { type: 'loan-follow', loanId: LOAN, stored: payment(30000), next: entry },
        entry,
        next: [],
        learned: [],
        fields: ['amount'],
        restsOn: () => true,
      },
      env,
    );
    if (!edited.ok) throw new Error(edited.error);
    await client.transaction(edited.value.statements);
    expect((await waitingAmounts(client)).reduce((sum, amount) => sum + amount, 0)).toBe(90000);
  });

  it('refuses a missing Loan, an overpayment and a zero amount, so the save fails whole', async () => {
    client = await openLoan();
    expect(await link(1, TODAY, 'nope' as LoanId)).toEqual({ ok: false, error: 'gone' });
    expect(await link(100001)).toEqual({ ok: false, error: 'above-remaining' });
    expect(await link(0)).toEqual({ ok: false, error: 'amount' });
  });

  it('refuses a paid date after today, as the pay dialog does (02 §4.8.7)', async () => {
    client = await openLoan();
    const refused = await link(100, '2026-12-20' as CivilDate);
    expect(refused).toEqual({ ok: false, error: 'future-date' });
  });

  it("refuses a paid date before the Loan's start (the first Principal row)", async () => {
    client = await openLoan();
    const refused = await link(100, '2026-11-30' as CivilDate);
    expect(refused).toEqual({ ok: false, error: 'before-start' });
  });
});
