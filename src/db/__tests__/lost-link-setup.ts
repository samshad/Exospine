// Entries with Budget and Goal links, deleted into the bin, and what then happens to the links.
import {
  type AccountId,
  type BudgetId,
  buildDeleteBundle,
  type CurrencyCode,
  type DeleteTarget,
  EMPTY_CLOSE_PLAN,
  type Entry,
  type EntryId,
  type GoalId,
  utcMillis,
} from '@/domain';

import type { DbClient } from '../client/db-client';
import { closeAccountStatements } from '../repositories/account-close-statements';
import { createAccountStatements } from '../repositories/accounts-repository';
import { deleteBudgetStatements } from '../repositories/budget-delete-repository';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { deleteGoalStatements } from '../repositories/goal-delete-repository';
import {
  deleteBundleStatements,
  getBinItem,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { deleteForeverStatements } from '../repositories/recently-deleted-restore';
import { migrate } from '../schema/migrate';
import { binAccount, binEntry } from '../testing/bin-fixture';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { createMemoryClient } from '../testing/memory-client';

export const BUDGET = 'bud' as BudgetId;
export const GOAL = 'goal-1' as GoalId;
export const OTHER_GOAL = 'goal-2' as GoalId;
export const CLOSED = 'a-closed' as AccountId;
export const OPEN = 'a-open' as AccountId;
export const NOW = utcMillis(9_000_000);

const budget = testBudget({ id: BUDGET, kind: 'manual' });
const goal = (id: GoalId, currency = 'CAD') => testGoal({ id, currency: currency as CurrencyCode });

export const linked = (id: string, over: Partial<Entry> = {}) =>
  binEntry(id, { accountId: null, goalId: GOAL, manualBudgetId: BUDGET, ...over });

export const transferPair = (over: Partial<Entry> = {}) =>
  testTransfer('tg', 'from' as AccountId, 'to' as AccountId, { goalId: GOAL, ...over });

/** A Budget, two CAD Goals, four Accounts and these Entries. */
export async function openLinks(rows: readonly Entry[]) {
  const client = await createMemoryClient();
  await migrate(client);
  const closed = binAccount(CLOSED);
  await client.transaction([
    budgetStatement(budget),
    goalStatement(goal(GOAL)),
    goalStatement(goal(OTHER_GOAL)),
    ...[closed, binAccount(OPEN), binAccount('from'), binAccount('to')].flatMap((account) =>
      createAccountStatements(account, null, utcMillis(1)),
    ),
    ...rows.map(createEntryStatement),
  ]);
  return linkTools(client, closed);
}

function linkTools(client: DbClient, closed: ReturnType<typeof binAccount>) {
  return {
    client,
    /** The delete action `g1`; a pair of halves is one Transfer. */
    remove: (entries: readonly Entry[], asTransfer = false) => {
      const [first, second] = entries;
      const targets: DeleteTarget[] =
        asTransfer && first !== undefined && second !== undefined
          ? [{ type: 'transfer', halves: [first, second], fromName: 'From', toName: 'To' }]
          : entries.map((entry) => ({ type: 'entry', entry, categoryName: null }));
      return client.transaction(
        deleteBundleStatements(buildDeleteBundle(targets, utcMillis(5000), 'g1')),
      );
    },
    binBudget: () =>
      client.transaction(
        deleteBudgetStatements(
          budget,
          [],
          { manualEntryIds: [], excludedEntryIds: [] },
          utcMillis(6000),
          'g2',
        ),
      ),
    binGoal: (currency = 'CAD') =>
      client.transaction(deleteGoalStatements(goal(GOAL, currency), [], utcMillis(7000), 'g3')),
    /** Drops a Budget or Goal of the bin for good. */
    forGood: async (rowId: string) => {
      const item = (await listAllBinItems(client)).find((one) => one.itemId === rowId);
      if (item === undefined) throw new Error(`${rowId} is not in Recently Deleted`);
      await client.transaction(deleteForeverStatements(item, utcMillis(8000)));
    },
    goalToEuro: (id: GoalId = GOAL) =>
      client.transaction([{ sql: `UPDATE goals SET currency = 'EUR' WHERE id = ?`, params: [id] }]),
    closeAccount: () =>
      client.transaction(
        closeAccountStatements(closed, null, EMPTY_CLOSE_PLAN, utcMillis(2), 'gc'),
      ),
    write: (plan: { statements: Parameters<DbClient['transaction']>[0] }) =>
      client.transaction(plan.statements),
    links: async (id: string) => {
      const entry = await getEntry(client, id as EntryId);
      return entry === null ? null : { goal: entry.goalId, budget: entry.manualBudgetId };
    },
    binned: (itemId: string) => getBinItem(client, itemId),
  };
}
