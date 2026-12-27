import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, CivilDate, EntryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openSchedule, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const day = (value: string) => value as CivilDate;
const waiting = (id: string, title: string, dueOn: string, over = {}) =>
  testEntry({
    id: id as EntryId,
    title,
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: day(dueOn),
    dueOn: day(dueOn),
    ...over,
  });
/** An Installment: a waiting loan payment. */
const installment = (id: string, title: string, dueOn: string) =>
  waiting(id, title, dueOn, { kind: 'loan-payment', loanId: 'l1', categoryId: null });
const PATH = '/entries/scheduled';
const SEED = entrySeed([
  waiting('rent', 'Rent', '2026-12-10'),
  installment('inst', 'Loan instalment', '2026-12-10'),
]);

describe('Scheduled page and Installments (plan rule 9)', () => {
  it('lists an Installment with the other waiting rows (story 113)', async () => {
    openSchedule(PATH, SEED);
    expect(await screen.findByRole('button', { name: /Rent/ })).toBeVisible();
    expect(screen.getByText(/Loan instalment/)).toBeVisible();
  });

  it('Pay all due pays the bill and counts an Installment its Loan lacks as not paid (M3.3c F4)', async () => {
    const { user, rows } = openSchedule(PATH, SEED);
    const button = await screen.findByRole('button', { name: 'Pay all due' });
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
    await user.click(button);
    expect(await screen.findByText('Paid 1 entry. 1 could not be paid.')).toBeVisible();
    const states = (await rows()).map((row) => [row.id, row.status]);
    expect(states).toContainEqual(['rent', 'posted']);
    expect(states).toContainEqual(['inst', 'scheduled']);
  });

  it('still shows the Installment on the Calendar', async () => {
    openSchedule('/entries/calendar', SEED);
    expect(await screen.findByRole('link', { name: 'Planned Loan instalment' })).toBeVisible();
  });

  it('still lists the Installment when its Account is closed', async () => {
    const { user } = openSchedule('/accounts/chq', [
      accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' })),
      ...entrySeed(
        [installment('inst', 'Loan instalment', '2026-12-10')].map((entry) => ({
          ...entry,
          accountId: 'chq' as AccountId,
        })),
      ),
    ]);
    await screen.findByRole('heading', { name: 'Chequing' });
    await user.click(screen.getByRole('button', { name: 'Close' }));
    const dialog = await screen.findByRole('dialog', { name: 'Close "Chequing"?' });
    expect(within(dialog).getByText(/Loan instalment/)).toBeVisible();
  });
});
