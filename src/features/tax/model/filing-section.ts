/** What the filing section of the Tax Report shows. */
import {
  compareCivilDates,
  type FiledFigures,
  filedFiguresOf,
  type FilingSlot,
  filingsInPeriod,
  hasBusinessBook,
  type TaxBookPick,
  type TaxFiling,
} from '@/domain';

import { filingMark } from './filing-texts';

export interface FilingSectionState {
  readonly state: 'own' | 'not-begun' | 'covered' | 'ready';
  /** The filings of exactly this period, oldest first. */
  readonly own: readonly TaxFiling[];
  readonly others: readonly TaxFiling[];
  /** The button, or the text that stands in its place; null when there is neither. */
  readonly button: 'mark' | 'home' | 'filters' | null;
}

/** Home comes first: clearing filters would not help there. */
function buttonOf(pick: TaxBookPick, filtersCount: number): 'mark' | 'home' | 'filters' {
  if (pick === 'home') return 'home';
  return filtersCount > 0 ? 'filters' : 'mark';
}

/**
 * The figures of the whole period as they are today. Null while they are narrowed by Filters, not
 * read yet, or too large to keep.
 */
export const todayFigures = ({ blocks, filtersCount }: FilingSlot): FiledFigures | null =>
  filtersCount > 0 || blocks === null ? null : filedFiguresOf(blocks);

/** Null when nothing is drawn: the status is not known, or there is no business Book. */
export function filingSectionOf({
  period,
  pick,
  status,
  books,
  filings,
  filtersCount,
  today,
}: FilingSlot): FilingSectionState | null {
  if (status === null || period.from === null) return null;
  if (!hasBusinessBook(books)) return null;
  const found = filingsInPeriod({ period, pick, books, filings });
  if (found.own.length > 0) return { ...found, state: 'own', button: null };
  if (compareCivilDates(period.from, today) > 0) {
    return { ...found, state: 'not-begun', button: null };
  }
  const state = status === 'filed' ? 'covered' : 'ready';
  return { ...found, state, button: buttonOf(pick, filtersCount) };
}

/** Today's figures are those of the page, so only the page's own filings can take them. */
export const isOwnFiling = (slot: FilingSlot, { id }: TaxFiling): boolean =>
  filingSectionOf(slot)?.own.some((one) => one.id === id) === true;

/** `filingMark` for a box: null too when the section is not drawn. */
export function filingMarkOf(slot: FilingSlot, filing: TaxFiling): string | null {
  const section = filingSectionOf(slot);
  return section === null ? null : filingMark(filing, section, slot.books);
}
