import type { BookKind } from '../books/book';
import type { TaxPick } from './entry-tax';
import type { TaxRateRecord } from './tax-rate-record';

/** Plain: every New Entry the person opens. Prefilled: one a Goal filled in (ADR 0040, O2). */
export type TaxStartOrigin = 'plain' | 'prefilled';

export interface TaxStartInput {
  readonly bookKind: BookKind | null;
  readonly taxEnabled: boolean;
  readonly defaultRate: TaxRateRecord | null;
  readonly origin: TaxStartOrigin;
}

/**
 * What the Tax section starts on: the Default Tax Rate, only for a plain New Entry with Tax on in a
 * Business Book. Home tax never goes in a return, so every other start is "No tax" (ADR 0040).
 */
export function taxStart(input: TaxStartInput): Extract<TaxPick, { kind: 'none' | 'rate' }> {
  const { bookKind, taxEnabled, defaultRate, origin } = input;
  if (origin !== 'plain' || !taxEnabled || bookKind !== 'business' || defaultRate === null) {
    return { kind: 'none' };
  }
  const { id, label, rate } = defaultRate;
  return { kind: 'rate', rate: { rateId: id, label, rate } };
}
