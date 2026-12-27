import { screen, within } from '@testing-library/react';
import { fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installments, lent, openLoanDialog, paidRow } from './loan-dialog-host';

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

const BEFORE_START = "Pick a date on or after the loan's start date.";
const amountField = () => screen.getByLabelText('Amount');
/** The rows added by more: every Principal row after the Loan's own first one. */
const more = <Row extends { kind: string }>(rows: Row[]) =>
  rows.filter((row) => row.kind === 'loan-principal').slice(1);

describe('Lend more and Borrow more dialog (story 85)', () => {
  it('reads Lend more with Lend from for a Lent Loan', async () => {
    const { dialog } = await openLoanDialog('more', lent());
    const d = await dialog('Lend more');
    await within(d).findByLabelText('Amount');
    expect(within(d).getByRole('combobox', { name: 'Lend from' })).toHaveTextContent('No account');
    expect(within(d).getByRole('button', { name: 'Lend more' })).toBeDisabled();
  });

  it('reads Borrow more with Put into for a Borrowed Loan', async () => {
    const { dialog } = await openLoanDialog('more', lent({ direction: 'borrowed' }));
    const d = await dialog('Borrow more');
    await within(d).findByLabelText('Amount');
    expect(within(d).getByRole('combobox', { name: 'Put into' })).toBeVisible();
    expect(within(d).getByRole('button', { name: 'Borrow more' })).toBeDisabled();
  });

  it('adds to the Loan, says "Lent more recorded" and closes', async () => {
    const { user, rows } = await openLoanDialog('more', lent());
    await screen.findByLabelText('Amount');
    await user.type(amountField(), '50');
    await user.click(screen.getByRole('button', { name: 'Lend more' }));
    expect(await screen.findByText('Lent more recorded')).toBeVisible();
    expect(screen.getByText('The dialog closed')).toBeVisible();
    const row = more(await rows())[0];
    expect(row).toMatchObject({ amount: 5000, status: 'posted', occurred_on: '2026-12-12' });
  });

  it('says "Borrowed more recorded" for a Borrowed Loan', async () => {
    const { user, rows } = await openLoanDialog('more', lent({ direction: 'borrowed' }));
    await screen.findByLabelText('Amount');
    await user.type(amountField(), '20');
    await user.click(screen.getByRole('button', { name: 'Borrow more' }));
    expect(await screen.findByText('Borrowed more recorded')).toBeVisible();
    expect(more(await rows())).toHaveLength(1);
  });

  it('shows "Enter an amount." once the field is left empty', async () => {
    const { user } = await openLoanDialog('more', lent());
    await screen.findByLabelText('Amount');
    expect(screen.queryByText('Enter an amount.')).toBeNull();
    await user.click(amountField());
    await user.tab();
    expect(await screen.findByText('Enter an amount.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Lend more' })).toBeDisabled();
  });

  it('allows a future date, which a payment does not', async () => {
    const { user, rows } = await openLoanDialog('more', lent());
    await screen.findByLabelText('Amount');
    await user.type(amountField(), '10');
    fireEvent.change(screen.getByLabelText('Pick a date'), { target: { value: '2026-12-20' } });
    expect(screen.queryByText("The paid date can't be in the future.")).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Lend more' }));
    await screen.findByText('Lent more recorded');
    expect(more(await rows())[0]?.occurred_on).toBe('2026-12-20');
  });

  it('is allowed on a settled Flexible Loan, with no above-Remaining limit', async () => {
    const loan = lent();
    const { user, rows } = await openLoanDialog('more', loan, { after: paidRow(loan, 100000) });
    await screen.findByLabelText('Amount');
    await user.type(amountField(), '5000');
    expect(screen.queryByText('This loan is already settled.')).toBeNull();
    expect(screen.queryByText(/^Only /)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Lend more' }));
    await screen.findByText('Lent more recorded');
    expect(more(await rows())).toHaveLength(1);
  });

  it('cannot be saved on an Installments Loan, and writes nothing', async () => {
    const { user, rows } = await openLoanDialog('more', installments());
    await screen.findByLabelText('Amount');
    await user.type(amountField(), '10');
    expect(screen.getByRole('button', { name: 'Lend more' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Lend more' }));
    expect(more(await rows())).toHaveLength(0);
  });

  it('keeps the dialog open and says nothing was changed when the save fails', async () => {
    const { user, stop } = await openLoanDialog('more', lent());
    await screen.findByLabelText('Amount');
    await user.type(amountField(), '10');
    stop();
    await user.click(screen.getByRole('button', { name: 'Lend more' }));
    expect(await screen.findByText("Couldn't record it. Nothing was changed.")).toBeVisible();
    expect(screen.queryByText('The dialog closed')).toBeNull();
  });

  it("refuses a date before the Loan's start date", async () => {
    const { user, rows } = await openLoanDialog('more', lent());
    await screen.findByLabelText('Amount');
    await user.type(amountField(), '50');
    fireEvent.change(screen.getByLabelText('Pick a date'), { target: { value: '2026-11-30' } });
    expect(await screen.findByText(BEFORE_START)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Lend more' })).toBeDisabled();
    expect(more(await rows())).toHaveLength(0);
  });
});
