import type { Statement } from '@/db';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ARCHIVED_FLEXIBLE, ARCHIVED_PLAN, loanState } from './helpers/loan-archive-setup';
import { dialog, openLoanEditor, paymentSeed } from './helpers/loan-editor-setup';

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

const open = (path = '/plan/loans/loan-1') =>
  openLoanEditor(path, [...ARCHIVED_PLAN, ...paymentSeed(40000)]);

describe('Restore a Loan (story 92)', () => {
  it('asks "Turn the plan back on?" with the first due date and three buttons', async () => {
    const { user } = open();
    await user.click(await screen.findByRole('button', { name: 'Restore' }));
    const ask = await dialog('Turn the plan back on?');
    expect(within(ask).getByText('Loan to Sam')).toBeVisible();
    expect(
      within(ask).getByText(
        "Spread what's left over 4 installments starting on the first due date.",
      ),
    ).toBeVisible();
    expect(within(ask).getByText('First due date')).toBeVisible();
    for (const name of ['Cancel', 'Restore without plan', 'Turn plan back on']) {
      expect(within(ask).getByRole('button', { name })).toBeEnabled();
    }
  });

  it('stacks the three buttons in a column at narrow widths', async () => {
    const { user } = open();
    await user.click(await screen.findByRole('button', { name: 'Restore' }));
    const ask = await dialog('Turn the plan back on?');
    const footer = within(ask).getByRole('button', { name: 'Cancel' }).parentElement;
    expect(footer).toHaveClass('flex-col-reverse', 'sm:flex-row');
  });

  it('turns the plan back on: what is left spreads over the remembered count', async () => {
    const { user, rows } = open();
    await user.click(await screen.findByRole('button', { name: 'Restore' }));
    const ask = await dialog('Turn the plan back on?');
    await user.click(within(ask).getByRole('button', { name: 'Turn plan back on' }));
    expect(await screen.findByText('Unarchived "Loan to Sam"')).toBeVisible();
    await waitFor(async () => {
      const state = await loanState(rows);
      expect(state.waiting).toBe(4);
    });
    const waiting = (await rows()).filter((r) => r.status === 'scheduled');
    // 1000.00 started, 400.00 paid: 600.00 over 4 installments.
    expect(waiting.map((r) => r.amount)).toEqual([15000, 15000, 15000, 15000]);
    expect(await screen.findByRole('button', { name: 'Archive' })).toBeVisible();
  });

  it('restores without a plan: Flexible, no Installments', async () => {
    const { user, rows } = open();
    await user.click(await screen.findByRole('button', { name: 'Restore' }));
    const ask = await dialog('Turn the plan back on?');
    await user.click(within(ask).getByRole('button', { name: 'Restore without plan' }));
    expect(await screen.findByText('Unarchived "Loan to Sam"')).toBeVisible();
    expect(await screen.findByRole('button', { name: 'Archive' })).toBeVisible();
    expect((await loanState(rows)).waiting).toBe(0);
  });

  it('opens over the Loan editor and toasts after the editor closes', async () => {
    const { user } = open('/plan/loans/loan-1/edit');
    const editor = await dialog('Edit loan');
    await user.click(await within(editor).findByRole('button', { name: 'Restore' }));
    const ask = await dialog('Turn the plan back on?');
    await user.click(within(ask).getByRole('button', { name: 'Turn plan back on' }));
    expect(await screen.findByText('Unarchived "Loan to Sam"')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('restores a Flexible Loan at once: it has no plan to turn back on', async () => {
    const { user } = openLoanEditor('/plan/loans/loan-1', ARCHIVED_FLEXIBLE);
    await user.click(await screen.findByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('Unarchived "Loan to Sam"')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('restores at once an Installments Loan archived with count 0: no plan to turn back on', async () => {
    const zero: Statement = { sql: 'UPDATE loans SET archived_installment_count = 0', params: [] };
    const { user, rows } = openLoanEditor('/plan/loans/loan-1', [...ARCHIVED_PLAN, zero]);
    await user.click(await screen.findByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('Unarchived "Loan to Sam"')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((await loanState(rows)).waiting).toBe(0);
  });
});
