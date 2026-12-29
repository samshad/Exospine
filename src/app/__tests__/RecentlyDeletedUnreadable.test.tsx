import { moneyText } from '@/test/money-text';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  account,
  entryTarget,
  itemRow,
  lunch,
  NOW,
  renderBin,
  transferTarget,
} from './helpers/bin-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const at = NOW - 1000;
const BIN = 'SELECT title FROM recently_deleted ORDER BY title';
const ENTRY = "SELECT account_id, amount, currency, occurred_on FROM entries WHERE id = 'e1'";

/** Anything that reads as the money of these Entries, and anything that reads as a date. */
const AMOUNT = /[$−]|12[.,]00|1,?200|CAD|USD|NaN|null|\?\?/;
const DATE = /Nov|Mar|Feb|(?:19|20)\d\d|Invalid|NaN|null|not a date/;

/** Changes only the stored summary of the item `title`, never the rows kept inside it. */
const breakSummary = (column: 'currency' | 'entry_date', value: string, title = 'Lunch e1') => ({
  sql: `UPDATE recently_deleted SET ${column} = ? WHERE title = ?`,
  params: [value, title],
});

const dated = (id: string, over: Parameters<typeof lunch>[1] = {}) =>
  entryTarget(lunch(id, { occurredOn: '2026-11-03' as never, ...over }));

/** The broken item `e1` beside the normal item `e2`, each deleted on its own. */
const pair = [
  { group: 'a', at, targets: [dated('e1')] },
  { group: 'b', at, targets: [dated('e2')] },
];

async function restore(user: ReturnType<typeof renderBin>['user'], title: string) {
  await user.click(within(await itemRow(title)).getByRole('button', { name: 'Restore' }));
}

describe('Recently Deleted: amount and date on a card', () => {
  it('shows the amount and date of a deleted Entry and of a deleted Transfer', async () => {
    const transfer = transferTarget('Chequing', 'Cash', 'chq', 'default');
    const [out, into] = transfer.halves;
    const occurredOn = '2026-10-05' as never;
    const halves: typeof transfer.halves = [
      { ...out, occurredOn },
      { ...into, occurredOn },
    ];
    renderBin([
      { group: 'a', at, targets: [dated('e1')] },
      { group: 'b', at, targets: [{ ...transfer, halves }] },
    ]);
    const entry = await itemRow('Lunch e1');
    expect(entry).toHaveTextContent(moneyText('−$12.00 CAD'));
    expect(entry).toHaveTextContent('Nov 3, 2026');
    const moved = await itemRow('Chequing → Cash');
    expect(moved).toHaveTextContent('$12.50 CAD');
    expect(moved).toHaveTextContent('Oct 5, 2026');
  });

  it('lists an item with an unreadable currency with its date and no amount, and restores it', async () => {
    const { user, rows } = renderBin(pair, [], [breakSummary('currency', '??')]);
    const broken = await itemRow('Lunch e1');
    expect(await itemRow('Lunch e2')).toHaveTextContent(AMOUNT);
    expect(broken).not.toHaveTextContent(AMOUNT);
    expect(broken).toHaveTextContent('Nov 3, 2026');
    await restore(user, 'Lunch e1');
    expect(await screen.findByText('Entry restored')).toBeVisible();
    expect(await rows(ENTRY)).toEqual([
      { account_id: 'default', amount: 1200, currency: 'CAD', occurred_on: '2026-11-03' },
    ]);
    expect(await rows(BIN)).toEqual([{ title: 'Lunch e2' }]);
  });

  it.each(['not a date', '2026-02-30'])(
    'lists an item with the stored date "%s" with its amount and no date, and restores it',
    async (stored) => {
      const { user, rows } = renderBin(pair, [], [breakSummary('entry_date', stored)]);
      const broken = await itemRow('Lunch e1');
      expect(await itemRow('Lunch e2')).toHaveTextContent(DATE);
      expect(broken).not.toHaveTextContent(DATE);
      expect(broken).toHaveTextContent(moneyText('−$12.00 CAD'));
      await restore(user, 'Lunch e1');
      expect(await screen.findByText('Entry restored')).toBeVisible();
      expect(await rows(ENTRY)).toEqual([
        { account_id: 'default', amount: 1200, currency: 'CAD', occurred_on: '2026-11-03' },
      ]);
      expect(await rows(BIN)).toEqual([{ title: 'Lunch e2' }]);
    },
  );

  it('asks for another Account when the currency is unreadable and the Account is closed', async () => {
    const { user, rows } = renderBin(
      [
        {
          group: 'a',
          at,
          targets: [dated('e1', { accountId: 'old' as never, currency: 'USD' as never })],
        },
      ],
      [account('old', 'Old dollars', true, 'USD'), account('usd', 'Dollars', false, 'USD')],
      [breakSummary('currency', '??')],
    );
    await restore(user, 'Lunch e1');
    const dialog = await screen.findByRole('dialog', { name: 'Account is closed' });
    await user.click(within(dialog).getByRole('combobox'));
    await user.click(await screen.findByRole('option', { name: 'Dollars · USD' }));
    await user.click(within(dialog).getByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('Entry restored')).toBeVisible();
    expect(await rows(ENTRY)).toEqual([
      { account_id: 'usd', amount: 1200, currency: 'USD', occurred_on: '2026-11-03' },
    ]);
    expect(await rows(BIN)).toEqual([]);
  });
});
