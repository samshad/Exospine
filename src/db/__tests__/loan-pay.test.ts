// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';

import type { AccountId, CategoryId, CurrencyCode, EntryId } from '@/domain';

import type { DbClient } from '../client/db-client';
import { type PayLoanInput, payLoan } from '../repositories/loan-actions-repository';
import { readWaitingEntries } from '../repositories/loan-actions-repository';
import { getLoan } from '../repositories/loans-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { date, envAt, LOAN, loanRows, openLoan, TODAY, waitingAmounts } from './loan-action-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const pay = (input: Partial<PayLoanInput>) =>
  payLoan(
    client,
    {
      loanId: LOAN,
      seen: null,
      amount: 10000,
      date: TODAY,
      today: TODAY,
      accountId: null,
      paying: null,
      ...input,
    },
    envAt(100),
  );

async function write(outcome: Awaited<ReturnType<typeof pay>>) {
  if (!outcome.ok) throw new Error(`refused: ${outcome.error}`);
  await client.transaction(outcome.value.statements);
  return outcome.value;
}

const CHECKING = 'acc-1' as AccountId;

describe('the account that pays', () => {
  it('a No-account Loan keeps its counted Category when Checking pays (ADR 0036)', async () => {
    client = await openLoan();
    await client.transaction([accountStatement(testAccount())]);
    await write(await pay({ amount: 10000, accountId: CHECKING }));
    const payment = (await loanRows(client)).find(
      (row) => row.kind === 'loan-payment' && row.status === 'posted',
    );
    expect(payment?.category_id).toBe('old');
  });

  it('refuses an unknown, closed or other-currency Account and writes nothing', async () => {
    client = await openLoan();
    await client.transaction([
      accountStatement(testAccount({ id: 'closed' as AccountId, isClosed: true })),
      accountStatement(testAccount({ id: 'usd' as AccountId, currency: 'USD' as CurrencyCode })),
    ]);
    for (const accountId of ['nope', 'closed', 'usd'] as const) {
      expect(await pay({ accountId: accountId as AccountId })).toEqual({
        ok: false,
        error: 'account',
      });
    }
  });
});

describe('paying on a Loan', () => {
  it('Record Payment pays the soonest Installment, trims the last one and counts the payment (story 82)', async () => {
    client = await openLoan();
    await write(await pay({ amount: 30000 }));
    // 300.00 paid takes January's Installment (250.00) and 50.00 off the last one, April's.
    const left = (await readWaitingEntries(client, LOAN)).map((row) => [row.dueOn, row.amount]);
    expect(left).toEqual([
      ['2027-02-10', 25000],
      ['2027-03-10', 25000],
      ['2027-04-10', 20000],
    ]);
    const payment = (await loanRows(client)).find(
      (row) => row.kind === 'loan-payment' && row.status === 'posted',
    );
    expect(payment).toMatchObject({
      amount: 30000,
      category_id: 'old',
      title: 'Payment: Loan to Sam',
      occurred_on: TODAY,
    });
    expect((await getLoan(client, LOAN))?.remaining).toBe(70000);
  });

  it('paying an Installment for less moves the shortfall onto the last Installment, and the paid one goes (story 82)', async () => {
    client = await openLoan();
    const [first] = await readWaitingEntries(client, LOAN);
    await write(await pay({ amount: 20000, paying: first?.id ?? null }));
    expect(await waitingAmounts(client)).toEqual([25000, 25000, 30000]);
    expect((await getLoan(client, LOAN))?.remaining).toBe(80000);
  });

  it('paying an Installment for more trims the last ones', async () => {
    client = await openLoan();
    const [first] = await readWaitingEntries(client, LOAN);
    await write(await pay({ amount: 30000, paying: first?.id ?? null }));
    expect(await waitingAmounts(client)).toEqual([25000, 25000, 20000]);
  });

  it('Record payment naming an Installment already paid pays the soonest one still waiting', async () => {
    client = await openLoan();
    const [first, second] = await readWaitingEntries(client, LOAN);
    await write(await pay({ amount: 25000, paying: first?.id ?? null }));
    const done = await write(await pay({ amount: 20000, paying: first?.id ?? null }));
    expect(done.statements.length).toBeGreaterThan(0);
    const waiting = (await readWaitingEntries(client, LOAN)).map((row) => row.id);
    expect(waiting).not.toContain(second?.id);
    expect(await waitingAmounts(client)).toEqual([25000, 30000]);
    const posted = (await loanRows(client)).filter(
      (row) => row.kind === 'loan-payment' && row.status === 'posted',
    );
    expect(posted).toHaveLength(2);
  });

  it('Record payment naming an Installment that is gone, with none waiting, records the payment unattached', async () => {
    client = await openLoan({ countedCategoryId: 'old' as CategoryId });
    const done = await write(await pay({ amount: 10000, paying: 'gone-row' as EntryId }));
    expect(done.statements.length).toBeGreaterThan(0);
    expect((await getLoan(client, LOAN))?.remaining).toBe(90000);
  });

  it('an exact payment of an Installment already paid writes nothing', async () => {
    client = await openLoan();
    const [first] = await readWaitingEntries(client, LOAN);
    await write(await pay({ amount: 25000, paying: first?.id ?? null }));
    const again = await pay({ amount: 25000, paying: first?.id ?? null, exact: true });
    expect(again.ok && again.value.statements).toEqual([]);
    expect((await getLoan(client, LOAN))?.remaining).toBe(75000);
  });

  it('paying everything left settles the Loan and removes every waiting Installment, with Delete Markers (story 84)', async () => {
    client = await openLoan();
    const done = await write(await pay({ amount: 100000 }));
    expect(done.settles).toBe(true);
    expect(await waitingAmounts(client)).toEqual([]);
    expect((await getLoan(client, LOAN))?.remaining).toBe(0);
    const markers = await client.query<{ n: number }>(
      `SELECT COUNT(*) AS n FROM delete_markers WHERE id LIKE 'loan-plan:g:entries:%'`,
    );
    expect(markers[0]?.n).toBe(4);
  });

  it('refuses more than Remaining, a settled Loan and a later date, and writes nothing (story 83)', async () => {
    client = await openLoan();
    expect(await pay({ amount: 100001 })).toEqual({ ok: false, error: 'above-remaining' });
    expect(await pay({ date: date('2026-12-20') })).toEqual({ ok: false, error: 'future-date' });
    await write(await pay({ amount: 100000 }));
    expect(await pay({ amount: 1 })).toEqual({ ok: false, error: 'settled' });
  });

  it("refuses a date before the Loan's start (the first Principal row, 1 Dec)", async () => {
    client = await openLoan();
    expect(await pay({ date: date('2026-11-30') })).toEqual({ ok: false, error: 'before-start' });
    expect((await pay({ date: date('2026-12-01') })).ok).toBe(true);
  });
});
