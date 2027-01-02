import type { CategoryId } from '@/domain';
import type { CategoryMatch } from '@/domain/categories/ready-made/search';
import { SEARCH_CATEGORIES_TEXT } from '@/shared/lib/field-texts';
import { spendHeldKeys } from '@/shared/lib/second-press';
import { cn } from 'cn';
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { CategoryPictureMark } from './CategoryIcon';
import { inCategoryText, notSureRowText, showAllMatchesText } from './category-search-texts';
import { type CategorySearchOptions, useCategorySearch } from './use-category-search';

const FIRST_MATCHES = 8;

interface CategoryMatchRowProps {
  match: CategoryMatch;
  value: CategoryId | null;
  onPick: (match: CategoryMatch) => void;
  /** Replaces the name and "in ...", for the "Not sure" row. */
  label?: string;
}

export function CategoryMatchRow({ match, value, onPick, label }: CategoryMatchRowProps) {
  const { category, parent } = match;
  const where = parent && inCategoryText(parent.name);
  return (
    <li>
      <button
        type="button"
        aria-pressed={category.id === value}
        aria-label={label === undefined && where ? `${category.name}, ${where}` : undefined}
        className="flex min-h-11 w-full items-center gap-[min(0.75rem,max(3vw,20vw_-_2.5rem))] rounded-md px-[min(0.75rem,max(3vw,20vw_-_2.5rem))] py-2 text-left text-sm outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:bg-accent aria-pressed:font-semibold"
        onClick={() => {
          onPick(match);
        }}
      >
        <CategoryPictureMark category={category} parent={parent} />
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 wrap-anywhere">
          <span className="min-w-0">{label ?? category.name}</span>
          {label === undefined && where && (
            <span className="min-w-0 font-normal text-muted-foreground">{where}</span>
          )}
        </span>
      </button>
    </li>
  );
}

interface CategorySearchProps extends CategorySearchOptions {
  /** The chosen Subcategory, else the chosen Category. */
  value: CategoryId | null;
  onPick: (match: CategoryMatch) => void;
  /** What stands below the field while it is empty. */
  whenEmpty: (notSure: CategoryMatch | null) => ReactNode;
  /** For the list of results, e.g. to let it scroll. */
  listClassName?: string;
}

/** The "Search categories" field with its results; the typed text stays in here. */
export function CategorySearch({
  value,
  onPick,
  whenEmpty,
  listClassName,
  ...options
}: CategorySearchProps) {
  const [text, setText] = useState('');
  const [showsAll, setShowsAll] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const { matches, notSure, status } = useCategorySearch(text, options);
  const empty = text.trim() === '';
  const hasText = text !== '';
  const shown = showsAll ? matches : matches.slice(0, FIRST_MATCHES);

  const changeText = (next: string): void => {
    setText(next);
    setShowsAll(false);
  };
  const pick = (match: CategoryMatch): void => {
    changeText('');
    onPick(match);
  };

  // Enter must not save the form around the field.
  const holdEnter = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
  };

  // Radix closes a dialog from a capture listener on `document`, so only `window` is early enough.
  useEffect(() => {
    if (!hasText) return;
    const onEscape = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.target !== field.current || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      setText('');
      setShowsAll(false);
    };
    window.addEventListener('keydown', onEscape, { capture: true });
    return () => {
      window.removeEventListener('keydown', onEscape, { capture: true });
    };
  }, [hasText]);

  return (
    <div className="min-w-0 space-y-2">
      <Input
        ref={field}
        type="search"
        aria-label={SEARCH_CATEGORIES_TEXT}
        placeholder={SEARCH_CATEGORIES_TEXT}
        autoComplete="off"
        value={text}
        onChange={(event) => {
          changeText(event.target.value);
        }}
        onKeyDown={holdEnter}
      />
      <p role="status" className="text-sm wrap-anywhere text-muted-foreground empty:m-0">
        {status}
      </p>
      {empty
        ? whenEmpty(notSure)
        : (matches.length > 0 || notSure) && (
            <ul ref={list} className={cn('rounded-md border', listClassName)}>
              {shown.map((match) => (
                <CategoryMatchRow
                  key={match.category.id}
                  match={match}
                  value={value}
                  onPick={pick}
                />
              ))}
              {matches.length > shown.length && (
                <li>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-auto min-h-11 w-full min-w-0 shrink wrap-anywhere whitespace-normal"
                    onClick={() => {
                      flushSync(() => {
                        setShowsAll(true);
                      });
                      // A key still held must not pick the match that gets the focus.
                      spendHeldKeys();
                      Array.from(list.current?.querySelectorAll('button') ?? [])
                        .at(FIRST_MATCHES)
                        ?.focus();
                    }}
                  >
                    {showAllMatchesText(matches.length)}
                  </Button>
                </li>
              )}
              {notSure && (
                <CategoryMatchRow
                  key="not-sure"
                  match={notSure}
                  value={value}
                  onPick={pick}
                  label={notSureRowText(notSure)}
                />
              )}
            </ul>
          )}
    </div>
  );
}
