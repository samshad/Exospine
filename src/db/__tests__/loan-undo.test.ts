// @vitest-environment node
import { type LoanUndo, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  type LoanActionOutcome,
  payLoan,
  readWaitingEntries,
  respreadLoan,
} from '../repositories/loan-actions-repository';
import { undoLoanAction } from '../repositories/loan-undo-repository';
import { getLoan } from '../repositories/loans-repository';
import {
  ACCOUNT,
  AT_880,
  BANK,
  envAt,
  lastWaiting,
  LOAN,
  loanRows,
  openInterestLoan,
  openLoan,
  TODAY,
  waitingAmounts,
} from './loan-action-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

async function write(outcome: LoanActionOutcome): Promise<LoanUndo> {
  if (!outcome.ok) throw new Error(`refused: ${outcome.error}`);
  await client.transaction(outcome.value.statements);
  return outcome.value.undo;
}

const payBig = () =>
  payLoan(
    client,
    {
      loanId: LOAN,
      seen: null,
      amount: 100000,
      date: TODAY,
      today: TODAY,
      accountId: null,
      paying: null,
    },
    envAt(100),
  );
const payTrim = () =>
  payLoan(
    client,
    {
      loanId: LOAN,
      seen: null,
      amount: 30000,
      date: TODAY,
      today: TODAY,
      accountId: null,
      paying: null,
    },
    envAt(100),
  );

const undo = (record: LoanUndo, at = 200) => undoLoanAction(client, record, 'u', utcMillis(at));

describe('undoing a Loan action', () => {
  it('removes the payment and puts a trimmed Installment and the removed ones back (story 88)', async () => {
    client = await openLoan();
    const before = await loanRows(client);
    const record = await write(await payTrim());
    expect(await waitingAmounts(client)).toEqual([25000, 25000, 20000]);
    const plan = await undo(record);
    if (!plan.ok) throw new Error(plan.error);
    await client.transaction(plan.value);
    const after = await loanRows(client);
    expect(after.map((row) => ({ ...row, id: '' }))).toEqual(
      before.map((row) => ({ ...row, id: '' })),
    );
    expect(after.map((row) => row.id).sort()).toEqual(before.map((row) => row.id).sort());
    expect((await getLoan(client, LOAN))?.remaining).toBe(100000);
  });

  it('puts every Installment of a settling payment back, stamped after its Delete Marker', async () => {
    client = await openLoan();
    const record = await write(await payBig());
    expect(await waitingAmounts(client)).toEqual([]);
    const plan = await undo(record, 5);
    if (!plan.ok) throw new Error(plan.error);
    await client.transaction(plan.value);
    expect(await waitingAmounts(client)).toEqual([25000, 25000, 25000, 25000]);
    const stale = await client.query<{ n: number }>(
      `SELECT COUNT(*) AS n FROM entries e JOIN delete_markers m ON m.row_id = e.id
       WHERE e.updated_at <= m.deleted_at`,
    );
    expect(stale[0]?.n).toBe(0);
  });

  it('refuses a second Undo: already undone (story 89)', async () => {
    client = await openLoan();
    const record = await write(await payTrim());
    const plan = await undo(record);
    if (!plan.ok) throw new Error(plan.error);
    await client.transaction(plan.value);
    expect(await undo(record)).toEqual({ ok: false, error: 'already-undone' });
  });

  it('refuses when a row it made changed since (story 89)', async () => {
    client = await openLoan();
    const record = await write(await payTrim());
    await client.transaction([
      {
        sql: `UPDATE entries SET amount = 1, updated_at = 999 WHERE kind = 'loan-payment' AND status = 'posted'`,
        params: [],
      },
    ]);
    expect(await undo(record)).toEqual({ ok: false, error: 'changed' });
    expect((await loanRows(client)).filter((row) => row.status === 'posted')).toHaveLength(2);
  });

  it('refuses when an Installment it changed moved on since', async () => {
    client = await openLoan();
    const record = await write(await payTrim());
    const trimmed = (await readWaitingEntries(client, LOAN)).at(-1);
    await client.transaction([
      {
        sql: 'UPDATE entries SET amount = 1, updated_at = 999 WHERE id = ?',
        params: [trimmed?.id ?? ''],
      },
    ]);
    expect(await undo(record)).toEqual({ ok: false, error: 'changed' });
  });

  it('undoes a respread: the new set goes, the old one comes back', async () => {
    client = await openLoan();
    const [first] = await readWaitingEntries(client, LOAN);
    await client.transaction([
      { sql: 'DELETE FROM entries WHERE id = ?', params: [first?.id ?? ''] },
    ]);
    const record = await write(await respreadLoan(client, { loanId: LOAN }, envAt(100)));
    expect(await waitingAmounts(client)).toEqual([33333, 33333, 33334]);
    const plan = await undo(record);
    if (!plan.ok) throw new Error(plan.error);
    await client.transaction(plan.value);
    expect(await waitingAmounts(client)).toEqual([25000, 25000, 25000]);
  });

  it('undoes a Record payment that re-picked the soonest waiting Installment, restoring exactly that one', async () => {
    client = await openLoan();
    const [first, second] = await readWaitingEntries(client, LOAN);
    await client.transaction(
      await (async () => {
        const paid = await payLoan(
          client,
          {
            loanId: LOAN,
            seen: null,
            amount: 25000,
            date: TODAY,
            today: TODAY,
            accountId: null,
            paying: first?.id ?? null,
          },
          envAt(50),
        );
        if (!paid.ok) throw new Error(paid.error);
        return paid.value.statements;
      })(),
    );
    const before = await loanRows(client);
    const record = await write(
      await payLoan(
        client,
        {
          loanId: LOAN,
          seen: null,
          amount: 25000,
          date: TODAY,
          today: TODAY,
          accountId: null,
          paying: first?.id ?? null,
        },
        envAt(100, 'g2'),
      ),
    );
    const waitingIds = (await readWaitingEntries(client, LOAN)).map((row) => row.id);
    expect(waitingIds).not.toContain(second?.id);
    const plan = await undo(record);
    if (!plan.ok) throw new Error(plan.error);
    await client.transaction(plan.value);
    const after = await loanRows(client);
    expect(after.map((row) => row.id).sort()).toEqual(before.map((row) => row.id).sort());
    expect((await readWaitingEntries(client, LOAN)).map((row) => row.id)).toContain(second?.id);
    expect((await getLoan(client, LOAN))?.remaining).toBe(75000);
  });
});

const payWithInterest = async (interest: number) =>
  write(
    await payLoan(
      client,
      {
        loanId: LOAN,
        seen: null,
        amount: 88000,
        interest,
        interestCategoryId: BANK,
        date: TODAY,
        today: TODAY,
        accountId: ACCOUNT,
        paying: null,
      },
      envAt(100),
    ),
  );

async function takeBack(record: LoanUndo): Promise<void> {
  const plan = await undo(record);
  if (!plan.ok) throw new Error(plan.error);
  await client.transaction(plan.value);
}

describe('undoing a payment with interest', () => {
  it('puts the interest and Category of the last Installment back (#800)', async () => {
    client = await openInterestLoan();
    expect(await lastWaiting(client)).toEqual({ amount: 88000, interest: 4663, category: BANK });
    // No interest paid: 46.67 more went to the Loan, so the last Installment got more interest.
    const record = await write(
      await payLoan(
        client,
        {
          loanId: LOAN,
          seen: null,
          amount: 88000,
          interest: 0,
          date: TODAY,
          today: TODAY,
          accountId: ACCOUNT,
          paying: null,
        },
        envAt(100),
      ),
    );
    expect(await lastWaiting(client)).toEqual({ amount: 88000, interest: 9330, category: BANK });
    await takeBack(record);
    expect(await lastWaiting(client)).toEqual({ amount: 88000, interest: 4663, category: BANK });
  });

  it('leaves the Loan the interest Category that the payment gave it (story 88)', async () => {
    client = await openInterestLoan({
      ...AT_880,
      installmentPaymentAmount: null,
      interestCategoryId: null,
    });
    await takeBack(await payWithInterest(4667));
    expect((await getLoan(client, LOAN))?.loan.interestCategoryId).toBe(BANK);
  });
});
