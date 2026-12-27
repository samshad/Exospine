import { useFormatting } from '@/components/domain';
import { taxRemovedText } from '@/components/domain/tax/tax-texts';
import { formatMoneyDisplay } from '@/domain';

import type { LoanEditorData } from '../model/loan-editor';
import type { TaxChoice } from '../model/loan-tax';

/** Right under the choice that was pressed, while it takes the saved Loan's tax away. */
export function LoanTaxGoneLine({ data, under }: { data: LoanEditorData; under: TaxChoice }) {
  const { settings, findCurrency } = useFormatting();
  const gone = data.tax?.gone;
  if (gone?.under !== under) return null;
  const tax = formatMoneyDisplay(gone.tax, findCurrency(gone.currency), { settings });
  return (
    // Drawn close to the choice above it, inside the form's gap.
    <p role="status" className="-mt-2.5 min-w-0 text-sm break-words">
      {taxRemovedText(tax, gone.amountKept)}
    </p>
  );
}
