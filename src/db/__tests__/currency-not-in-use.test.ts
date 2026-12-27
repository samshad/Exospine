// @vitest-environment node
import {
  CUSTOM_REPORT_STATE_VERSION,
  DEFAULT_VIEW_SETTINGS,
  type DeleteTarget,
  EMPTY_REPORT_FILTER,
  type SavedReport,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  countCustomCurrencyUsage,
  listCustomCurrencies,
} from '../repositories/custom-currency-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { createSavedReportStatements } from '../repositories/saved-reports-repository';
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
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
beforeEach(async () => {
  client = await createMemoryClient();
  await migrate(client);
  await saveCurrency(client, 'XYZ', 0, 100);
});
afterEach(async () => {
  await client.close();
});

const NOW = utcMillis(9000);
const report: SavedReport = {
  id: 'r1' as SavedReportId,
  name: 'XYZ',
  state: {
    version: CUSTOM_REPORT_STATE_VERSION,
    filter: { ...EMPTY_REPORT_FILTER, currencies: [XYZ], search: 'XYZ' },
    view: DEFAULT_VIEW_SETTINGS,
  },
  sortOrder: 0,
  createdAt: NOW,
  updatedAt: NOW,
};
const titled = currencyEntry({ title: 'XYZ', note: 'XYZ' });
const goal = testGoal({ name: 'XYZ' });

/** The code as words only: live rows, then items in Recently Deleted. */
const WORDS: [string, () => Promise<unknown>][] = [
  ['live Entry title and note', () => client.transaction([createEntryStatement(titled)])],
  ['live Goal name', () => client.transaction([goalStatement(goal)])],
  ['live Budget name', () => client.transaction([budgetStatement(testBudget({ name: 'XYZ' }))])],
  ['live Loan name', () => client.transaction([loanStatement(testLoan({ name: 'XYZ' }))])],
  [
    'live Saved Report name and filter',
    () => client.transaction(createSavedReportStatements(report, NOW)),
  ],
];

const DELETED_WORDS: [string, DeleteTarget][] = [
  ['Entry title and note', { type: 'entry', entry: titled, categoryName: null }],
  ['Goal name', { type: 'goal', goal, entries: [] }],
  ['Account name', { type: 'account', account: testAccount({ name: 'XYZ' }) }],
  ['Saved Report name and filter', { type: 'saved-report', report }],
];

async function canStillChangeAndGo() {
  expect(await countCustomCurrencyUsage(client, XYZ)).toBe(0);
  await saveCurrency(client, 'ABC', 2, 200);
  expect(await listCustomCurrencies(client)).toMatchObject([{ code: 'ABC', exponent: 2 }]);
  await saveCurrency(client, 'XYZ', 0, 300);
  const { left, markers } = await deleteCurrency(client);
  expect(left).toEqual([]);
  expect(markers.filter((row) => JSON.stringify(row).includes('custom_currencies'))).toHaveLength(
    1,
  );
}

describe('the code written as words locks nothing', () => {
  it.each(WORDS)('%s', async (_name, write) => {
    await write();
    await canStillChangeAndGo();
  });

  it.each(DELETED_WORDS)('deleted %s', async (_name, target) => {
    await binTarget(client, target);
    const [row] = await client.query<{ rows_json: string }>(
      'SELECT rows_json FROM recently_deleted',
    );
    expect(row?.rows_json).toContain('"XYZ"');
    await canStillChangeAndGo();
  });
});
