import { accountStatement, entrySeed, testAccount, testTransferHalf } from '@/db/testing';
import type { StartupResult, Statement } from '@/db';
import { type AccountId, type EntryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  useBookScopeStore.setState({ scope: { kind: 'all' } });
});

function account(id: string, name: string, closed = false): Statement {
  return accountStatement(testAccount({ id: id as AccountId, name, isClosed: closed }));
}

const half = (id: string, accountId: string, direction: 'outflow' | 'inflow') =>
  testTransferHalf({
    id: id as EntryId,
    accountId: accountId as AccountId,
    direction,
    amount: 1250 as never,
    title: 'Float',
    note: 'Weekly',
    occurredOn: '2026-11-01' as never,
    timeOfDay: 3600,
    transferGroup: 'grp',
  });
const pair = () => [half('out', 'chq', 'outflow'), half('in', 'wal', 'inflow')];
const BASE = [...ONBOARDED, account('chq', 'Chequing'), account('wal', 'Wallet')];

type Row = Record<string, string | number | null>;

function open(path: string, entries = pair(), seed: readonly Statement[] = BASE) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([...seed, ...entrySeed(entries)]);
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') opened.push(result.database);
    return result;
  };
  const rendered = renderApp({ path, start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const rows = () =>
    opened[0]?.client.query<Row>(
      "SELECT * FROM entries WHERE kind = 'transfer' ORDER BY transfer_group, direction DESC",
    ) ?? Promise.resolve([]);
  return { ...rendered, user, rows };
}

describe('Duplicate a Transfer', () => {
  it('opens a new pair dated today with no time, and writes both halves in one save', async () => {
    const { user, rows } = open('/entries/out');
    const edit = await screen.findByRole('dialog', { name: 'Edit entry' });
    await user.click(await within(edit).findByRole('button', { name: 'Duplicate' }));

    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    expect(within(dialog).getByRole('combobox', { name: 'From' })).toHaveTextContent('Chequing');
    expect(within(dialog).getByRole('combobox', { name: 'To' })).toHaveTextContent('Wallet');
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('12.50');
    expect(within(dialog).getByLabelText('Title (optional)')).toHaveValue('Float');
    expect(within(dialog).getByLabelText('Note (optional)')).toHaveValue('Weekly');
    // A Transfer duplicate has no Expense / Income tabs, no Copy and no second Duplicate.
    expect(within(dialog).queryByRole('tab')).toBeNull();
    expect(within(dialog).queryByRole('button', { name: /Copy to account/ })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'Duplicate' })).toBeNull();

    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await rows()).toHaveLength(4);
    });
    const all = await rows();
    const fresh = all.filter((row) => row.id !== 'out' && row.id !== 'in');
    expect(fresh.map((row) => row.direction).sort()).toEqual(['inflow', 'outflow']);
    expect(fresh[0]?.transfer_group).toBe(fresh[1]?.transfer_group);
    expect(fresh[0]?.transfer_group).not.toBe('grp');
    for (const row of fresh) {
      expect(row).toMatchObject({
        amount: 1250,
        title: 'Float',
        note: 'Weekly',
        occurred_on: '2026-12-12',
        time_of_day: null,
      });
    }
    // The original pair is untouched.
    expect(all.filter((row) => row.transfer_group === 'grp')).toHaveLength(2);
  });

  it('asks before discarding unsaved edits, then duplicates the saved Transfer', async () => {
    const { user } = open('/entries/in');
    const edit = await screen.findByRole('dialog', { name: 'Edit entry' });
    await user.type(await within(edit).findByLabelText('Title (optional)'), ' extra');
    await user.click(within(edit).getByRole('button', { name: 'Duplicate' }));
    const ask = await screen.findByRole('dialog', { name: 'Discard changes?' });
    await user.click(within(ask).getByRole('button', { name: 'Discard and duplicate' }));
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    expect(within(dialog).getByLabelText('Title (optional)')).toHaveValue('Float');
  });

  it('does not offer Duplicate on a locked Transfer (a half on a Closed Account)', async () => {
    const seed = [...BASE, account('old', 'Old', true)];
    open('/entries/in', [half('out', 'old', 'outflow'), half('in', 'wal', 'inflow')], seed);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByText(/Closed Account/);
    expect(within(dialog).queryByRole('button', { name: 'Duplicate' })).toBeNull();
  });

  it('does not offer Duplicate on a Transfer with only one half', async () => {
    open('/entries/out', [half('out', 'chq', 'outflow')]);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByText(/other side of this transfer is missing/);
    expect(within(dialog).queryByRole('button', { name: 'Duplicate' })).toBeNull();
  });
});
