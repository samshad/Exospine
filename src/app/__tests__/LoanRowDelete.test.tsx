import { type StartupResult } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import { writeBin } from '@/db/testing/bin-fixture';
import { loanRow, loanStatement, testLoan } from '@/db/testing/loan-fixture';
import { type Entry, type LoanId } from '@/domain';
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

const MORE = testEntry({
  id: 'm1' as never,
  title: 'Borrowed more',
  kind: 'loan-principal',
  direction: 'inflow',
  loanId: 'l-car',
  categoryId: null,
  amount: 5000 as never,
});

const CAR = 'l-car' as LoanId;
const START = loanRow('start', CAR, 'loan-principal', 100000, { direction: 'inflow' });
const PAYMENT = loanRow('old', CAR, 'loan-payment', 25000, { title: 'Paid back' });

function open(path: string, rows: readonly Entry[] = [MORE]) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([
    ...ONBOARDED,
    loanStatement(testLoan({ id: 'l-car' as LoanId, name: 'Car loan', direction: 'borrowed' })),
    ...entrySeed(rows),
  ]);
  renderApp({
    path,
    start: async () => {
      const result = await base();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    },
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const ids = async () =>
    (await opened[0]?.client.query<{ id: string }>('SELECT id FROM entries'))?.map((r) => r.id) ??
    [];
  const bin = async () =>
    (await opened[0]?.client.query<{ item_type: string }>(
      'SELECT item_type FROM recently_deleted',
    )) ?? [];
  const record = async (row: Entry) => {
    const [database] = opened;
    if (database === undefined) throw new Error('The app is not open yet');
    await writeBin(database, entrySeed([row]));
  };
  /** Changes the Loan as its form would once no payment is left. */
  const changeLoan = async (set: string) => {
    const [database] = opened;
    if (database === undefined) throw new Error('The app is not open yet');
    await writeBin(database, [{ sql: `UPDATE loans SET ${set} WHERE id = 'l-car'`, params: [] }]);
  };
  return { user, ids, bin, record, changeLoan };
}

describe('Undo of deleted payments whose Loan changed currency or side (#663)', () => {
  const SECOND = loanRow('old2', CAR, 'loan-payment', 5000, { title: 'Paid again' });
  const EUR = "currency = 'EUR'";
  const LENT = "direction = 'lent'";

  it.each([
    [
      'one entry, currency',
      [PAYMENT],
      EUR,
      'This loan is now in EUR, but this entry is in CAD. It can come back once the loan is in CAD again. It is still in Recently Deleted.',
    ],
    [
      'one entry, side',
      [PAYMENT],
      LENT,
      'This loan is now lent, but this entry is from when it was borrowed. It can come back once the loan is borrowed again. It is still in Recently Deleted.',
    ],
    [
      'one entry, both',
      [PAYMENT],
      `${EUR}, ${LENT}`,
      'This loan is now lent in EUR, but this entry is from when it was borrowed in CAD. It can come back once the loan is borrowed in CAD again. It is still in Recently Deleted.',
    ],
    [
      'several entries, both',
      [PAYMENT, SECOND],
      `${EUR}, ${LENT}`,
      'This loan is now lent in EUR, but one of these entries is from when it was borrowed in CAD. It can come back once the loan is borrowed in CAD again. The entries are still in Recently Deleted.',
    ],
    [
      'several entries, currency',
      [PAYMENT, SECOND],
      EUR,
      'This loan is now in EUR, but one of these entries is in CAD. It can come back once the loan is in CAD again. The entries are still in Recently Deleted.',
    ],
    [
      'several entries, side',
      [PAYMENT, SECOND],
      LENT,
      'This loan is now lent, but one of these entries is from when it was borrowed. It can come back once the loan is borrowed again. The entries are still in Recently Deleted.',
    ],
  ])('says why, and they stay in Recently Deleted: %s', async (_, payments, set, text) => {
    const { user, ids, bin, changeLoan } = open('/entries', [START, ...payments]);
    for (const { title } of payments) {
      await user.click(await screen.findByRole('checkbox', { name: `Select ${title}` }));
    }
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    const undo = await screen.findByRole('button', { name: 'Undo' });
    await changeLoan(set);
    await user.click(undo);
    expect(await screen.findByText(text)).toBeVisible();
    expect(await ids()).toEqual(['start']);
    expect(await bin()).toHaveLength(payments.length);
  });
});

describe('Undo of a deleted payment that no longer fits its Loan', () => {
  it('says why on the screen, and the payment stays in Recently Deleted', async () => {
    const { user, ids, bin, record } = open('/entries', [START, PAYMENT]);
    await user.click(await screen.findByRole('checkbox', { name: 'Select Paid back' }));
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    const undo = await screen.findByRole('button', { name: 'Undo' });
    expect(await ids()).toEqual(['start']);
    await record(loanRow('new', CAR, 'loan-payment', 100000));
    await user.click(undo);
    expect(
      await screen.findByText(
        'This loan is already settled, so this entry cannot be restored. It is still in Recently Deleted.',
      ),
    ).toBeVisible();
    expect((await ids()).sort()).toEqual(['new', 'start']);
    expect(await bin()).toEqual([{ item_type: 'entry' }]);
  });

  it('says why after a delete from the editor too', async () => {
    const { user, ids, record } = open('/entries/old', [START, PAYMENT]);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await user.click(await within(dialog).findByRole('button', { name: 'Delete' }));
    const undo = await screen.findByRole('button', { name: 'Undo' });
    await record(loanRow('new', CAR, 'loan-payment', 90000));
    await user.click(undo);
    expect(
      await screen.findByText(
        'Restoring this would pay more than is left on the loan. It is still in Recently Deleted.',
      ),
    ).toBeVisible();
    expect((await ids()).sort()).toEqual(['new', 'start']);
  });
});

describe('Deleting a lend or borrow-more row (a wrong amount is fixed by deleting it)', () => {
  it('deletes from the editor, then Undo brings it back', async () => {
    const { user, ids, bin } = open('/entries/m1');
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await user.click(await within(dialog).findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Entry deleted')).toBeVisible();
    expect(await ids()).toEqual([]);
    expect(await bin()).toEqual([{ item_type: 'entry' }]);
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await ids()).toEqual(['m1']);
    });
  });

  it('deletes from the Entries list', async () => {
    const { user, ids, bin } = open('/entries');
    await user.click(await screen.findByRole('checkbox', { name: 'Select Borrowed more' }));
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(async () => {
      expect(await ids()).toEqual([]);
    });
    expect(await bin()).toEqual([{ item_type: 'entry' }]);
  });
});
