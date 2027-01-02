import {
  type Category,
  type CategoryId,
  type CategoryKind,
  foldText,
  withoutHidden,
} from '@/domain';
import type { CategoryMatch, searchCategories } from '@/domain/categories/ready-made/search';
import type { notSure as findNotSure } from '@/domain/categories/ready-made/stand-ins';
import { useEffect, useMemo, useState } from 'react';

import {
  categoriesFoundText,
  NO_CATEGORIES_FOUND_TEXT,
  NOT_SURE_TEXT,
  otherKindMatchesText,
} from './category-search-texts';

export interface CategorySearchOptions {
  /** All of them, archived ones too. */
  categories: readonly Category[];
  /** Null searches both Kinds. */
  kind: CategoryKind | null;
  /** 'main': the place keeps only main Categories. */
  level: 'main' | 'both';
  hidden: ReadonlySet<CategoryId>;
  /** The Kind "Not sure" belongs to; null: no such row. */
  notSureKind: CategoryKind | null;
  /** The place has "Not sure" as its last row, so no "Not sure" Subcategory is a match. */
  hasNotSureRow: boolean;
  archived?: boolean;
}

export interface CategorySearchResult {
  /** All of them, best first, without "Not sure". */
  matches: readonly CategoryMatch[];
  /** There with empty text too. */
  notSure: CategoryMatch | null;
  /** '' while the text is empty. */
  status: string;
}

interface SearchModules {
  readonly searchCategories: typeof searchCategories;
  readonly notSure: typeof findNotSure;
}

// They bring the whole ready-made list, so they load on first use, once for all fields.
let loaded: SearchModules | null = null;
let loading: Promise<SearchModules> | null = null;

function loadSearch(): Promise<SearchModules> {
  loading ??= Promise.all([
    import('@/domain/categories/ready-made/search'),
    import('@/domain/categories/ready-made/stand-ins'),
  ]).then(
    ([search, standIns]) => {
      loaded = { searchCategories: search.searchCategories, notSure: standIns.notSure };
      return loaded;
    },
    (error: unknown) => {
      loading = null;
      throw error;
    },
  );
  return loading;
}

/** The loaded search, or null; `failed` while the load for this `text` has failed. */
function useSearchModules(text: string): { modules: SearchModules | null; failed: boolean } {
  const [modules, setModules] = useState(() => loaded);
  const [failedText, setFailedText] = useState<string | null>(null);

  useEffect(() => {
    if (modules) return;
    let alive = true;
    loadSearch().then(
      (next) => {
        if (alive) setModules(next);
      },
      () => {
        if (alive) setFailedText(text);
      },
    );
    return () => {
      alive = false;
    };
  }, [modules, text]);

  return { modules, failed: failedText === text };
}

/** Names alone, for the time without the search. */
function matchNames(
  categories: readonly Category[],
  needle: string,
  { kind, hidden, archived }: Pick<CategorySearchOptions, 'kind' | 'hidden' | 'archived'>,
): CategoryMatch[] {
  return withoutHidden(categories, hidden).flatMap((category) => {
    const parent = categories.find((c) => c.id === category.parentId) ?? null;
    const offered = archived === true || !(category.isArchived || parent?.isArchived === true);
    const wanted =
      offered &&
      (kind === null || category.kind === kind) &&
      (category.parentId === null || parent !== null) &&
      foldText(category.name).includes(needle);
    return wanted ? [{ category, parent }] : [];
  });
}

export function useCategorySearch(
  text: string,
  {
    categories,
    kind,
    level,
    hidden,
    notSureKind,
    hasNotSureRow,
    archived = false,
  }: CategorySearchOptions,
): CategorySearchResult {
  const { modules, failed } = useSearchModules(text);

  const notSure = useMemo(() => {
    const found = notSureKind && modules?.notSure(categories, notSureKind, level);
    if (!found || hidden.has(found.category.id)) return null;
    return found.parent && hidden.has(found.parent.id) ? null : found;
  }, [modules, categories, notSureKind, level, hidden]);

  const { matches, otherKindFound } = useMemo(() => {
    const query = text.trim();
    if (query === '') return { matches: [], otherKindFound: false };
    const search = (of: CategoryKind | null): CategoryMatch[] =>
      modules
        ? modules.searchCategories(categories, query, { kind: of, hidden, archived })
        : matchNames(categories, foldText(query).trim(), { kind: of, hidden, archived });
    // The "Not sure" Subcategory has its own row; a main "Other" Category stays a normal match.
    const isNotSure = (category: Category): boolean =>
      modules
        ? (['expense', 'income'] as const).some(
            (of) => modules.notSure(categories, of, 'both')?.category.id === category.id,
          )
        : foldText(category.name) === foldText(NOT_SURE_TEXT);
    const withoutNotSure = (found: CategoryMatch[]): CategoryMatch[] =>
      hasNotSureRow
        ? found.filter(({ category, parent }) => !parent || !isNotSure(category))
        : found;
    const first = withoutNotSure(search(kind));
    if (first.length > 0 || !kind) return { matches: first, otherKindFound: false };
    const other = kind === 'expense' ? 'income' : 'expense';
    return { matches: first, otherKindFound: withoutNotSure(search(other)).length > 0 };
  }, [modules, text, categories, kind, hidden, hasNotSureRow, archived]);

  let status = '';
  if (text.trim() !== '') {
    if (matches.length > 0) status = categoriesFoundText(matches.length);
    // While it loads, "none" would be too early to say.
    else if (modules || failed) {
      status = kind && otherKindFound ? otherKindMatchesText(kind) : NO_CATEGORIES_FOUND_TEXT;
    }
  }
  return { matches, notSure, status };
}
