import { type Database, saveKeys, type Statement } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry, testTransfer } from '@/db/testing';
import type { AccountId, CivilDate, CurrencyCode, EntryId, MinorUnits } from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

const acct = (id: string, name: string, currency = 'CAD'): Statement =>
  accountStatement(testAccount({ id: id as AccountId, name, currency: currency as CurrencyCode }));

const waiting = (id: string, title: string, over: Partial<Parameters<typeof testEntry>[0]> = {}) =>
  testEntry({
    id: id as EntryId,
    accountId: 'chq' as AccountId,
    title,
    status: 'scheduled',
    scheduleKind: 'upcoming',
    dueOn: '2027-01-05' as CivilDate,
    amount: 5000 as MinorUnits,
    occurredOn: '2027-01-05' as CivilDate,
    ...over,
  });

const BASE = [
  ...ONBOARDED,
  acct('chq', 'Chequing'),
  acct('sav', 'Savings'),
  acct('usd', 'Dollars', 'USD'),
];

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

type Row = Record<string, string | number | null>;

async function openClose(entries: Parameters<typeof entrySeed>[0], extra: Statement[] = []) {
  const base = memoryStart([...BASE, ...extra, ...entrySeed(entries)]);
  let database: Database | null = null;
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') database = result.database;
    return result;
  };
  renderApp({ path: '/accounts/chq', start });
  const user = userEvent.setup();
  await screen.findByRole('heading', { name: 'Chequing' });
  await user.click(screen.getByRole('button', { name: 'Close' }));
  const dialog = await screen.findByRole('dialog', { name: 'Close "Chequing"?' });
  const rows = (sql: string) => database?.client.query<Row>(sql) ?? Promise.resolve([]);
  const behind = async (statements: Statement[]) => {
    await database?.tracker.write(saveKeys.preference('behind'), statements);
  };
  return { user, dialog, rows, behind };
}

const STATE = 'SELECT id, account_id, status FROM entries ORDER BY id';
const BIN = 'SELECT title FROM recently_deleted ORDER BY title';

describe('Close dialog with waiting entries', () => {
  it('lists each waiting entry with its amount and due date and Move to / Stop (story 115)', async () => {
    const { user, dialog } = await openClose([
      waiting('rent', 'Rent'),
      waiting('gift', '', { amount: 700 as MinorUnits }),
    ]);
    expect(
      within(dialog).getByText(
        'Balance: $0.00 CAD. It has upcoming entries. Move each to another account, or stop it. A closed account takes no new entries; its past entries stay as read-only history. You can undo this for a few seconds.',
      ),
    ).toBeVisible();
    expect(within(dialog).getByText('$50.00 CAD, due Jan 5, 2027')).toBeVisible();
    expect(within(dialog).getByText('$7.00 CAD, due Jan 5, 2027')).toBeVisible();
    const rent = within(dialog).getByRole('combobox', { name: 'Rent' });
    expect(rent).toHaveTextContent('Move to Cash');
    const detail = within(dialog).getByText('$50.00 CAD, due Jan 5, 2027');
    expect(
      within(dialog).getByText('Rent').compareDocumentPosition(detail) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(detail.compareDocumentPosition(rent) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(dialog).getByRole('combobox', { name: 'Untitled' })).toBeVisible();
    await user.click(rent);
    expect(await screen.findByRole('option', { name: 'Stop' })).toBeVisible();
    expect(screen.getByRole('option', { name: 'Move to Savings' })).toBeVisible();
    expect(screen.queryByRole('option', { name: /Dollars|Chequing/ })).toBeNull();
  });

  it('does not offer the Account the other half of a Transfer sits on (story 115)', async () => {
    const [out, into] = testTransfer('t', 'chq' as AccountId, 'sav' as AccountId, {
      status: 'scheduled',
      scheduleKind: 'upcoming',
      dueOn: '2027-01-05' as CivilDate,
      title: 'Top up',
    });
    const { user, dialog } = await openClose([out, into]);
    const pick = within(dialog).getByRole('combobox', { name: 'Top up' });
    expect(pick).toHaveTextContent('Move to Cash');
    await user.click(pick);
    expect(screen.queryByRole('option', { name: 'Move to Savings' })).toBeNull();
  });

  it('closes, moves and stops in one step and Undo reverses them once (story 115)', async () => {
    const { user, dialog, rows } = await openClose([
      waiting('rent', 'Rent'),
      waiting('gym', 'Gym'),
    ]);
    await user.click(within(dialog).getByRole('combobox', { name: 'Gym' }));
    await user.click(await screen.findByRole('option', { name: 'Stop' }));
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    await screen.findByText('Closed Chequing.');
    expect(await rows(STATE)).toEqual([{ id: 'rent', account_id: 'default', status: 'scheduled' }]);
    expect(await rows(BIN)).toEqual([{ title: 'Gym' }]);
    expect(await rows("SELECT is_closed FROM accounts WHERE id = 'chq'")).toEqual([
      { is_closed: 1 },
    ]);
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await screen.findByRole('button', { name: 'Close' });
    expect(await rows(STATE)).toEqual([
      { id: 'gym', account_id: 'chq', status: 'scheduled' },
      { id: 'rent', account_id: 'chq', status: 'scheduled' },
    ]);
    expect(await rows(BIN)).toEqual([]);
  });

  it('does not stop an entry paid in another tab after the dialog opened', async () => {
    const { user, dialog, rows, behind } = await openClose([
      waiting('rent', 'Rent'),
      waiting('gym', 'Gym'),
    ]);
    await user.click(within(dialog).getByRole('combobox', { name: 'Gym' }));
    await user.click(await screen.findByRole('option', { name: 'Stop' }));
    await behind([{ sql: "UPDATE entries SET status = 'posted' WHERE id = 'gym'", params: [] }]);
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    await screen.findByText('Closed Chequing.');
    expect(await rows(BIN)).toEqual([]);
    expect(await rows(STATE)).toEqual([
      { id: 'gym', account_id: 'chq', status: 'posted' },
      { id: 'rent', account_id: 'default', status: 'scheduled' },
    ]);
  });

  it('shows an entry that appeared meanwhile instead of moving it unseen', async () => {
    const { user, dialog, rows, behind } = await openClose([waiting('rent', 'Rent')]);
    await behind(entrySeed([waiting('late', 'Late')]));
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(await within(dialog).findByRole('combobox', { name: 'Late' })).toBeVisible();
    expect(await rows(STATE)).toEqual([
      { id: 'late', account_id: 'chq', status: 'scheduled' },
      { id: 'rent', account_id: 'chq', status: 'scheduled' },
    ]);
  });

  it("keeps today's dialog when nothing is waiting (story 121)", async () => {
    const { dialog } = await openClose([]);
    expect(within(dialog).queryByRole('combobox')).toBeNull();
    expect(within(dialog).queryByText(/upcoming entries/)).toBeNull();
    expect(
      within(dialog).getByText(
        'Balance: $0.00 CAD. A closed account takes no new entries; its past entries stay as read-only history. You can undo this for a few seconds.',
      ),
    ).toBeVisible();
  });

  it('says Nothing was changed when a close with a plan is refused (story 117)', async () => {
    const controlled = controlledStart([...BASE, ...entrySeed([waiting('gym', 'Gym')])]);
    renderApp({ path: '/accounts/chq', start: controlled.start });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Chequing' });
    await user.click(screen.getByRole('button', { name: 'Close' }));
    const dialog = await screen.findByRole('dialog', { name: 'Close "Chequing"?' });
    await user.click(within(dialog).getByRole('combobox', { name: 'Gym' }));
    await user.click(await screen.findByRole('option', { name: 'Stop' }));
    controlled.stop();
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(await screen.findByText("Couldn't close Chequing. Nothing was changed.")).toBeVisible();
    expect(screen.queryByText('Closed Chequing.')).toBeNull();
  });
});
