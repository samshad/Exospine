/** What the Tax Chip says and opens, by the same status and net as the Tax Report. */
import type { Book, BookId } from '../books/book';
import type { CivilDate } from '../dates/civil-date';
import { isCurrentOrLater, type Period } from '../dates/period';
import { taxedUpTo } from './books-in-period';
import type { TaxPeriodOpening } from './opening-tax-period';
import type { TaxFiling } from './tax-filing';
import { taxPeriodStatus, type TaxPeriodStatus } from './tax-period-status';
import { quarterNet, type QuarterNet } from './tax-period-tiles';
import type { TaxTotalsGroup } from './tax-period-totals';
import type { TaxBookPick } from './tax-return';

interface TaxPeriodChipTarget {
  readonly period: Period;
  /** The pick the chip opens the report with. */
  readonly pick: TaxBookPick;
  /** The Book the chip names; null while the Books that count agree. */
  readonly bookId: BookId | null;
}

/** Null when no Book counts. When the Books differ, the chip is about the opening's Book alone. */
export function taxPeriodChipTarget(
  { period, bookId, differs }: TaxPeriodOpening,
  pick: TaxBookPick,
): TaxPeriodChipTarget | null {
  if (bookId === null) return null;
  return differs ? { period, pick: bookId, bookId } : { period, pick, bookId: null };
}

interface TaxPeriodChip {
  readonly status: TaxPeriodStatus;
  readonly hasEnded: boolean;
  readonly net: QuarterNet;
}

/**
 * `taxed` holds the groups with tax of all time, `groups` the counted groups of exactly the
 * target's period and pick. The period is whole months, so its status needs no days.
 */
export function taxPeriodChip({
  target: { period, pick },
  books,
  filings,
  taxed,
  groups,
  today,
}: {
  readonly target: TaxPeriodChipTarget;
  readonly books: readonly Book[];
  readonly filings: readonly TaxFiling[];
  readonly taxed: Parameters<typeof taxedUpTo>[0];
  readonly groups: readonly TaxTotalsGroup[];
  readonly today: CivilDate;
}): TaxPeriodChip {
  const taxedBooks = period.to === null ? [] : taxedUpTo(taxed, period.to);
  return {
    status: taxPeriodStatus({ period, pick, books, filings, taxedBooks }),
    hasEnded: !isCurrentOrLater(period, today),
    net: quarterNet(groups, period, pick, books),
  };
}
