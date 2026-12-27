import { ColourDot, ReorderList } from '@/components/domain';
import { argbToCss, type Category, type CategoryId } from '@/domain';

/** One Kind's main Categories as a reorder list. */
export function CategoryReorderSection({
  title,
  emptyText,
  items,
  onMoveTo,
}: {
  title: string;
  emptyText: string;
  items: readonly Category[];
  onMoveTo: (id: CategoryId, index: number) => void;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <ReorderList
          items={items}
          handleLabel={(name) => `Reorder ${name}`}
          onMoveTo={onMoveTo}
          renderRow={(category) => (
            <>
              <ColourDot colour={category.colour === null ? null : argbToCss(category.colour)} />
              <span className="font-medium">{category.name}</span>
            </>
          )}
        />
      )}
    </section>
  );
}
