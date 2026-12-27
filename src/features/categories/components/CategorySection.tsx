import type { CategoryGroup } from '../model/category-list';
import { CategoryRow } from './CategoryRow';

/** A Kind's heading with its main Categories, each followed by its indented Subcategories. */
export function CategorySection({
  title,
  emptyText,
  groups,
}: {
  title: string;
  emptyText: string;
  groups: readonly CategoryGroup[];
}) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      {groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {groups.map(({ category, children }) => (
            <li key={category.id}>
              <CategoryRow category={category} />
              {children.length > 0 && (
                <ul className="ml-8 flex flex-col gap-1 border-l pl-2">
                  {children.map((child) => (
                    <li key={child.id}>
                      <CategoryRow category={child} />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
