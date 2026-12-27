import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { INSTALLMENTS } from './helpers/loan-archive-setup';
import { dialog, openLoanEditor, savedLoan } from './helpers/loan-editor-setup';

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

const TOAST = 'Deleted "Loan to Sam"';

describe('Delete an unused Loan (story 94)', () => {
  it('bins the Loan with its Principal and Installments at once, no confirm, and Undo restores all', async () => {
    const { user, rows, loans } = openLoanEditor('/plan/loans/loan-1', savedLoan(INSTALLMENTS));
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(TOAST)).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await loans()).toHaveLength(0);
    expect(await rows()).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await loans()).toHaveLength(1);
    });
    const all = await rows();
    expect(all.filter((r) => r.kind === 'loan-principal')).toHaveLength(1);
    expect(all.filter((r) => r.status === 'scheduled')).toHaveLength(4);
  });

  it('goes to the Loans list after Delete, with the Undo toast; Undo brings the Loan back there', async () => {
    const { user } = openLoanEditor('/plan/loans/loan-1', savedLoan(INSTALLMENTS));
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(TOAST)).toBeVisible();
    expect(await screen.findByRole('heading', { name: 'Loans' })).toBeVisible();
    expect(screen.queryByText('Loan to Sam')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Loan to Sam')).toBeVisible();
  });

  it('goes to the Loans list when the editor opened over the Loan page deletes the Loan', async () => {
    const { user, router } = openLoanEditor('/plan/loans/loan-1', savedLoan(INSTALLMENTS));
    // Edit from the Loan page: the editor's close goes back to that page, which has no Loan now.
    await user.click(await screen.findByRole('link', { name: 'Edit' }));
    const editor = await dialog('Edit loan');
    await user.click(await within(editor).findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(TOAST)).toBeVisible();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/plan/loans');
    });
  });

  it('shows the not-found view when a binned Loan is opened by its address', async () => {
    const { user, router } = openLoanEditor('/plan/loans/loan-1', savedLoan(INSTALLMENTS));
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(TOAST)).toBeVisible();
    await act(() => router.navigate('/plan/loans/loan-1'));
    expect(await screen.findByText('This loan no longer exists.')).toBeVisible();
  });

  it('deletes from the Loan editor: it closes, then the toast and Undo', async () => {
    const { user, loans } = openLoanEditor('/plan/loans/loan-1/edit', savedLoan(INSTALLMENTS));
    const editor = await dialog('Edit loan');
    await user.click(await within(editor).findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(TOAST)).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await loans()).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await loans()).toHaveLength(1);
    });
  });
});
