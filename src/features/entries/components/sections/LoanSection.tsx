import { NO_LOAN_TEXT } from '@/shared/lib/chip-text';

import { LOAN_PICKER_TEXT } from '../../model/sections/loan-texts';
import { LinkPickerField } from './LinkPickerField';

/** The Loan picker (03 §2.3.2 row 13); read-only on a saved loan row, whose link never changes. */
export function LoanSection({
  loanId,
  loans,
  readOnly,
  error,
  onChange,
}: {
  loanId: string | null;
  loans: readonly { id: string; name: string }[];
  readOnly: boolean;
  error: string | undefined;
  onChange: (loanId: string | null) => void;
}) {
  return (
    <LinkPickerField
      id="entry-loan"
      label={LOAN_PICKER_TEXT}
      noneText={NO_LOAN_TEXT}
      linkedId={loanId}
      choices={loans}
      disabled={readOnly}
      error={error}
      onChange={onChange}
    />
  );
}
