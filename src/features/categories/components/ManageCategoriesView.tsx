import { ArchivedSection, LoadError, SettingsPageHeader } from '@/components/domain';
import { isLongList } from '@/components/domain/long-category-list';
import { SearchableList } from '@/components/domain/SearchableList';
import { Button } from '@/components/ui/button';
import { EXPENSE_TEXT, INCOME_TEXT } from '@/domain';
import { modalState } from '@/shared/lib/modal-route';
import { MANAGE_CATEGORIES_HINT, MANAGE_CATEGORIES_TEXT } from '@/shared/lib/settings-texts';
import { Link, useLocation } from 'react-router';

import { LOAD_FAILED_LIST_TEXT } from '../model/category-messages';
import type { CategoryGroup } from '../model/category-list';
import type { ManageCategoriesData } from '../model/manage-categories-data';
import { SUGGESTED_TEXT } from '../model/suggested-texts';
import { CategoryRow } from './CategoryRow';
import { CategoryReorderSection } from './CategoryReorderSection';
import { CategorySection } from './CategorySection';

/** The shape the long-list parts read; `model/` may not import their type. */
const asListGroups = (groups: readonly CategoryGroup[]) =>
  groups.map(({ category, children }) => ({ main: category, subs: children }));

/** Manage Categories: Expense, then Income, then a collapsed Archived section. */
export function ManageCategoriesView({ page }: { page: ManageCategoriesData }) {
  const location = useLocation();
  const { archived } = page.list;
  const expense = asListGroups(page.list.expense);
  const income = asListGroups(page.list.income);
  const active = [...expense, ...income];
  // Both Kinds count together: it is one page.
  const long = isLongList(active);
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
          <SearchableList
            long={long}
            categories={active.flatMap(({ main, subs }) => [main, ...subs])}
          >
            {(found) => (
              <>
                <CategorySection
                  title={EXPENSE_TEXT}
                  emptyText="No expense categories yet."
                  groups={expense}
                  long={long}
                  found={found}
                  opened={page.opened}
                  onOpen={page.open}
                />
                <CategorySection
                  title={INCOME_TEXT}
                  emptyText="No income categories yet."
                  groups={income}
                  long={long}
                  found={found}
                  opened={page.opened}
                  onOpen={page.open}
                />
              </>
            )}
          </SearchableList>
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
