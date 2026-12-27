import { LoanSection } from '../../components/sections/LoanSection';
import type { SectionViewProps } from '../../components/sections/section-view';
import { isSavedLoanRow, type LoanSlice, loanChoices, lockedText } from '../../model/sections/loan';

/**
 * Container of the Loan section: supplies the Loans the Entry fits to the View. It hides (so
 * rows below do not move) when no Loan fits and no link stands, and off a Standard Entry.
 */
export function LoanSectionView(props: SectionViewProps<LoanSlice>) {
  const { slice, core, ctx, view, errors } = props;
  const choices = loanChoices(slice, core, ctx);
  if (choices === null || (view.mode !== 'standard' && !isSavedLoanRow(slice))) return null;
  const saved = isSavedLoanRow(slice);
  if (choices.length === 0 && !saved && slice.loanId === null) return null;
  return (
    <LoanSection
      loanId={slice.loanId}
      loans={choices.map(({ loan }) => ({ id: loan.id, name: loan.name }))}
      readOnly={saved || view.mode !== 'standard'}
      error={errors.loanId ?? lockedText(slice) ?? undefined}
      onChange={(loanId) => {
        // Unpicking an unsaved link returns the row to Standard, which asks for a Category again.
        if (loanId === null) props.clearCategory?.();
        props.setSlice({ ...slice, loanId, kind: loanId === null ? 'standard' : 'loan-payment' });
      }}
    />
  );
}
