import {
  bookOrHome,
  type CurrencyCode,
  type Entry,
  ENTRY_DIRECTIONS,
  ENTRY_KINDS,
  ENTRY_STATUSES,
  REPEAT_UNITS,
  SCHEDULE_KINDS,
  type CivilDate,
  minorUnits,
  type MinorUnits,
  oneOf,
  parseAccountId,
  parseBookId,
  parseCategoryId,
  parseCivilDate,
  parseCurrencyCode,
  parseEntryId,
  taxRateFromThousandths,
  type TaxRate,
  utcMillis,
} from '@/domain';

import type { SqlValue } from '../client/db-client';

export interface EntryRow extends Record<string, SqlValue> {
  id: string;
  account_id: string | null;
  category_id: string | null;
  subcategory_id: string | null;
  kind: string;
  direction: string;
  status: string;
  amount: number;
  currency: string;
  occurred_on: string;
  time_of_day: number | null;
  title: string;
  note: string;
  book_id: string | null;
  tax_rate_id: string | null;
  tax_label: string | null;
  tax_rate: number | null;
  tax_amount: number | null;
  tax_is_manual: number;
  equivalent_amount: number | null;
  equivalent_currency: string | null;
  transfer_group: string | null;
  loan_id: string | null;
  goal_id: string | null;
  manual_budget_id: string | null;
  excluded_budget_ids: string;
  schedule_kind: string | null;
  due_on: string | null;
  repeat_every: number | null;
  repeat_unit: string | null;
  repeat_end_on: string | null;
  next_occurrence_created: number;
  series_id: string | null;
  series_on: string | null;
  series_day: number | null;
  created_at: number;
  updated_at: number;
  tax_filing_id: string | null;
  goal_takes_out: number;
  loan_interest_amount: number | null;
}

function optionalDate(text: string | null): CivilDate | null {
  if (text === null) return null;
  const parsed = parseCivilDate(text);
  return parsed.ok ? parsed.value : null;
}

function optionalCurrency(text: string | null): CurrencyCode | null {
  if (text === null) return null;
  const parsed = parseCurrencyCode(text);
  return parsed.ok ? parsed.value : null;
}

function optionalMinor(n: number | null): MinorUnits | null {
  if (n === null) return null;
  const parsed = minorUnits(n);
  return parsed.ok ? parsed.value : null;
}

/** A stored tax rate in thousandths, or null when absent or unreadable. */
export function optionalRate(n: number | null): TaxRate | null {
  if (n === null) return null;
  const parsed = taxRateFromThousandths(n);
  return parsed.ok ? parsed.value : null;
}

/** A JSON text list of strings; anything else reads as an empty list. */
export function jsonStringList(text: string): string[] {
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * The only place that knows the entries column names; null if the row is unreadable. A waiting row
 * stored without a Due date (a CSV file or a Backup can bring one) is due on its own date.
 */
export function rowToEntry(row: EntryRow): Entry | null {
  const id = parseEntryId(row.id);
  const currency = parseCurrencyCode(row.currency);
  const occurredOn = parseCivilDate(row.occurred_on);
  const amount = minorUnits(row.amount);
  const kind = oneOf(ENTRY_KINDS, row.kind);
  const direction = oneOf(ENTRY_DIRECTIONS, row.direction);
  const status = oneOf(ENTRY_STATUSES, row.status);
  if (!id.ok || !currency.ok || !occurredOn.ok || !amount.ok) return null;
  if (kind === null || direction === null || status === null) return null;
  const account = row.account_id === null ? null : parseAccountId(row.account_id);
  const category = row.category_id === null ? null : parseCategoryId(row.category_id);
  const sub = row.subcategory_id === null ? null : parseCategoryId(row.subcategory_id);
  const book = row.book_id === null ? null : parseBookId(row.book_id);
  return {
    id: id.value,
    accountId: account?.ok ? account.value : null,
    categoryId: category?.ok ? category.value : null,
    subcategoryId: sub?.ok ? sub.value : null,
    kind,
    direction,
    status,
    amount: amount.value,
    currency: currency.value,
    occurredOn: occurredOn.value,
    timeOfDay: row.time_of_day,
    title: row.title,
    note: row.note,
    bookId: bookOrHome(book?.ok ? book.value : null),
    taxRateId: row.tax_rate_id,
    taxLabel: row.tax_label,
    taxRate: optionalRate(row.tax_rate),
    taxAmount: optionalMinor(row.tax_amount),
    taxIsManual: row.tax_is_manual === 1,
    equivalentAmount: optionalMinor(row.equivalent_amount),
    equivalentCurrency: optionalCurrency(row.equivalent_currency),
    transferGroup: row.transfer_group,
    loanId: row.loan_id,
    goalId: row.goal_id,
    manualBudgetId: row.manual_budget_id,
    excludedBudgetIds: jsonStringList(row.excluded_budget_ids),
    scheduleKind: oneOf(SCHEDULE_KINDS, row.schedule_kind),
    dueOn: optionalDate(row.due_on) ?? (status === 'scheduled' ? occurredOn.value : null),
    repeatEvery: row.repeat_every,
    repeatUnit: oneOf(REPEAT_UNITS, row.repeat_unit),
    repeatEndOn: optionalDate(row.repeat_end_on),
    nextOccurrenceCreated: row.next_occurrence_created === 1,
    seriesId: row.series_id,
    seriesOn: optionalDate(row.series_on),
    seriesDay: row.series_day,
    createdAt: utcMillis(row.created_at),
    updatedAt: utcMillis(row.updated_at),
    // Absent in an item of Recently Deleted made before migration 0442.
    taxFilingId: row.tax_filing_id ?? null,
    // Absent, like the one above, in an item made before migration 0332: not 1, so false.
    goalTakesOut: row.goal_takes_out === 1,
    // A stored zero is no interest, and so is the missing key of an item made before 0333.
    loanInterestAmount:
      row.loan_interest_amount === 0 ? null : optionalMinor(row.loan_interest_amount ?? null),
  };
}

/** Values for `ENTRY_COLUMNS`, in the same order. */
// jscpd:ignore-start -- L5 column value list
export function entryParams(entry: Entry): SqlValue[] {
  return [
    entry.id,
    entry.accountId,
    entry.categoryId,
    entry.subcategoryId,
    entry.kind,
    entry.direction,
    entry.status,
    entry.amount,
    entry.currency,
    entry.occurredOn,
    entry.timeOfDay,
    entry.title,
    entry.note,
    entry.bookId,
    entry.taxRateId,
    entry.taxLabel,
    entry.taxRate,
    entry.taxAmount,
    entry.taxIsManual ? 1 : 0,
    entry.equivalentAmount,
    entry.equivalentCurrency,
    entry.transferGroup,
    entry.loanId,
    entry.goalId,
    entry.manualBudgetId,
    JSON.stringify(entry.excludedBudgetIds),
    entry.scheduleKind,
    entry.dueOn,
    entry.repeatEvery,
    entry.repeatUnit,
    entry.repeatEndOn,
    entry.nextOccurrenceCreated ? 1 : 0,
    entry.seriesId,
    entry.seriesOn,
    entry.seriesDay,
    entry.createdAt,
    entry.updatedAt,
    entry.goalTakesOut ? 1 : 0,
    entry.loanInterestAmount,
    entry.taxFilingId,
  ];
}
// jscpd:ignore-end
