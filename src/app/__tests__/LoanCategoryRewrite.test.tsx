import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

const startInput = () =>
  within(screen.getByRole('group', { name: 'Start date' })).getByLabelText('Pick a date');
const save = () => screen.getByRole('button', { name: /^Save$/ });

describe('Loan edits rewrite the Loan rows (stories 61 to 69)', () => {
  it('a changed counted Category moves the Loan payments to it', async () => {
    const { user, rows } = openLoanEditor('/plan/loans/loan-1/edit', [
      ...savedLoan(),
      ...paymentSeed(1000),
    ]);
    await dialog('Edit loan');
    await screen.findByDisplayValue('Loan to Sam');
    await user.click(screen.getByRole('button', { name: 'Gifts back' }));
    await user.click(save());
    expect(await screen.findByText('Saved.')).toBeVisible();
    await waitFor(async () => {
      const stored = await rows();
      expect(
        stored.filter((row) => row.kind === 'loan-payment').map((row) => row.category_id),
      ).toEqual(['cat-in2']);
    });
  });

  it('a changed Loan amount rewrites the Principal row', async () => {
    const { user, rows } = openLoanEditor('/plan/loans/loan-1/edit', savedLoan());
    await dialog('Edit loan');
    const amount = await screen.findByLabelText('Loan amount');
    await user.clear(amount);
    await user.type(amount, '750');
    await user.click(save());
    expect(await screen.findByText('Saved.')).toBeVisible();
    await waitFor(async () => {
      const principal = (await rows()).find((row) => row.kind === 'loan-principal');
      expect(principal?.amount).toBe(75000);
    });
  });

  it('a changed Start date moves the Principal row', async () => {
    const { user, rows } = openLoanEditor('/plan/loans/loan-1/edit', savedLoan());
    await dialog('Edit loan');
    await screen.findByDisplayValue('Loan to Sam');
    await user.click(screen.getByRole('button', { name: 'More options' }));
    expect(startInput()).toHaveValue('2026-12-01');
    fireEvent.change(startInput(), { target: { value: '2026-11-20' } });
    await user.click(save());
    expect(await screen.findByText('Saved.')).toBeVisible();
    await waitFor(async () => {
      const principal = (await rows()).find((row) => row.kind === 'loan-principal');
      expect(principal?.occurred_on).toBe('2026-11-20');
    });
  });
});
