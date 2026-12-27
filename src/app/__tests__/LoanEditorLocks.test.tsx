import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { accountStatement, entrySeed, testAccount } from '@/db/testing';
import type { AccountId, CivilDate, CurrencyCode, LoanId, MinorUnits } from '@/domain';

import { dialog, MAIN, openLoanEditor, paymentSeed, savedLoan } from './helpers/loan-editor-setup';
import { loanRow } from './helpers/loan-seed';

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

const FROM_ACCOUNT = { startMode: 'account' as const, accountId: MAIN.id, countedCategoryId: null };
const INSTALLMENTS = {
  planKind: 'installments' as const,
  installmentCount: 4,
  intervalCount: 1,
  intervalUnit: 'monthly' as const,
  firstDueDate: '2027-01-10' as CivilDate,
  monthlyPayment: 25000 as MinorUnits,
};
const FIRST_DUE_NOTE = 'The first due date is fixed once a loan has payments.';
const LOCK =
  'Lent or borrowed, where the money started, the account and the currency are fixed once a loan has payments.';

describe('Loan editor locks (stories 70, 71, 72)', () => {
  it('fixes direction, start mode and account once the Loan has payments, with the notes', async () => {
    openLoanEditor('/plan/loans/loan-1/edit', [...savedLoan(FROM_ACCOUNT), ...paymentSeed(1000)]);
    await dialog('Edit loan');
    expect(await screen.findByText(LOCK)).toBeVisible();
    const direction = screen.getByRole('radiogroup', { name: 'Lent or borrowed' });
    for (const radio of within(direction).getAllByRole('radio')) expect(radio).toBeDisabled();
    const start = screen.getByRole('radiogroup', { name: 'Where did the money come from?' });
    for (const radio of within(start).getAllByRole('radio')) expect(radio).toBeDisabled();
    expect(screen.getByTestId('loan-account-readonly')).toHaveTextContent('Main');
    expect(screen.getByText('This loan has payments, so it stays in this account.')).toBeVisible();
    expect(screen.getByText('To borrow or lend more, use the loan page.')).toBeVisible();
  });

  it('leaves them free before any payment', async () => {
    openLoanEditor('/plan/loans/loan-1/edit', savedLoan(FROM_ACCOUNT));
    await dialog('Edit loan');
    await screen.findByDisplayValue('Loan to Sam');
    expect(screen.queryByText(LOCK)).toBeNull();
    const direction = screen.getByRole('radiogroup', { name: 'Lent or borrowed' });
    for (const radio of within(direction).getAllByRole('radio')) expect(radio).toBeEnabled();
  });

  it('disables First due date only on a saved Installments plan that has payments', async () => {
    openLoanEditor('/plan/loans/loan-1/edit', [...savedLoan(INSTALLMENTS), ...paymentSeed(1000)]);
    await dialog('Edit loan');
    await screen.findByDisplayValue('Loan to Sam');
    expect(
      within(screen.getByRole('group', { name: 'First due date' })).getByLabelText('Pick a date'),
    ).toBeDisabled();
    expect(screen.getByText(FIRST_DUE_NOTE)).toBeVisible();
  });

  it('keeps First due date free on an Installments plan with no payments', async () => {
    openLoanEditor('/plan/loans/loan-1/edit', savedLoan(INSTALLMENTS));
    await dialog('Edit loan');
    await screen.findByDisplayValue('Loan to Sam');
    expect(
      within(screen.getByRole('group', { name: 'First due date' })).getByLabelText('Pick a date'),
    ).toBeEnabled();
    expect(screen.queryByText(FIRST_DUE_NOTE)).toBeNull();
  });

  it('fixes the currency of a No-account Loan once it has payments', async () => {
    const euro = testAccount({
      id: 'acc-eur' as AccountId,
      name: 'Euro',
      currency: 'EUR' as CurrencyCode,
    });
    openLoanEditor('/plan/loans/loan-1/edit', [
      accountStatement(euro),
      ...savedLoan(),
      ...paymentSeed(1000),
    ]);
    await dialog('Edit loan');
    await screen.findByDisplayValue('Loan to Sam');
    const currency = screen.getByRole('radiogroup', { name: 'Currency' });
    expect(within(currency).getAllByRole('radio').length).toBeGreaterThan(1);
    for (const radio of within(currency).getAllByRole('radio')) expect(radio).toBeDisabled();
  });

  it.each([
    ['a lend-more row', 'loan-principal'],
    ['a forgiveness row', 'loan-forgiveness'],
  ] as const)('fixes them once the Loan has money: only %s, no payment (S2)', async (_, kind) => {
    const more = loanRow('more-1', 'loan-1' as LoanId, kind, 5000, {
      occurredOn: '2026-12-05' as CivilDate,
    });
    openLoanEditor('/plan/loans/loan-1/edit', [...savedLoan(), ...entrySeed([more])]);
    await dialog('Edit loan');
    expect(await screen.findByText(LOCK)).toBeVisible();
    const start = screen.getByRole('radiogroup', { name: 'Where did the money come from?' });
    for (const radio of within(start).getAllByRole('radio')) expect(radio).toBeDisabled();
  });

  it('keeps the start mode free on a No-account Loan with no payments', async () => {
    openLoanEditor('/plan/loans/loan-1/edit', savedLoan());
    await dialog('Edit loan');
    await screen.findByDisplayValue('Loan to Sam');
    const start = screen.getByRole('radiogroup', { name: 'Where did the money come from?' });
    for (const radio of within(start).getAllByRole('radio')) expect(radio).toBeEnabled();
  });
});

describe('Loan editor counts payments made (the F3 rulings)', () => {
  it('tells the person to enter more than the payments already made, under the count', async () => {
    const { user } = openLoanEditor('/plan/loans/loan-1/edit', [
      ...savedLoan(INSTALLMENTS),
      ...paymentSeed(1000, 'pay-1'),
      ...paymentSeed(1000, 'pay-2'),
    ]);
    await dialog('Edit loan');
    const count = await screen.findByLabelText('Number of payments');
    await user.clear(count);
    await user.type(count, '2');
    expect(await screen.findByText('Enter more than the 2 payments already made.')).toBeVisible();
    expect(screen.getByRole('button', { name: /^Save$/ })).toBeDisabled();
  });

  it('says "1 payment" in the singular', async () => {
    const { user } = openLoanEditor('/plan/loans/loan-1/edit', [
      ...savedLoan(INSTALLMENTS),
      ...paymentSeed(1000),
    ]);
    await dialog('Edit loan');
    const count = await screen.findByLabelText('Number of payments');
    await user.clear(count);
    await user.type(count, '1');
    expect(await screen.findByText('Enter more than the 1 payment already made.')).toBeVisible();
  });

  it('previews only the waiting installments when a Flexible Loan with 2 payments gets 5', async () => {
    const { user } = openLoanEditor('/plan/loans/loan-1/edit', [
      ...savedLoan(),
      ...paymentSeed(10000, 'pay-1'),
      ...paymentSeed(10000, 'pay-2'),
    ]);
    await dialog('Edit loan');
    await screen.findByDisplayValue('Loan to Sam');
    await user.click(screen.getByRole('radio', { name: 'Installments' }));
    const count = await screen.findByLabelText('Number of payments');
    await user.clear(count);
    await user.type(count, '5');
    expect(await screen.findByTestId('installment-preview')).toHaveTextContent('3 installments of');
  });
});
