import { ArchivedSection, LoadError, SettingsPageHeader } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { EXPENSE_TEXT, INCOME_TEXT } from '@/domain';
import { modalState } from '@/shared/lib/modal-route';
import { MANAGE_CATEGORIES_HINT, MANAGE_CATEGORIES_TEXT } from '@/shared/lib/settings-texts';
import { Link, useLocation } from 'react-router';

import { LOAD_FAILED_LIST_TEXT } from '../model/category-messages';
import type { ManageCategoriesData } from '../model/manage-categories-data';
import { SUGGESTED_TEXT } from '../model/suggested-texts';
import { CategoryRow } from './CategoryRow';
import { CategoryReorderSection } from './CategoryReorderSection';
import { CategorySection } from './CategorySection';

/** Manage Categories: Expense, then Income, then a collapsed Archived section. */
export function ManageCategoriesView({ page }: { page: ManageCategoriesData }) {
  const location = useLocation();
  const { expense, income, archived } = page.list;
  const { reorder } = page;
  return (
    <section className="flex flex-col gap-6">
      <SettingsPageHeader
        title={MANAGE_CATEGORIES_TEXT}
        subtitle={MANAGE_CATEGORIES_HINT}
        actions={
          reorder.active ? (
            <>
              <Button type="button" variant="outline" onClick={reorder.cancel}>
                Cancel
              </Button>
              <Button type="button" disabled={reorder.saving} onClick={reorder.done}>
                Done
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={page.status !== 'ready'}
                onClick={reorder.start}
              >
                Reorder
              </Button>
              <Button asChild variant="outline">
                <Link to="/settings/categories/suggested">{SUGGESTED_TEXT}</Link>
              </Button>
              <Button asChild>
                <Link to="/settings/categories/new" state={modalState(location)}>
                  New category
                </Link>
              </Button>
            </>
          )
        }
      />
      {page.status === 'error' && (
        <LoadError message={LOAD_FAILED_LIST_TEXT} onRetry={page.retry} />
      )}
      {page.status === 'ready' && reorder.active && (
        <>
          <CategoryReorderSection
            title={EXPENSE_TEXT}
            emptyText="No expense categories yet."
            items={reorder.expense}
            onMoveTo={reorder.moveTo}
          />
          <CategoryReorderSection
            title={INCOME_TEXT}
            emptyText="No income categories yet."
            items={reorder.income}
            onMoveTo={reorder.moveTo}
          />
        </>
      )}
      {page.status === 'ready' && !reorder.active && (
        <>
          <CategorySection
            title={EXPENSE_TEXT}
            emptyText="No expense categories yet."
            groups={expense}
          />
          <CategorySection
            title={INCOME_TEXT}
            emptyText="No income categories yet."
            groups={income}
          />
          <ArchivedSection count={archived.length}>
            <ul className="flex flex-col gap-1">
              {archived.map(({ category, label }) => (
                <li key={category.id}>
                  <CategoryRow category={category} label={label} />
                </li>
              ))}
            </ul>
          </ArchivedSection>
        </>
      )}
    </section>
  );
}
