import { useTaxEnabled, useTaxRates } from '@/db';
import type { CurrencyInfo, EntryTaxState, NumberMarks } from '@/domain';
import { useState } from 'react';

import type { LoanForm } from '../model/loan-form';
import {
  type LoanStartTaxRow,
  pressedChoices,
  startLoanTax,
  type TaxChoice,
} from '../model/loan-tax';

/** What the Tax part of the Loan form loads and remembers. */
export function useLoanTax(
  row: LoanStartTaxRow | null,
  info: CurrencyInfo | null,
  marks: NumberMarks,
) {
  const enabled = useTaxEnabled();
  const rates = useTaxRates();
  const [tried, setTried] = useState(false);
  const [pressed, setPressed] = useState<readonly TaxChoice[]>([]);
  const start: EntryTaxState = startLoanTax(row, info, marks);
  return {
    pressed,
    press: (patch: Partial<LoanForm>) => {
      setPressed((before) => pressedChoices(before, patch));
    },
    start,
    queries: [enabled, rates] as const,
    taxEnabled: enabled.data === true,
    rates: rates.data ?? [],
    tried,
    setTried,
  };
}
