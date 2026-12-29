import { BUDGETS_TEXT, GOALS_TEXT, LOANS_TEXT } from '@/shared/lib/common-texts';
import { toggled } from '@/shared/lib/list-sets';
import { NO_GOAL_TEXT, NO_LOAN_TEXT } from '@/shared/lib/chip-text';
import type { Budget, EntryFilter, Goal, Loan } from '@/domain';

import { ChoiceList, PanelSection } from './ChoiceList';
import { NO_BUDGET_TEXT } from './filter-chips';
import { shownWhilePicked } from './panel-draft';

/** The "none" row's value; it is no record id, so it never reaches the filter's id list. */
const NONE = 'none';

interface LinkItem<Id extends string> {
  readonly id: Id;
  readonly name: string;
  readonly isArchived: boolean;
}

/**
 * A panel section over one kind of link: any number of records, plus a "none" row ("No budget",
 * "No goal", "No loan"). Budgets, Goals and Loans all use it (03 §2.3.1).
 */
function LinkSection<Id extends string>({
  title,
  noneText,
  items,
  picked,
  none,
  onChange,
}: {
  title: string;
  noneText: string;
  items: readonly LinkItem<Id>[];
  picked: readonly Id[];
  none: boolean;
  onChange: (ids: readonly Id[], none: boolean) => void;
}) {
  const options = [
    ...items
      .filter((item) => shownWhilePicked(item, picked))
      .map((item) => ({ value: item.id, label: item.name })),
    { value: NONE, label: noneText },
  ];
  const selected: string[] = none ? [...picked, NONE] : picked.slice();
  return (
    <PanelSection title={title}>
      <ChoiceList<string>
        legend={title}
        options={options}
        selected={selected}
        onToggle={(value) => {
          if (value === NONE) {
            onChange(picked, !none);
            return;
          }
          const item = items.find((i) => i.id === value);
          if (item !== undefined) onChange(toggled(picked, item.id), none);
        }}
      />
    </PanelSection>
  );
}

/** The panel's Budgets, Goals and Loans sections, each with its "none" row (03 line 321, §2.3.1). */
export function BudgetsSection({
  draft,
  onDraft,
  budgets,
  goals,
  loans,
}: {
  draft: EntryFilter;
  onDraft: (draft: EntryFilter) => void;
  budgets: readonly Budget[];
  goals: readonly Goal[];
  loans: readonly Loan[];
}) {
  /** One section's choices, read from and written to its two filter fields. */
  const link = <Key extends 'budgetIds' | 'goalIds' | 'loanIds'>(
    idsKey: Key,
    noneKey: 'noBudget' | 'noGoal' | 'noLoan',
  ) => ({
    picked: draft[idsKey],
    none: draft[noneKey],
    onChange: (ids: readonly EntryFilter[Key][number][], none: boolean) => {
      onDraft({ ...draft, [idsKey]: ids, [noneKey]: none });
    },
  });
  return (
    <>
      <LinkSection
        title={BUDGETS_TEXT}
        noneText={NO_BUDGET_TEXT}
        items={budgets}
        {...link('budgetIds', 'noBudget')}
      />
      <LinkSection
        title={GOALS_TEXT}
        noneText={NO_GOAL_TEXT}
        items={goals}
        {...link('goalIds', 'noGoal')}
      />
      <LinkSection
        title={LOANS_TEXT}
        noneText={NO_LOAN_TEXT}
        items={loans}
        {...link('loanIds', 'noLoan')}
      />
    </>
  );
}
