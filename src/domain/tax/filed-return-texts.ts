/** The words for a write that would change a filed return (ADR 0046). */
import type { Book } from '../books/book';
import { compareCivilDates } from '../dates/civil-date';
import { formatPeriodLabel } from '../dates/date-display';
import type { CategoryKind } from '../entries/entry-facts';
import { EXPENSE_TEXT, INCOME_TEXT } from '../entries/entry-kind-texts';
import { countedLabel, ENTRIES_USAGE_LABEL } from '../usage-message';
import type { FiledTouch } from './filed-return';
import type { TaxFiling } from './tax-filing';
import { taxPeriodOf } from './tax-period-name';

export type FiledVerb = 'delete' | 'save' | 'copy' | 'mark-paid' | 'receive' | 'import' | 'restore';

export interface FiledQuestion {
  readonly title: string;
  readonly text: string;
  readonly confirm: string;
  readonly cancel: string;
}

/** A question or a refusal about several Entries names this many filings, then "+N more". */
const NAMED_MAX = 3;

/** The name of a filing's period, as the person knows it: "Q1 2026". */
export const filingPeriodName = (dates: Pick<TaxFiling, 'periodStart' | 'periodEnd'>): string =>
  formatPeriodLabel(taxPeriodOf(dates.periodStart, dates.periodEnd));

const bookOfFiling = (filing: TaxFiling, books: readonly Book[]): Book | undefined =>
  books.find((book) => book.id === filing.bookId);

/** The one order of filings: first day, then last day, then Book order with "all" first. */
export function compareTaxFilings(books: readonly Book[]) {
  const bookOrder = (filing: TaxFiling) => bookOfFiling(filing, books)?.sortOrder ?? -1;
  return (a: TaxFiling, b: TaxFiling): number =>
    compareCivilDates(a.periodStart, b.periodStart) ||
    compareCivilDates(a.periodEnd, b.periodEnd) ||
    bookOrder(a) - bookOrder(b);
}

/**
 * Oldest first, each name once. A name carries its Book only when the same period is filed for
 * different Books; a filing for all Books has no Book part.
 */
function filingNames(filings: readonly TaxFiling[], books: readonly Book[]): readonly string[] {
  const oldestFirst = [...filings].sort(compareTaxFilings(books));
  const names = oldestFirst.map((filing) => {
    const period = filingPeriodName(filing);
    const shared = filings.some(
      (other) => other.bookId !== filing.bookId && filingPeriodName(other) === period,
    );
    const book = shared ? bookOfFiling(filing, books) : undefined;
    return book === undefined ? period : `${period} · ${book.name}`;
  });
  return [...new Set(names)];
}

const listed = (names: readonly string[]): string => names.join(', ');

const firstListed = (names: readonly string[]): string => {
  const more = names.length - NAMED_MAX;
  return more > 0 ? listed([...names.slice(0, NAMED_MAX), `+${String(more)} more`]) : listed(names);
};

const returnsOf = (names: readonly string[]): string =>
  names.length === 1 ? 'that return' : 'those returns';

/** The editor's banner, shown for any Business Entry dated in a filed period. */
export function filedBanner(filings: readonly TaxFiling[], books: readonly Book[]): string {
  return `This date falls in a filed period (${listed(filingNames(filings, books))}). Saving may change a filed return.`;
}

/** The one "Go back": this question and "Move which ones?". */
export const GO_BACK_TEXT = 'Go back';

const CHANGE_WORDS = { title: 'Change a filed return?', cancel: GO_BACK_TEXT } as const;

const VERBS: Record<FiledVerb, Omit<FiledQuestion, 'text'> & { readonly doing: string }> = {
  delete: { ...CHANGE_WORDS, doing: 'Deleting it', confirm: 'Delete anyway' },
  save: { ...CHANGE_WORDS, doing: 'Saving it', confirm: 'Save anyway' },
  copy: { ...CHANGE_WORDS, doing: 'Copying it', confirm: 'Copy anyway' },
  'mark-paid': { ...CHANGE_WORDS, doing: 'Marking it paid', confirm: 'Mark paid anyway' },
  receive: { ...CHANGE_WORDS, doing: 'Receiving it', confirm: 'Receive anyway' },
  import: { ...CHANGE_WORDS, doing: 'Importing it', confirm: 'Import anyway' },
  restore: {
    title: 'Restore into a filed tax period?',
    cancel: 'Cancel',
    doing: 'Restoring it',
    confirm: 'Restore anyway',
  },
};

/** "This entry is", "1 entry is", "3 entries are"; "Restore all" says "of these entries". */
function subjectOf(verb: FiledVerb, covered: number, total: number): string {
  if (total === 1) return 'This entry is';
  const are = covered === 1 ? 'is' : 'are';
  return verb === 'restore'
    ? `${String(covered)} of these entries ${are}`
    : `${countedLabel(covered, ENTRIES_USAGE_LABEL)} ${are}`;
}

/**
 * `total` is how many Entries the write is about, covered or not. For "Restore all" it is every
 * item of the group, those that stay in Recently Deleted included.
 */
export function filedQuestion(
  verb: FiledVerb,
  touch: FiledTouch,
  { total, books }: { total: number; books: readonly Book[] },
): FiledQuestion {
  const { title, cancel, confirm, doing } = VERBS[verb];
  const names = filingNames(touch.filings, books);
  const action =
    verb === 'save' && total === 1
      ? 'Saving'
      : touch.entries === 1
        ? doing
        : doing.replace(' it', ' them');
  const periods = total === 1 ? listed(names) : firstListed(names);
  const text = `${subjectOf(verb, touch.entries, total)} dated inside ${periods}, which you already filed. ${action} changes ${returnsOf(names)}.`;
  return { title, text, confirm, cancel };
}

export const KIND_WORD: Record<CategoryKind, string> = {
  expense: EXPENSE_TEXT,
  income: INCOME_TEXT,
};

/** Why a Category cannot switch to `to`: its Entries are on returns already filed. */
export function kindSwitchRefusal(
  name: string,
  to: CategoryKind,
  touch: FiledTouch,
  { books, taxOn }: { books: readonly Book[]; taxOn: boolean },
): Omit<FiledQuestion, 'confirm'> {
  const names = filingNames(touch.filings, books);
  const one = names.length === 1;
  const are = touch.entries === 1 ? 'is' : 'are';
  const text = [
    `${countedLabel(touch.entries, ENTRIES_USAGE_LABEL)} in this category ${are} in ${one ? 'a period' : 'periods'} you already filed: ${firstListed(names)}.`,
    `Switching would change ${returnsOf(names)}.`,
    `Make a new category for new entries, or unmark ${one ? 'that filing' : 'those filings'} first.`,
    ...(taxOn ? [] : [`Turn on Tax to see ${one ? 'it' : 'them'}.`]),
  ].join(' ');
  return { title: `Can't switch "${name}" to ${KIND_WORD[to]}`, text, cancel: 'OK' };
}
