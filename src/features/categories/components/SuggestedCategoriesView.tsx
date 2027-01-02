import { LoadError, SettingsPageHeader } from '@/components/domain';
import { SteadyButton } from '@/components/domain/SteadyButton';
import { EXPENSE_TEXT, INCOME_TEXT } from '@/domain';

import { LOAD_FAILED_LIST_TEXT } from '../model/category-messages';
import type { SuggestedData } from '../model/suggested-form';
import { ALL_ADDED_TEXT, SUGGESTED_HINT, SUGGESTED_TEXT } from '../model/suggested-texts';
import { SuggestedCategoryRow } from './SuggestedCategoryRow';

const takeFocus = (element: HTMLElement | null) => {
  element?.focus();
};

/** Suggested categories: Expense, then Income, then the Add button. */
export function SuggestedCategoriesView({ page }: { page: SuggestedData }) {
  const kinds = [
    { title: EXPENSE_TEXT, items: page.expense },
    { title: INCOME_TEXT, items: page.income },
  ];
  return (
    <section className="flex flex-col gap-6">
      <SettingsPageHeader title={SUGGESTED_TEXT} subtitle={SUGGESTED_HINT} />
      {page.status === 'error' && (
        <LoadError message={LOAD_FAILED_LIST_TEXT} onRetry={page.retry} />
      )}
      {page.nothingLeft && (
        // The Add button is gone after the last Add, so the focus comes here.
        <p ref={page.added ? takeFocus : undefined} tabIndex={-1} className="text-sm">
          {ALL_ADDED_TEXT}
        </p>
      )}
      {kinds.map(
        ({ title, items }) =>
          items.length > 0 && (
            <section key={title} className="flex flex-col gap-2">
              <h2 className="text-lg font-semibold">{title}</h2>
              <ul className="flex flex-col gap-1">
                {items.map((item) => (
                  <li key={item.category.id}>
                    <SuggestedCategoryRow item={item} page={page} />
                  </li>
                ))}
              </ul>
            </section>
          ),
      )}
      {!page.nothingLeft && (
        <SteadyButton
          variant="default"
          off={page.addOff}
          onClick={page.add}
          className="h-auto min-h-11 self-start wrap-anywhere whitespace-normal"
        >
          {page.addLabel}
        </SteadyButton>
      )}
    </section>
  );
}
