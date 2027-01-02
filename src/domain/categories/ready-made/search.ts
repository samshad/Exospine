import type { CategoryKind } from '../../entries/entry-facts';
import type { Category, CategoryId } from '../category';
import { isKnownWord, type SearchRow, searchRows } from './search-rows';
import { beginsWord, nearWord, plainText, sameWord, splitWords, type Word } from './words';

export interface CategoryMatch {
  readonly category: Category;
  readonly parent: Category | null;
}

interface Found {
  readonly row: SearchRow;
  readonly score: number;
}

interface Step {
  readonly slips: boolean;
  readonly allWords: boolean;
}

/** How well one typed word matches one set of words: 3 the same, 2 begun, 1 with a slip. */
function grade(word: Word, set: readonly Word[], mayBegin: boolean, slips: boolean): number {
  if (set.some((other) => sameWord(word, other))) return 3;
  if (mayBegin && set.some((other) => beginsWord(word, other))) return 2;
  // A real word is not a typing mistake of another real one; a person's own word may be meant.
  const known = slips && isKnownWord(word);
  const slipOf = (other: Word): boolean => !(known && isKnownWord(other)) && nearWord(word, other);
  return slips && set.some(slipOf) ? 1 : 0;
}

/** The row's score, or null when it does not count in this step. */
function scoreRow(row: SearchRow, typed: readonly Word[], step: Step): number | null {
  let score = 0;
  let met = 0;
  let own = false;
  for (const [index, word] of typed.entries()) {
    const last = index === typed.length - 1;
    const letter = word.typed.length === 1;
    // A single letter alone is looked for only at the start of the name.
    const alone = letter && typed.length === 1;
    const name = grade(word, alone ? row.name.slice(0, 1) : row.name, last, step.slips);
    // The words of the extra row are a name, so a last single letter may begin one.
    const words = alone
      ? 0
      : grade(word, row.words, last && (!letter || row.lastRowOnly), step.slips);
    const up = alone ? 0 : grade(word, row.up, last && !letter, step.slips);
    const bonus = name > 0 && row.parent === null ? 1 : 0;
    const best = Math.max(name * 12 + bonus, words * 8, up * 2);
    if (best > 0) met += 1;
    if (name > 0 || words > 0) own = true;
    score += best;
  }
  if (!own || (step.allWords ? met < typed.length : met * 2 < typed.length)) return null;
  const whole =
    row.name.length === typed.length &&
    row.name.every((word, index) => word.single === typed[index]?.single);
  if (whole) score += 20;
  if (row.name.every((word) => typed.some((other) => sameWord(word, other)))) score += 4;
  return score;
}

const run = (rows: readonly SearchRow[], typed: readonly Word[], step: Step): Found[] =>
  rows.flatMap((row) => {
    const score = scoreRow(row, typed, step);
    return score === null ? [] : [{ row, score }];
  });

const oneSpaced = (text: string): string => plainText(text).trim().replace(/\s+/g, ' ');

/** The rows whose name holds the whole typed text, all with the same score. */
function containing(rows: readonly SearchRow[], text: string): Found[] {
  const part = oneSpaced(text);
  return rows
    .filter((row) => !row.lastRowOnly && oneSpaced(row.category.name).includes(part))
    .map((row) => ({ row, score: 0 }));
}

/** Highest score first, then main Categories, then Expense, then the order of the list. */
const ranked = (found: readonly Found[]): CategoryMatch[] =>
  found
    .filter(({ row }) => !row.lastRowOnly)
    .toSorted(
      (a, b) =>
        b.score - a.score ||
        Number(a.row.parent !== null) - Number(b.row.parent !== null) ||
        Number(a.row.category.kind === 'income') - Number(b.row.category.kind === 'income'),
    )
    .map(({ row }) => ({ category: row.category, parent: row.parent }));

/**
 * The Categories and Subcategories of `kind` that `text` finds, best first; a null `kind` searches
 * Expense and Income together. The `hidden` main Categories with their Subcategories are never
 * found. Archived ones, and the Subcategories of an archived Category, are found only with
 * `archived`, for a list that shows them: by name, never by ready-made words. The result is empty
 * also where `text` leads only to the last row "Not sure".
 */
export function searchCategories(
  categories: readonly Category[],
  text: string,
  options: {
    readonly kind: CategoryKind | null;
    readonly hidden: ReadonlySet<CategoryId>;
    readonly archived?: boolean;
  },
): CategoryMatch[] {
  const typed = splitWords(text);
  if (typed.length === 0) return [];
  const { kind, hidden, archived = false } = options;
  const rows = searchRows(categories, kind, hidden, archived);
  // Where half of the words are enough, a single letter ("H&M") would find unrelated rows.
  const longer = typed.filter((word) => word.typed.length > 1);
  const steps = [
    () => run(rows, typed, { slips: false, allWords: true }),
    () => containing(rows, text),
    () => run(rows, typed, { slips: true, allWords: true }),
    () => run(rows, longer, { slips: false, allWords: false }),
    () => run(rows, longer, { slips: true, allWords: false }),
  ];
  for (const step of steps) {
    const found = step();
    if (found.length > 0) return ranked(found);
  }
  return [];
}
