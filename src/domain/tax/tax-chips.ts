import type { NumberMarks } from '../money/amount-text';
import { sameSnapshot, type TaxPick, type TaxRateSnapshot } from './entry-tax';
import { liveTaxRates } from './tax-rate-default';
import { taxRateDisplay, type TaxRateRecord } from './tax-rate-record';
import { CUSTOM_RATE_CHIP, NO_TAX_CHIP } from './tax-rate-texts';

export interface TaxChipChoice {
  readonly key: string;
  readonly label: string;
  readonly pick: TaxPick;
  readonly pressed: boolean;
}

const snapshotOf = (rate: TaxRateRecord): TaxRateSnapshot => ({
  rateId: rate.id,
  label: rate.label,
  rate: rate.rate,
});

/**
 * The chips of the Tax section: the Entry's own snapshot when no live rate matches it (archived,
 * gone or edited since), the live rates (default first, then A to Z), "No tax", "Custom %".
 */
export function taxChipChoices(
  rates: readonly TaxRateRecord[],
  pick: TaxPick,
  marks: NumberMarks,
): TaxChipChoice[] {
  const live = liveTaxRates(rates);
  const own = pick.kind === 'rate' ? pick.rate : null;
  const liveMatch = own === null ? null : live.find((r) => sameSnapshot(snapshotOf(r), own));
  const chips: TaxChipChoice[] = [];
  if (own !== null && liveMatch === undefined) {
    chips.push({
      key: 'snapshot',
      label: taxRateDisplay(own, marks),
      pick,
      pressed: true,
    });
  }
  for (const rate of live) {
    chips.push({
      key: rate.id,
      label: taxRateDisplay(rate, marks),
      pick: { kind: 'rate', rate: snapshotOf(rate) },
      pressed: liveMatch === rate,
    });
  }
  chips.push({
    key: 'none',
    label: NO_TAX_CHIP,
    pick: { kind: 'none' },
    pressed: pick.kind === 'none',
  });
  chips.push({
    key: 'custom',
    label: CUSTOM_RATE_CHIP,
    pick: pick.kind === 'custom' ? pick : { kind: 'custom', rateText: '' },
    pressed: pick.kind === 'custom',
  });
  return chips;
}
