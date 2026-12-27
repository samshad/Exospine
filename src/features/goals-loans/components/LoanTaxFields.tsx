import { useFormatting } from '@/components/domain';
import { TaxPart } from '@/components/domain/tax/TaxPart';

import type { LoanEditorData } from '../model/loan-editor';
import { LOAN_TAX_HELP_TEXT } from '../model/loan-messages';

/** The tax on what was bought with a store-financed Loan; nothing when the choice takes none. */
export function LoanTaxFields({ data }: { data: LoanEditorData }) {
  const { settings, marks } = useFormatting();
  const { tax, currency } = data;
  if (!tax?.shown || currency === null) return null;
  return (
    <div className="min-w-0 space-y-2">
      <TaxPart
        slice={tax.slice}
        setSlice={(next) => {
          data.change({ tax: next });
        }}
        pick={tax.pick}
        amount={tax.amount}
        income={false}
        currency={currency}
        marks={marks}
        settings={settings}
        rates={tax.rates}
        errors={tax.errors}
      />
      <p className="text-sm text-muted-foreground">{LOAN_TAX_HELP_TEXT}</p>
    </div>
  );
}
