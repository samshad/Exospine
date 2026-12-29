import { type Entry, type ItemPayload } from '@/domain';

import type { SqlValue } from '../client/db-client';
import { isRecord, type Json } from '@/shared/lib/json-guards';
import { rowWithEntriesFromJson, rowWithEntriesJson } from './row-snapshot';
import { LOAN_COLUMN_KINDS, loanSnapshot, rowToLoan } from './loan-row';

type LoanPayload = Extract<ItemPayload, { type: 'loan' }>;

/**
 * The text kept in \`rows_json\` for a Loan item. \`entryRows\` are its rows as stored \`entries\`
 * rows, made by the Entry payload code that owns that format; they carry \`loan_id\`, which the
 * usage count reads (\`usage-repository.ts\`).
 */
export function loanPayloadToJson(
  payload: LoanPayload,
  entryRows: readonly Record<string, SqlValue>[],
): string {
  return rowWithEntriesJson('loan', loanSnapshot(payload.loan), entryRows);
}

/** What an item made before these columns does not hold: each reads as empty. */
const LATER_COLUMNS: Json = { interest_category_id: null, installment_payment_amount: null };

/** The Loan payload kept in `rows_json`; null when the Loan or its rows (`entries`) are unreadable. */
export function loanPayloadFromJson(value: Json, entries: Entry[] | null): LoanPayload | null {
  const loan = isRecord(value.loan) ? { ...LATER_COLUMNS, ...value.loan } : value.loan;
  const found = rowWithEntriesFromJson(LOAN_COLUMN_KINDS, rowToLoan, loan, entries);
  return found === null ? null : { type: 'loan', loan: found.item, entries: found.entries };
}
