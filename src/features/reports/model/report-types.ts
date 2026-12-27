import type { CivilDate, DayNet, Entry, ReportFilter } from '@/domain';

/** The four groups of the Report Filters panel, in order. */
export type ReportGroup = 'timeline' | 'accounts-and-books' | 'what' | 'search-and-amount';

export interface ReportChip {
  readonly key: string;
  /** The panel group a tap opens. */
  readonly group: ReportGroup;
  readonly label: string;
  /** The filter with just this criterion removed; null for the period, which is always set (D17). */
  readonly remove: ((f: ReportFilter) => ReportFilter) | null;
}

/** The names the chips read; an id with no name is a deleted record. */
export interface ReportChipNames {
  readonly accounts: ReadonlyMap<string, string>;
  readonly categories: ReadonlyMap<string, string>;
  readonly books: ReadonlyMap<string, string>;
}

/** One line of the report's List: a day header or an Entry with the names its row shows. */
export type ReportListItem =
  | {
      readonly type: 'day';
      readonly date: CivilDate;
      readonly label: string;
      readonly nets: readonly DayNet[];
    }
  | {
      readonly type: 'entry';
      readonly entry: Entry;
      readonly accountName: string;
      readonly categoryName: string | null;
      readonly tagLabel: string | null;
    };
