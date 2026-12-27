// @vitest-environment node
import type { AccountId, EntryId } from '@/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { RefusedWriteError } from '../client/refused-write-error';
import { createWorkerClient } from '../client/worker-client';
import type { WorkerRequest } from '../client/worker-protocol';
import { createEntryStatement } from '../repositories/entries-repository';
import { updateTransferStatements } from '../repositories/transfer-statements';
import { migrate } from '../schema/migrate';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testEntry, testTransfer } from '../testing/entry-fixture';
import { answer, createEngine, type Engine } from '../worker/sqlite-engine';

const X = testAccount({ id: 'acc-x' as AccountId, name: 'acc-x' });
const Y = testAccount({ id: 'acc-y' as AccountId, name: 'acc-y' });
const Z = testAccount({ id: 'acc-z' as AccountId, name: 'acc-z' });

type Listener = (event: { data: unknown }) => void;

/** The real worker protocol around the real engine; every message is cloned, as between threads. */
async function openWorkerClient(): Promise<DbClient> {
  const sqlite3 = await (await import('@sqlite.org/sqlite-wasm')).default();
  const engine: Engine = createEngine(new sqlite3.oo1.DB(':memory:', 'cw'));
  class EngineWorker {
    private readonly listeners: Listener[] = [];
    addEventListener(type: string, listener: Listener): void {
      if (type !== 'message') return;
      this.listeners.push(listener);
      queueMicrotask(() => {
        listener({ data: { kind: 'boot', ok: true } });
      });
    }
    postMessage(request: WorkerRequest): void {
      const data: unknown = structuredClone({
        kind: 'response',
        ...answer(engine, structuredClone(request)),
      });
      queueMicrotask(() => {
        for (const listener of this.listeners) listener({ data });
      });
    }
    terminate(): void {
      this.listeners.length = 0;
    }
  }
  vi.stubGlobal('Worker', EngineWorker);
  return createWorkerClient();
}

let client: DbClient;
beforeEach(async () => {
  client = await openWorkerClient();
  await migrate(client);
  await client.transaction([X, Y, Z].map(accountStatement));
});
afterEach(async () => {
  await client.close();
  vi.unstubAllGlobals();
});

const write = (...statements: (string | Statement)[]) =>
  client.transaction(statements.map((one) => (typeof one === 'string' ? { sql: one } : one)));
const entry = createEntryStatement(testEntry({ id: 'e' as EntryId, accountId: X.id }));
const pair = (group: string, from = X.id, to = Y.id) => testTransfer(group, from, to);
const transfer = (group: string) => pair(group).map(createEntryStatement);
const where = () => client.query('SELECT id, account_id, transfer_group FROM entries ORDER BY id');
const temp = () => client.query('SELECT name FROM temp.sqlite_master');
const deleteX = [
  `DELETE FROM accounts WHERE id = '${X.id}'`,
  `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
    VALUES ('m', 'accounts', '${X.id}', 0, 0, 0)`,
];
const moveToY = `UPDATE entries SET account_id = '${Y.id}' WHERE account_id = '${X.id}'`;

async function expectRefused(code: string, ...statements: (string | Statement)[]) {
  const before = await where();
  const error: unknown = await write(...statements).catch((reason: unknown) => reason);
  expect(error).toBeInstanceOf(RefusedWriteError);
  expect(error).toMatchObject({ refused: { code } });
  expect(await where()).toEqual(before);
  expect(await temp()).toEqual([]);
}

describe('the order inside one write', () => {
  it.each([
    ['the Account goes first', [...deleteX, moveToY]],
    ['the Entries move first', [moveToY, ...deleteX]],
  ])('does not matter for a merge: %s', async (_name, statements) => {
    await write(entry);
    await write(...statements);
    expect(await where()).toMatchObject([{ id: 'e', account_id: Y.id }]);
  });

  it('refuses an Entry that comes onto the Account before it goes', async () => {
    await expectRefused('account-gone', entry, ...deleteX);
    await write(entry);
    await expectRefused(
      'account-gone',
      moveToY,
      ...deleteX,
      `UPDATE entries SET account_id='acc-x'`,
    );
  });

  it('lets a Transfer be deleted and put back, but not only one half of it', async () => {
    await write(...transfer('t'));
    await write('DELETE FROM entries', ...transfer('t'));
    expect(await where()).toHaveLength(2);
    await expectRefused('transfer-broken', 'DELETE FROM entries', ...transfer('t').slice(0, 1));
  });

  it('looks at both groups when a half changes its group', async () => {
    await write(...transfer('t'), ...transfer('u'));
    const swap = (id: string, to: string) =>
      `UPDATE entries SET transfer_group = '${to}' WHERE id = '${id}'`;
    await expectRefused('transfer-broken', swap('t-out', 'u'));
    // One half may come alone into a new group, so only the group it leaves is broken here.
    await expectRefused('transfer-broken', swap('t-out', 'new'));
    await write(swap('t-out', 'u'), swap('u-out', 't'));
    await write(swap('t-in', 'new'), swap('u-out', 'new'));
    expect(await where()).toHaveLength(4);
  });

  it('sees through an upsert, that breaks a Transfer or moves onto a deleted Account', async () => {
    await write(...transfer('t'));
    const [out] = pair('t');
    const upsert = (account: AccountId, set: string): Statement => {
      const { sql, params = [] } = createEntryStatement({ ...out, accountId: account });
      return { sql: `${sql} ON CONFLICT (id) DO UPDATE SET ${set}`, params };
    };
    const take = 'account_id = excluded.account_id';
    await expectRefused('transfer-broken', upsert(Y.id, take));
    await expectRefused('transfer-broken', upsert(Y.id, take), upsert(Y.id, take));
    await write(upsert(Y.id, "title = 'Rent'"));
    await write(upsert(Z.id, take), ...deleteX);
    await expectRefused('account-gone', upsert(X.id, take));
  });
});

it('saves a Transfer edited to two other Accounts, one half after the other', async () => {
  await write(...transfer('t'));
  await write(...updateTransferStatements(pair('t', Y.id, X.id), ['accountId']));
  await write(...updateTransferStatements(pair('t', Y.id, Z.id), ['accountId']));
  expect(await where()).toMatchObject([{ account_id: Z.id }, { account_id: Y.id }]);
});

it('tells a refusal from a storage failure, and the next write works after either', async () => {
  const onOneAccount = pair('t', X.id, X.id).map(createEntryStatement);
  await expectRefused('transfer-broken', ...onOneAccount);
  const [refused, saved, failed] = await Promise.allSettled([
    write(...onOneAccount),
    write(entry),
    // It breaks the rule too, but storage fails first.
    write(...onOneAccount, 'SELECT * FROM "Refused: transfer-broken"'),
  ]);
  expect(refused).toMatchObject({ status: 'rejected', reason: { kind: 'refused' } });
  expect(saved.status).toBe('fulfilled');
  expect(failed.status).toBe('rejected');
  expect(failed).not.toMatchObject({ reason: { kind: 'refused' } });
  expect(await temp()).toEqual([]);
  await write(...transfer('t'));
  expect(await where()).toHaveLength(3);
});

it('carries the switch through the worker protocol', async () => {
  const onOneAccount = pair('t', X.id, X.id).map(createEntryStatement);
  await client.transaction(onOneAccount, { unchecked: true });
  expect(await where()).toHaveLength(2);
});
