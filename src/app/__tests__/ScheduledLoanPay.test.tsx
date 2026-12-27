import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Statement } from '@/db';
import { entrySeed } from '@/db/testing';
import { type BookId, BEFORE_LOAN_START_TEXT } from '@/domain';

import { useBookScopeStore } from '../state/book-scope-store';

import {
  installmentLoanSeed,
  overdrawnInstallmentSeed,
  rentBill,
} from './helpers/installment-seed';
import { editor, openSchedule, setDate, startClock, type User } from './helpers/schedule-app';

const width = window.innerWidth;
beforeEach(() => {
  startClock();
  window.innerWidth = 360;
});
afterEach(() => {
  vi.useRealTimers();
  window.innerWidth = width;
  useBookScopeStore.setState({ scope: { kind: 'all' } });
});

/** Two Business Books, so the switcher offers a single one. */
const BUSINESS: Statement[] = ['biz', 'biz2'].map((id) => ({
  sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
    VALUES ('${id}', '${id}', 'business', 0, 0)`,
}));

const chooseCash = async (user: User, dialog: HTMLElement) => {
  await user.click(within(dialog).getByRole('combobox', { name: 'Account' }));
  await user.click(await screen.findByRole('option', { name: /Cash/ }));
};
/** The Pay now button of the first row whose text has `text`. */
const payNow = async (text: string): Promise<HTMLElement> => {
  const buttons = await screen.findAllByRole('button', { name: 'Pay now' });
  const found = buttons.find((button) => button.closest('li')?.textContent.includes(text));
  if (found === undefined) throw new Error(`No Pay now on a row with "${text}"`);
  return found;
};
const dateInput = (dialog: HTMLElement) =>
  within(within(dialog).getByRole('group', { name: 'Date' })).getByLabelText('Pick a date');
const PATH = '/entries/scheduled';
const statesOf = async (rows: ReturnType<typeof openSchedule>['rows']) =>
  (await rows()).map((row) => `${String(row.id)} ${String(row.status)} ${String(row.amount)}`);

describe('Scheduled page pays a loan row through the loan rule (story 113)', () => {
  it('Pay now pays the Installment today and offers the loan Undo', async () => {
    const { user, rows } = openSchedule(PATH, installmentLoanSeed());
    await user.click(await payNow(''));
    expect(await screen.findByText('Payment recorded')).toBeVisible();
    const paid = (await rows()).filter((row) => row.status === 'posted' && row.id !== 'i1');
    expect(paid.map((row) => [row.occurred_on, row.amount])).toEqual([['2026-12-12', 25000]]);
    expect((await rows()).filter((row) => row.status === 'scheduled')).toHaveLength(3);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect((await rows()).filter((row) => row.status === 'scheduled')).toHaveLength(4);
    });
    expect((await rows()).filter((row) => row.status === 'posted')).toHaveLength(1);
  });

  it('a double tap on Pay now pays the Installment once, with one toast', async () => {
    const { rows } = openSchedule(PATH, installmentLoanSeed());
    const button = await payNow('');
    // Two taps in the same instant, before the first payment has read anything.
    button.click();
    button.click();
    expect(await screen.findByText('Payment recorded')).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(screen.getAllByText('Payment recorded')).toHaveLength(1);
    expect((await rows()).filter((row) => row.status === 'posted')).toHaveLength(2);
    expect((await rows()).filter((row) => row.status === 'scheduled')).toHaveLength(3);
  });

  it('shows Pay now but no Skip on a loan row, and Skip on a bill', async () => {
    openSchedule(PATH, [...installmentLoanSeed(), ...entrySeed([rentBill()])]);
    await screen.findByRole('button', { name: /Rent/ });
    expect(screen.getAllByRole('button', { name: 'Pay now' })).toHaveLength(5);
    expect(screen.getAllByRole('button', { name: 'Skip' })).toHaveLength(1);
  });

  it('a refused payment leaves the row Scheduled and says why', async () => {
    const { user, rows } = openSchedule(PATH, overdrawnInstallmentSeed());
    await user.click(await payNow('Bike loan'));
    expect(await screen.findByText(/Only .* left/)).toBeVisible();
    expect(screen.queryByText('Payment recorded')).toBeNull();
    expect(await statesOf(rows)).toContain('w2 scheduled 25000');
  });

  it('the editor Mark paid pays the Installment through the loan rule, with no Skip', async () => {
    const { user, rows } = openSchedule('/entries/i2', installmentLoanSeed());
    const dialog = await editor('Edit entry');
    expect(within(dialog).queryByRole('button', { name: 'Skip' })).toBeNull();
    expect(within(dialog).getByText('Waiting to be paid')).toBeVisible();
    await chooseCash(user, dialog);
    await user.click(within(dialog).getByRole('button', { name: 'Mark paid' }));
    expect(await screen.findByText('Payment recorded')).toBeVisible();
    const after = await rows();
    expect(after.filter((row) => row.status === 'posted' && row.id !== 'i1')).toHaveLength(1);
    expect(after.filter((row) => row.status === 'scheduled')).toHaveLength(3);
  });

  it('the editor Mark paid uses its paid date and the row amount', async () => {
    const { user, rows } = openSchedule('/entries/i2', installmentLoanSeed());
    const dialog = await editor('Edit entry');
    await chooseCash(user, dialog);
    expect(dateInput(dialog)).toBeEnabled();
    setDate(dialog, '2026-12-08');
    await user.click(within(dialog).getByRole('button', { name: 'Mark paid' }));
    expect(await screen.findByText('Payment recorded')).toBeVisible();
    const after = await rows();
    const paid = after.filter((row) => row.status === 'posted' && row.id !== 'i1');
    expect(paid.map((row) => [row.occurred_on, row.amount])).toEqual([['2026-12-08', 25000]]);
    expect(after.filter((row) => row.status === 'scheduled')).toHaveLength(3);
  });

  it('the editor keeps the Amount locked and no Save on an Installment', async () => {
    const { rows } = openSchedule('/entries/i2', installmentLoanSeed());
    const dialog = await editor('Edit entry');
    expect(within(dialog).getByLabelText('Amount')).toBeDisabled();
    expect(dateInput(dialog)).toBeEnabled();
    setDate(dialog, '2026-12-08');
    // As before the unlock: no Save is offered, only Close, so the due date cannot be saved.
    expect(within(dialog).queryByRole('button', { name: 'Save' })).toBeNull();
    expect(within(dialog).getByText('Change this on the Loan page.')).toBeVisible();
    expect(await statesOf(rows)).toContain('i2 scheduled 25000');
    expect((await rows()).find((row) => row.id === 'i2')?.occurred_on).toBe('2026-12-05');
  });

  it('a paid date after today pays today, with no new refusal text', async () => {
    const { user, rows } = openSchedule('/entries/i2', installmentLoanSeed());
    const dialog = await editor('Edit entry');
    await chooseCash(user, dialog);
    expect(dateInput(dialog)).toBeEnabled();
    setDate(dialog, '2026-12-20');
    await user.click(within(dialog).getByRole('button', { name: 'Mark paid' }));
    expect(await screen.findByText('Payment recorded')).toBeVisible();
    const paid = (await rows()).filter((row) => row.status === 'posted' && row.id !== 'i1');
    expect(paid.map((row) => row.occurred_on)).toEqual(['2026-12-12']);
  });

  it('a paid date before the Loan start is refused, then a valid date pays', async () => {
    const { user, rows } = openSchedule('/entries/i2', installmentLoanSeed());
    const dialog = await editor('Edit entry');
    await chooseCash(user, dialog);
    expect(dateInput(dialog)).toBeEnabled();
    setDate(dialog, '2026-10-15');
    await user.click(within(dialog).getByRole('button', { name: 'Mark paid' }));
    expect(await screen.findByText(BEFORE_LOAN_START_TEXT)).toBeVisible();
    expect(screen.getByRole('dialog', { name: 'Edit entry' })).toBeVisible();
    expect(await statesOf(rows)).toContain('i2 scheduled 25000');

    setDate(dialog, '2026-12-08');
    await user.click(within(dialog).getByRole('button', { name: 'Mark paid' }));
    expect(await screen.findByText('Payment recorded')).toBeVisible();
    const paid = (await rows()).filter((row) => row.status === 'posted' && row.id !== 'i1');
    expect(paid.map((row) => row.occurred_on)).toEqual(['2026-12-08']);
  });

  it('the editor Mark paid on an Installment paid meanwhile writes nothing and says so', async () => {
    const { user, rows, payElsewhere } = openSchedule('/entries/i2', installmentLoanSeed());
    const dialog = await editor('Edit entry');
    await chooseCash(user, dialog);
    await payElsewhere('i2');
    await user.click(within(dialog).getByRole('button', { name: 'Mark paid' }));
    expect(await screen.findByText('Already paid. This payment was not recorded.')).toBeVisible();
    expect(screen.queryByText('Payment recorded')).toBeNull();
    expect((await rows()).filter((row) => row.status === 'scheduled')).toHaveLength(3);
    expect((await rows()).filter((row) => row.status === 'posted')).toHaveLength(2);
  });

  it('the editor refuses an overpayment, keeps the dialog open and the row Scheduled', async () => {
    const { user, rows } = openSchedule('/entries/w2', overdrawnInstallmentSeed());
    const dialog = await editor('Edit entry');
    await chooseCash(user, dialog);
    await user.click(within(dialog).getByRole('button', { name: 'Mark paid' }));
    expect(await screen.findByText(/Only .* left/)).toBeVisible();
    expect(screen.getByRole('dialog', { name: 'Edit entry' })).toBeVisible();
    expect(await statesOf(rows)).toContain('w2 scheduled 25000');
  });

  it('Pay all due pays the bill and the loan row with one toast, one Undo takes both back', async () => {
    const { user, rows } = openSchedule(PATH, [
      ...installmentLoanSeed(),
      ...entrySeed([rentBill()]),
    ]);
    const button = await screen.findByRole('button', { name: 'Pay all due' });
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
    await user.click(button);
    expect(await screen.findByText('Paid 2 entries.')).toBeVisible();
    expect(screen.queryByText('Payment recorded')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(1);
    const states = await statesOf(rows);
    expect(states).toContain('rent posted 1200');
    expect((await rows()).filter((row) => row.status === 'scheduled')).toHaveLength(3);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Undid 2.')).toBeVisible();
    await waitFor(async () => {
      expect(await statesOf(rows)).toContain('rent scheduled 1200');
    });
    expect((await rows()).filter((row) => row.status === 'scheduled')).toHaveLength(5);
    expect((await rows()).filter((row) => row.status === 'posted')).toHaveLength(1);
  });

  it('Pay all due counts a refused loan row under "could not be paid"', async () => {
    const { user, rows } = openSchedule(PATH, overdrawnInstallmentSeed());
    const button = await screen.findByRole('button', { name: 'Pay all due' });
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
    await user.click(button);
    expect(await screen.findByText('Paid 1 entry. 1 could not be paid.')).toBeVisible();
    const states = await statesOf(rows);
    expect(states).toContain('rent posted 1200');
    expect(states).toContain('w2 scheduled 25000');
  });

  it('Pay all due in a Business Book leaves a Home Loan Installment waiting', async () => {
    useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'biz' as BookId } });
    const { user, rows } = openSchedule(PATH, [
      ...BUSINESS,
      ...installmentLoanSeed(),
      ...installmentLoanSeed('l9', 'biz' as BookId, 's'),
    ]);
    const button = await screen.findByRole('button', { name: 'Pay all due' });
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
    await user.click(button);
    expect(await screen.findByText('Paid 1 entry.')).toBeVisible();
    const after = await rows();
    const waitingOf = (prefix: string) =>
      after.filter((row) => row.status === 'scheduled' && String(row.id).startsWith(prefix));
    expect(waitingOf('s')).toHaveLength(3);
    expect(waitingOf('i')).toHaveLength(4);
  });
});
