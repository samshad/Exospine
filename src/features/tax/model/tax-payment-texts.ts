/** The words of a payment to the tax office and of a refund from it (#706). */
import { type Direction, filingPeriodName, type TaxFiling } from '@/domain';
import { taxSettlementName } from '@/shared/lib/tax-settlement-text';

type Dates = Pick<TaxFiling, 'periodStart' | 'periodEnd'>;

export const recordText = (direction: Direction) =>
  direction === 'outflow' ? 'Record payment' : 'Record refund';

/** The line for the payments that belong to no filed period. */
export const unfiledText = (amount: string) => `Tax payments with no filed period: ${amount}`;

/** What to do about those payments, under their lines. */
export const REFILE_HINT_TEXT =
  'If you unmarked a period, mark it as filed again to put its payments back.';

/** The link under those lines: it shows the payments of filed periods too. */
export const SEE_ALL_TAX_PAYMENTS_TEXT = 'See all tax payments';

/** The title of the Entry. */
export const settlementTitle = (direction: Direction, dates: Dates) =>
  `${taxSettlementName(direction)}, ${filingPeriodName(dates)}`;
