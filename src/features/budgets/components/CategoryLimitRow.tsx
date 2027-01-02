import { CategorySearchField } from '@/components/domain/CategorySearchField';
import { useCategorySearch } from '@/components/domain/use-category-search';
import { Button } from '@/components/ui/button';
import type { Category, CategoryId } from '@/domain';
import { spendHeldKeys } from '@/shared/lib/second-press';
import { cn } from 'cn';
import { ChevronDownIcon, TriangleAlertIcon } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import {
  COLLAPSE_SUBCATEGORIES_TEXT,
  EXPAND_SUBCATEGORIES_TEXT,
  OVER_PARENT_TEXT,
  SUBCATEGORIES_TEXT,
} from '../model/category-limits-text';
import type { LimitCardModel, LimitRowModel } from '../model/category-limits-rows';
import { showSubcategoriesText } from '../model/long-category-list';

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

/** One tap target: the name over the limit text on a narrow screen, side by side on a wide one. */
function LimitButton({
  row,
  onEdit,
}: {
  row: LimitRowModel;
  onEdit: (id: LimitRowModel['id']) => void;
}) {
  return (
    <button
      type="button"
      data-limit-row={row.id}
      onClick={() => {
        onEdit(row.id);
      }}
      className="flex min-h-11 min-w-0 flex-1 flex-col gap-0.5 rounded-md px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
    >
      <span className="min-w-0 truncate font-medium">{row.name}</span>
      <span className={cn('text-sm', row.hasLimit ? 'text-foreground' : 'text-muted-foreground')}>
        {row.text}
      </span>
    </button>
  );
}

/**
 * A main Category's card: its limit row and its Subcategory rows. On a short list an arrow opens
 * them all; on a long one `card.subs` holds those that show and `closed` counts the others.
 */
export function CategoryLimitRow({
  card,
  open,
  closed,
  onToggle,
  onEdit,
}: {
  card: LimitCardModel;
  open: boolean;
  /** Set on a long list only. */
  closed?:
    { readonly count: number; readonly firstId: LimitRowModel['id'] | undefined } | undefined;
  onToggle: (id: LimitRowModel['id']) => void;
  onEdit: (id: LimitRowModel['id']) => void;
}) {
  const { main, subs } = card;
  const label = open ? COLLAPSE_SUBCATEGORIES_TEXT : EXPAND_SUBCATEGORIES_TEXT;
  const item = useRef<HTMLLIElement>(null);
  const long = closed !== undefined;
  return (
    <li ref={item} className="rounded-lg border bg-card p-2">
      <div className="flex items-center gap-1">
        <LimitButton row={main} onEdit={onEdit} />
        {!long && subs.length === 0 && (
          <span aria-hidden="true" className="hidden size-9 shrink-0 sm:block" />
        )}
        {!long && subs.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={label}
            aria-expanded={open}
            title={label}
            onClick={() => {
              onToggle(main.id);
            }}
          >
            <ChevronDownIcon
              aria-hidden="true"
              className={cn('transition-transform', open && 'rotate-180')}
            />
          </Button>
        )}
      </div>
      {card.overParent && (
        <p className="flex items-center gap-1.5 px-2 pb-1 text-sm text-destructive">
          <TriangleAlertIcon aria-hidden="true" className="size-4 shrink-0" />
          {OVER_PARENT_TEXT}
        </p>
      )}
      {(long || open) && subs.length > 0 && (
        <div className="mt-1 flex flex-col gap-0.5 border-t pt-2">
          <h3
            className={cn(
              'px-2 text-xs font-medium tracking-wide text-muted-foreground uppercase',
              card.overParent && 'text-destructive',
            )}
          >
            {SUBCATEGORIES_TEXT}
          </h3>
          <ul
            data-over-parent={card.overParent ? 'true' : undefined}
            className={cn('flex flex-col', card.overParent && 'text-destructive')}
          >
            {subs.map((sub) => (
              <li key={sub.id} className="flex">
                <LimitButton row={sub} onEdit={onEdit} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {closed !== undefined && closed.count > 0 && (
        <ShowSubcategoriesButton
          count={closed.count}
          onOpen={() => {
            onToggle(main.id);
          }}
          firstNew={() =>
            item.current?.querySelector<HTMLElement>(`[data-limit-row="${closed.firstId ?? ''}"]`)
          }
        />
      )}
    </li>
  );
}
