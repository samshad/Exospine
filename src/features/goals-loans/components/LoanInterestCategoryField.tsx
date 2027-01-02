import { CategoryPicker } from '@/components/domain';
import { loanCategoryKind, mainCategoryChoices } from '@/domain';
import { INTEREST_UNDER_LABEL, NO_CATEGORY_TEXT } from '@/domain/loans/loan-interest-text';

import type { LoanEditorData } from '../model/loan-editor';

/**
 * The Category an Account Loan's interest and fees count under; nothing for a No-account Loan.
 * Pressing the chosen Category again clears it.
 */
export function LoanInterestCategoryField({ data }: { data: LoanEditorData }) {
  const { form, change, categories, offered, errors } = data;
  if (form.startMode !== 'account') return null;
  const kind = loanCategoryKind(form, 'payment');
  const error = errors.category;
  if (mainCategoryChoices(offered, kind, form.interestCategoryId).length === 0) {
    return (
      <div className="min-w-0 space-y-1.5">
        <span className="text-sm font-medium">{INTEREST_UNDER_LABEL}</span>
        <p className="text-sm text-muted-foreground">{NO_CATEGORY_TEXT}</p>
        {/* The only choice was an archived Category, now cleared: say why Save is off. */}
        {error !== undefined && <p className="text-sm text-destructive">{error}</p>}
      </div>
    );
  }
  return (
    <CategoryPicker
      label={INTEREST_UNDER_LABEL}
      categories={categories}
      kind={kind}
      value={form.interestCategoryId}
      help={data.help}
      keep={data.openedCategoryIds}
      level="main"
      {...(error === undefined ? {} : { error })}
      onChange={(interestCategoryId) => {
        change({ interestCategoryId });
      }}
      onClear={() => {
        change({ interestCategoryId: null });
      }}
    />
  );
}
