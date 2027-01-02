import type { LoadStatus } from '@/shared/lib/load-status';
import {
  type Account,
  type Book,
  type BookScope,
  type Category,
  type CategoryHelp,
  type CurrencyCode,
  type CustomReportState,
  type NumberMarks,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  parseReportViewSettings,
  type ReportBookPick,
  type ReportFilter,
  type ReportPeriod,
  type ReportPeriodContext,
  type ReportTotals,
  type ReportViewSettings,
} from '@/domain';
import {
  EMPTY_SESSION,
  isEmptySession,
  isSession,
  type ListSession,
} from '@/shared/lib/list-session';

import type { LedgerCsv } from './ledger-owner';
import type { ReportChip, ReportGroup, ReportListItem } from './report-types';
import type { ReportViewsData } from './report-view-options';

/** What the Report Filters panel lists and does (the groups, the phone sheet, Clear all). */
export interface ReportPanelData {
  readonly accounts: readonly Account[];
  readonly categories: readonly Category[];
  readonly help: CategoryHelp;
  readonly books: readonly Book[];
  /** Every currency in use. */
  readonly currencies: readonly CurrencyCode[];
  readonly taxOn: boolean;
  readonly marks: NumberMarks;
  /** The phone sheet is open (never true on a wide screen). */
  readonly sheetOpen: boolean;
  readonly onSheetOpenChange: (open: boolean) => void;
  /** How many Entries match; null while it loads or while the sheet is shut. */
  readonly count: number | null;
  readonly onFilter: (next: ReportFilter) => void;
  readonly onClearAll: () => void;
}

/** The results under the chips: totals, the List and what an empty report says. */
export interface ReportResultsData {
  /** Loading shows nothing; an error shows a retry. */
  readonly status: LoadStatus;
  readonly onRetry: () => void;
  readonly totals: readonly ReportTotals[];
  readonly items: readonly ReportListItem[];
  readonly books: readonly Book[];
  readonly hasMore: boolean;
  readonly onMore: () => void;
  /** "No entries match." with these lines under it. */
  readonly empty: boolean;
  readonly emptyLines: readonly string[];
}

/** The Save dialog's state (frozen at open) and what it does; the View only shows it. */
export interface SaveReportData {
  readonly title: string;
  /** "Period: <label>. Moves with the calendar." or "... Stays fixed." */
  readonly line: string;
  readonly name: string;
  readonly error: string | null;
  readonly saving: boolean;
  readonly onName: (name: string) => void;
  readonly onSave: () => void;
  readonly onCancel: () => void;
}

/** "Save Report" and its dialog (open while `dialog` is not null); null for a Saved Report. */
export interface SaveAction {
  readonly onOpen: () => void;
  readonly dialog: SaveReportData | null;
}

/** "Turn on Tax", under the note shown while Tax is off and a Saved Report's tax settings sit unused. */
export interface TaxOffNoteData {
  readonly onTurnOn: () => void;
}

/** A Saved Report's header actions and the one dialog they open (Save as new… or Rename). */
export interface SavedActions {
  /** The current state differs from the saved one: "Edited", "Save Changes", "Save as new…", "Revert". */
  readonly edited: boolean;
  readonly busy: boolean;
  readonly onSaveChanges: () => void;
  readonly onSaveAsNew: () => void;
  readonly onRevert: () => void;
  readonly onRename: () => void;
  readonly onDelete: () => void;
  /** Not null while Tax is off and the saved report has tax settings (story 127). */
  readonly taxNote: TaxOffNoteData | null;
  readonly dialog: SaveReportData | null;
}

/** The Custom Report screen's data and callbacks, as its View gets them. */
export interface CustomReportData {
  /** "Custom Report", or the Saved Report's name. */
  readonly title: string;
  /** The report controls work: the start is written and nothing is open behind a dialog (rule 8). */
  readonly editable: boolean;
  /** The saved version was opened because the stored report changed (D46). */
  readonly staleNotice: boolean;
  readonly save: SaveAction | null;
  /** A Saved Report's actions; null for an unsaved report. */
  readonly saved: SavedActions | null;
  readonly chips: readonly ReportChip[];
  readonly results: ReportResultsData;
  /** "CSV": the Entries the List shows. */
  readonly csv: LedgerCsv;
  /** The group the panel should move focus to after a chip tap; null when none. */
  readonly focusGroup: ReportGroup | null;
  readonly onOpenGroup: (group: ReportGroup) => void;
  readonly onFocused: () => void;
  readonly onRemoveChip: (chip: ReportChip) => void;
  readonly filter: ReportFilter;
  /** The View switch, its view's controls and the Breakdown rows. */
  readonly views: ReportViewsData;
  /** What the period selector resolves a rolling value with (`today` it reads itself). */
  readonly periodCtx: Omit<ReportPeriodContext, 'today'>;
  /** The page has room for the panel beside the results (928 px and wider). */
  readonly wide: boolean;
  readonly panelOpen: boolean;
  readonly panel: ReportPanelData;
  readonly onPeriod: (next: ReportPeriod) => void;
  readonly onCycleStartDay: (day: number) => Promise<unknown>;
  readonly onTogglePanel: () => void;
}

/** The typed parts of a report, saved in the tab session so Back and Reload keep them (ADR 0018). */
export interface CustomReportSession extends ListSession {
  readonly rateText: string;
  /**
   * A Saved Report's stored state (canonical text) this history entry's edits start from; null for
   * an unsaved report, absent in a session saved before it existed (reads as null).
   */
  readonly base?: string | null | undefined;
  /**
   * The view settings (Group by, Then by, Compare, Trend) this history entry shows (rule 10); null,
   * absent or bad reads from the saved row, the Device's last report, then the defaults. Read it
   * through `sessionView`.
   */
  readonly view?: unknown;
}

/** The view settings a session holds; absent or bad ones read as null. */
export const sessionView = (session: CustomReportSession): ReportViewSettings | null =>
  parseReportViewSettings(session.view);

/** The typed parts of a report, without the saved state or view settings they started from. */
export type TypedParts = Omit<CustomReportSession, 'base' | 'view'>;

export const EMPTY_CUSTOM_REPORT_SESSION: CustomReportSession = { ...EMPTY_SESSION, rateText: '' };

export function isCustomReportSession(value: unknown): value is CustomReportSession {
  return (
    isSession(value) &&
    'rateText' in value &&
    typeof value.rateText === 'string' &&
    (!('base' in value) || value.base === null || typeof value.base === 'string')
  );
}

export function isEmptyCustomReportSession(value: CustomReportSession): boolean {
  return (
    isEmptySession(value) &&
    value.rateText === '' &&
    (value.base ?? null) === null &&
    (value.view ?? null) === null
  );
}

/** The address state of a history entry that opened the saved version after a change (D46). */
export const STALE_NOTICE_STATE = { staleReport: true } as const;

/** True for the address state `STALE_NOTICE_STATE` makes. */
export function isStaleNoticeState(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'staleReport' in state;
}

/** The typed parts with the saved state they start from and the view settings; null keeps no key. */
export function withBase(
  typed: TypedParts,
  base: string | null,
  view: ReportViewSettings | null = null,
): CustomReportSession {
  return {
    ...typed,
    ...(base === null ? {} : { base }),
    ...(view === null ? {} : { view }),
  };
}

/** The typed parts of a filter. */
export function typedOf(filter: ReportFilter): TypedParts {
  return {
    search: filter.search,
    minAmount: filter.minAmount,
    maxAmount: filter.maxAmount,
    rateText: filter.tax.kind === 'rate' ? filter.tax.rateText : '',
    ...(filter.typedMarks && { typedMarks: filter.typedMarks }),
  };
}

/** The Book picks a new report starts with: the top bar's Book (story 3, D19). */
export function booksOfScope(scope: BookScope): readonly ReportBookPick[] {
  if (scope.kind === 'one') return [scope.bookId];
  return scope.kind === 'all' ? [] : ['business'];
}

/**
 * "Clear all": an empty filter that keeps the period, with its Books from the top bar (D19).
 * While Tax is off the hidden tax choice is kept, so Save Changes never drops it (stories 127, 129).
 */
export function clearedFilter(
  filter: ReportFilter,
  scope: BookScope,
  taxOn: boolean,
): ReportFilter {
  return {
    ...EMPTY_REPORT_FILTER,
    period: filter.period,
    books: booksOfScope(scope),
    tax: taxOn ? EMPTY_REPORT_FILTER.tax : filter.tax,
  };
}

/**
 * A new report: the last one on this Device (D14) with its Books from the top bar; with nothing
 * remembered, this month and nothing else narrowing (D13).
 */
export function startingState(last: CustomReportState | null, scope: BookScope) {
  const filter = last?.filter ?? EMPTY_REPORT_FILTER;
  return {
    filter: { ...filter, books: booksOfScope(scope) },
    view: last?.view ?? DEFAULT_VIEW_SETTINGS,
  };
}
