import { seedSaved } from '@/test/seed-saved';
import {
  type EntryId,
  type Loan,
  type MinorUnits,
  paymentSide,
  RESOLUTION_FIELDS,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { payInstallment } from '../hooks/pay-installment';
import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { usePayLoan, useUndoLoanAction } from '../hooks/use-loan-actions';
import { useResolve } from '../hooks/use-resolution-writes';
import { createAccountStatements } from '../repositories/accounts-repository';
import { getEntry } from '../repositories/entries-repository';
import { readWaitingEntries } from '../repositories/loan-actions-repository';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import type { Database } from '../startup/start-database';
import { binAccount, openBinDatabase } from '../testing/bin-fixture';
import { testLoan } from '../testing/loan-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { ACCOUNT, date, LOAN } from './loan-action-setup';

const DUE = date('2027-01-10');

const setupLoanDb = async (): Promise<{ database: Database; loan: Loan }> => {
  const database = await openBinDatabase();
  let n = 0;
  const nextId = () => `inst-${String((n += 1))}` as EntryId;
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
    database.tracker.write('entry:seed-loan', [
      ...createAccountStatements(binAccount(ACCOUNT), null, utcMillis(1)),
      ...createLoanStatements(loan, date('2026-12-01'), nextId, utcMillis(1)),
      setAutoPaySettingStatement('upcoming', true, utcMillis(1)),
    ]),
  );
  return { database, loan };
};

describe('A1c — Installment pay paths and Undo all use <id>_p', () => {
  it('Auto-pay pays an Installment under <id>_p', async () => {
    const { database } = await setupLoanDb();
    const id1 = (await readWaitingEntries(database.client, LOAN))[0]?.id;
    if (id1 === undefined) throw new Error('missing');
    const ap = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    await act(() => ap.result.current.mutateAsync({ today: DUE }));
    expect(await getEntry(database.client, `${id1}_p` as EntryId)).toMatchObject({
      status: 'posted',
    });
  });

  it('Row Pay (payInstallment) pays under <id>_p and Undo removes it', async () => {
    const { database, loan } = await setupLoanDb();
    const first = (await readWaitingEntries(database.client, LOAN))[0];
    if (first === undefined) throw new Error('missing');
    const rowUndo = await act(() =>
      payInstallment(database, {
        loanId: LOAN,
        seen: paymentSide(loan),
        amount: first.amount,
        date: DUE,
        today: DUE,
        accountId: ACCOUNT,
        paying: first.id,
      }),
    );
    expect(rowUndo).not.toBeNull();
    expect(typeof rowUndo).toBe('object');
    expect(await getEntry(database.client, `${first.id}_p` as EntryId)).toMatchObject({
      status: 'posted',
    });
    const undoHook = renderHook(() => useUndoLoanAction(), { wrapper: wrapperFor(database) });
    if (rowUndo !== null && typeof rowUndo === 'object') {
      expect(await act(() => undoHook.result.current.mutateAsync(rowUndo))).toMatchObject({
        kind: 'done',
      });
    }
    expect(await getEntry(database.client, `${first.id}_p` as EntryId)).toBeNull();
  });

  it('Pay all due (useResolve with loans) and Record payment (usePayLoan) use <id>_p', async () => {
    const { database, loan } = await setupLoanDb();
    const waiting = await readWaitingEntries(database.client, LOAN);
    const first = waiting[0];
    const second = waiting[1];
    if (first === undefined || second === undefined) throw new Error('missing');

    const resolve = renderHook(() => useResolve(), { wrapper: wrapperFor(database) });
    await act(() =>
      resolve.result.current.mutateAsync({
        plans: [],
        fields: RESOLUTION_FIELDS,
        loans: {
          steps: [
            {
              step: 'loan',
              rowId: first.id,
              loanId: LOAN,
              amount: first.amount,
              interest: 0,
              paidOn: DUE,
              accountId: ACCOUNT,
              seen: paymentSide(loan),
            },
          ],
          today: DUE,
          dueBy: DUE,
          originalDay: false,
          eligible: (kind) => kind === 'upcoming',
          scope: { kind: 'all' },
        },
      }),
    );
    expect(await getEntry(database.client, `${first.id}_p` as EntryId)).toMatchObject({
      status: 'posted',
    });

    const payHook = renderHook(() => usePayLoan(), { wrapper: wrapperFor(database) });
    const rec = await act(() =>
      payHook.result.current.mutateAsync({
        loanId: LOAN,
        seen: paymentSide(loan),
        amount: second.amount,
        date: DUE,
        today: DUE,
        accountId: ACCOUNT,
        paying: second.id,
      }),
    );
    expect(rec).toMatchObject({ kind: 'done' });
    expect(await getEntry(database.client, `${second.id}_p` as EntryId)).toMatchObject({
      status: 'posted',
    });
  });
});
