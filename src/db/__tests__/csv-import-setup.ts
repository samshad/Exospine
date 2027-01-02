import {
  type AccountId,
  applyImportEdits,
  buildImportPlan,
  type CurrencyCode,
  detectCsvFormat,
  type Entry,
  type EntryId,
  type GoalId,
  type ImportPlan,
  parseCsvText,
  type UtcMillis,
} from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect } from 'vitest';

import type { Statement } from '../client/db-client';
import { useAccountSummaries } from '../hooks/use-account-stats';
import { useCsvExport } from '../hooks/use-csv-export';
import { useCsvImport, useImportContext } from '../hooks/use-csv-import';
import { getEntry } from '../repositories/entries-repository';
import { startDatabase } from '../startup/start-database';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { fixedOwnership } from '../testing/fake-tabs';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

export const CHEQUING = 'chq' as AccountId;
export const SAVINGS = 'sav' as AccountId;
export const TRAVEL = 'usd' as AccountId;

const HEADER = 'id,account,amount,currency,date,kind,direction,status,pair_id,goal_id';
export const OUT = 'out,Chequing,-100.00,CAD,2026-01-02,transfer,outflow,posted,tg-1,';
export const IN = 'in,Savings,100.00,CAD,2026-01-02,transfer,inflow,posted,tg-1,';
/** Ten everyday rows of 5.00 on Chequing. */
export const TEN = Array.from(
  { length: 10 },
  (_, i) => `e${String(i)},Chequing,-5.00,CAD,2026-01-03,standard,outflow,posted,,`,
);

/** A real database with two CAD Accounts, one in USD and two Goals, read and written by the real hooks. `seed` is written with them. */
export async function openApp(seed: readonly Statement[] = []) {
  const client = await createMemoryClient();
  const started = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: () => Promise.resolve(client),
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (started.kind !== 'ready') throw new Error('database did not start');
  const { database } = started;
  await client.transaction([
    accountStatement(testAccount({ id: CHEQUING, name: 'Chequing' })),
    accountStatement(testAccount({ id: SAVINGS, name: 'Savings' })),
    accountStatement(testAccount({ id: TRAVEL, name: 'Travel', currency: 'USD' as CurrencyCode })),
    goalStatement(testGoal({ id: 'g1' as GoalId, name: 'Car' })),
    goalStatement(testGoal({ id: 'g2' as GoalId, name: 'Roof' })),
    ...seed,
  ]);
  const { result } = renderHook(
    () => ({
      ctx: useImportContext(),
      csvImport: useCsvImport(),
      csvExport: useCsvExport(),
      summaries: useAccountSummaries(),
    }),
    { wrapper: wrapperFor(database) },
  );
  await waitFor(() => {
    expect(result.current.ctx.data).toBeDefined();
  });

  const planOf = (csv: string): ImportPlan => {
    const table = parseCsvText(csv);
    const context = result.current.ctx.data;
    if (!table.ok || context === undefined) throw new Error('nothing to plan');
    return buildImportPlan({
      ...context,
      mainCurrency: 'CAD' as CurrencyCode,
      table: table.value,
      format: 'v1',
      now: 1 as UtcMillis,
      generateId: () => crypto.randomUUID(),
    });
  };
  const planAuto = (csv: string): ImportPlan => {
    const table = parseCsvText(csv);
    const context = result.current.ctx.data;
    if (!table.ok || context === undefined) throw new Error('nothing to plan');
    const detected = detectCsvFormat(table.value);
    return buildImportPlan({
      ...context,
      mainCurrency: 'CAD' as CurrencyCode,
      table: table.value,
      format: detected.format,
      ...(detected.format === 'bank' ? { bankMap: detected.bankMap } : {}),
      now: 1 as UtcMillis,
      generateId: () => crypto.randomUUID(),
    });
  };
  return {
    client,
    plan: (...rows: string[]) => planOf([HEADER, ...rows].join('\n')),
    planOf,
    planAuto,
    save: (plan: ImportPlan) => act(() => result.current.csvImport.mutateAsync(plan)),
    /** Waits until the screen knows `count` saved Entries. */
    knows: (count: number) =>
      waitFor(() => {
        expect(result.current.ctx.data?.existingEntryIds.size).toBe(count);
      }),
    exportAll: () => result.current.csvExport.exportAll(),
    stored: () =>
      client.query<{ id: string; account_id: string; amount: number; transfer_group: string }>(
        'SELECT id, account_id, amount, transfer_group FROM entries ORDER BY id',
      ),
    entry: async (id: string): Promise<Entry> => {
      const entry = await getEntry(database.client, id as EntryId);
      if (entry === null) throw new Error(`${id} was not saved`);
      return entry;
    },
    balances: async (expected: Record<string, number>) => {
      await waitFor(() => {
        for (const [id, balance] of Object.entries(expected)) {
          expect(result.current.summaries.data?.get(id as AccountId)?.balance).toBe(balance);
        }
      });
    },
  };
}

/** The Import Check's choice of an Account for the file's account `label`. */
export function choose(plan: ImportPlan, label: string, account: AccountId): ImportPlan {
  const key = plan.accountMappings.find((mapping) => mapping.label === label)?.key;
  if (key === undefined) throw new Error(`no account ${label} in the file`);
  return applyImportEdits(plan, { accountMappings: { [key]: account } });
}

export const mismatchNote = (row: number) =>
  `Row ${String(row)}: the two sides of this transfer do not match; kept as two separate transfers`;
