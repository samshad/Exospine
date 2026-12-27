// @vitest-environment node
import {
  DEFAULT_ACCOUNT_ID,
  type Entry,
  entryHasTax,
  financedStarts,
  HOME_BOOK_ID,
  type Loan,
  type LoanId,
  type MinorUnits,
  parseTaxRate,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { listBooks } from '../repositories/books-repository';
import { getEntry } from '../repositories/entries-repository';
import { ENTRY_HAS_TAX_SQL, FINANCED_START_SQL } from '../repositories/report-narrowing-sql';
import { loanRow, loanStatement } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import { financedLoan } from './financed-tax-setup';
import { openStudio, STUDIO } from './tax-gap-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const rate = parseTaxRate('15');
const tax = { taxRate: rate.ok ? rate.value : null, taxAmount: 150 as MinorUnits };

/** A Loan and its one start row, taxed; `loan` and `row` change the facts the rule reads. */
function arranged(id: string, loan: Partial<Loan> = {}, row: Partial<Entry> = {}) {
  const saved = financedLoan({ id: id as LoanId, ...loan });
  const start = loanRow(`${id}-start`, saved.id, 'loan-principal', 1150, {
    accountId: null,
    bookId: saved.bookId,
    direction: 'inflow',
    ...tax,
    ...row,
  });
  return { loan: saved, rows: [start] };
}

const cases = [
  arranged('counts'),
  arranged('zero-rate', {}, { taxAmount: 0 as MinorUnits }),
  arranged('amount-only', {}, { taxRate: null }),
  arranged('rate-only', {}, { taxAmount: null }),
  arranged('lent', { direction: 'lent' }),
  arranged('home', { bookId: HOME_BOOK_ID }),
  arranged('untaxed', {}, { taxRate: null, taxAmount: null }),
  arranged('waiting', {}, { status: 'scheduled' }),
  // The three facts that say "no Account" disagree, as only a hand-made Backup can.
  arranged('mode-says-account', { startMode: 'account' }),
  arranged('loan-has-account', { accountId: DEFAULT_ACCOUNT_ID }),
  arranged('row-has-account', {}, { accountId: DEFAULT_ACCOUNT_ID }),
  (() => {
    const { loan, rows } = arranged('two-rows');
    const later = loanRow('two-rows-more', loan.id, 'loan-principal', 200, {
      accountId: null,
      bookId: STUDIO,
      occurredOn: '2026-12-02' as never,
      ...tax,
    });
    return { loan, rows: [later, ...rows] };
  })(),
  (() => {
    const { loan } = arranged('same-day');
    const row = (id: string, createdAt: number) =>
      loanRow(id, loan.id, 'loan-principal', 100, {
        accountId: null,
        bookId: STUDIO,
        createdAt: createdAt as never,
        ...tax,
      });
    return { loan, rows: [row('same-day-a', 9), row('same-day-b', 3), row('same-day-c', 3)] };
  })(),
  (() => {
    const { loan, rows } = arranged('paid');
    const payment = loanRow('paid-payment', loan.id, 'loan-payment', 100, {
      accountId: null,
      bookId: STUDIO,
      ...tax,
    });
    return { loan, rows: [...rows, payment] };
  })(),
];

async function ids(where: string): Promise<string[]> {
  const rows = await client.query<{ id: string }>(
    `SELECT e.id AS id FROM entries e WHERE ${where} ORDER BY e.id`,
    [],
  );
  return rows.map((row) => row.id);
}

describe('the financed start in TypeScript and in SQL (#710)', () => {
  it('finds the same rows, and so does "Taxed only"', async () => {
    const loans = cases.map((c) => c.loan);
    const rows = cases.flatMap((c) => c.rows);
    client = await openStudio([], [...loans.map(loanStatement), ...entrySeed(rows)]);
    const stored = await Promise.all(rows.map((row) => getEntry(client, row.id)));
    const entries = stored.filter((entry): entry is Entry => entry !== null);
    expect(entries).toHaveLength(rows.length);

    const starts = financedStarts(loans, entries, await listBooks(client));
    expect([...starts].sort()).toEqual([
      'amount-only-start',
      'counts-start',
      'paid-start',
      'rate-only-start',
      'same-day-b',
      'two-rows-start',
      'zero-rate-start',
    ]);
    expect(await ids(FINANCED_START_SQL)).toEqual([...starts].sort());
    const hasTax = entries.filter((e) => entryHasTax(e) || starts.has(e.id));
    expect(await ids(ENTRY_HAS_TAX_SQL)).toEqual(hasTax.map((e) => e.id).sort());
  });
});
