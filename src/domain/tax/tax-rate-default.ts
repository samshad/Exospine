import { nameKey } from '../name-key';
import type { TaxRateRecord } from './tax-rate-record';

const byName = (a: TaxRateRecord, b: TaxRateRecord): number => {
  const x = nameKey(a.name);
  const y = nameKey(b.name);
  return x < y ? -1 : x > y ? 1 : 0;
};

/** The live rate marked default. With two (Sync), the newer `updatedAt` wins, then the greater id, so every Device agrees. */
export function defaultTaxRate(rates: readonly TaxRateRecord[]): TaxRateRecord | null {
  let winner: TaxRateRecord | null = null;
  for (const rate of rates) {
    if (rate.isArchived || !rate.isDefault) continue;
    if (
      winner === null ||
      rate.updatedAt > winner.updatedAt ||
      (rate.updatedAt === winner.updatedAt && rate.id > winner.id)
    ) {
      winner = rate;
    }
  }
  return winner;
}

/** Live rates: the default first, then A to Z by Name. */
export function liveTaxRates(rates: readonly TaxRateRecord[]): TaxRateRecord[] {
  const defaultRate = defaultTaxRate(rates);
  return rates
    .filter((rate) => !rate.isArchived)
    .sort((a, b) => {
      if (a === defaultRate) return -1;
      if (b === defaultRate) return 1;
      return byName(a, b);
    });
}

/** Archived rates, A to Z by Name. */
export function archivedTaxRates(rates: readonly TaxRateRecord[]): TaxRateRecord[] {
  return rates.filter((rate) => rate.isArchived).sort(byName);
}

/** A restored rate keeps its default mark only while no live rate is the default. */
export function restoresAsDefault(rate: TaxRateRecord, rates: readonly TaxRateRecord[]): boolean {
  return rate.isDefault && !rate.isArchived && defaultTaxRate(rates) === null;
}
