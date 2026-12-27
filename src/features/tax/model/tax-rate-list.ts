import {
  archivedTaxRates,
  defaultTaxRate,
  liveTaxRates,
  type NumberMarks,
  taxRateDisplay,
  type TaxRateRecord,
} from '@/domain';
import type { LoadState } from '@/shared/lib/load-status';

/** One line of the Tax Rates list: "HST 14%", the Name under it, and whether it is the Default. */
export interface TaxRateRowData {
  readonly id: string;
  readonly display: string;
  readonly name: string;
  readonly isDefault: boolean;
}

/** The live rates (Default first, then A to Z) and the archived ones (A to Z). */
export interface TaxRateList {
  readonly live: readonly TaxRateRowData[];
  readonly archived: readonly TaxRateRowData[];
}

/** What the Tax Rates list View draws: the load state and the rows. */
export interface TaxRatesSectionData extends LoadState {
  readonly list: TaxRateList;
}

export function buildTaxRateList(rates: readonly TaxRateRecord[], marks: NumberMarks): TaxRateList {
  const defaultId = defaultTaxRate(rates)?.id ?? null;
  const row = (rate: TaxRateRecord): TaxRateRowData => ({
    id: rate.id,
    display: taxRateDisplay(rate, marks),
    name: rate.name,
    isDefault: rate.id === defaultId,
  });
  return { live: liveTaxRates(rates).map(row), archived: archivedTaxRates(rates).map(row) };
}
