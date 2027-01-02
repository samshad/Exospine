import type { CategoryKind } from '../../entries/entry-facts';
import { bySortOrder } from '../../sort-order';
import { type Category, type CategoryId, subcategoriesOf } from '../category';
import { withoutHidden } from '../category-help';
import { READY_MADE } from './list';
import { liveCategories, matchReadyMade, type ReadyMadeMatches } from './match-ready-made';
import { NOT_SURE, STAND_INS } from './stand-ins';
import { splitWords, type Word } from './words';

/** One findable Category or Subcategory with the words that find it. */
export interface SearchRow {
  readonly category: Category;
  readonly parent: Category | null;
  readonly name: readonly Word[];
  readonly words: readonly Word[];
  /** For a Subcategory: its Category's name and ready-made words. */
  readonly up: readonly Word[];
  /** Leads only to the screen's last row "Not sure": takes part in a search, is never a match. */
  readonly lastRowOnly: boolean;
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

const NOT_SURE_IDS: ReadonlySet<CategoryId> = new Set(Object.values(NOT_SURE));

interface SearchWords {
  readonly matched: WordsById;
  readonly taken: WordsById;
  /** By the heir of a lacking "Not sure": the words of that name, which it does not take over. */
  readonly lastRow: WordsById;
}

/** Per person's Category: the words of its match, and those it takes over for ones they lack. */
function searchWords(matches: ReadyMadeMatches): SearchWords {
  const split = readyMadeWords();
  const matched: WordsById = new Map();
  const taken: WordsById = new Map();
  const lastRow: WordsById = new Map();
  for (const ready of READY_MADE) {
    const main = matches.get(ready.id);
    const standIn = STAND_INS.get(ready.id);
    const heir = main ?? (standIn && matches.get(standIn));
    for (const row of [ready, ...ready.subs]) {
      const own = matches.get(row.id);
      const text = split.get(row.id);
      if (!text) continue;
      if (own) add(matched, own.id, text.words);
      else if (heir && NOT_SURE_IDS.has(row.id)) {
        add(taken, heir.id, text.words);
        add(lastRow, heir.id, text.name);
      } else if (heir) add(taken, heir.id, [...text.name, ...text.words]);
    }
  }
  return { matched, taken, lastRow };
}

/** The rows that can be found, in the order of the person's list; a null `kind` takes both Kinds. */
export function searchRows(
  categories: readonly Category[],
  kind: CategoryKind | null,
  hidden: ReadonlySet<CategoryId>,
  archived: boolean,
): SearchRow[] {
  const { matched, taken, lastRow } = searchWords(matchReadyMade(categories));
  const live = liveCategories(categories);
  // A row outside `open` is archived: no match gives it words, and it takes none from above.
  const open = new Set(live.map((c) => c.id));
  const offered = archived ? categories : live;
  const wanted = (category: Category): boolean => kind === null || category.kind === kind;
  const row = (category: Category, parent: Category | null, up: readonly Word[]): SearchRow => ({
    category,
    parent,
    name: splitWords(category.name),
    words: [...(matched.get(category.id) ?? []), ...(taken.get(category.id) ?? [])],
    up,
    lastRowOnly: false,
  });
  // "Not sure" typed by a person who lacks it must find nothing, so that only the last row answers.
  // Without a row that holds these words, the looser steps would find unrelated rows.
  const lastRowFor = (main: Category, up: readonly Word[]): SearchRow[] => {
    const words = lastRow.get(main.id);
    if (!words || !wanted(main)) return [];
    return [{ category: main, parent: main, name: [], words, up, lastRowOnly: true }];
  };

  return withoutHidden(offered, hidden)
    .filter((main) => main.parentId === null)
    .toSorted(bySortOrder)
    .flatMap((main) => {
      const name = splitWords(main.name);
      const up = [...name, ...(matched.get(main.id) ?? [])];
      const own = wanted(main) ? [row(main, null, [])] : [];
      const subs = subcategoriesOf(main.id, offered)
        .filter(wanted)
        .toSorted(bySortOrder)
        .map((sub) => row(sub, main, open.has(sub.id) ? up : name));
      return [...own, ...subs, ...lastRowFor(main, up)];
    });
}
