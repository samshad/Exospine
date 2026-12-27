import { isTooLarge, netTaxText, type TaxPeriodBlock, type TotalAmount } from '@/domain';
import { INCOME_TEXT } from '@/shared/lib/common-texts';

import { NET_TAX_TEXT, TAX_COLLECTED_TEXT, TAX_PAID_TEXT } from './custom-report-texts';
import type { TaxSectionShape } from './tax-report-tiles';
import {
  NO_INCOME_TO_SPLIT_TEXT,
  NON_TAXED_INCOME_TEXT,
  TAXED_INCOME_TEXT,
  totalIncomeText,
} from './tax-report-texts';

type Format = (amount: TotalAmount) => string;

export interface TaxSplitPart {
  readonly label: string;
  readonly amountText: string;
  /** The arc's size; 0 for a figure too large to draw. */
  readonly value: number;
}

/** One two-part chart: its ring, its figures as text and the line under it. */
export interface TaxSplit {
  /** The centre, and the name of the ring and its table. */
  readonly title: string;
  readonly parts: readonly TaxSplitPart[];
  /** False when a ring would lie: a part negative or too large, or nothing to draw (rule 18). */
  readonly drawsRing: boolean;
  readonly line: string | null;
  /** Shown in place of the chart. */
  readonly emptyText: string | null;
}

function split(
  title: string,
  amounts: readonly (readonly [string, TotalAmount])[],
  format: Format,
): Pick<TaxSplit, 'title' | 'parts' | 'drawsRing'> {
  const parts = amounts.map(([label, amount]) => ({
    label,
    amountText: format(amount),
    value: isTooLarge(amount) ? 0 : amount,
  }));
  const drawable = amounts.every(([, amount]) => !isTooLarge(amount) && amount >= 0);
  return { title, parts, drawsRing: drawable && parts.some((part) => part.value > 0) };
}

/** "Income", and "Net tax" while the section shows a return (stories 36 to 39). */
export function taxSplits(
  figures: TaxPeriodBlock['figures'],
  { showsReturn }: TaxSectionShape,
  format: Format,
): TaxSplit[] {
  const { taxedIncome, nonTaxedIncome, totalIncome, taxCollected, taxPaid, netTax } = figures;
  // Income that is all tax has two zero parts but is still income: its figures stay.
  const noIncome = [taxedIncome, nonTaxedIncome, totalIncome].every((amount) => amount === 0);
  const income: TaxSplit = {
    ...split(
      INCOME_TEXT,
      [
        [TAXED_INCOME_TEXT, taxedIncome],
        [NON_TAXED_INCOME_TEXT, nonTaxedIncome],
      ],
      format,
    ),
    line: totalIncomeText(format(totalIncome)),
    emptyText: noIncome ? NO_INCOME_TO_SPLIT_TEXT : null,
  };
  if (!showsReturn) return [income];
  const net: TaxSplit = {
    ...split(
      NET_TAX_TEXT,
      [
        [TAX_COLLECTED_TEXT, taxCollected],
        [TAX_PAID_TEXT, taxPaid],
      ],
      format,
    ),
    line: isTooLarge(netTax) ? null : netTaxText(netTax, format),
    emptyText: null,
  };
  return [income, net];
}
