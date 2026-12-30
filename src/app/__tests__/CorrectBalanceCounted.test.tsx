/** #702: a count that matches, typed into the dialog, ends the open question of the Account. */
import { saveKeys, startDatabase, type StartupResult } from '@/db';
import {
  accountStatement,
  createMemoryClient,
  createMemoryStorage,
  entrySeed,
  fixedOwnership,
  testAccount,
  testEntry,
} from '@/db/testing';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';
import type { AccountId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

const chq = 'chq' as AccountId;

function entry(id: string, amount: number, date: string, over: Parameters<typeof testEntry>[0]) {
  return testEntry({
    ...over,
    id: id as EntryId,
    accountId: chq,
    amount: amount as MinorUnits,
    occurredOn: date as CivilDate,
    categoryId: null,
  });
}

// 75.00 counted on Dec 11, then 20.00 logged back on Dec 10: the watch still says 100.00 before.
const SEED = [
  ...ONBOARDED,
  accountStatement(testAccount({ id: chq, name: 'Chequing' })),
  ...entrySeed([
    entry('in', 10000, '2026-12-01', { direction: 'inflow' }),
    entry('late', 2000, '2026-12-10', {}),
    entry('fix', 500, '2026-12-11', { kind: 'balance-correction' }),
  ]),
  {
    sql: `INSERT INTO device_preferences (key, value) VALUES ('countedBalances', ?)`,
    params: ['{"chq":["fix","2026-12-11",10000]}'],
  },
];

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

it('moves the watch on when the count matches', async () => {
  const client = await createMemoryClient();
  const start = async (): Promise<StartupResult> => {
    const result = await startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership: fixedOwnership(),
      openClient: () => Promise.resolve(client),
      requestPersistence: () => Promise.resolve(),
      storage: createMemoryStorage(),
      login: createFakeLoginPort(),
      drive: openFakeDrive,
    });
    if (result.kind !== 'ready') return result;
    const seeded = await result.database.tracker.write(saveKeys.preference('seed'), SEED);
    if (!seeded.saved) throw new Error('test seed was not saved');
    return result;
  };
  renderApp({ path: '/accounts/chq', seed: SEED, start });
  const user = userEvent.setup();

  await screen.findByText('$75.00 CAD', { selector: 'span.text-4xl' });
  await user.click(screen.getByRole('button', { name: 'Correct balance' }));
  const dialog = await screen.findByRole('dialog', { name: 'Correct balance' });
  await within(dialog).findByText('Balance now');
  await user.type(within(dialog).getByLabelText('Counted balance'), '75');
  await user.click(within(dialog).getByRole('button', { name: 'Correct balance' }));

  expect(await screen.findByText('Balance already matches')).toBeInTheDocument();
  await waitFor(async () => {
    const rows = await client.query<{ value: string }>(
      "SELECT value FROM device_preferences WHERE key = 'countedBalances'",
    );
    expect(rows[0]?.value).toBe('{"chq":["fix","2026-12-11",8000]}');
  });
});
