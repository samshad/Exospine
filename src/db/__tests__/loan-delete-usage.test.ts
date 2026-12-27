// @vitest-environment node
import type { Entry, EntryId, LoanId } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { createEntryStatement } from '../repositories/entries-repository';
import { checkLoanDelete, loanDeleteGuard } from '../repositories/loan-delete-repository';
import { readLoanRows } from '../repositories/loan-rows-read';
import { migrate } from '../schema/migrate';
import { testEntry } from '../testing/entry-fixture';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const LOAN = 'loan-1' as LoanId;
const row = (id: string, over: Partial<Entry>): Entry =>
  testEntry({ id: id as EntryId, loanId: LOAN, accountId: null, ...over });
const principal = row('p', { kind: 'loan-principal', occurredOn: '2026-12-01' as never });
const waiting = row('w', { kind: 'loan-payment', status: 'scheduled' });

async function open(...entries: Entry[]) {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([loanStatement(testLoan()), ...entries.map(createEntryStatement)]);
}
const guardHolds = async (own = 'own') => {
  const guard = loanDeleteGuard(LOAN, own);
  const rows = await client.query<{ n: number }>(`SELECT (${guard.sql}) AS n`, guard.params);
  return rows[0]?.n === 1;
};

describe('checkLoanDelete', () => {
  it('allows a Loan with only its first Principal row and waiting Installments', async () => {
    await open(principal, waiting, row('w2', { kind: 'loan-payment', status: 'scheduled' }));
    expect(await checkLoanDelete(client, LOAN)).toMatchObject({ kind: 'allowed' });
    expect(await guardHolds()).toBe(true);
  });

  it('picks the same first Principal row for the read and the delete guard when two share a date', async () => {
    const later = row('a', {
      kind: 'loan-principal',
      occurredOn: '2026-12-01' as never,
      createdAt: 2 as never,
    });
    const earlier = row('z', {
      kind: 'loan-principal',
      occurredOn: '2026-12-01' as never,
      createdAt: 1 as never,
    });
    await open(later, earlier);
    expect((await readLoanRows(client, LOAN)).first?.id).toBe('z');
    // The later-created row is the lend-more row, so it is the Loan's use.
    expect(await checkLoanDelete(client, LOAN)).toMatchObject({
      kind: 'refused',
      usage: { entries: 1 },
    });
  });

  it.each([
    ['a payment', row('x', { kind: 'loan-payment' })],
    ['a forgiveness', row('x', { kind: 'loan-forgiveness' })],
    ['a lend more row', row('x', { kind: 'loan-principal', occurredOn: '2026-12-09' as never })],
  ])('refuses a Loan with %s, counting it', async (_name, extra) => {
    await open(principal, waiting, extra);
    expect(await checkLoanDelete(client, LOAN)).toEqual({
      kind: 'refused',
      usage: { entries: 1, budgets: 0, loans: 0, deletedItems: 0 },
    });
    expect(await guardHolds()).toBe(false);
  });

  const binItem = (type: string) => ({
    sql: `INSERT INTO recently_deleted (id, group_id, item_type, item_id, rows_json, title,
        deleted_at, created_at, updated_at)
      VALUES ('own', 'g', ?, 'x', ?, 'Row', 1, 1, 1)`,
    params: [type, JSON.stringify({ type, rows: [{ id: 'x', loan_id: 'loan-1' }] })],
  });

  it('allows a Loan whose own Entry is in Recently Deleted', async () => {
    await open(principal);
    await client.transaction([binItem('entry')]);
    expect(await checkLoanDelete(client, LOAN)).toMatchObject({ kind: 'allowed' });
    expect(await guardHolds('other')).toBe(true);
  });

  it('still refuses a Loan with a live payment while another of its Entries is in Recently Deleted', async () => {
    await open(principal, row('x2', { kind: 'loan-payment' }));
    await client.transaction([binItem('entry')]);
    expect(await checkLoanDelete(client, LOAN)).toEqual({
      kind: 'refused',
      usage: { entries: 1, budgets: 0, loans: 0, deletedItems: 0 },
    });
    expect(await guardHolds('other')).toBe(false);
  });

  it.each(['transfer', 'goal', 'loan'])(
    'refuses a Loan a Recently Deleted %s item names, and ignores the delete`s own item',
    async (type) => {
      await open(principal);
      await client.transaction([binItem(type)]);
      expect(await checkLoanDelete(client, LOAN)).toMatchObject({
        kind: 'refused',
        usage: { deletedItems: 1 },
      });
      expect(await guardHolds('own')).toBe(true);
      expect(await guardHolds('other')).toBe(false);
    },
  );

  it('says gone for a Loan that is not stored', async () => {
    await open();
    await client.transaction([{ sql: 'DELETE FROM loans', params: [] }]);
    expect(await checkLoanDelete(client, LOAN)).toEqual({ kind: 'gone' });
    expect(await guardHolds()).toBe(false);
  });
});
