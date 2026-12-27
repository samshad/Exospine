import { useFormatting } from '@/components/domain';
import { useTaxRates } from '@/db';
import { loadState } from '@/shared/lib/load-status';
import { useMemo } from 'react';

import { buildTaxRateList, type TaxRatesSectionData } from '../model/tax-rate-list';

/** Container for the Tax Rates in the Settings Tax card: the stored rates as list rows. */
export function useTaxRatesSection(): TaxRatesSectionData {
  const rates = useTaxRates();
  const { marks } = useFormatting();
  const list = useMemo(() => buildTaxRateList(rates.data ?? [], marks), [rates.data, marks]);
  return { ...loadState([rates]), list };
}
