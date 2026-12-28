import {
  type Loan,
  type LoanDirection,
  type LoanPlanKind,
  type LoanStartMode,
  minorUnits,
  oneOf,
  parseAccountId,
  parseBookId,
  parseCategoryId,
  parseCivilDate,
  parseCurrencyCode,
  parseLoanId,
  REPEAT_UNITS,
} from '@/domain';

import {
  type ColumnKind,
  LIST_ROW_KINDS,
  type ListRowFields,
  listRowSnapshot,
} from './row-snapshot';
import type { SqlValue } from '../client/db-client';
import { LOAN_COLUMNS, readColumns } from './table-columns';

export interface LoanRow extends ListRowFields {
  direction: string;
  principal: number;
  currency: string;
  book_id: string;
  start_mode: string;
  account_id: string | null;
  plan_kind: string;
  installment_count: number | null;
  interval_count: number | null;
  interval_unit: string | null;
  first_due_date: string | null;
  monthly_payment: number | null;
  monthly_payment_is_manual: number;
  counted_category_id: string | null;
  interest_category_id: string | null;
  installment_payment_amount: number | null;
  source: string | null;
  product: string | null;
  note: string | null;
  target_date: string | null;
  archived_installment_count: number | null;
}

/** The stored columns a read needs, in the order of `LOAN_COLUMNS` without the two stamps. */
export const LOAN_SELECT = readColumns(LOAN_COLUMNS);

const DIRECTIONS: readonly LoanDirection[] = ['lent', 'borrowed'];
const START_MODES: readonly LoanStartMode[] = ['account', 'none'];
const PLAN_KINDS: readonly LoanPlanKind[] = ['installments', 'flexible'];

/** A stored optional value read with `parse`: the value, null when absent, or `undefined` when unreadable. */
function optional<T>(
  text: string | null,
  parse: (raw: string) => { ok: true; value: T } | { ok: false },
): T | null | undefined {
  if (text === null) return null;
  const result = parse(text);
  return result.ok ? result.value : undefined;
}

/**
 * The only place that knows the loans column names; null if the row is unreadable.
 */
export function rowToLoan(row: LoanRow): Loan | null {
  const parsed = {
    id: parseLoanId(row.id),
    currency: parseCurrencyCode(row.currency),
    principal: minorUnits(row.principal),
    bookId: parseBookId(row.book_id),
    direction: oneOf(DIRECTIONS, row.direction),
    startMode: oneOf(START_MODES, row.start_mode),
    planKind: oneOf(PLAN_KINDS, row.plan_kind),
    accountId: optional(row.account_id, parseAccountId),
    countedCategoryId: optional(row.counted_category_id, parseCategoryId),
    interestCategoryId: optional(row.interest_category_id, parseCategoryId),
    firstDueDate: optional(row.first_due_date, parseCivilDate),
    targetDate: optional(row.target_date, parseCivilDate),
    monthlyPayment: row.monthly_payment === null ? null : minorUnits(row.monthly_payment),
    installmentPaymentAmount:
      row.installment_payment_amount === null ? null : minorUnits(row.installment_payment_amount),
    intervalUnit: row.interval_unit === null ? null : oneOf(REPEAT_UNITS, row.interval_unit),
  };
  const { id, currency, principal, bookId, monthlyPayment } = parsed;
  const { direction, startMode, planKind, accountId, countedCategoryId } = parsed;
  const { firstDueDate, targetDate, intervalUnit } = parsed;
  const { interestCategoryId, installmentPaymentAmount } = parsed;
  if (!id.ok || !currency.ok || !principal.ok || !bookId.ok) return null;
  if (direction === null || startMode === null || planKind === null) return null;
  if (accountId === undefined || countedCategoryId === undefined || firstDueDate === undefined) {
    return null;
  }
  if (targetDate === undefined || interestCategoryId === undefined) return null;
  if (monthlyPayment !== null && !monthlyPayment.ok) return null;
  if (installmentPaymentAmount !== null && !installmentPaymentAmount.ok) return null;
  if (row.interval_unit !== null && intervalUnit === null) return null;
  return {
    id: id.value,
    name: row.name,
    direction,
    principal: principal.value,
    currency: currency.value,
    bookId: bookId.value,
    startMode,
    accountId,
    planKind,
    installmentCount: row.installment_count,
    intervalCount: row.interval_count,
    intervalUnit,
    firstDueDate,
    monthlyPayment: monthlyPayment === null ? null : monthlyPayment.value,
    monthlyPaymentIsManual: row.monthly_payment_is_manual === 1,
    countedCategoryId,
    interestCategoryId,
    installmentPaymentAmount:
      installmentPaymentAmount === null ? null : installmentPaymentAmount.value,
    source: row.source,
    product: row.product,
    note: row.note,
    targetDate,
    colour: row.colour,
    icon: row.icon,
    emoji: row.emoji,
    archivedInstallmentCount: row.archived_installment_count,
    isPinned: row.is_pinned === 1,
    isArchived: row.is_archived === 1,
    sortOrder: row.sort_order,
  };
}

/** The columns `loanEditParams` binds, in the same order. */
export const LOAN_EDIT_COLUMNS = [
  'name',
  'direction',
  'principal',
  'currency',
  'book_id',
  'start_mode',
  'account_id',
  'plan_kind',
  'installment_count',
  'interval_count',
  'interval_unit',
  'first_due_date',
  'monthly_payment',
  'monthly_payment_is_manual',
  'counted_category_id',
  'source',
  'product',
  'note',
  'target_date',
  'colour',
  'icon',
  'emoji',
  'archived_installment_count',
  'is_pinned',
  'interest_category_id',
  'installment_payment_amount',
] as const;

type EditColumn = (typeof LOAN_EDIT_COLUMNS)[number];
type Camel<S extends string> = S extends `${infer Head}_${infer Tail}`
  ? `${Head}${Capitalize<Camel<Tail>>}`
  : S;

/** The Loan field a stored column holds: `book_id` is `bookId`. */
function fieldOf(column: EditColumn): Camel<EditColumn> {
  return column.replace(/_([a-z])/g, (_, letter: string) =>
    letter.toUpperCase(),
  ) as Camel<EditColumn>;
}

/** The editable fields in the order `LOAN_EDIT_COLUMNS` names them. */
export function loanEditParams(loan: Loan): SqlValue[] {
  return LOAN_EDIT_COLUMNS.map((column) => {
    const value = loan[fieldOf(column)];
    return typeof value === 'boolean' ? (value ? 1 : 0) : value;
  });
}

/** What each stored `loans` column holds: text or a number, `?` when it may also be null. */
export const LOAN_COLUMN_KINDS: Record<keyof LoanRow, ColumnKind> = {
  id: 'text',
  name: 'text',
  direction: 'text',
  principal: 'number',
  currency: 'text',
  book_id: 'text',
  start_mode: 'text',
  account_id: 'text?',
  plan_kind: 'text',
  installment_count: 'number?',
  interval_count: 'number?',
  interval_unit: 'text?',
  first_due_date: 'text?',
  monthly_payment: 'number?',
  monthly_payment_is_manual: 'number',
  counted_category_id: 'text?',
  source: 'text?',
  product: 'text?',
  note: 'text?',
  target_date: 'text?',
  archived_installment_count: 'number?',
  interest_category_id: 'text?',
  installment_payment_amount: 'number?',
  ...LIST_ROW_KINDS,
};

/** The Loan as a stored `loans` row (no stamps), so reading it back reuses `rowToLoan`. */
export function loanSnapshot(loan: Loan): Record<string, SqlValue> {
  return listRowSnapshot(loan.id, LOAN_EDIT_COLUMNS, loanEditParams(loan), loan);
}
