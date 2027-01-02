import { LoanInterestFields, OverLeftButton } from '@/components/domain/LoanInterestFields';
import { type Category, type CategoryId, type CurrencyInfo, NO_CATEGORY_HELP } from '@/domain';
import type { LoanInterestView } from '@/domain/loans/loan-interest-form';
import { NO_LOAN_TEXT } from '@/shared/lib/chip-text';
import { useRef } from 'react';

import { LOAN_PICKER_TEXT } from '../../model/sections/loan-texts';
import { LinkPickerField } from './LinkPickerField';

/** What the interest field of a payment on an Account Loan shows and does. */
interface LoanInterest {
  view: LoanInterestView;
  text: string;
  currency: CurrencyInfo;
  categories: readonly Category[];
  onTextChange: (text: string) => void;
  onCategoryChange: (id: CategoryId) => void;
  onTouch: () => void;
}

/**
 * The Loan picker (03 §2.3.2 row 13), read-only on a saved loan row, whose link never changes, and
 * under it the interest of a payment.
 */
export function LoanSection({
  loanId,
  loans,
  readOnly,
  error,
  interest,
  onChange,
}: {
  loanId: string | null;
  loans: readonly { id: string; name: string }[];
  readOnly: boolean;
  error: string | undefined;
  interest: LoanInterest | null;
  onChange: (loanId: string | null) => void;
}) {
  const interestRef = useRef<HTMLInputElement>(null);
  return (
    <div className="flex min-w-0 flex-col gap-4">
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
      {interest !== null && (
        <>
          {interest.view.question !== null && (
            <OverLeftButton
              fill={interest.view.question.fill}
              inputRef={interestRef}
              disabled={false}
              onFill={interest.onTextChange}
            />
          )}
          <LoanInterestFields
            id="entry-loan-interest"
            inputRef={interestRef}
            help={NO_CATEGORY_HELP}
            {...interest}
          />
        </>
      )}
    </div>
  );
}
