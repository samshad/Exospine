/**
 * Installment rows on two Devices (plan §2 rows 6 to 9 and §3), over `sync-bills.ts`: a borrowed
 * $800.00 Loan of four monthly Installments of $200.00 from 5 Dec 2026, Auto-pay of Upcoming on.
 */
import {
  type CategoryId,
  type CivilDate,
  type EntryId,
  type LoanId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { expect } from 'vitest';

import { useRespreadLoan } from '../../hooks/use-forgive-respread';
import { usePayLoan } from '../../hooks/use-loan-actions';
import { useSaveLoan } from '../../hooks/use-save-loan';
import { createLoanStatements } from '../../repositories/loan-writes-repository';
import { getLoan } from '../../repositories/loans-repository';
import { categorySeed, testCategory } from '../../testing/catalog-fixtures';
import { setAutoPaySettingStatement } from '../../repositories/settings-repository';
import { testLoan } from '../../testing/loan-fixture';
import { type Row, twoDevices, withHook } from './sync-bills';
import type { Device, World } from './sync-devices';

export const LOAN = 'loan-1' as LoanId;

const day = (value: string) => value as CivilDate;

/** `id status paid-on cents`: what a Loan's row says, whatever its Due date column holds. */
export const loanLine = (row: Row) =>
  [row.id, row.status, row.occurred_on, row.amount].map(String).join(' ');

export interface Waiting extends Record<string, string | number | null> {
  id: string;
  occurred_on: string;
  amount: number;
  title: string;
}

export const waiting = (device: Device) =>
  device.query<Waiting>(
    `SELECT id, occurred_on, amount, title FROM entries WHERE status = 'scheduled'
     ORDER BY occurred_on, id`,
  );

/** Both Devices hold the Loan; `ids` are the four Installments in date order. */
export async function loanDevices(world: World) {
  let count = 0;
  const loan = testLoan({
    direction: 'borrowed',
    principal: 80000 as MinorUnits,
    planKind: 'installments',
    installmentCount: 4,
    intervalCount: 1,
    intervalUnit: 'monthly',
    firstDueDate: day('2026-12-05'),
    countedCategoryId: 'counted' as CategoryId,
  });
  const pair = await twoDevices(world, [
    ...categorySeed([testCategory({ id: 'counted' as CategoryId, name: 'Car costs' })]),
    ...createLoanStatements(
      loan,
      day('2026-12-01'),
      () => `r${String((count += 1))}` as EntryId,
      utcMillis(1),
    ),
    setAutoPaySettingStatement('upcoming', true, utcMillis(1)),
  ]);
  const rows = await waiting(pair.phone);
  expect(rows.map((row) => `${row.occurred_on} ${String(row.amount)}`)).toEqual([
    '2026-12-05 20000',
    '2027-01-05 20000',
    '2027-02-05 20000',
    '2027-03-05 20000',
  ]);
  const posted = await pair.phone.query<{ id: string }>(
    `SELECT id FROM entries WHERE status = 'posted'`,
  );
  const principal = `${String(posted[0]?.id)} posted 2026-12-01 80000`;
  return { pair, principal, ids: rows.map((row) => row.id) };
}

/** The waiting lines of the seeded Installments from the `from`th on. */
export const installments = (ids: readonly string[], from = 0) =>
  ['2026-12-05', '2027-01-05', '2027-02-05', '2027-03-05']
    .map((due, index) => `${String(ids[index])} scheduled ${due} 20000`)
    .slice(from);

/** Loan Remaining and the number of payments, on each Device. */
export async function expectRemaining(devices: object, remaining: number, paid: number) {
  for (const [name, device] of Object.entries(devices) as [string, Device][]) {
    const loan = await getLoan(device.database.client, LOAN);
    expect(
      { remaining: Number(loan?.remaining), paid: loan?.paymentsMade },
      `${name} Loan`,
    ).toEqual({ remaining, paid });
  }
}

/** A person records a payment of `amount` cents on the Installment `paying`, on `today`. */
export const recordPayment = (device: Device, paying: string, amount: number, today: string) =>
  withHook(device, usePayLoan, async (pay) => {
    const result = await pay.mutateAsync({
      loanId: LOAN,
      seen: null,
      amount,
      date: day(today),
      today: day(today),
      accountId: null,
      paying: paying as EntryId,
      exact: false,
    });
    expect('reason' in result ? result.reason : result.kind).toBe('done');
  });

export const respread = (device: Device, firstOn: string) =>
  withHook(device, useRespreadLoan, async (run) => {
    const result = await run.mutateAsync({ loanId: LOAN, firstOn: day(firstOn) });
    expect(result).toMatchObject({ kind: 'done' });
  });

/** A person renames the Loan in its editor: the waiting Installments follow and keep their ids. */
export async function renameLoan(device: Device, name: string) {
  const stored = await getLoan(device.database.client, LOAN);
  if (!stored) throw new Error('no loan');
  await withHook(device, useSaveLoan, async (save) => {
    const result = await save.mutateAsync({
      loan: { ...stored.loan, name },
      startOn: day('2026-12-01'),
    });
    expect(result).toMatchObject({ kind: 'saved' });
  });
}
