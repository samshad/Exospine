import { bookSeed, testBook } from '@/db/testing';
import { type AccountId, type BookId } from '@/domain';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CHEQUING, COUNTED, lent, openLoanDialog } from './loan-dialog-host';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const amountField = () => screen.getByLabelText('Amount');
const submit = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}$`) });
const BEFORE_START = "Pick a date on or after the loan's start date.";
const FUTURE = "The paid date can't be in the future.";

describe('Collect payment and Pay loan dialog (stories 82, 83)', () => {
  it('reads Collect payment for a Lent Loan, with Deposit to, No account, Amount and Date', async () => {
    const { user, dialog } = await openLoanDialog('pay', lent());
    const d = await dialog('Collect payment');
    await within(d).findByLabelText('Amount');
    expect(within(d).getByRole('combobox', { name: 'Deposit to' })).toHaveTextContent('No account');
    expect(within(d).getByText('Date')).toBeVisible();
    expect(submit('Collect')).toBeDisabled();
    await user.click(within(d).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('The dialog closed')).toBeVisible();
  });

  it('reads Pay loan for a Borrowed Loan, with Pay from and Pay', async () => {
    const { dialog } = await openLoanDialog('pay', lent({ direction: 'borrowed' }));
    const d = await dialog('Pay loan');
    await within(d).findByLabelText('Amount');
    expect(within(d).getByRole('combobox', { name: 'Pay from' })).toBeVisible();
    expect(submit('Pay')).toBeDisabled();
  });

  it('records a payment in the Loan Book from No account with the counted Category (Q14)', async () => {
    const book = testBook({ id: 'book-biz' as BookId, name: 'Business' });
    const { user, rows } = await openLoanDialog('pay', lent({ bookId: book.id }), {
      before: bookSeed([book]),
    });
    await screen.findByLabelText('Amount');
    await user.type(amountField(), '250');
    await user.click(submit('Collect'));
    expect(await screen.findByText('Payment recorded')).toBeVisible();
    expect(screen.getByText('The dialog closed')).toBeVisible();
    const payment = (await rows()).find((row) => row.kind === 'loan-payment');
    expect(payment).toMatchObject({
      amount: 25000,
      status: 'posted',
      occurred_on: '2026-12-12',
      account_id: null,
      category_id: COUNTED,
      book_id: 'book-biz',
    });
  });

  it('offers only open Accounts in the Loan currency, starts on the Loan Account and records from it', async () => {
    const loan = lent({ startMode: 'account', accountId: CHEQUING, countedCategoryId: null });
    const { user, rows } = await openLoanDialog('pay', loan);
    const picker = await screen.findByRole('combobox', { name: 'Deposit to' });
    expect(picker).toHaveTextContent('Chequing');
    await user.click(picker);
    const names = (await screen.findAllByRole('option')).map((option) => option.textContent);
    expect(names).toEqual(['No account', 'Cash · CAD', 'Chequing · CAD']);
    await user.keyboard('{Escape}');
    await user.type(amountField(), '10');
    await user.click(submit('Collect'));
    await screen.findByText('Payment recorded');
    const payment = (await rows()).find((row) => row.kind === 'loan-payment');
    expect(payment).toMatchObject({ account_id: CHEQUING, category_id: null });
  });

  it('records from No account when that is picked on an account Loan', async () => {
    const loan = lent({ startMode: 'account', accountId: CHEQUING, countedCategoryId: null });
    const { user, rows } = await openLoanDialog('pay', loan);
    await user.click(await screen.findByRole('combobox', { name: 'Deposit to' }));
    await user.click(await screen.findByRole('option', { name: 'No account' }));
    await user.type(amountField(), '10');
    await user.click(submit('Collect'));
    await screen.findByText('Payment recorded');
    const payment = (await rows()).find((row) => row.kind === 'loan-payment');
    expect(payment).toMatchObject({ account_id: null });
  });

  it('starts on No account when the Loan Account has closed', async () => {
    const loan = lent({ startMode: 'account', accountId: 'acc-old' as AccountId });
    await openLoanDialog('pay', loan);
    expect(await screen.findByRole('combobox', { name: 'Deposit to' })).toHaveTextContent(
      'No account',
    );
  });

  it('keeps an Account that closes while the dialog is open, asks for another and writes nothing', async () => {
    const loan = lent({ startMode: 'account', accountId: CHEQUING, countedCategoryId: null });
    const { user, rows, closeChequing } = await openLoanDialog('pay', loan);
    const picker = await screen.findByRole('combobox', { name: 'Deposit to' });
    await user.type(amountField(), '10');
    expect(submit('Collect')).toBeEnabled();
    await closeChequing();
    expect(await screen.findAllByText('Choose an account')).not.toHaveLength(0);
    expect(picker).toHaveAccessibleDescription('Choose an account');
    expect(picker).not.toHaveTextContent('No account');
    expect(submit('Collect')).toBeDisabled();
    await user.click(submit('Collect'));
    expect((await rows()).filter((row) => row.kind === 'loan-payment')).toHaveLength(0);
    await user.click(picker);
    await user.click(await screen.findByRole('option', { name: 'No account' }));
    expect(picker).not.toHaveAccessibleDescription();
    await user.click(submit('Collect'));
    await screen.findByText('Payment recorded');
    const payment = (await rows()).find((row) => row.kind === 'loan-payment');
    expect(payment).toMatchObject({ account_id: null });
  });

  it('defaults the date to today and records a past date as picked', async () => {
    const { user, rows } = await openLoanDialog('pay', lent());
    await screen.findByLabelText('Amount');
    fireEvent.change(screen.getByLabelText('Pick a date'), { target: { value: '2026-12-05' } });
    await user.type(amountField(), '10');
    await user.click(submit('Collect'));
    await screen.findByText('Payment recorded');
    const payment = (await rows()).find((row) => row.kind === 'loan-payment');
    expect(payment?.occurred_on).toBe('2026-12-05');
  });

  it('refuses a future paid date, then takes it back once the date is fixed (02 §4.8.7)', async () => {
    const { user, rows } = await openLoanDialog('pay', lent());
    await screen.findByLabelText('Amount');
    await user.type(amountField(), '10');
    fireEvent.change(screen.getByLabelText('Pick a date'), { target: { value: '2026-12-13' } });
    expect(await screen.findByText(FUTURE)).toBeVisible();
    expect(submit('Collect')).toBeDisabled();
    await user.click(submit('Collect'));
    expect((await rows()).filter((row) => row.kind === 'loan-payment')).toHaveLength(0);
    fireEvent.change(screen.getByLabelText('Pick a date'), { target: { value: '2026-12-12' } });
    expect(screen.queryByText(FUTURE)).toBeNull();
    expect(submit('Collect')).toBeEnabled();
  });

  it("refuses a paid date before the Loan's start date and takes it back once fixed", async () => {
    const { user, rows } = await openLoanDialog('pay', lent());
    await screen.findByLabelText('Amount');
    await user.type(amountField(), '10');
    fireEvent.change(screen.getByLabelText('Pick a date'), { target: { value: '2026-11-30' } });
    expect(await screen.findByText(BEFORE_START)).toBeVisible();
    expect(submit('Collect')).toBeDisabled();
    expect((await rows()).filter((row) => row.kind === 'loan-payment')).toHaveLength(0);
    fireEvent.change(screen.getByLabelText('Pick a date'), { target: { value: '2026-12-01' } });
    expect(screen.queryByText(BEFORE_START)).toBeNull();
    expect(submit('Collect')).toBeEnabled();
  });
});
