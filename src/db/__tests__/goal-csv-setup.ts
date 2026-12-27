import {
  type AccountId,
  type CurrencyCode,
  type Entry,
  type Goal,
  type GoalId,
  type MinorUnits,
  parseCsvText,
} from '@/domain';

import type { Statement } from '../client/db-client';
import { listAllEntriesForExport } from '../repositories/csv-export-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { goalSavedTotals } from '../repositories/goals-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { openApp } from './csv-import-setup';

export const CARS = 'g1' as GoalId;
export const KWD_GOAL = 'kg' as GoalId;

const account = (id: string, currency: string) =>
  accountStatement(
    testAccount({ id: id as AccountId, name: id, currency: currency as CurrencyCode }),
  );

const GOALS: Record<string, Partial<Goal>> = {
  g1: {},
  jg: { currency: 'JPY' as CurrencyCode },
  kg: { currency: 'KWD' as CurrencyCode },
};

export const goalOfApp = (id: GoalId): Goal =>
  testGoal({ id, name: id, targetAmount: 100000000 as MinorUnits, ...GOALS[id] });

/** `openApp` plus Accounts and Goals in JPY (0 decimals) and KWD (3); `g1` is its CAD Car Goal. */
export async function openGoalApp(seed: readonly Statement[] = []) {
  const app = await openApp([
    account('jpy1', 'JPY'),
    account('jpy2', 'JPY'),
    account('kwd1', 'KWD'),
    account('kwd2', 'KWD'),
    goalStatement(goalOfApp('jg' as GoalId)),
    goalStatement(goalOfApp(KWD_GOAL)),
    ...seed,
  ]);
  return {
    ...app,
    entries: async (): Promise<Entry[]> =>
      (await listAllEntriesForExport(app.client)).map((row) => row.entry),
    savedInSql: async (goal: Goal) => (await goalSavedTotals(app.client, goal)).saved,
    /** The `column` of the row with `id` in an exported file. */
    cell: (csv: string, id: string, column: string): string => {
      const table = parseCsvText(csv);
      if (!table.ok) throw new Error('not a CSV file');
      const row = table.value.rows.find((r) => r.cells[0] === id);
      const value = row?.cells[table.value.headers.indexOf(column)];
      if (value === undefined) throw new Error(`no ${column} for ${id}`);
      return value;
    },
  };
}

export type GoalApp = Awaited<ReturnType<typeof openGoalApp>>;

export const put = (entries: readonly Entry[]): Statement[] =>
  entries.map((entry) => createEntryStatement(entry));
