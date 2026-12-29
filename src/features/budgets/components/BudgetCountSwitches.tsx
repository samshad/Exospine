import { SwitchRow } from '@/components/domain';
import { BALANCE_CORRECTIONS_TEXT } from '@/shared/lib/correction-text';

import type { BudgetEditorData } from '../model/budget-editor-data';
import { LOAN_NOTE_TEXT } from '../model/budget-scope';

/** The three "Entries that count" switches. */
export function BudgetCountSwitches({ data }: { data: BudgetEditorData }) {
  const { form, change } = data;
  return (
    <fieldset className="space-y-1">
      <legend className="text-sm font-medium">Entries that count</legend>
      <SwitchRow
        id="budget-count-goals"
        label="Goal contributions and purchases"
        checked={form.countGoalDeposits}
        onChange={(countGoalDeposits) => {
          change({ countGoalDeposits });
        }}
      />
      <SwitchRow
        id="budget-count-loans"
        label="Loan entries"
        note={LOAN_NOTE_TEXT}
        checked={form.countLoanEntries}
        onChange={(countLoanEntries) => {
          change({ countLoanEntries });
        }}
      />
      <SwitchRow
        id="budget-count-corrections"
        label={BALANCE_CORRECTIONS_TEXT}
        checked={form.countBalanceCorrections}
        onChange={(countBalanceCorrections) => {
          change({ countBalanceCorrections });
        }}
      />
    </fieldset>
  );
}
