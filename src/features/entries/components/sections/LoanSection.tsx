import { LoanInterestFields, OverLeftButton } from '@/components/domain/LoanInterestFields';
import type { Category, CategoryHelp, CategoryId, CurrencyInfo } from '@/domain';
import type { LoanInterestView } from '@/domain/loans/loan-interest-form';
import { Button } from '@/components/ui/button';
import { NO_LOAN_TEXT } from '@/shared/lib/chip-text';
import { spendHeldKeys } from '@/shared/lib/second-press';
import { useRef } from 'react';

import type { DoublePaymentNote } from '../../model/sections/loan-double';
import {
  CHOOSE_LOAN_TEXT,
  DOUBLE_LINK_TEXT,
  DOUBLE_SCHEDULED_TEXT,
  LOAN_PICKER_TEXT,
} from '../../model/sections/loan-texts';
import { LinkPickerField } from './LinkPickerField';

/** What the interest field of a payment on an Account Loan shows and does. */
interface LoanInterest {
  view: LoanInterestView;
  text: string;
  currency: CurrencyInfo;
  categories: readonly Category[];
  help: CategoryHelp;
  onTextChange: (text: string) => void;
  onCategoryChange: (id: CategoryId) => void;
  onTouch: () => void;
}

/**
 * The Loan picker (03 §2.3.2 row 13), read-only on a saved loan row, whose link never changes, and
 * under it the interest of a payment. Above it stands the note against a payment entered twice.
 */
export function LoanSection({
  loanId,
  loans,
  readOnly,
  error,
  interest,
  note,
  noteOnly,
  onChange,
}: {
  loanId: string | null;
  loans: readonly { id: string; name: string }[];
  readOnly: boolean;
  error: string | undefined;
  interest: LoanInterest | null;
  note: DoublePaymentNote | null;
  /** No Loan can be picked, so the note stands alone. */
  noteOnly: boolean;
  onChange: (loanId: string | null) => void;
}) {
  const interestRef = useRef<HTMLInputElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const chooseLoan = () => {
    // A key still held must not press the picker that gets the focus.
    spendHeldKeys();
    pickerRef.current?.querySelector<HTMLElement>('[role="combobox"]:not(:disabled)')?.focus();
  };
  return (
    <div className={noteOnly && note === null ? 'sr-only' : 'flex min-w-0 flex-col gap-4'}>
      {/* No gap in here: the empty status must take no room. */}
      <div className="min-w-0">
        <p
          role="status"
          className={
            note === null ? undefined : 'text-sm wrap-anywhere text-muted-foreground not-last:mb-2'
          }
        >
          {note === 'link' && DOUBLE_LINK_TEXT}
          {note === 'scheduled' && DOUBLE_SCHEDULED_TEXT}
        </p>
        {note === 'link' && (
          <Button type="button" variant="outline" size="sm" className="mb-4" onClick={chooseLoan}>
            {CHOOSE_LOAN_TEXT}
          </Button>
        )}
        {!noteOnly && (
          <div ref={pickerRef}>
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
          </div>
        )}
      </div>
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
          <LoanInterestFields id="entry-loan-interest" inputRef={interestRef} {...interest} />
        </>
      )}
    </div>
  );
}
