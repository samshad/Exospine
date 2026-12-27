import type { AccountId, EntryId } from '@/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { SqlValue, Statement } from '../client/db-client';
import { RefusedWriteError } from '../client/refused-write-error';
import { createEntryStatement } from '../repositories/entries-repository';
import { migrate } from '../schema/migrate';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testEntry, testTransfer } from '../testing/entry-fixture';
import { createMemoryClient, type MemoryClient } from '../testing/memory-client';

const X = testAccount({ id: 'acc-x' as AccountId, name: 'X' });
const Y = testAccount({ id: 'acc-y' as AccountId, name: 'Y' });
/** Has a Delete Marker and no row. */
const GONE = 'acc-gone' as AccountId;
/** Has neither. */
const ABSENT = 'acc-absent' as AccountId;

const entryOn = (id: string, accountId: AccountId | null) =>
  createEntryStatement(testEntry({ id: id as EntryId, accountId, title: 'Groceries' }));
const transfer = (group: string, from: AccountId = X.id, to: AccountId = Y.id) =>
  testTransfer(group, from, to).map(createEntryStatement);
const markGone = (id: string): Statement => ({
  sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
    VALUES (?, 'accounts', ?, 0, 0, 0)`,
  params: [`m-${id}`, id],
});
const loanOn = (accountId: string | null): Statement => ({
  sql: `INSERT INTO loans (id, name, direction, currency, book_id, start_mode, account_id, plan_kind,
      created_at, updated_at)
    VALUES ('l1', 'Car', 'borrowed', 'CAD', 'home', 'new', ?, 'flexible', 0, 0)`,
  params: [accountId],
});

let client: MemoryClient;
beforeEach(async () => {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([accountStatement(X), accountStatement(Y), markGone(GONE)]);
});
afterEach(() => client.close());

const write = (...statements: (string | Statement)[]) =>
  client.transaction(statements.map((one) => (typeof one === 'string' ? { sql: one } : one)));
/** Data from before the check: put in with it off. */
const old = (...statements: Statement[]) => client.transaction(statements, { unchecked: true });
const all = async () => [
  ...(await client.query('SELECT * FROM entries ORDER BY id')),
  ...(await client.query('SELECT * FROM loans ORDER BY id')),
  ...(await client.query('SELECT * FROM accounts ORDER BY id')),
];
const temp = () => client.query<{ name: string }>('SELECT name FROM temp.sqlite_master');

async function expectRefused(code: string, ...statements: (string | Statement)[]) {
  const before = await all();
  const error: unknown = await write(...statements).then(
    () => 'saved',
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(RefusedWriteError);
  expect((error as RefusedWriteError).refused.code).toBe(code);
  expect(await all()).toEqual(before);
  expect(await temp()).toEqual([]);
  return (error as RefusedWriteError).refused.item;
}
async function expectSaved(...statements: (string | Statement)[]) {
  await write(...statements);
  expect(await temp()).toEqual([]);
}
const row = async (id: string): Promise<Record<string, SqlValue> | undefined> =>
  (await client.query('SELECT * FROM entries WHERE id = ?', [id]))[0];

describe('an Account that is gone', () => {
  it('refuses a new Entry on it, and names the Entry', async () => {
    expect(await expectRefused('account-gone', entryOn('ok', X.id), entryOn('e', GONE))).toEqual({
      type: 'entry',
      title: 'Groceries',
      amount: 1200,
      currency: 'CAD',
      occurredOn: '2026-12-12',
      categoryId: 'cat-groceries',
      transferGroup: null,
    });
  });

  it('refuses to move an Entry onto it', async () => {
    await write(entryOn('e', X.id));
    await expectRefused('account-gone', `UPDATE entries SET account_id = '${GONE}'`);
  });

  it('refuses a new and a moved Loan on it, and names the Loan', async () => {
    expect(await expectRefused('account-gone', loanOn(GONE))).toEqual({
      type: 'loan',
      name: 'Car',
    });
    await write(loanOn(X.id));
    await expectRefused('account-gone', `UPDATE loans SET account_id = '${GONE}'`);
  });

  it.each([
    ['an Entry', entryOn('e', X.id)],
    ['a Loan', loanOn(X.id)],
  ])('refuses to delete it while %s stays on it', async (_name, item) => {
    await write(item);
    await expectRefused(
      'account-gone',
      `DELETE FROM accounts WHERE id = '${X.id}'`,
      markGone(X.id),
    );
  });

  it('lets it go when what was on it moves in the same write', async () => {
    await write(entryOn('e', X.id), loanOn(X.id));
    await expectSaved(
      `DELETE FROM accounts WHERE id = '${X.id}'`,
      markGone(X.id),
      `UPDATE entries SET account_id = '${Y.id}'`,
      'UPDATE loans SET account_id = NULL',
    );
  });

  it('allows no Account, and one that is absent without a Delete Marker', async () => {
    await expectSaved(entryOn('none', null), entryOn('absent', ABSENT), loanOn(null));
  });

  it('asks nothing of an old Entry on it that gets a new title or amount', async () => {
    await old(entryOn('e', GONE));
    await expectSaved("UPDATE entries SET title = 'New'");
    await expectSaved('UPDATE entries SET amount = 5');
    // An insert that meets the old row and leaves it on its Account puts nothing there.
    const { sql, params = [] } = entryOn('e', GONE);
    await expectSaved({ sql: sql.replace('INSERT INTO', 'INSERT OR REPLACE INTO'), params });
    await expectSaved({ sql: sql.replace('INSERT INTO', 'INSERT OR IGNORE INTO'), params });
    expect(await row('e')).toMatchObject({ title: 'Groceries', amount: 1200, account_id: GONE });
  });
});

describe('a Transfer', () => {
  it('saves a new right one, and a single half', async () => {
    await expectSaved(...transfer('t'));
    await expectSaved(...transfer('half').slice(0, 1));
  });

  it.each([
    ['on one Account', "account_id = 'acc-x'"],
    ['with one direction', "direction = 'outflow'"],
    ['with a direction that is none', "direction = 'sideways' WHERE id = 't-in'"],
    ['with two amounts', "amount = 1 WHERE id = 't-in'"],
    ['with two currencies', "currency = 'USD' WHERE id = 't-in'"],
    ['with no Account on one side', "account_id = NULL WHERE id = 't-in'"],
  ])('refuses a new one, and a right one that ends up, %s', async (_name, set) => {
    await expectRefused('transfer-broken', ...transfer('t'), `UPDATE entries SET ${set}`);
    await write(...transfer('t'));
    await expectRefused('transfer-broken', `UPDATE entries SET ${set}`);
  });

  it('refuses a new one with three rows, and a third row on a right one', async () => {
    const third = createEntryStatement({
      ...testTransfer('t', X.id, Y.id)[0],
      id: 'third' as EntryId,
    });
    await expectRefused('transfer-broken', ...transfer('t'), third);
    await write(...transfer('t'));
    await expectRefused('transfer-broken', third);
  });

  it('refuses to delete one half, or to take it out of the group', async () => {
    await write(...transfer('t'));
    expect(
      await expectRefused('transfer-broken', "DELETE FROM entries WHERE id = 't-out'"),
    ).toEqual({
      type: 'entry',
      title: '',
      amount: 1200,
      currency: 'CAD',
      occurredOn: '2026-12-12',
      categoryId: null,
      transferGroup: 't',
    });
    await expectRefused(
      'transfer-broken',
      "UPDATE entries SET transfer_group = NULL WHERE id = 't-out'",
    );
  });

  it('saves both halves changed one after the other, a new title, and the delete of both', async () => {
    await write(...transfer('t'));
    await expectSaved(
      "UPDATE entries SET amount = 7 WHERE id = 't-out'",
      "UPDATE entries SET amount = 7 WHERE id = 't-in'",
    );
    await expectSaved("UPDATE entries SET title = 'Rent' WHERE id = 't-in'");
    await expectSaved(
      "DELETE FROM entries WHERE id = 't-in'",
      "DELETE FROM entries WHERE id = 't-out'",
    );
  });

  it('leaves one that was already wrong alone: new title, new amount, delete', async () => {
    await old(...transfer('t', X.id, X.id));
    await expectSaved("UPDATE entries SET title = 'Rent'");
    await expectSaved('UPDATE entries SET amount = 7');
    await expectSaved("DELETE FROM entries WHERE id = 't-out'");
    await expectSaved("DELETE FROM entries WHERE id = 't-in'");
  });

  it('refuses an INSERT OR REPLACE that breaks a right one, whichever way', async () => {
    await write(...transfer('t'));
    const [half] = testTransfer('t', X.id, Y.id);
    const replace = (changes: Partial<typeof half>) => {
      const { sql, params = [] } = createEntryStatement({ ...half, ...changes });
      return { sql: sql.replace('INSERT INTO', 'INSERT OR REPLACE INTO'), params };
    };
    expect(replace({}).sql).toContain('INSERT OR REPLACE');
    await expectRefused('transfer-broken', replace({ accountId: Y.id }));
    // Twice in one write: the second must not note the broken one as how it stood before.
    await expectRefused(
      'transfer-broken',
      replace({ accountId: Y.id }),
      replace({ accountId: Y.id }),
    );
    await expectRefused('transfer-broken', replace({ transferGroup: 'other' }));
    await expectSaved(replace({ title: 'Rent' }));
  });
});

it('counts what else the refused write touched, a Transfer once', async () => {
  const othersIn = async (...statements: (string | Statement)[]) => {
    const error: unknown = await write(...statements).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(RefusedWriteError);
    return (error as RefusedWriteError).refused.others;
  };
  expect(await othersIn(entryOn('e', GONE))).toBe(0);
  expect(await othersIn(...transfer('t', X.id, X.id))).toBe(0);
  expect(await othersIn(...transfer('t', X.id, GONE))).toBe(0);
  expect(await othersIn(entryOn('e', GONE), ...transfer('t'), loanOn(X.id))).toBe(2);
  expect(await othersIn(loanOn(GONE), entryOn('e', X.id))).toBe(1);
  await write(entryOn('a', X.id), entryOn('b', X.id), entryOn('c', X.id));
  expect(await othersIn(`UPDATE entries SET account_id = '${GONE}'`)).toBe(2);
});

it('leaves no TEMP table or trigger after a saved, a failed and a refused write', async () => {
  await expectSaved(entryOn('e', X.id));
  await expect(write(entryOn('e2', X.id), 'SELECT * FROM nope')).rejects.toThrow('nope');
  expect(await temp()).toEqual([]);
  await expectRefused('account-gone', entryOn('e3', GONE));
  await expectSaved(entryOn('e4', X.id));
});

it('works while a table is dropped or renamed', async () => {
  await expectSaved(entryOn('e', X.id), 'ALTER TABLE loans RENAME TO loans_away');
  await expectSaved(entryOn('e2', GONE), 'DROP TABLE delete_markers');
  await expectSaved(...transfer('t'), 'DROP TABLE entries');
  await expectSaved('DELETE FROM accounts');
});
