// @vitest-environment node
import { createHash } from 'node:crypto';

import {
  buildDeleteBundle,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type LoanId,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import { paid, planLoan, principal } from '../../domain/loans/__tests__/loan-fault-fixtures';
import type { DbClient } from '../client/db-client';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { planUndoGroup } from '../repositories/recently-deleted-undo-group';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { loanStatement } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import { made, openLedger } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const NOW = utcMillis(9000);
const LOAN = 'l1' as LoanId;
const PLAIN = ['a', 'b'].map((id) => made(id, '2027-01-10'));
const PAID = ['p', 'q'].map((id) => paid(id, { loanId: LOAN }));

/** `rows` as one delete action, the group `g`, beside their Account and a Loan with its Principal. */
async function removed(rows: readonly Entry[]) {
  client = await openLedger([]);
  const targets = rows.map((entry) => ({ type: 'entry' as const, entry, categoryName: null }));
  await client.transaction([
    accountStatement(testAccount({ id: DEFAULT_ACCOUNT_ID })),
    loanStatement(planLoan({ id: LOAN })),
    ...entrySeed([principal({ loanId: LOAN }), ...rows]),
    ...deleteBundleStatements(buildDeleteBundle(targets, utcMillis(8000), 'g')),
  ]);
}

/**
 * Taken from the code without the two inputs: a changed digest is a changed Undo. Taken again when
 * the clearing of a Goal link changed (#700), and when entries gained `goal_takes_out` (#704).
 */
it.each([
  ['one Entry', PLAIN.slice(0, 1), 5, 'c0cb633234e5d633'],
  ['several Entries', PLAIN, 10, 'bff7be8fb90dce6c'],
  ['one Loan row', PAID.slice(0, 1), 5, '4226120fd38d0f6e'],
  ['Loan rows and others', [...PAID, ...PLAIN], 20, '56451ca38ac24ba3'],
])('writes the same statements as before for %s', async (_name, rows, count, digest) => {
  await removed(rows);
  const { statements } = await planUndoGroup(client, 'g', NOW);
  const text = JSON.stringify(
    statements.map(({ sql, params }) => [sql.replace(/\s+/g, ' '), params]),
  );
  expect(statements).toHaveLength(count);
  expect(createHash('sha256').update(text).digest('hex').slice(0, 16)).toBe(digest);
});

describe('an Undo with a guard and statements of its own', () => {
  const rename = { sql: `UPDATE loans SET name = 'back' WHERE id = ?`, params: [LOAN] };
  const stored = () =>
    Promise.all(
      ['entries', 'loans', 'recently_deleted', 'delete_markers'].map((table) =>
        client.query(`SELECT * FROM ${table} ORDER BY id`),
      ),
    );
  const planned = (sql: string) =>
    planUndoGroup(client, 'g', NOW, { guard: { sql, params: [] }, statements: [rename] });
  const loanName = async () =>
    (await client.query<{ name: string }>('SELECT name FROM loans'))[0]?.name;

  it.each([
    ['Loan rows', PAID],
    ['rows without a Loan', PLAIN],
  ])('writes all of it or nothing, once, for %s', async (_name, rows) => {
    await removed(rows);
    const before = await stored();
    const held = await planned('1 = 0');
    expect(held.guarded).toHaveLength(rows.length);
    await client.transaction(held.statements);
    expect(await stored()).toEqual(before);

    const { statements } = await planned('1 = 1');
    await client.transaction(statements);
    expect(await loanName()).toBe('back');
    expect(await client.query('SELECT id FROM recently_deleted')).toEqual([]);
    expect(await client.query('SELECT id FROM entries')).toHaveLength(3);

    await client.transaction([{ sql: `UPDATE loans SET name = 'later'`, params: [] }]);
    await client.transaction(statements);
    expect(await loanName()).toBe('later');
  });
});
