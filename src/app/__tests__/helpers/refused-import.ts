import type { StartupResult } from '@/db';
import type { MemoryClient } from '@/db/testing';
import {
  accountStatement,
  createMemoryClient,
  createMemoryStorage,
  testAccount,
} from '@/db/testing';
import type { AccountId } from '@/domain';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { memoryStart, ONBOARDED, renderApp } from './render-app';

type ReadClient = Extract<StartupResult, { kind: 'ready' }>['database']['client'];

export const BROKEN =
  'Nothing was imported. The two sides of a transfer would no longer match. Check the import again before you confirm.';
export const GONE =
  'Nothing was imported. An account that this import uses no longer exists. Check the import again before you confirm.';

/** A pair in one Transfer group, and one Expense that no refusal concerns. */
export const PAIR_FILE = [
  'id,account,amount,currency,date,kind,direction,status,pair_id',
  'a,Cash,-20.00,CAD,2026-12-01,transfer,outflow,posted,tg-1',
  'b,Bank,20.00,CAD,2026-12-01,transfer,inflow,posted,tg-1',
  'c,Cash,5.00,CAD,2026-12-02,standard,outflow,posted,',
].join('\n');

export const BANK_FILE = [
  'Date,Description,Amount,Direction,Account',
  '01/12/2026,Coffee,4.50,Debit,Checking',
  '02/12/2026,Bread,3.00,Debit,Savings',
].join('\n');

export const account = (id: string, name: string) =>
  accountStatement(testAccount({ id: id as AccountId, name }));

/** Entries `x` and `y`, a right pair that takes the file's Transfer group. */
export const takeGroup = (client: MemoryClient) =>
  client.transaction(
    [
      ['x', 'outflow', 'Cash'],
      ['y', 'inflow', 'Bank'],
    ].map(([id, direction, name]) => ({
      sql: `INSERT INTO entries (id, kind, direction, amount, currency, occurred_on, account_id,
          transfer_group, status, created_at, updated_at)
        SELECT ?, 'transfer', ?, 2000, 'CAD', '2026-12-01', id, 'tg-1', 'posted', 0, 0
        FROM accounts WHERE name = ?`,
      params: [id ?? '', direction ?? '', name ?? ''],
    })),
  );

/** Saves the ids of `PAIR_FILE`, so nothing of it is left to import. */
export const saveFileIds = (client: MemoryClient) =>
  client.transaction(
    ['a', 'b', 'c'].map((id) => ({
      sql: `INSERT INTO entries (id, kind, direction, amount, currency, occurred_on, status,
          created_at, updated_at)
        VALUES (?, 'expense', 'outflow', 1, 'CAD', '2026-12-01', 'posted', 0, 0)`,
      params: [id],
    })),
  );

/** Holds every read of the Entry ids until released. */
export function holdReads(client: ReadClient): () => void {
  const query = client.query.bind(client);
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  client.query = async (sql, params) => {
    if (sql === 'SELECT id FROM entries') await held;
    return query(sql, params);
  };
  return release;
}

/** Opens the import screen and picks `file`. */
export async function openImport(file: string, ...seed: ReturnType<typeof account>[]) {
  let client: MemoryClient | undefined;
  const user = userEvent.setup();
  // The screens read through their own client, so slow and failed reads are set on that one.
  let reads: ReadClient | undefined;
  const start = memoryStart([...ONBOARDED, ...seed], createMemoryStorage(), async () => {
    client = await createMemoryClient();
    return client;
  });
  renderApp({
    path: '/settings/data-backup/import',
    start: async () => {
      const result = await start();
      if (result.kind === 'ready') reads = result.database.client;
      return result;
    },
  });
  const pick = async () => {
    await user.upload(
      await screen.findByLabelText('Choose CSV file'),
      new File([file], 'file.csv', { type: 'text/csv' }),
    );
  };
  /** Answers the column mapping of `BANK_FILE`. */
  const mapColumns = async () => {
    await user.click(await screen.findByRole('combobox', { name: 'Date Format' }));
    await user.click(await screen.findByRole('option', { name: 'DD/MM/YYYY' }));
    await user.click(screen.getByRole('button', { name: 'Continue to Import Check' }));
  };
  await pick();
  if (!client) throw new Error('no client');
  if (!reads) throw new Error('no reads');
  return { user, client, reads, pick, mapColumns };
}

export const confirmButton = () => screen.getByRole('button', { name: 'Confirm Import' });
export const entryIds = (client: MemoryClient) =>
  client.query('SELECT id FROM entries ORDER BY id');
