/** #699: a paid Entry of a Series turned into a Transfer, and a convert form overtaken elsewhere. */
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, CivilDate, Entry, EntryId } from '@/domain';
import { focusManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  closed,
  editor,
  openSchedule,
  setDate,
  startClock,
  type User,
} from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
  focusManager.setFocused(undefined);
});

const day = (value: string) => value as CivilDate;
const account = (id: string, name: string) =>
  accountStatement(testAccount({ id: id as AccountId, name }));
const entry = (over: Partial<Entry>) =>
  testEntry({ title: 'Rent', accountId: 'chq' as AccountId, ...over });
const monthly = (on: string): Partial<Entry> => ({
  scheduleKind: 'repeating',
  repeatEvery: 1,
  repeatUnit: 'monthly',
  seriesId: 's',
  seriesDay: 20,
  seriesOn: day(on),
  occurredOn: day(on),
  dueOn: day(on),
});
const paid = (direction: Entry['direction'], over: Partial<Entry> = {}) =>
  entry({ ...monthly('2026-11-20'), direction, ...over });
/** The occurrence the Series already holds for December. */
const waitingNext = (direction: Entry['direction']) =>
  entry({ ...monthly('2026-12-20'), id: 'entry-2' as EntryId, direction, status: 'scheduled' });

function open(...entries: Entry[]) {
  return openSchedule('/entries/entry-1', [
    account('chq', 'Chequing'),
    account('till', 'Till'),
    ...entrySeed(entries),
  ]);
}

async function switchToTransfer(user: User, direction: Entry['direction']) {
  const dialog = await editor('Edit entry');
  await user.click(within(dialog).getByRole('tab', { name: 'Transfer' }));
  await user.click(
    await screen.findByRole('combobox', { name: direction === 'outflow' ? 'To' : 'From' }),
  );
  await user.click(await screen.findByRole('option', { name: 'Till · CAD' }));
}

const save = async (user: User) => {
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await closed('Edit entry');
};

type App = ReturnType<typeof open>;

/** How many rows the page at `path` gives the Series. */
async function listed(app: App, path: string) {
  await act(() => app.router.navigate(path));
  await screen.findAllByRole('button', { name: /Rent/ });
  return screen.getAllByRole('listitem').filter((item) => item.textContent.includes('Rent')).length;
}

const listedOnce = async (app: App) => {
  expect(await listed(app, '/entries/subscriptions')).toBe(1);
  const header = screen.getByRole('heading', { level: 2, name: 'CAD' }).closest('header');
  const totals = header?.textContent;
  expect(await listed(app, '/entries/scheduled')).toBe(1);
  return totals;
};

it.each(['outflow', 'inflow'] as const)(
  'leaves the next occurrence of a paid %s as it was, listed and counted once',
  async (direction) => {
    const app = open(paid(direction, { nextOccurrenceCreated: true }), waitingNext(direction));
    await editor('Edit entry');
    const next = () => app.query(`SELECT * FROM entries WHERE id = 'entry-2'`);
    const before = await next();
    await switchToTransfer(app.user, direction);
    await save(app.user);
    expect(await next()).toStrictEqual(before);
    const rows = await app.rows();
    expect(rows.filter((row) => row.status === 'scheduled').map((row) => row.id)).toEqual([
      'entry-2',
    ]);
    const [kept, made, ...rest] = rows
      .filter((row) => row.status === 'posted')
      .sort((a) => (a.id === 'entry-1' ? -1 : 1));
    expect(rest).toEqual([]);
    const other = direction === 'outflow' ? 'inflow' : 'outflow';
    expect(kept).toMatchObject({ id: 'entry-1', direction, series_id: 's', amount: 1200 });
    expect(made).toMatchObject({
      direction: other,
      series_id: 's',
      transfer_group: kept?.transfer_group,
      amount: 1200,
    });
    expect(kept?.transfer_group).not.toBeNull();
    // Only the one waiting row counts: as a cost, or as the income it is.
    expect(await listedOnce(app)).toBe(
      direction === 'outflow'
        ? 'CAD$12.00 CAD a month$144.00 CAD in the next 12 months'
        : 'CAD$0.00 CAD a month$0.00 CAD in the next 12 months',
    );
  },
);

const SIDES = 'SELECT status, account_id, direction, series_id, occurred_on, amount FROM entries';

it.each(['outflow', 'inflow'] as const)(
  'makes no next Transfer for a paid %s whose Series ended',
  async (direction) => {
    const app = open(paid(direction, { nextOccurrenceCreated: false }));
    await switchToTransfer(app.user, direction);
    await save(app.user);
    const [from, to] = direction === 'outflow' ? ['chq', 'till'] : ['till', 'chq'];
    const pair = (status: string, occurredOn: string) =>
      [
        [from, 'outflow'],
        [to, 'inflow'],
      ].map(([account_id, way]) => ({
        status,
        account_id,
        direction: way,
        series_id: 's',
        occurred_on: occurredOn,
        amount: 1200,
      }));
    expect(await app.query(`${SIDES} ORDER BY status, direction DESC`)).toEqual(
      pair('posted', '2026-11-20'),
    );
    expect((await app.rows()).filter((row) => row.status === 'scheduled')).toEqual([]);
  },
);

it('takes Save away when the Entry stops being paid under an open convert form', async () => {
  const app = open(paid('outflow', { scheduleKind: null, seriesId: null }));
  await switchToTransfer(app.user, 'outflow');
  await act(async () => {
    await app.write(`UPDATE entries SET status = 'scheduled' WHERE id = 'entry-1'`);
  });
  // Coming back to the tab reads the queries again.
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
  expect(await screen.findByText('Could not open the entry. Try again.')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
});

it('closes without a failure after a convert dated ahead, which waits', async () => {
  // Only an Entry with a schedule kind waits when dated ahead.
  const app = open(entry({ scheduleKind: 'upcoming', dueOn: day('2026-12-12') }));
  await switchToTransfer(app.user, 'outflow');
  setDate(screen.getByRole('dialog'), '2026-12-25');
  let failureShown = false;
  const watch = new MutationObserver(() => {
    if (document.body.textContent.includes('Could not open the entry')) failureShown = true;
  });
  watch.observe(document.body, { childList: true, subtree: true, characterData: true });
  await save(app.user);
  await waitFor(() => {
    expect(app.router.state.location.pathname).toBe('/entries');
  });
  watch.disconnect();
  expect(failureShown).toBe(false);
  expect((await app.rows()).map((row) => row.status)).toEqual(['scheduled', 'scheduled']);
});
