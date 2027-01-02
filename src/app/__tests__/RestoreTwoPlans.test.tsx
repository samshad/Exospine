/** Old waiting Installments beside a newer payment plan, on screen (#663, R7a). */
import type { Database } from '@/db';
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { entrySeed } from '@/db/testing';
import { writeBin } from '@/db/testing/bin-fixture';
import { loanRow, loanStatement, testLoan } from '@/db/testing/loan-fixture';
import { buildDeleteBundle, type Entry, type LoanId, utcMillis } from '@/domain';
import { pressAt } from '@/test/press-at';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { entryTarget, NOW } from './helpers/bin-app';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

const CAR = 'l-car' as LoanId;
const START = loanRow('start', CAR, 'loan-principal', 100000, { direction: 'inflow' });
/** One plan: `count` Installments that wait, all written at `at`. */
const plan = (name: string, at: number, count = 2): Entry[] =>
  Array.from({ length: count }, (_, index) =>
    loanRow(`${name}${String(index)}`, CAR, 'loan-payment', 100000 / count, {
      title: `${name} ${String(index)}`,
      status: 'scheduled',
      createdAt: utcMillis(at),
      updatedAt: utcMillis(at),
    }),
  );
const OLD = plan('Old', NOW - 5000);

async function open(path: string, live: readonly Entry[], deleted: readonly Entry[] = []) {
  const opened: Database[] = [];
  const bundle = buildDeleteBundle(deleted.map(entryTarget), utcMillis(NOW - 3000), 'g');
  const base = memoryStart([
    ...ONBOARDED,
    loanStatement(testLoan({ id: CAR, name: 'Car loan', direction: 'borrowed' })),
    ...entrySeed([START, ...live, ...deleted]),
    ...(deleted.length === 0 ? [] : deleteBundleStatements(bundle)),
  ]);
  renderApp({
    path,
    start: async () => {
      const result = await base();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    },
  });
  const database = await waitFor(() => {
    const [ready] = opened;
    if (ready === undefined) throw new Error('The app is not open yet');
    return ready;
  });
  const ids = async (sql: string) =>
    (await database.client.query<{ id: string }>(sql)).map((row) => row.id);
  return {
    database,
    user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }),
    waiting: () => ids("SELECT id FROM entries WHERE status = 'scheduled' ORDER BY id"),
    bin: () => ids('SELECT item_id AS id FROM recently_deleted ORDER BY item_id'),
  };
}

const idsOf = (rows: readonly Entry[]) => rows.map((row) => row.id);

describe('Old Installments beside another payment plan', () => {
  it('Restore says why, and how it can come back', async () => {
    const live = plan('New', NOW - 1000);
    const { user, waiting, bin } = await open('/settings/recently-deleted', live, OLD.slice(0, 1));
    await user.click(await screen.findByRole('button', { name: 'Restore' }));
    expect(
      await screen.findByText(
        'This loan has another payment plan now, and both together are more than is left on the loan. To bring this entry back, delete the installments that are waiting now, then restore it.',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: /without loan/i })).toBeNull();
    expect(await waiting()).toEqual(idsOf(live));
    expect(await bin()).toEqual(['Old0']);
  });

  it('Undo says why, and how it can come back', async () => {
    const { database, user, waiting, bin } = await open('/entries/Old0', OLD.slice(0, 1));
    await screen.findByLabelText('Amount');
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const undo = await screen.findByRole('button', { name: 'Undo' });
    const live = plan('New', Date.now() + 1000);
    await act(() => writeBin(database, entrySeed(live)));
    await user.click(undo);
    expect(
      await screen.findByText(
        'This loan has another payment plan now, and both together are more than is left on the loan. To bring this entry back, delete the installments that are waiting now, then restore it. It is still in Recently Deleted.',
      ),
    ).toBeVisible();
    expect(await waiting()).toEqual(idsOf(live));
    expect(await bin()).toEqual(['Old0']);
  });

  it('"Restore all" with a quick second press restores once', async () => {
    const newest = plan('New', NOW - 4000);
    const { waiting, bin } = await open('/settings/recently-deleted', [], [...OLD, ...newest]);
    const button = await screen.findByRole('button', { name: 'Restore all' });
    await act(() => new Promise<void>((done) => setTimeout(done, 100)));
    pressAt(button, 100, 100);
    pressAt(button, 100, 100, 2);
    expect(await screen.findByText(/^2 entries restored\. 2 entries stayed/)).toBeVisible();
    await act(() => new Promise<void>((done) => setTimeout(done, 200)));
    expect(screen.getAllByText(/^2 entries restored\. 2 entries stayed/)).toHaveLength(1);
    expect(screen.queryByText(/Nothing was restored/)).toBeNull();
    expect(await waiting()).toEqual(idsOf(newest));
    expect(await bin()).toEqual(idsOf(OLD));
  });
});
