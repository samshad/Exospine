/** A waiting loan principal or forgiveness row, which only a Backup brings, in the editor (#700). */
import { type StartupResult } from '@/db';
import { getLoan } from '@/db/repositories/loans-repository';
import { accountStatement, entrySeed, testAccount } from '@/db/testing';
import { loanRow, loanStatement, testLoan } from '@/db/testing/loan-fixture';
import { type AccountId, type CivilDate, type Entry, type LoanId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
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

const CAR = 'l-car' as LoanId;
const START = loanRow('start', CAR, 'loan-principal', 100000, { direction: 'inflow' });
const waiting = (kind: 'loan-principal' | 'loan-forgiveness') =>
  loanRow('w1', CAR, kind, 20000, {
    direction: 'inflow',
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: '2026-12-10' as CivilDate,
    dueOn: '2026-12-10' as CivilDate,
    ...(kind === 'loan-forgiveness' ? { accountId: null } : {}),
  });

function open(rows: readonly Entry[], extra: ReturnType<typeof entrySeed> = []) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([
    ...ONBOARDED,
    ...extra,
    loanStatement(testLoan({ id: CAR, name: 'Car loan', direction: 'borrowed' })),
    ...entrySeed(rows),
  ]);
  renderApp({
    path: '/entries/w1',
    start: async () => {
      const result = await base();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    },
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const client = () => {
    const [database] = opened;
    if (database === undefined) throw new Error('The app is not open yet');
    return database.client;
  };
  const stored = async () => {
    const loan = await getLoan(client(), CAR);
    return {
      entries: (await client().query<{ id: string }>('SELECT id FROM entries ORDER BY id')).map(
        (row) => row.id,
      ),
      bin: (await client().query('SELECT item_type FROM recently_deleted')).length,
      loan: `started ${String(loan?.started)}, paid ${String(loan?.paid)}, forgiven ${String(loan?.forgiven)}, left ${String(loan?.remaining)}`,
    };
  };
  return { user, stored };
}

const AMOUNTS = 'started 100000, paid 0, forgiven 0, left 100000';

describe('Deleting a waiting loan record row from the editor', () => {
  it.each([
    ['forgiveness', [START, waiting('loan-forgiveness')], ['start']],
    ['second principal', [START, waiting('loan-principal')], ['start']],
    ['only principal', [waiting('loan-principal')], []],
  ] as const)('%s: binned, the amounts stay, Undo brings it back', async (_, rows, left) => {
    const { user, stored } = open(rows);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    expect(
      await within(dialog).findByText(
        "This loan entry is never paid. Delete it if you don't need it.",
      ),
    ).toBeVisible();
    const remove = within(dialog).getByRole('button', { name: 'Delete' });
    const before = await stored();
    expect(before.loan).toBe(AMOUNTS);
    await user.click(remove);
    expect(await screen.findByText('Entry deleted')).toBeVisible();
    expect(await stored()).toEqual({ entries: left, bin: 1, loan: AMOUNTS });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await stored()).toEqual(before);
    });
  });
});

describe('A waiting loan record row on a Closed Account', () => {
  it('keeps the closed banner and offers no Delete', async () => {
    const old = testAccount({ id: 'old' as AccountId, name: 'Old', isClosed: true });
    const row = { ...waiting('loan-principal'), accountId: old.id };
    open([START, row], [accountStatement(old)]);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    expect(
      await within(dialog).findByText(
        'Old is a Closed Account. Its entries are read-only history.',
      ),
    ).toBeVisible();
    expect(within(dialog).queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(within(dialog).queryByText(/never paid/)).toBeNull();
  });
});
