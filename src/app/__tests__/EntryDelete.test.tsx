import { controlledStart } from './helpers/controlled-start';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import {
  accountStatement,
  entrySeed,
  testAccount,
  testEntry,
  testTransferHalf,
} from '@/db/testing';
import type { StartupResult, Statement } from '@/db';
import { type AccountId, DEFAULT_ACCOUNT_ID, type EntryId } from '@/domain';
import { UNDO_WINDOW_MS } from '@/shared/lib/undo-window';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const account = (id: string, name: string, closed = false): Statement =>
  accountStatement(testAccount({ id: id as AccountId, name, isClosed: closed }));

const half = (id: string, accountId: string, direction: 'outflow' | 'inflow') =>
  testTransferHalf({
    id: id as EntryId,
    accountId: accountId as AccountId,
    direction,
    amount: 1250 as never,
    title: 'Float',
    transferGroup: 'grp',
  });
const pair = () => [half('out', 'chq', 'outflow'), half('in', DEFAULT_ACCOUNT_ID, 'inflow')];
const lunch = () => testEntry({ id: 'e1' as EntryId, title: 'Lunch' });

type Row = Record<string, string | number | null>;

/** Holds back the Transfer halves read until `release` runs, so the editor shows while they load. */
function gateHalves() {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  return {
    gate,
    release: () => {
      release();
    },
  };
}

function open(
  path: string,
  entries = [lunch()],
  extra: readonly Statement[] = [],
  halvesGate?: Promise<void>,
) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([
    ...ONBOARDED,
    account('chq', 'Chequing'),
    account('old', 'Old', true),
    ...extra,
    ...entrySeed(entries),
  ]);
  const start = async () => {
    const result = await base();
    if (result.kind !== 'ready') return result;
    opened.push(result.database);
    if (halvesGate === undefined) return result;
    const { client } = result.database;
    const slow = Object.create(client, {
      query: {
        value: async (sql: string, params?: never) => {
          if (sql.includes('transfer_group = ?')) await halvesGate;
          return client.query(sql, params);
        },
      },
    }) as typeof client;
    return { ...result, database: { ...result.database, client: slow } };
  };
  const rendered = renderApp({ path, start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const query = (sql: string) => opened[0]?.client.query<Row>(sql) ?? Promise.resolve([]);
  const dialog = async () => {
    const found = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(found).findByLabelText('Amount');
    return found;
  };
  return { ...rendered, user, query, dialog };
}

const ENTRIES = 'SELECT id FROM entries ORDER BY id';
const BIN = 'SELECT item_type FROM recently_deleted';

describe('Delete from the Entry editor', () => {
  it('shows Delete on a saved Entry only', async () => {
    const { dialog } = open('/entries/e1');
    expect(within(await dialog()).getByRole('button', { name: 'Delete' })).toBeVisible();
  });

  it('has no Delete on a new Entry', async () => {
    renderApp({ path: '/entries/new', seed: ONBOARDED });
    const found = await screen.findByRole('dialog', { name: 'New entry' });
    await within(found).findByLabelText('Amount');
    expect(within(found).queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('has no Delete on an Entry of a closed Account', async () => {
    const { dialog } = open('/entries/e1', [
      testEntry({ id: 'e1' as EntryId, accountId: 'old' as AccountId }),
    ]);
    expect(within(await dialog()).queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('deletes at once with unsaved edits, no confirm and no discard prompt', async () => {
    const { user, dialog, query, router } = open('/entries/e1');
    const found = await dialog();
    await user.type(within(found).getByLabelText('Title (optional)'), ' extra');
    await user.click(within(found).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Entry deleted')).toBeVisible();
    expect(screen.queryByText(/Discard changes/)).not.toBeInTheDocument();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries');
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await query(ENTRIES)).toEqual([]);
    expect(await query(BIN)).toEqual([{ item_type: 'entry' }]);
  });

  it('Undo within the window brings the Entry back after the editor has closed', async () => {
    const { user, dialog, query } = open('/entries/e1');
    await user.click(within(await dialog()).getByRole('button', { name: 'Delete' }));
    await screen.findByText('Entry deleted');
    // The editor is gone: the toast and its Undo outlive it.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await query(ENTRIES)).toEqual([{ id: 'e1' }]);
    });
    expect(await query(BIN)).toEqual([]);
  });

  it('lets the Undo expire after 5 seconds and keeps the Entry deleted', async () => {
    const { user, dialog, query } = open('/entries/e1');
    await user.click(within(await dialog()).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Entry deleted')).toBeVisible();
    act(() => {
      vi.advanceTimersByTime(UNDO_WINDOW_MS + 1000);
    });
    await waitFor(() => {
      expect(screen.queryByText('Entry deleted')).not.toBeInTheDocument();
    });
    expect(await query(ENTRIES)).toEqual([]);
    expect(await query(BIN)).toEqual([{ item_type: 'entry' }]);
  });

  it('shows no failure text while the delete is retrying, and the banner counts it', async () => {
    const control = controlledStart([
      ...ONBOARDED,
      ...entrySeed([lunch()]),
      {
        sql: `CREATE TRIGGER refuse_bin BEFORE INSERT ON recently_deleted
            BEGIN SELECT RAISE(ABORT, 'disk full'); END`,
        params: [],
      },
    ]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp({ path: '/entries/e1', start: control.start });
    const found = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(found).findByLabelText('Amount');
    await user.click(within(found).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText('Could not delete this entry.')).not.toBeInTheDocument();
    // The kept delete holds the Entry, which the next tests open too.
    control.stop();
  });

  it('shows no failure text while a bulk Delete is retrying, and keeps the selection', async () => {
    const control = controlledStart([
      ...ONBOARDED,
      ...entrySeed([lunch()]),
      {
        sql: `CREATE TRIGGER refuse_bin BEFORE INSERT ON recently_deleted
            BEGIN SELECT RAISE(ABORT, 'disk full'); END`,
        params: [],
      },
    ]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp({ path: '/entries', start: control.start });
    const tick = await screen.findByRole('checkbox', { name: 'Select Lunch' });
    await user.click(tick);
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText('Could not delete the selected entries.')).not.toBeInTheDocument();
    expect(tick).toBeChecked();
    // This one holds the Entry too.
    control.stop();
  });

  it('shows the failure text when the delete is refused', async () => {
    const control = controlledStart([...ONBOARDED, ...entrySeed([lunch()])]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp({ path: '/entries/e1', start: control.start });
    const found = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(found).findByLabelText('Amount');
    control.stop();
    await user.click(within(found).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Could not delete this entry.')).toBeVisible();
  });

  it('shows the Undo failure text when nothing is left to restore', async () => {
    const { user, dialog, query } = open('/entries/e1');
    await user.click(within(await dialog()).getByRole('button', { name: 'Delete' }));
    await screen.findByText('Entry deleted');
    await query('DELETE FROM recently_deleted');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(
      await screen.findByText("Couldn't undo. The entries are in Recently Deleted."),
    ).toBeVisible();
  });
});

describe('Delete from the Transfer editor', () => {
  it('removes both halves, shows "Transfer deleted" and Undo brings both back', async () => {
    const { user, dialog, query } = open('/entries/out', pair());
    const found = await dialog();
    await user.type(within(found).getByLabelText('Title (optional)'), ' extra');
    await user.click(within(found).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Transfer deleted')).toBeVisible();
    expect(screen.queryByText(/Discard changes/)).not.toBeInTheDocument();
    expect(await query(ENTRIES)).toEqual([]);
    expect(await query(BIN)).toEqual([{ item_type: 'transfer' }]);
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await query(ENTRIES)).toEqual([{ id: 'in' }, { id: 'out' }]);
    });
  });

  it('lets a Transfer with a missing half be deleted (D7)', async () => {
    const { user, dialog, query } = open('/entries/out', [half('out', 'chq', 'outflow')]);
    await user.click(within(await dialog()).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Transfer deleted')).toBeVisible();
    expect(await query(ENTRIES)).toEqual([]);
  });

  it('has no Delete when a half sits on a closed Account', async () => {
    const { dialog } = open('/entries/out', [
      half('out', 'old', 'outflow'),
      half('in', 'chq', 'inflow'),
    ]);
    expect(within(await dialog()).queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('keeps Delete disabled until both halves have loaded', async () => {
    const { gate, release } = gateHalves();
    const { user, query } = open('/entries/out', pair(), [], gate);
    const found = await screen.findByRole('dialog');
    const remove = await within(found).findByRole('button', { name: 'Delete' });
    expect(remove).toBeDisabled();
    await user.click(remove);
    expect(await query(ENTRIES)).toEqual([{ id: 'in' }, { id: 'out' }]);
    act(() => {
      release();
    });
    await waitFor(() => {
      expect(within(found).getByRole('button', { name: 'Delete' })).toBeEnabled();
    });
  });

  it('lets the Transfer Undo expire after 5 seconds and keeps both halves deleted', async () => {
    const { user, dialog, query } = open('/entries/out', pair());
    await user.click(within(await dialog()).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Transfer deleted')).toBeVisible();
    act(() => {
      vi.advanceTimersByTime(UNDO_WINDOW_MS + 1000);
    });
    await waitFor(() => {
      expect(screen.queryByText('Transfer deleted')).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    expect(await query(ENTRIES)).toEqual([]);
    expect(await query(BIN)).toEqual([{ item_type: 'transfer' }]);
  });
});
