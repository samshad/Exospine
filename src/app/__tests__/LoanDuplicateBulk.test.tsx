import { entrySeed, testEntry } from '@/db/testing';
import type { CivilDate, EntryId } from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

const day = (value: string) => value as CivilDate;
const id = (value: string) => value as EntryId;

describe('Loan rows in bulk Entries-list actions (plan §3 rule 13)', () => {
  it('skips a loan row in bulk Category and says so', async () => {
    renderApp({
      path: '/entries',
      start: memoryStart([
        ...ONBOARDED,
        ...entrySeed([
          testEntry({ id: id('a'), title: 'Costco run', occurredOn: day('2026-12-12') }),
          testEntry({
            id: id('p'),
            title: 'Payment: Car loan',
            kind: 'loan-payment',
            loanId: 'loan-1',
            categoryId: null,
            occurredOn: day('2026-12-11'),
          }),
        ]),
      ]),
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('checkbox', { name: 'Select Costco run' }));
    await user.click(await screen.findByRole('checkbox', { name: 'Select Payment: Car loan' }));
    await user.click(await screen.findByRole('button', { name: 'Category' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Change category · 1 of 2')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Dining Out' }));
    await user.click(within(dialog).getByRole('button', { name: 'Change' }));
    expect(await screen.findByText('1 changed to Dining Out. 1 loan entry skipped.')).toBeVisible();
  });
});
