import { seedSaved } from '@/test/seed-saved';
import { type EntryId, type Loan, type MinorUnits, paymentSide, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { usePayLoan, useUndoLoanAction } from '../hooks/use-loan-actions';
import { createAccountStatements } from '../repositories/accounts-repository';
import { getEntry } from '../repositories/entries-repository';
import {
  payLoan,
  paymentLanded,
  readWaitingEntries,
} from '../repositories/loan-actions-repository';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { binAccount, openBinDatabase } from '../testing/bin-fixture';
import { testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { wrapperFor } from '../testing/query-wrapper';
import { ACCOUNT, date, envAt, LOAN, openLoan, waitingAmounts } from './loan-action-setup';
import { openRefusing } from './shared-key-setup';

const DUE = date('2027-01-10');

const seedInstallmentLoan = async (app: Awaited<ReturnType<typeof openRefusing>>) => {
  let n = 0;
  const nextId = () => `inst-${String((n += 1))}` as EntryId;
  const loan: Loan = testLoan({
    id: LOAN,
    startMode: 'account',
    accountId: ACCOUNT,
    principal: 100_000 as MinorUnits, // 1000.00 -> 4 x 250.00
    planKind: 'installments',
    installmentCount: 4,
    intervalCount: 1,
    intervalUnit: 'monthly',
    firstDueDate: DUE,
  });
  await seedSaved(
    app.database.tracker.write('entry:seed-loan', [
      ...createAccountStatements(binAccount(ACCOUNT), null, utcMillis(1)),
      ...createLoanStatements(loan, date('2026-12-01'), nextId, utcMillis(1)),
    ]),
  );
  const waiting = await readWaitingEntries(app.database.client, LOAN);
  const first = waiting[0];
  if (first === undefined) throw new Error('missing installment');
  return { loan, first };
};

describe('A1c money-write cases', () => {
  it('pay -> Undo -> pay again with save refused then recovered: one payment, unwritten never reported as paid', async () => {
    const app = await openRefusing();
    const { loan, first } = await seedInstallmentLoan(app);
    const wrapper = wrapperFor(app.database);
    const late: unknown[] = [];
    const pay = renderHook(() => usePayLoan((r) => late.push(r)), { wrapper });
    const undo = renderHook(() => useUndoLoanAction(), { wrapper });

    const input = {
      loanId: LOAN,
      seen: paymentSide(loan),
      amount: first.amount,
      date: DUE,
      today: DUE,
      accountId: ACCOUNT,
      paying: first.id,
      exact: true,
    };

    // 1. Pay
    const r1 = await act(() => pay.result.current.mutateAsync(input));
    expect(r1.kind).toBe('done');
    if (r1.kind !== 'done') return;

    // 2. Undo
    expect(await act(() => undo.result.current.mutateAsync(r1.undo))).toMatchObject({
      kind: 'done',
    });
    expect(await getEntry(app.database.client, `${first.id}_p` as EntryId)).toBeNull();

    // 3. Pay again with storage refusing once, then recovering
    app.disk.refuse = 1;
    await app.kept(() => pay.result.current.mutateAsync(input));
    // While refused, payment is NOT stored and NOT reported as paid.
    expect(await getEntry(app.database.client, `${first.id}_p` as EntryId)).toBeNull();
    expect(late).toEqual([]);

    await app.recover();
    const stored = await getEntry(app.database.client, `${first.id}_p` as EntryId);
    expect(stored).toMatchObject({ status: 'posted', amount: first.amount });
    const posted = await app.database.client.query<{ id: string }>(
      "SELECT id FROM entries WHERE loan_id = 'loan-1' AND status = 'posted' AND id LIKE '%_p'",
    );
    expect(posted).toHaveLength(1);
  });

  it('pay -> Undo -> pay again with answer lost: one payment stored', async () => {
    let loseNext = false;
    const database = await openBinDatabase(async (): Promise<DbClient> => {
      const real = await createMemoryClient();
      return {
        ...real,
        transaction: async (statements: readonly Statement[], options) => {
          await real.transaction(statements, options);
          if (loseNext) {
            loseNext = false;
            throw new Error('answer lost');
          }
        },
      };
    });
    let n = 0;
    const nextId = () => `lost-${String((n += 1))}` as EntryId;
    const loan = testLoan({
      id: LOAN,
      startMode: 'account',
      accountId: ACCOUNT,
      principal: 100_000 as MinorUnits,
      planKind: 'installments',
      installmentCount: 4,
      intervalCount: 1,
      intervalUnit: 'monthly',
      firstDueDate: DUE,
    });
    await seedSaved(
      database.tracker.write('entry:seed-lost', [
        ...createAccountStatements(binAccount(ACCOUNT), null, utcMillis(1)),
        ...createLoanStatements(loan, date('2026-12-01'), nextId, utcMillis(1)),
      ]),
    );
    const first = (await readWaitingEntries(database.client, LOAN))[0];
    if (first === undefined) throw new Error('missing');
    const wrapper = wrapperFor(database);
    const pay = renderHook(() => usePayLoan(), { wrapper });
    const undo = renderHook(() => useUndoLoanAction(), { wrapper });
    const input = {
      loanId: LOAN,
      seen: paymentSide(loan),
      amount: first.amount,
      date: DUE,
      today: DUE,
      accountId: ACCOUNT,
      paying: first.id,
      exact: true,
    };

    const r1 = await act(() => pay.result.current.mutateAsync(input));
    if (r1.kind !== 'done') throw new Error('expected done');
    await act(() => undo.result.current.mutateAsync(r1.undo));

    // Answer lost on second pay: write succeeds on disk, Save Tracker retries and finds it landed.
    loseNext = true;
    await act(async () => {
      try {
        await pay.result.current.mutateAsync(input);
      } catch {
        // Save Tracker keeps it and retries on flush.
      }
      await database.tracker.flush();
    });
    const posted = await database.client.query<{ id: string }>(
      "SELECT id FROM entries WHERE loan_id = 'loan-1' AND status = 'posted' AND id LIKE '%_p'",
    );
    expect(posted).toHaveLength(1);
    expect(posted[0]?.id).toBe(`${first.id}_p`);
  });

  it('two payments ($200 then $150) planned on same state and both kept: first only, no other Installment changes', async () => {
    const client = await openLoan(); // 4 x 250.00 = 1000.00
    const first = (await readWaitingEntries(client, LOAN))[0];
    if (first === undefined) throw new Error('missing');

    // Plan BOTH $200 (20_000) and $150 (15_000) against the exact same pre-payment state.
    const plan200 = await payLoan(
      client,
      {
        loanId: LOAN,
        seen: null,
        amount: 20_000,
        date: DUE,
        today: DUE,
        accountId: null,
        paying: first.id,
        exact: true,
      },
      envAt(10_000, 'g-200', 'now'),
    );
    const plan150 = await payLoan(
      client,
      {
        loanId: LOAN,
        seen: null,
        amount: 15_000,
        date: DUE,
        today: DUE,
        accountId: null,
        paying: first.id,
        exact: true,
      },
      envAt(10_000, 'g-150', 'now'), // same millisecond!
    );
    expect(plan200.ok).toBe(true);
    expect(plan150.ok).toBe(true);
    if (!plan200.ok || !plan150.ok) return;

    // Both transactions execute in order (first $200, then kept $150).
    await client.transaction(plan200.value.statements);
    const afterFirst = await waitingAmounts(client);
    await client.transaction(plan150.value.statements);

    // Only $200 landed; $150 did NOT alter any other Installment and is NOT reported as landed.
    expect(await getEntry(client, `${first.id}_p` as EntryId)).toMatchObject({ amount: 20_000 });
    expect(await waitingAmounts(client)).toEqual(afterFirst);
    expect(await paymentLanded(client, plan200.value.undo, plan200.value.paidMarker)).toBe(true);
    expect(await paymentLanded(client, plan150.value.undo, plan150.value.paidMarker)).toBe(false);
    await client.close();
  });
});
