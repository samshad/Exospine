// An Account merge and a Restore that both waited: what comes back is on the target, in either order (#738).
import { act } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { type AccountId, type DeleteTarget, type EntryId, type MinorUnits } from '@/domain';

import { accountStatement, testAccount } from '../testing/account-fixture';
import { writeBin } from '../testing/bin-fixture';
import { testBudget } from '../testing/budget-fixture';
import { testEntry } from '../testing/entry-fixture';
import { waitingDatabase } from './restore-waiting-setup';

const env = waitingDatabase();

const source = testAccount({ id: 'a1' as AccountId, name: 'Old' });
const target = testAccount({ id: 'a2' as AccountId, name: 'New' });
const entry = testEntry({
  id: 'e1' as EntryId,
  accountId: source.id,
  amount: 700 as MinorUnits,
});

const TARGETS: readonly (readonly [string, string, DeleteTarget])[] = [
  [
    'Entry',
    "entries WHERE account_id = 'a2' AND amount = 700",
    { type: 'entry', entry, categoryName: null },
  ],
  [
    'Budget',
    `budgets WHERE account_ids = '["a2"]'`,
    {
      type: 'budget',
      budget: testBudget({ accountIds: [source.id] }),
      limits: [],
      manualEntryIds: [],
      excludedEntryIds: [],
    },
  ],
];

const cases = TARGETS.flatMap(([name, onTarget, deleted]) =>
  (['Restore', 'merge'] as const).map((first) => ({ name, onTarget, deleted, first })),
);

it.each(cases)(
  'a deleted $name is back on the target when the waiting $first is stored first',
  async ({ onTarget, deleted, first }) => {
    await writeBin(env.database, [source, target].map(accountStatement));
    const item = await env.bin(deleted);
    const presses = [
      () => env.hooks.current.restore.mutateAsync({ itemId: item.id }),
      () => env.hooks.current.mergeAccounts.mutateAsync({ source, target }),
    ];
    // Both are planned before either is stored; the Save Tracker sends them in this order.
    for (const press of first === 'Restore' ? presses : presses.reverse()) await env.waits(press);
    await act(() => env.database.tracker.flush());
    await vi.waitFor(async () => {
      expect(await env.inBin()).toBe(0);
      expect(await env.count("accounts WHERE id = 'a1'")).toBe(0);
      expect(await env.count(onTarget)).toBe(1);
      expect(env.database.tracker.getState().unsavedCount).toBe(0);
    });
  },
);
