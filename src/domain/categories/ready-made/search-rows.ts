import type { CategoryKind } from '../../entries/entry-facts';
import { bySortOrder } from '../../sort-order';
import type { Category, CategoryId } from '../category';
import { subcategoryChoices } from '../category-choices';
import { withoutHidden } from '../category-help';
import { READY_MADE } from './list';
import { liveCategories, matchReadyMade, type ReadyMadeMatches } from './match-ready-made';
import { STAND_INS } from './stand-ins';
import { splitWords, type Word } from './words';

/** One findable Category or Subcategory with the words that find it. */
export interface SearchRow {
  readonly category: Category;
  readonly parent: Category | null;
  readonly name: readonly Word[];
  readonly words: readonly Word[];
  /** For a Subcategory: its Category's name and ready-made words. */
  readonly up: readonly Word[];
}

interface SplitText {
  readonly name: readonly Word[];
  readonly words: readonly Word[];
}

let splitReadyMade: ReadonlyMap<CategoryId, SplitText> | null = null;

/** The words of `READY_MADE`, split once on first use. */
function readyMadeWords(): ReadonlyMap<CategoryId, SplitText> {
  splitReadyMade ??= new Map(
    READY_MADE.flatMap((ready) => [ready, ...ready.subs]).map((row) => [
      row.id,
      { name: splitWords(row.name), words: splitWords(row.words) },
    ]),
  );
  return splitReadyMade;
}

let knownSingulars: ReadonlySet<string> | null = null;

/** Whether the word stands in `READY_MADE`, in a name or as a search word, singular or plural. */
export function isKnownWord(word: Word): boolean {
  knownSingulars ??= new Set(
    [...readyMadeWords().values()].flatMap(({ name, words }) =>
      [...name, ...words].map((known) => known.single),
    ),
  );
  return knownSingulars.has(word.single);
}

type WordsById = Map<CategoryId, Word[]>;

function add(to: WordsById, id: CategoryId, words: readonly Word[]): void {
  const list = to.get(id);
  if (list) list.push(...words);
  else to.set(id, [...words]);
}

/** Per person's Category: the words of its match, and those it takes over for ones they lack. */
function searchWords(matches: ReadyMadeMatches): { matched: WordsById; taken: WordsById } {
  const split = readyMadeWords();
  const matched: WordsById = new Map();
  const taken: WordsById = new Map();
  for (const ready of READY_MADE) {
    const main = matches.get(ready.id);
    const standIn = STAND_INS.get(ready.id);
    const heir = main ?? (standIn && matches.get(standIn));
    for (const row of [ready, ...ready.subs]) {
      const own = matches.get(row.id);
      const text = split.get(row.id);
      if (!text) continue;
      if (own) add(matched, own.id, text.words);
      else if (heir) add(taken, heir.id, [...text.name, ...text.words]);
    }
  }
  return { matched, taken };
}

/** The rows that can be found, in the order of the person's list. */
export function searchRows(
  categories: readonly Category[],
  kind: CategoryKind,
  hidden: ReadonlySet<CategoryId>,
): SearchRow[] {
  const { matched, taken } = searchWords(matchReadyMade(categories));
  const live = liveCategories(categories);
  const row = (category: Category, parent: Category | null, up: readonly Word[]): SearchRow => ({
    category,
    parent,
    name: splitWords(category.name),
    words: [...(matched.get(category.id) ?? []), ...(taken.get(category.id) ?? [])],
    up,
  });

  return withoutHidden(live, hidden)
    .filter((main) => main.parentId === null)
    .toSorted(bySortOrder)
    .flatMap((main) => {
      const up = [...splitWords(main.name), ...(matched.get(main.id) ?? [])];
      const own = main.kind === kind ? [row(main, null, [])] : [];
      const subs = subcategoryChoices(live, main.id, null)
        .filter((sub) => sub.kind === kind)
        .map((sub) => row(sub, main, up));
      return [...own, ...subs];
    });
}
