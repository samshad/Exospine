import type { Statement } from '@/db';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { INSTALLMENTS, loanState } from './helpers/loan-archive-setup';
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

const WARNING =
  "Archiving removes 4 unpaid upcoming installments. Paid history stays intact, and any remaining balance still counts in You owe / You're owed.";

const KEEPS =
  "Paid history stays intact, and any remaining balance still counts in You owe / You're owed.";

describe('Archive a Loan (story 91)', () => {
  it('drops the "removes N" sentence for a Flexible Loan', async () => {
    const { user } = openLoanEditor('/plan/loans/loan-1', savedLoan());
    await user.click(await screen.findByRole('button', { name: 'Archive' }));
    const ask = await dialog('Archive loan?');
    expect(within(ask).getByText(KEEPS)).toBeVisible();
    expect(within(ask).queryByText(/Archiving removes/)).toBeNull();
  });

  it('drops the "removes N" sentence for an Installments Loan with none waiting', async () => {
    const none: Statement = { sql: "DELETE FROM entries WHERE status = 'scheduled'", params: [] };
    const { user, rows } = openLoanEditor('/plan/loans/loan-1', [...savedLoan(INSTALLMENTS), none]);
    await user.click(await screen.findByRole('button', { name: 'Archive' }));
    const ask = await dialog('Archive loan?');
    expect((await loanState(rows)).waiting).toBe(0);
    expect(within(ask).getByText(KEEPS)).toBeVisible();
    expect(within(ask).queryByText(/Archiving removes/)).toBeNull();
  });

  it('asks first from the Loan page, with the count of installments it removes', async () => {
    const { user, rows } = openLoanEditor('/plan/loans/loan-1', savedLoan(INSTALLMENTS));
    await user.click(await screen.findByRole('button', { name: 'Archive' }));
    const ask = await dialog('Archive loan?');
    expect(within(ask).getByText('Loan to Sam')).toBeVisible();
    expect(within(ask).getByText(WARNING)).toBeVisible();
    await user.click(within(ask).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect((await loanState(rows)).waiting).toBe(4);
    expect(screen.queryByText(/^Archived /)).toBeNull();
  });

  it('archives, removes the waiting Installments and offers no Undo', async () => {
    const { user, rows, loans } = openLoanEditor('/plan/loans/loan-1', savedLoan(INSTALLMENTS));
    await user.click(await screen.findByRole('button', { name: 'Archive' }));
    const ask = await dialog('Archive loan?');
    await user.click(within(ask).getByRole('button', { name: 'Archive loan' }));
    expect(await screen.findByText('Archived "Loan to Sam"')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect((await loanState(rows)).waiting).toBe(0);
    expect(await loans()).toHaveLength(1);
    expect(await screen.findByRole('button', { name: 'Restore' })).toBeVisible();
  });

  it('opens over the Loan editor, then closes it and toasts after the write', async () => {
    const { user, rows } = openLoanEditor('/plan/loans/loan-1/edit', savedLoan(INSTALLMENTS));
    const editor = await dialog('Edit loan');
    await user.click(await within(editor).findByRole('button', { name: 'Archive' }));
    const ask = await dialog('Archive loan?');
    expect(editor).toBeInTheDocument();
    await user.click(within(ask).getByRole('button', { name: 'Archive loan' }));
    expect(await screen.findByText('Archived "Loan to Sam"')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect((await loanState(rows)).waiting).toBe(0);
  });
});
