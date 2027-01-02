import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { INSTALLMENTS } from './helpers/loan-archive-setup';
import { dialog, openLoanEditor, paymentSeed, savedLoan } from './helpers/loan-editor-setup';
import { takesPresses } from './helpers/press-delete';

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

// In a real browser `navigate(-1)` lands late, after any push made meanwhile, and wins. The
// memory router pops at once, so these guard the calls instead: no Back, one replace to the list.
describe('Delete from the Loan editor opened over the Loan page', () => {
  it('replaces the editor with the Loans list and never goes Back', async () => {
    const { user, router } = openLoanEditor('/plan/loans/loan-1', savedLoan(INSTALLMENTS));
    await user.click(await screen.findByRole('link', { name: 'Edit' }));
    const editor = await dialog('Edit loan');
    const navigate = vi.spyOn(router, 'navigate');
    await user.click(await within(editor).findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(TOAST)).toBeVisible();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/plan/loans');
    });
    expect(navigate).not.toHaveBeenCalledWith(-1);
    expect(navigate).toHaveBeenCalledWith(
      '/plan/loans',
      expect.objectContaining({ replace: true }),
    );
    expect(await screen.findByRole('heading', { name: 'Loans' })).toBeVisible();
  });

  it('an edited form still leaves, with no discard dialog', async () => {
    const { user, router } = openLoanEditor('/plan/loans/loan-1', savedLoan(INSTALLMENTS));
    await user.click(await screen.findByRole('link', { name: 'Edit' }));
    const editor = await dialog('Edit loan');
    await user.type(await within(editor).findByLabelText('Loan name'), ' extra');
    await user.click(within(editor).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(TOAST)).toBeVisible();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/plan/loans');
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a refused delete keeps the editor open, and an edited form still asks before leaving', async () => {
    const { user, router } = openLoanEditor('/plan/loans/loan-1', [
      ...savedLoan(),
      ...paymentSeed(10000),
    ]);
    await user.click(await screen.findByRole('link', { name: 'Edit' }));
    const editor = await dialog('Edit loan');
    await user.type(await within(editor).findByLabelText('Loan name'), ' extra');
    await user.click(within(editor).getByRole('button', { name: 'Delete' }));
    const refused = await screen.findByRole('dialog', { name: /Can't delete/ });
    await takesPresses(refused);
    await user.click(within(refused).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Can't delete/ })).toBeNull();
    });
    const open = screen.getByRole('dialog', { name: 'Edit loan' });
    expect(router.state.location.pathname).toBe('/plan/loans/loan-1/edit');
    await user.click(within(open).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('dialog', { name: /discard/i })).toBeVisible();
  });
});
