/** #699: an Entry that is not posted never becomes a Transfer with one posted half. */
import type { StartupResult } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, CivilDate, Entry } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const account = (id: string, name: string) =>
  accountStatement(testAccount({ id: id as AccountId, name }));

const DUE = '2026-12-20' as CivilDate;
const upcoming = { status: 'scheduled', scheduleKind: 'upcoming', occurredOn: DUE, dueOn: DUE };
const monthly = { repeatEvery: 1, repeatUnit: 'monthly', seriesId: 's', seriesOn: DUE };
const series = { ...monthly, scheduleKind: 'repeating', seriesDay: 20 };

/** Opens the Entry, switches it to a Transfer with Till when that is offered, saves; gives what is stored. */
async function convertAndSave(over: Partial<Entry>) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const entry = testEntry({ title: 'Rent', accountId: 'chq' as AccountId, ...over });
  const base = memoryStart([
    ...ONBOARDED,
    account('chq', 'Chequing'),
    account('till', 'Till'),
    ...entrySeed([entry]),
  ]);
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') opened.push(result.database);
    return result;
  };
  const { router } = renderApp({ path: '/entries/entry-1', start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  await within(dialog).findByLabelText('Amount');
  const tab = within(dialog).queryByRole('tab', { name: 'Transfer' });
  // Offered on a posted Entry only.
  expect(tab !== null).toBe(entry.status === 'posted');
  if (tab !== null) {
    await user.click(tab);
    await user.click(
      await screen.findByRole('combobox', { name: entry.direction === 'outflow' ? 'To' : 'From' }),
    );
    await user.click(await screen.findByRole('option', { name: 'Till · CAD' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries');
    });
  }
  const query = (sql: string) => opened[0]?.client.query<Record<string, string | number>>(sql);
  return {
    rows: await query('SELECT account_id, status, occurred_on FROM entries ORDER BY rowid'),
    moved: await query(`SELECT account_id, SUM(CASE direction WHEN 'inflow' THEN amount
      ELSE -amount END) AS moved FROM entries WHERE status = 'posted' GROUP BY account_id`),
  };
}

const PAST = '2026-12-05' as CivilDate;
const overdue = { ...upcoming, occurredOn: PAST, dueOn: PAST };

it.each<[string, Partial<Entry>]>([
  ['an upcoming expense', upcoming as Partial<Entry>],
  ['an upcoming income', { ...upcoming, direction: 'inflow' } as Partial<Entry>],
  ['a repeating expense', { ...upcoming, ...series } as Partial<Entry>],
  ['an overdue income', { ...overdue, direction: 'inflow' } as Partial<Entry>],
  ['a skipped expense', { ...overdue, status: 'skipped' } as Partial<Entry>],
  ['a skipped expense dated ahead', { ...upcoming, status: 'skipped' } as Partial<Entry>],
])('moves no money for %s', async (_name, over) => {
  const { rows, moved } = await convertAndSave(over);
  expect({ moved, statuses: [...new Set(rows?.map((row) => row.status))] }).toEqual({
    moved: [],
    statuses: [over.status],
  });
});

it.each(['outflow', 'inflow'])('makes no second next occurrence for a paid %s', async (way) => {
  const paid = { ...overdue, ...series, status: 'posted', nextOccurrenceCreated: true };
  const { rows } = await convertAndSave({ ...paid, direction: way } as Partial<Entry>);
  expect(rows?.filter((row) => row.status === 'scheduled')).toEqual([]);
});
