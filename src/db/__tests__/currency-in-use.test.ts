// @vitest-environment node
import { type AccountId, type CurrencyCode, type DeleteTarget, utcMillis } from '@/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { planDeleteBudget } from '../repositories/budget-delete-repository';
import {
  countCustomCurrencyUsage,
  listCustomCurrencies,
} from '../repositories/custom-currency-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { planDeleteGoal } from '../repositories/goal-delete-repository';
import { deleteLoanStatements } from '../repositories/loan-delete-repository';
import { setMainCurrencyStatement } from '../repositories/settings-repository';
import { migrate } from '../schema/migrate';
import { testAccount } from '../testing/account-fixture';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import {
  binTarget,
  currencyEntry,
  deleteCurrency,
  saveCurrency,
  XYZ,
} from '../testing/currency-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';

const NOW = utcMillis(9000);

let client: DbClient;
beforeEach(async () => {
  client = await createMemoryClient();
  await migrate(client);
  await saveCurrency(client, 'XYZ', 0, 100);
});
afterEach(async () => {
  await client.close();
});

const goal = testGoal({ currency: XYZ });
const budget = testBudget({ currency: XYZ });
const loan = testLoan({ currency: XYZ });
const bin = (target: DeleteTarget) => binTarget(client, target);
const enter = (over: Parameters<typeof currencyEntry>[0]) =>
  client.transaction([createEntryStatement(currencyEntry(over))]);

/** Every part of the rule, each the only thing that uses the code. */
const USES: [string, () => Promise<unknown>][] = [
  [
    'Account',
    () =>
      client.transaction([
        {
          sql: `INSERT INTO accounts (id, name, currency, created_at, updated_at)
            VALUES ('a9', 'Vault', 'XYZ', 10, 10)`,
        },
      ]),
  ],
  ['Entry currency', () => enter({ currency: XYZ })],
  ['Entry equivalent', () => enter({ equivalentCurrency: XYZ })],
  ['Goal', () => client.transaction([goalStatement(goal)])],
  ['Budget', () => client.transaction([budgetStatement(budget)])],
  ['Loan', () => client.transaction([loanStatement(loan)])],
  ['Main Currency', () => client.transaction([setMainCurrencyStatement(XYZ, NOW)])],
  [
    'deleted Entry',
    () => bin({ type: 'entry', entry: currencyEntry({ currency: XYZ }), categoryName: null }),
  ],
  [
    'deleted equivalent of an Entry',
    () =>
      bin({
        type: 'entry',
        entry: currencyEntry({ equivalentCurrency: XYZ }),
        categoryName: null,
      }),
  ],
  [
    'deleted Transfer',
    () =>
      bin({
        type: 'transfer',
        halves: testTransfer('t', 'a1' as AccountId, 'a2' as AccountId, { currency: XYZ }),
        fromName: 'A',
        toName: 'B',
      }),
  ],
  ['deleted Account', () => bin({ type: 'account', account: testAccount({ currency: XYZ }) })],
  [
    'deleted Goal',
    async () => {
      await client.transaction([goalStatement(goal)]);
      await client.transaction((await planDeleteGoal(client, goal.id, NOW, 'g')) ?? []);
    },
  ],
  [
    'deleted Entry inside a Goal',
    () => bin({ type: 'goal', goal: testGoal(), entries: [currencyEntry({ currency: XYZ })] }),
  ],
  [
    'deleted Loan',
    async () => {
      await client.transaction([loanStatement(loan)]);
      await client.transaction(deleteLoanStatements(loan, [], NOW, 'g'));
    },
  ],
  [
    'deleted Budget',
    async () => {
      await client.transaction([budgetStatement(budget)]);
      await client.transaction((await planDeleteBudget(client, budget.id, NOW, 'g')) ?? []);
    },
  ],
];

describe.each(USES)('a Custom Currency used only by the %s', (_name, use) => {
  beforeEach(async () => {
    await use();
  });

  it('keeps its code and its decimal places', async () => {
    await saveCurrency(client, 'ABC', 2, 200);
    expect(await listCustomCurrencies(client)).toMatchObject([{ code: 'XYZ', exponent: 0 }]);
  });

  it('is not deleted and gets no Delete Marker', async () => {
    const { left, markers } = await deleteCurrency(client);
    expect(left).toEqual(['XYZ']);
    expect(markers).not.toContainEqual({ table_name: 'custom_currencies', row_id: 'cc-1' });
  });

  it('counts as used', async () => {
    expect(await countCustomCurrencyUsage(client, XYZ)).toBeGreaterThan(0);
  });
});

describe('one thing that names the code more than once counts once', () => {
  const both = { currency: XYZ, equivalentCurrency: XYZ };

  it('an Entry with it in both columns', async () => {
    await enter(both);
    expect(await countCustomCurrencyUsage(client, XYZ)).toBe(1);
  });

  it('a deleted item with it in several fields', async () => {
    await bin({
      type: 'goal',
      goal,
      entries: [currencyEntry(both)],
    });
    expect(await countCustomCurrencyUsage(client, XYZ)).toBe(1);
  });
});

it.each(['not json', '', '{"type":"goal"'])(
  'a stored payload %j names nothing, and the column of the item still counts',
  async (text) => {
    await bin({ type: 'goal', goal, entries: [] });
    await client.transaction([
      { sql: 'UPDATE recently_deleted SET rows_json = ?', params: [text] },
    ]);
    expect(await countCustomCurrencyUsage(client, XYZ)).toBe(1);
    expect(await countCustomCurrencyUsage(client, 'CAD' as CurrencyCode)).toBe(0);
    await saveCurrency(client, 'ABC', 2, 200);
    expect(await listCustomCurrencies(client)).toMatchObject([{ code: 'XYZ', exponent: 0 }]);
  },
);
