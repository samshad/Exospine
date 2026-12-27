// @vitest-environment node
import { type Entry, type EntryId, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { heldBack } from '../repositories/guarded-delete-statements';
import {
  checkLoanDelete,
  deleteLoanStatements,
  listUnusedLoanEntries,
} from '../repositories/loan-delete-repository';
import { getLoan } from '../repositories/loans-repository';
import { payloadFromJson, payloadToJson } from '../repositories/recently-deleted-payload';
import { getBinItem, listAllBinItems } from '../repositories/recently-deleted-repository';
import {
  deleteForeverStatements,
  restoreStatements,
} from '../repositories/recently-deleted-restore';
import { countCustomCurrencyUsage } from '../repositories/custom-currency-repository';
import { removeRowsStatements } from '../repositories/recently-deleted-statements';
import { migrate } from '../schema/migrate';
import { testEntry } from '../testing/entry-fixture';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const loan = testLoan();
const LOAN = loan.id;
const row = (id: string, over: Partial<Entry> = {}): Entry =>
  testEntry({ id: id as EntryId, loanId: LOAN, accountId: null, ...over });
const principal = row('p', { kind: 'loan-principal', occurredOn: '2026-12-01' as never });
const waiting = row('w', { kind: 'loan-payment', status: 'scheduled' });
const unrelated = row('free', { loanId: null });

async function open(...extra: Entry[]) {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    loanStatement(loan),
    ...[principal, waiting, unrelated, ...extra].map(createEntryStatement),
  ]);
}

/** Deletes the Loan into the bin as `useDeleteLoan` does: read its rows, then the guarded batch. */
async function deleteLoan(groupId = 'g1') {
  const entries = await listUnusedLoanEntries(client, LOAN);
  await client.transaction(deleteLoanStatements(loan, entries, utcMillis(9000), groupId));
  return getBinItem(client, `${groupId}:${LOAN}`);
}

const live = async (id: string) => (await getEntry(client, id as EntryId))?.id ?? 'gone';

describe('Loan bin payload', () => {
  it('keeps the Loan and its rows, and reads them back from rows_json', async () => {
    await open();
    const item = await deleteLoan();
    expect(item?.payload).toMatchObject({ type: 'loan', loan });
    if (item === null) throw new Error('not binned');
    expect(payloadFromJson(payloadToJson(item.payload))).toEqual(item.payload);
    expect((JSON.parse(payloadToJson(item.payload)) as { rows: unknown[] }).rows).toHaveLength(2);
    expect(payloadFromJson('{"type":"loan","loan":{"id":1},"rows":[]}')).toBeNull();
    expect(payloadFromJson('{"type":"loan","loan":null,"rows":[]}')).toBeNull();
  });

  it('is one item titled with the Loan name, with the Principal as its amount', async () => {
    await open();
    expect(await deleteLoan()).toMatchObject({
      itemType: 'loan',
      itemId: LOAN,
      title: 'Loan to Sam',
      amountMinor: 100000,
      currency: 'CAD',
    });
    expect((await listAllBinItems(client)).map((item) => item.id)).toEqual(['g1:loan-1']);
  });
});

describe('Loan delete and restore (story 94)', () => {
  it('takes the Loan, its first Principal row and its Installments, and nothing else', async () => {
    await open();
    await deleteLoan();
    expect(await getLoan(client, LOAN)).toBeNull();
    expect(await live('p')).toBe('gone');
    expect(await live('w')).toBe('gone');
    expect(await live('free')).toBe('free');
    expect(await heldBack(client, 'loans', LOAN, 'g1:loan-1')).toBe(false);
  });

  it('restores the Loan with its Principal row and Installments, as stored, once', async () => {
    await open();
    const item = await deleteLoan();
    if (item === null) throw new Error('not binned');
    await client.transaction(restoreStatements(item, utcMillis(20000)));
    expect(await getLoan(client, LOAN)).toMatchObject({
      loan,
      started: principal.amount,
      remaining: principal.amount,
    });
    expect(await getEntry(client, 'p' as EntryId)).toMatchObject({ kind: 'loan-principal' });
    expect(await getEntry(client, 'w' as EntryId)).toMatchObject({ status: 'scheduled' });
    expect(await getBinItem(client, item.id)).toBeNull();
  });

  it('puts nothing back once the bin row is gone', async () => {
    await open();
    const item = await deleteLoan();
    if (item === null) throw new Error('not binned');
    await client.transaction(deleteForeverStatements(item, utcMillis(20000)));
    await client.transaction(restoreStatements(item, utcMillis(21000)));
    expect(await getLoan(client, LOAN)).toBeNull();
    expect(await live('p')).toBe('gone');
  });

  it('keeps a live Loan with the same id instead of writing over it', async () => {
    await open();
    const item = await deleteLoan();
    if (item === null) throw new Error('not binned');
    await client.transaction([loanStatement({ ...loan, name: 'Back by sync' })]);
    await client.transaction(restoreStatements(item, utcMillis(20000)));
    expect((await getLoan(client, LOAN))?.loan.name).toBe('Back by sync');
  });

  it('lists the Loan row first and each row after it', async () => {
    await open();
    const item = await deleteLoan();
    if (item === null) throw new Error('not binned');
    expect(removeRowsStatements(item).map((s) => s.sql)).toEqual([
      'DELETE FROM loans WHERE id = ?',
      'DELETE FROM entries WHERE id = ?',
      'DELETE FROM entries WHERE id = ?',
    ]);
  });
});

describe('A Loan that is used is not deleted (story 93)', () => {
  it('is refused with the use to show, and nothing is binned', async () => {
    await open(row('pay', { kind: 'loan-payment' }));
    expect(await checkLoanDelete(client, LOAN)).toMatchObject({
      kind: 'refused',
      usage: { entries: 1 },
    });
  });

  it('writes nothing when a payment was posted after the read, and holds back', async () => {
    await open();
    const entries = await listUnusedLoanEntries(client, LOAN);
    await client.transaction([createEntryStatement(row('late', { kind: 'loan-payment' }))]);
    await client.transaction(deleteLoanStatements(loan, entries, utcMillis(9000), 'g1'));
    expect(await getLoan(client, LOAN)).not.toBeNull();
    expect(await listAllBinItems(client)).toEqual([]);
    expect(await heldBack(client, 'loans', LOAN, 'g1:loan-1')).toBe(true);
  });

  it('writes nothing when the Loan is already gone', async () => {
    await open();
    await deleteLoan();
    await deleteLoan('g2');
    expect((await listAllBinItems(client)).map((item) => item.id)).toEqual(['g1:loan-1']);
  });
});

describe('Custom currency usage', () => {
  it('counts a binned Loan once, by the Loan currency or a row currency', async () => {
    client = await createMemoryClient();
    await migrate(client);
    const usd = testLoan({ currency: 'USD' as never });
    const cad = row('cad', { kind: 'loan-payment', status: 'scheduled', loanId: usd.id });
    await client.transaction([loanStatement(usd), createEntryStatement(cad)]);
    await client.transaction(deleteLoanStatements(usd, [cad], utcMillis(9000), 'g1'));
    expect(await countCustomCurrencyUsage(client, 'USD' as never)).toBe(1);
    expect(await countCustomCurrencyUsage(client, 'CAD' as never)).toBe(1);
    expect(await countCustomCurrencyUsage(client, 'EUR' as never)).toBe(0);
  });
});
