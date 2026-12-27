import type { AccountId, BookId, CategoryId, CivilDate, TaxRate, TotalsGroup } from '@/domain';
import {
  CATEGORY_KINDS,
  ENTRY_DIRECTIONS,
  ENTRY_KINDS,
  isTooLarge,
  minorUnits,
  oneOf,
  parseAccountId,
  parseBookId,
  parseCategoryId,
  parseCivilDate,
  parseCurrencyCode,
  TOO_LARGE,
} from '@/domain';

import { optionalRate } from './entry-row';
import { readSafeSum } from './sql-fragment';

/** One row of the totals SELECT; a split's own columns are absent from the others. */
export interface TotalRow extends Record<string, string | number | null> {
  currency: string;
  kind: string;
  category_kind: string | null;
  direction: string;
  total: number | null;
  total_too_large: number;
  tax: number | null;
  tax_too_large: number;
  purchase_tax: number;
  day: string | null;
  month: string | null;
  category_id: string | null;
  subcategory_id: string | null;
  entry_count: number | null;
  account_id: string | null;
  book_id: string | null;
  tax_label: string | null;
  tax_rate: number | null;
  has_tax: number | null;
}

/** A parsed totals row: the group and the split columns it carries (null when it has none). */
export interface TotalsRead {
  readonly group: TotalsGroup;
  readonly day: CivilDate | null;
  readonly month: CivilDate | null;
  readonly categoryId: CategoryId | null;
  readonly subcategoryId: CategoryId | null;
  readonly accountId: AccountId | null;
  readonly bookId: BookId | null;
  readonly taxLabel: string | null;
  readonly taxRate: TaxRate | null;
  readonly hasTax: boolean;
  readonly count: number;
}

function optionalCategory(value: string | null | undefined): CategoryId | null {
  const parsed = parseCategoryId(value ?? '');
  return parsed.ok ? parsed.value : null;
}

function optionalAccount(value: string | null | undefined): AccountId | null {
  const parsed = parseAccountId(value ?? '');
  return parsed.ok ? parsed.value : null;
}

function optionalDate(value: string | null | undefined): CivilDate | null | 'bad' {
  if (value === null || value === undefined) return null;
  const parsed = parseCivilDate(value);
  return parsed.ok ? parsed.value : 'bad';
}

/** Reads one totals row; a row whose currency, amount, kind, Direction, date or Book is unreadable is dropped. */
export function readTotalsRow(row: TotalRow): TotalsRead[] {
  const currency = parseCurrencyCode(row.currency);
  const total = readSafeSum(row.total, row.total_too_large);
  const amount = isTooLarge(total) ? total : minorUnits(total);
  const taxSum = readSafeSum(row.tax, row.tax_too_large);
  const tax = isTooLarge(taxSum) ? taxSum : minorUnits(taxSum);
  const kind = oneOf(ENTRY_KINDS, row.kind);
  const direction = oneOf(ENTRY_DIRECTIONS, row.direction);
  const day = optionalDate(row.day);
  const month = optionalDate(row.month);
  const book = typeof row.book_id === 'string' ? parseBookId(row.book_id) : null;
  if (
    !currency.ok ||
    (amount !== TOO_LARGE && !amount.ok) ||
    (tax !== TOO_LARGE && !tax.ok) ||
    kind === null ||
    direction === null ||
    day === 'bad' ||
    month === 'bad' ||
    (book !== null && !book.ok)
  )
    return [];
  return [
    {
      group: {
        currency: currency.value,
        kind,
        categoryKind: oneOf(CATEGORY_KINDS, row.category_kind),
        direction,
        amount: amount === TOO_LARGE ? amount : amount.value,
        tax: tax === TOO_LARGE ? tax : tax.value,
        ...(row.purchase_tax === 1 ? { purchaseTax: true as const } : {}),
      },
      day,
      month,
      categoryId: optionalCategory(row.category_id),
      subcategoryId: optionalCategory(row.subcategory_id),
      accountId: optionalAccount(row.account_id),
      bookId: book?.value ?? null,
      taxLabel: row.tax_label ?? null,
      taxRate: optionalRate(row.tax_rate ?? null),
      hasTax: row.has_tax === 1,
      count: row.entry_count ?? 0,
    },
  ];
}
