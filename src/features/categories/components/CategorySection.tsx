import { type CategoryGroup, longList } from '@/components/domain/long-category-list';
import { ShowSubcategoriesButton } from '@/components/domain/SearchableList';
import type { Category, CategoryId } from '@/domain';

import { CategoryRow } from './CategoryRow';

const NONE: ReadonlySet<CategoryId> = new Set();

const rowId = (id: CategoryId) => `category-row-${id}`;

/**
 * A Kind's heading with its main Categories, each followed by its indented Subcategories. In a long
 * list these start closed, and while it is searched a Kind without a match is left out.
 */
export function CategorySection({
  title,
  emptyText,
  groups,
  long,
  found,
  opened,
  onOpen,
}: {
  title: string;
  emptyText: string;
  groups: readonly CategoryGroup<Category>[];
  long: boolean;
  /** Null while nothing is searched for. */
  found: ReadonlySet<CategoryId> | null;
  opened: ReadonlySet<CategoryId>;
  onOpen: (id: CategoryId) => void;
}) {
  const drawn = long
    ? longList(groups, { stay: NONE, opened, found }, NONE)
    : groups.map((group) => ({ ...group, closed: 0 }));
  if (found !== null && drawn.length === 0) return null;

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      {drawn.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {drawn.map(({ main, subs, closed }) => {
            const firstClosed = groups
              .find((group) => group.main.id === main.id)
              ?.subs.find((sub) => !subs.includes(sub));
            return (
              <li key={main.id}>
                <CategoryRow category={main} />
                {subs.length > 0 && (
                  <ul className="ml-8 flex flex-col gap-1 border-l pl-2">
                    {subs.map((sub) => (
                      <li key={sub.id} id={rowId(sub.id)}>
                        <CategoryRow category={sub} />
                      </li>
                    ))}
                  </ul>
                )}
                {closed > 0 && (
                  <ShowSubcategoriesButton
                    count={closed}
                    onOpen={() => {
                      onOpen(main.id);
                    }}
                    firstNew={() =>
                      firstClosed &&
                      document.getElementById(rowId(firstClosed.id))?.querySelector('a')
                    }
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
