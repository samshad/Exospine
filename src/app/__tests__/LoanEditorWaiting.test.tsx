import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { CivilDate, MinorUnits } from '@/domain';

import { dialog, openLoanEditor, paymentSeed, savedLoan } from './helpers/loan-editor-setup';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const plan = (principal: number, installmentCount: number) => ({
  principal: principal as MinorUnits,
  planKind: 'installments' as const,
  installmentCount,
  intervalCount: 1,
  intervalUnit: 'monthly' as const,
  firstDueDate: '2027-01-10' as CivilDate,
});

const payment = () =>
  screen.findByLabelText<HTMLInputElement>(/^expected (monthly payment|payment each)/i);

const openLoanA = () =>
  openLoanEditor('/plan/loans/loan-1/edit', [
    ...savedLoan(plan(70000, 4)),
    { sql: `DELETE FROM entries WHERE status = 'scheduled'`, params: [] },
    ...paymentSeed(40000),
  ]);

it('Loan A, none waits: no preview, an empty payment, and it saves', async () => {
  const { user } = openLoanA();
  await dialog('Edit loan');
  expect((await payment()).value).toBe('');
  expect(screen.queryByTestId('installment-preview')).toBeNull();
  await user.click(screen.getByRole('button', { name: /^Save$/ }));
  await screen.findByText('Saved.');
});

it('Loan A, a payment typed and taken back with Recalculate: empty, no error, and it saves', async () => {
  const { user, rows, loans } = openLoanA();
  await dialog('Edit loan');
  const before = await rows();
  await user.type(await payment(), '90');
  expect((await payment()).value).toBe('90');
  await user.click(screen.getByRole('button', { name: 'Recalculate' }));
  const field = await payment();
  expect(field.value).toBe('');
  expect(field.closest('.space-y-1\\.5')?.querySelector('.text-destructive')).toBeNull();
  await user.click(screen.getByRole('button', { name: /^Save$/ }));
  await screen.findByText('Saved.');
  expect(await rows()).toEqual(before);
  expect(await loans()).toMatchObject([{ monthly_payment: null, monthly_payment_is_manual: 0 }]);
});

it('Loan B: the uneven rows that wait', async () => {
  openLoanEditor('/plan/loans/loan-1/edit', [
    ...savedLoan(plan(60000, 2)),
    { sql: `UPDATE entries SET amount = 20000 WHERE occurred_on = '2027-01-10'`, params: [] },
    { sql: `UPDATE entries SET amount = 10000 WHERE occurred_on = '2027-02-10'`, params: [] },
    ...paymentSeed(30000),
  ]);
  await dialog('Edit loan');
  expect((await screen.findByTestId('installment-preview')).textContent).toContain(
    '2 installments of $200.00 CAD (last $100.00 CAD)',
  );
  expect((await payment()).value).toBe('200.00');
});

it('opens and saves a long plan whose last row took the shortfalls (#966, gap 3)', async () => {
  // 365.00 over 365 days; the first four were paid with 0.50 each, so the last one grew to 3.00.
  const { user, rows } = openLoanEditor('/plan/loans/loan-1/edit', [
    ...savedLoan({ ...plan(36500, 365), intervalUnit: 'daily' }),
    {
      sql: `DELETE FROM entries WHERE status = 'scheduled' AND occurred_on < '2027-01-14'`,
      params: [],
    },
    { sql: `UPDATE entries SET amount = 300 WHERE occurred_on = '2028-01-09'`, params: [] },
    ...['p1', 'p2', 'p3', 'p4'].flatMap((id) => paymentSeed(50, id)),
  ]);
  await dialog('Edit loan');
  expect((await screen.findByTestId('installment-preview')).textContent).toContain(
    '361 installments of $1.00 CAD (last $3.00 CAD)',
  );
  const before = await rows();
  const field = await payment();
  await user.type(field, '2', { initialSelectionStart: 0, initialSelectionEnd: 99 });
  expect(field.value).toBe('2');
  expect(screen.queryByText(/each installment is/i)).toBeNull();
  await user.click(screen.getByRole('button', { name: /^Save$/ }));
  await screen.findByText('Saved.');
  expect(await rows()).toEqual(before);
});
