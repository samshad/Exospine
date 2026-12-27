import { chartText, useFormatting } from '@/components/domain';
import { useMainCurrency } from '@/db';

import type { FiledMoney } from '../model/filed-lines';

/** A kept or current figure as the report writes money. */
export function useFiledMoney(): FiledMoney {
  const { settings, findCurrency } = useFormatting();
  const main = useMainCurrency();
  return {
    main: main.data ?? null,
    format: (currency, amount) => chartText(findCurrency(currency), settings).amountText(amount),
  };
}
