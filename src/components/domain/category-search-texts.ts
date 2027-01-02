import { type Category, type CategoryKind, KIND_WORD } from '@/domain';

export const NO_CATEGORIES_FOUND_TEXT = 'No categories found';
export const NOT_SURE_TEXT = 'Not sure';

export const categoriesFoundText = (count: number): string =>
  count === 1 ? '1 category found' : `${String(count)} categories found`;

/** For a search of `kind` that finds nothing while the other Kind has matches. */
export const otherKindMatchesText = (kind: CategoryKind): string => {
  const other = kind === 'expense' ? 'income' : 'expense';
  return `No categories found under ${KIND_WORD[kind]}. There are matches under ${KIND_WORD[other]}.`;
};

export const showAllMatchesText = (count: number): string => `Show all ${String(count)} matches`;

export const showAllSubcategoriesText = (count: number): string =>
  `Show all ${String(count)} subcategories`;

export const inCategoryText = (name: string): string => `in ${name}`;

/** The whole text of the "Not sure" row; a main Category is named, since it says what is picked. */
export const notSureRowText = (match: {
  readonly category: Category;
  readonly parent: Category | null;
}): string => (match.parent ? NOT_SURE_TEXT : `Not sure, use ${match.category.name}`);

/** Where only the main Category is kept, after a Subcategory was picked. */
export const onlyMainKeptText = (main: string, sub: string): string =>
  `${main} is chosen. Only the main category is kept here, not "${sub}".`;
