import { parseAccountId } from '../accounts/account';
import { parseBookId } from '../books/book';
import { parseCategoryId } from '../categories/category';
import { compareCivilDates, parseCivilDate, weekdayOf, type CivilDate } from '../dates/civil-date';
import { weekOf, type Period } from '../dates/period';
import { ROLLING_PRESETS, type ReportPeriod } from '../dates/rolling-period';
import type { EntrySide } from '../entries/entry-filter';
import { readTypedMarks } from '../entries/kept-bounds';
import { parseCurrencyCode } from '../money/currency-code';
import type { Result } from '../result';
import type { ReportBookPick, ReportFilter, ReportTaxChoice } from './report-filter';
import { calendarSpanOf } from './report-span';

export const CUSTOM_REPORT_STATE_VERSION = 1;

export const REPORT_VIEWS = ['list', 'breakdown', 'compare', 'trend'] as const;
export const BREAKDOWN_KEYS = [
  'main-category',
  'subcategory',
  'account',
  'book',
  'month',
  'quarter',
  'year',
  'tax-rate',
] as const;
export type BreakdownKey = (typeof BREAKDOWN_KEYS)[number];

export const COMPARE_KINDS = ['periods', 'books'] as const;
export type CompareKind = (typeof COMPARE_KINDS)[number];
export const TREND_MODES = ['income-expense', 'net', 'tax'] as const;
export type TrendMode = (typeof TREND_MODES)[number];
export const SHOW_BY = ['auto', 'day', 'week', 'month', 'quarter', 'year'] as const;
export type ShowBy = (typeof SHOW_BY)[number];
const SIDES = ['all', 'income', 'expense'] as const;
const PERIOD_KINDS = ['month', 'year', 'cycle', 'custom', 'week', 'quarter'] as const;

/** The settings of the later views; slice a shows the List and keeps the rest as read. */
export interface ReportViewSettings {
  readonly view: (typeof REPORT_VIEWS)[number];
  readonly groupBy: BreakdownKey;
  readonly thenBy: BreakdownKey | 'none';
  readonly compareKind: CompareKind;
  readonly periodA: ReportPeriod | null;
  readonly periodB: ReportPeriod | null;
  readonly bookA: ReportBookPick | null;
  readonly bookB: ReportBookPick | null;
  readonly trendMode: TrendMode;
  readonly showBy: ShowBy;
}

/** The saved form of a whole Custom Report, version 1. */
export interface CustomReportState {
  readonly version: typeof CUSTOM_REPORT_STATE_VERSION;
  readonly filter: ReportFilter;
  readonly view: ReportViewSettings;
}

/** The view settings a new report starts with (D12). */
export const DEFAULT_VIEW_SETTINGS: ReportViewSettings = {
  view: 'list',
  groupBy: 'main-category',
  thenBy: 'none',
  compareKind: 'periods',
  periodA: null,
  periodB: null,
  bookA: null,
  bookB: null,
  trendMode: 'income-expense',
  showBy: 'auto',
};

type Json = Readonly<Record<string, unknown>>;
type Read<T> = (raw: unknown) => T | null;

const isJson = (raw: unknown): raw is Json =>
  typeof raw === 'object' && raw !== null && !Array.isArray(raw);

const readText: Read<string> = (raw) => (typeof raw === 'string' ? raw : null);
const readFlag: Read<boolean> = (raw) => (typeof raw === 'boolean' ? raw : null);

function readOneOf<T extends string>(allowed: readonly T[]): Read<T> {
  return (raw) => allowed.find((item) => item === raw) ?? null;
}

function readResult<T>(parse: (text: string) => Result<T, unknown>): Read<T> {
  return (raw) => {
    const parsed = typeof raw === 'string' ? parse(raw) : null;
    return parsed?.ok ? parsed.value : null;
  };
}

/** Every item must read; one bad item gives null for the list. */
function readList<T>(read: Read<T>): Read<readonly T[]> {
  return (raw) => {
    if (!Array.isArray(raw)) return null;
    const items = (raw as unknown[]).map(read);
    return items.every((item): item is T => item !== null) ? items : null;
  };
}

const readNullable =
  <T>(read: Read<T>): Read<T | null> =>
  (raw) =>
    raw === null ? null : read(raw);

const readBookPick: Read<ReportBookPick> = (raw) =>
  raw === 'home' || raw === 'business' ? raw : readResult(parseBookId)(raw);

/** From <= to; a Week, Month, Quarter or Year is exactly that span (a Cycle or Custom range any). */
function spanFits(kind: (typeof PERIOD_KINDS)[number], from: CivilDate, to: CivilDate): boolean {
  if (compareCivilDates(from, to) > 0) return false;
  const span =
    kind === 'week'
      ? weekOf(from, weekdayOf(from))
      : kind === 'month' || kind === 'quarter' || kind === 'year'
        ? calendarSpanOf(kind, from)
        : null;
  return span === null || (span.from === from && span.to === to);
}

const readPeriod: Read<Period> = (raw) => {
  if (!isJson(raw)) return null;
  if (raw.kind === 'all-time') {
    return raw.from === null && raw.to === null ? { kind: 'all-time', from: null, to: null } : null;
  }
  const kind = readOneOf(PERIOD_KINDS)(raw.kind);
  const from = readResult(parseCivilDate)(raw.from);
  const to = readResult(parseCivilDate)(raw.to);
  if (kind === null || from === null || to === null) return null;
  return spanFits(kind, from, to) ? { kind, from, to } : null;
};

const readReportPeriod: Read<ReportPeriod> = (raw) => {
  if (!isJson(raw)) return null;
  if (raw.kind === 'rolling') {
    const preset = readOneOf(ROLLING_PRESETS)(raw.preset);
    return preset === null ? null : { kind: 'rolling', preset };
  }
  if (raw.kind !== 'fixed') return null;
  const period = readPeriod(raw.period);
  if (period === null) return null;
  if (!('ytd' in raw)) return { kind: 'fixed', period };
  if (raw.ytd !== true) return null;
  // Year to date is a Custom range; on any other span the marker means nothing and is dropped.
  return period.kind === 'custom'
    ? { kind: 'fixed', period, ytd: true }
    : { kind: 'fixed', period };
};

const readTax: Read<ReportTaxChoice> = (raw) => {
  if (!isJson(raw)) return null;
  if (raw.kind === 'any' || raw.kind === 'with' || raw.kind === 'without') {
    return { kind: raw.kind };
  }
  const rateText = readText(raw.rateText);
  return raw.kind === 'rate' && rateText !== null ? { kind: 'rate', rateText } : null;
};

function readFilter(raw: unknown): ReportFilter | null {
  if (!isJson(raw)) return null;
  const period = readReportPeriod(raw.period);
  const books = readList(readBookPick)(raw.books);
  const accountIds = readList(readResult(parseAccountId))(raw.accountIds);
  const side: EntrySide | null = readOneOf(SIDES)(raw.side);
  const categoryIds = readList(readResult(parseCategoryId))(raw.categoryIds);
  const notTheseCategories = readFlag(raw.notTheseCategories);
  const subcategoryIds = readList(readResult(parseCategoryId))(raw.subcategoryIds);
  const noSubcategory = readFlag(raw.noSubcategory);
  const tax = readTax(raw.tax);
  const currencies = readList(readResult(parseCurrencyCode))(raw.currencies);
  const search = readText(raw.search);
  const minAmount = readText(raw.minAmount);
  const maxAmount = readText(raw.maxAmount);
  const typedMarks = readTypedMarks(raw.typedMarks);
  if (
    period === null ||
    books === null ||
    accountIds === null ||
    side === null ||
    categoryIds === null ||
    notTheseCategories === null ||
    subcategoryIds === null ||
    noSubcategory === null ||
    tax === null ||
    currencies === null ||
    search === null ||
    minAmount === null ||
    maxAmount === null
  ) {
    return null;
  }
  return {
    period,
    books,
    accountIds,
    side,
    categoryIds,
    notTheseCategories,
    subcategoryIds,
    noSubcategory,
    tax,
    currencies,
    search,
    minAmount,
    maxAmount,
    ...(typedMarks && { typedMarks }),
  };
}

function readView(raw: unknown): ReportViewSettings | null {
  if (!isJson(raw)) return null;
  const view = readOneOf(REPORT_VIEWS)(raw.view);
  const groupBy = readOneOf(BREAKDOWN_KEYS)(raw.groupBy);
  const thenBy = readOneOf([...BREAKDOWN_KEYS, 'none'] as const)(raw.thenBy);
  const compareKind = readOneOf(COMPARE_KINDS)(raw.compareKind);
  const periodA = readNullable(readReportPeriod)(raw.periodA);
  const periodB = readNullable(readReportPeriod)(raw.periodB);
  const bookA = readNullable(readBookPick)(raw.bookA);
  const bookB = readNullable(readBookPick)(raw.bookB);
  const trendMode = readOneOf(TREND_MODES)(raw.trendMode);
  const showBy = readOneOf(SHOW_BY)(raw.showBy);
  if (
    view === null ||
    groupBy === null ||
    thenBy === null ||
    compareKind === null ||
    (periodA === null && raw.periodA !== null) ||
    (periodB === null && raw.periodB !== null) ||
    (bookA === null && raw.bookA !== null) ||
    (bookB === null && raw.bookB !== null) ||
    trendMode === null ||
    showBy === null
  ) {
    return null;
  }
  return { view, groupBy, thenBy, compareKind, periodA, periodB, bookA, bookB, trendMode, showBy };
}

/** Reads stored view settings (the tab session's copy); null when any field is wrong. */
export const parseReportViewSettings = readView;

/** Reads a stored report; null when it is not version 1 or any field is wrong. */
export function parseCustomReportState(raw: unknown): CustomReportState | null {
  if (!isJson(raw) || raw.version !== CUSTOM_REPORT_STATE_VERSION) return null;
  const filter = readFilter(raw.filter);
  const view = readView(raw.view);
  return filter === null || view === null
    ? null
    : { version: CUSTOM_REPORT_STATE_VERSION, filter, view };
}

/** Reads a report from its saved text; null for no text, text that is not JSON, or a bad state. */
export function parseCustomReportStateText(
  text: string | null | undefined,
): CustomReportState | null {
  if (text === null || text === undefined) return null;
  try {
    return parseCustomReportState(JSON.parse(text) as unknown);
  } catch {
    return null;
  }
}

/** The saved JSON text of a report. */
export const customReportStateJson = (state: CustomReportState): string => JSON.stringify(state);
