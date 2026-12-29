import {
  type CurrencyCode,
  type Entry,
  parseCurrencyCode,
  parseTaxFilingId,
  type TaxFilingId,
  type TaxSettlementProblem,
  type TotalAmount,
  validateTaxSettlement,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { listAccounts } from './accounts-repository';
import { listBooks } from './books-repository';
import { getEntry, updateEntryEditorFieldsStatement } from './entries-repository';
import type { EntryEditFields } from './entry-columns';
import { insertEntryOnceStatement } from './repeat-statements';
import { POSTED, readSafeSum, safeSum } from './sql-fragment';

/** What an edit of a tax payment or refund writes: never its kind, side, Book or filed period. */
const TAX_SETTLEMENT_SAVE_FIELDS: EntryEditFields = [
  'accountId',
  'currency',
  'amount',
  'occurredOn',
  'timeOfDay',
  'title',
  'note',
  'equivalentAmount',
  'equivalentCurrency',
];

/** A tax payment or refund the write does not take; `problems` says why. */
export class TaxSettlementRefusedError extends Error {
  readonly problems: readonly (TaxSettlementProblem | 'entry-gone')[];

  constructor(problems: readonly (TaxSettlementProblem | 'entry-gone')[]) {
    super(`Tax payment not saved: ${problems.join(', ')}`);
    this.name = 'TaxSettlementRefusedError';
    this.problems = problems;
  }
}

/**
 * The one row write of a tax payment or refund (#706), new or edited: checked against the Accounts,
 * Books and the stored row as they are now, then sent as every Entry save is, so a repeated new one
 * adds nothing. Throws `TaxSettlementRefusedError` and writes nothing when the check fails.
 */
export async function planSaveTaxSettlement(
  client: ReadClient,
  entry: Entry,
  isNew: boolean,
): Promise<Statement> {
  const [accounts, books, stored] = await Promise.all([
    listAccounts(client),
    listBooks(client),
    getEntry(client, entry.id),
  ]);
  if (!isNew && stored === null) throw new TaxSettlementRefusedError(['entry-gone']);
  // The stored row is what an edit changes: a kind it never had cannot be edited into one.
  const checked = validateTaxSettlement(
    stored !== null && stored.kind !== entry.kind ? { ...entry, kind: stored.kind } : entry,
    { accounts, books, stored },
  );
  if (!checked.ok) throw new TaxSettlementRefusedError(checked.error);
  return isNew
    ? insertEntryOnceStatement(entry)
    : updateEntryEditorFieldsStatement(entry, TAX_SETTLEMENT_SAVE_FIELDS);
}

/**
 * What was paid for one filed period in one currency: payments less refunds, so below 0 when more
 * came back. With no filing, the two stay apart.
 */
export interface TaxPaid {
  readonly currency: CurrencyCode;
  readonly paid: TotalAmount;
}

/**
 * "Paid for this filing", for every filing that has a payment, the currencies in code order. Posted
 * rows only, whatever their Book. A link to a filing that is gone is listed too, and `null` holds
 * the rows that name no filing (as from a CSV), with payments and refunds as two sums per currency,
 * so that a refund does not hide a payment.
 */
export async function listTaxPaid(
  client: ReadClient,
): Promise<ReadonlyMap<TaxFilingId | null, readonly TaxPaid[]>> {
  const rows = await client.query<{
    filing: string | null;
    currency: string;
    paid: number | null;
    paid_too_large: number;
  }>(
    `SELECT tax_filing_id AS filing, currency,
       ${safeSum("CASE direction WHEN 'outflow' THEN amount ELSE -amount END", 'paid')}
     FROM entries
     WHERE kind = 'tax-settlement' AND ${POSTED}
     GROUP BY tax_filing_id, currency, CASE WHEN tax_filing_id IS NULL THEN direction END
     ORDER BY tax_filing_id, currency, CASE WHEN tax_filing_id IS NULL THEN direction END`,
  );
  const byFiling = new Map<TaxFilingId | null, TaxPaid[]>();
  for (const row of rows) {
    const filing = row.filing === null ? null : parseTaxFilingId(row.filing);
    const currency = parseCurrencyCode(row.currency);
    if (filing?.ok === false || !currency.ok) continue;
    const id = filing?.value ?? null;
    const listed = byFiling.get(id) ?? [];
    listed.push({ currency: currency.value, paid: readSafeSum(row.paid, row.paid_too_large) });
    byFiling.set(id, listed);
  }
  return byFiling;
}
