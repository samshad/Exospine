import { NO_CATEGORY_HELP } from '@/domain';
import { useState } from 'react';

import { LoanSection } from '../../components/sections/LoanSection';
import type { SectionViewProps } from '../../components/sections/section-view';
import {
  interestViewOf,
  isSavedLoanRow,
  linkedLoan,
  type LoanSlice,
  loanChoices,
  lockedText,
} from '../../model/sections/loan';

/**
 * Container of the Loan section: supplies the Loans the Entry fits to the View. It hides (so
 * rows below do not move) when no Loan fits and no link stands, and off a Standard Entry.
 */
export function LoanSectionView(props: SectionViewProps<LoanSlice>) {
  const { slice, core, ctx, view, errors } = props;
  const [wasLeft, setWasLeft] = useState(false);
  const choices = loanChoices(slice, core, ctx);
  if (choices === null || (view.mode !== 'standard' && !isSavedLoanRow(slice))) return null;
  const saved = isSavedLoanRow(slice);
  if (choices.length === 0 && !saved && slice.loanId === null) return null;
  const left = wasLeft || errors.loanInterestAmount !== undefined;
  const interest = interestViewOf(slice, core, ctx, left);
  const one = linkedLoan(slice, ctx);
  return (
    <LoanSection
      loanId={slice.loanId}
      loans={choices.map(({ loan }) => ({ id: loan.id, name: loan.name }))}
      readOnly={saved || view.mode !== 'standard'}
      error={interest?.question?.text ?? errors.loanId ?? lockedText(slice) ?? undefined}
      interest={
        interest === null || one === undefined || ctx.categories === undefined
          ? null
          : {
              view: interest,
              text: slice.interestText,
              currency: ctx.currencyByCode(one.loan.currency),
              categories: ctx.categories,
              help: ctx.help ?? NO_CATEGORY_HELP,
              onTextChange: (interestText) => {
                props.setSlice({ ...slice, interestText });
              },
              onCategoryChange: (interestCategoryId) => {
                props.setSlice({ ...slice, interestCategoryId });
              },
              onTouch: () => {
                setWasLeft(true);
              },
            }
      }
      onChange={(loanId) => {
        // Unpicking an unsaved link returns the row to Standard, which asks for a Category again.
        if (loanId === null) {
          props.clearCategory?.();
          setWasLeft(false);
          props.setSlice({
            ...slice,
            loanId,
            kind: 'standard',
            interestText: '',
            interestCategoryId: null,
          });
          return;
        }
        props.setSlice({ ...slice, loanId, kind: 'loan-payment' });
      }}
    />
  );
}
