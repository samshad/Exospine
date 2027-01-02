import { CategorySearchField } from '@/components/domain/CategorySearchField';
import { showSubcategoriesText } from '@/components/domain/long-category-list';
import { useCategorySearch } from '@/components/domain/use-category-search';
import { Button } from '@/components/ui/button';
import type { Category, CategoryId } from '@/domain';
import { spendHeldKeys } from '@/shared/lib/second-press';
import { type ReactNode, useState } from 'react';
import { flushSync } from 'react-dom';

const NOTHING_HIDDEN: ReadonlySet<CategoryId> = new Set();

/**
 * A list of Categories under its search, which a long one has. It finds nothing outside the list.
 * The typed text stays in here: it is never an edit. `found` is null while the field is empty.
 */
export function SearchableList({
  long,
  categories,
  children,
}: {
  long: boolean;
  categories: readonly Category[];
  children: (found: ReadonlySet<CategoryId> | null) => ReactNode;
}) {
  const [text, setText] = useState('');
  const { matches, status } = useCategorySearch(text, {
    categories,
    kind: null,
    level: 'both',
    hidden: NOTHING_HIDDEN,
    notSureKind: null,
    hasNotSureRow: false,
    archived: true,
  });
  const found = text.trim() === '' ? null : new Set(matches.map((match) => match.category.id));
  return (
    <>
      {long && <CategorySearchField text={text} onText={setText} status={status} />}
      {children(long ? found : null)}
    </>
  );
}

/** Opens the closed Subcategories of one Category and goes to the first row that is new. */
export function ShowSubcategoriesButton({
  count,
  onOpen,
  firstNew,
}: {
  count: number;
  onOpen: () => void;
  /** Asked once the rows are drawn. */
  firstNew: () => HTMLElement | null | undefined;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      className="h-auto min-h-11 w-full min-w-0 shrink wrap-anywhere whitespace-normal"
      onClick={() => {
        flushSync(onOpen);
        // A key still held must not press the row that gets the focus.
        spendHeldKeys();
        firstNew()?.focus();
      }}
    >
      {showSubcategoriesText(count)}
    </Button>
  );
}
