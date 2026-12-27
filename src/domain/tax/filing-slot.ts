/** What the Tax Report hands its filing section, which belongs to another feature. */
import type { Book } from '../books/book';
import type { CivilDate } from '../dates/civil-date';
import type { Period } from '../dates/period';
import type { TaxFiling } from './tax-filing';
import type { TaxPeriodStatus } from './tax-period-status';
import type { TaxPeriodBlock } from './tax-period-totals';
import type { TaxBookPick } from './tax-return';

/** What the filing section is drawn from. */
export interface FilingSlot {
  readonly period: Period;
  readonly pick: TaxBookPick;
  /** Null while the report loads or has failed: no status is known then. */
  readonly status: TaxPeriodStatus | null;
  readonly books: readonly Book[];
  /** Every filing; empty until read. */
  readonly filings: readonly TaxFiling[];
  /** How many Filters-panel kinds are on. */
  readonly filtersCount: number;
  /** The period's figures, narrowed while Filters are on; null until the report is ready. */
  readonly blocks: readonly TaxPeriodBlock[] | null;
  readonly today: CivilDate;
}
