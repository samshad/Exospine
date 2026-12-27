import type { CustomReportSession } from '../model/custom-report-data';
import { idsOfParam } from '../model/summary-data';
import { periodFromParam, periodParam } from '@/components/domain/period/period-param';
import {
  type CivilDate,
  customPeriod,
  EMPTY_REPORT_FILTER,
  type EntrySide,
  parseAccountId,
  parseBookId,
  parseCategoryId,
  parseCivilDate,
  parseCurrencyCode,
  type ReportBookPick,
  type ReportFilter,
  type ReportPeriod,
  type ReportTaxChoice,
  REPORT_VIEWS,
  ROLLING_PRESETS,
  type ReportViewSettings,
} from '@/domain';

const ROLLING_PREFIX = 'rp-';
const YTD_PATTERN = /^ytd-(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})$/;
const CYCLE_PREFIX = 'cycle-';

/** What reading a period from the address needs from the device. */
export interface ReportParamContext {
  readonly cycleStartDay: number;
  readonly today: CivilDate;
}

/**
 * The `period` value for the address: `rp-<preset>` for a rolling value, `ytd-<from>_<to>` for a
 * Year to date range, `cycle-<from>` for every fixed Cycle (never bare `cycle`, which follows
 * today), else the shared period codec.
 */
export function reportPeriodParam(value: ReportPeriod): string {
  if (value.kind === 'rolling') return `${ROLLING_PREFIX}${value.preset}`;
  const { period } = value;
  if (period.kind === 'all-time') return 'all';
  if (value.ytd === true) return `ytd-${period.from}_${period.to}`;
  if (period.kind === 'cycle') return `${CYCLE_PREFIX}${period.from}`;
  return periodParam(period, period.from);
}

/** The period an address value names, or null when it names none. */
export function reportPeriodFromParam(
  param: string | null,
  ctx: ReportParamContext,
): ReportPeriod | null {
  if (param === null) return null;
  if (param.startsWith(ROLLING_PREFIX)) {
    const preset = ROLLING_PRESETS.find((name) => name === param.slice(ROLLING_PREFIX.length));
    return preset === undefined ? null : { kind: 'rolling', preset };
  }
  const ytd = YTD_PATTERN.exec(param);
  if (ytd !== null) {
    const from = parseCivilDate(ytd[1] ?? '');
    const to = parseCivilDate(ytd[2] ?? '');
    const period = from.ok && to.ok ? customPeriod(from.value, to.value) : null;
    return period === null ? null : { kind: 'fixed', period, ytd: true };
  }
  if (param === 'cycle') return null;
  const period = periodFromParam(param, ctx.cycleStartDay, ctx.today);
  return period === null ? null : { kind: 'fixed', period };
}

const idList = (ids: readonly string[]): string | null => (ids.length === 0 ? null : ids.join(','));

function taxParam(tax: ReportTaxChoice): string | null {
  return tax.kind === 'any' ? null : tax.kind;
}

/** Every address key of a report, in order; a key with nothing to say is left out. */
export function reportQuery(filter: ReportFilter, view: ReportViewSettings['view']) {
  const pairs: readonly (readonly [string, string | null])[] = [
    ['period', reportPeriodParam(filter.period)],
    ['books', idList(filter.books)],
    ['accounts', idList(filter.accountIds)],
    ['categories', idList(filter.categoryIds)],
    ['subs', idList(filter.subcategoryIds)],
    ['not', filter.notTheseCategories ? '1' : null],
    ['nosub', filter.noSubcategory ? '1' : null],
    ['side', filter.side === 'all' ? null : filter.side],
    ['tax', taxParam(filter.tax)],
    ['currencies', idList(filter.currencies)],
    ['view', view],
  ];
  return pairs;
}

/** The names a report writes in the address. */
export const REPORT_QUERY_KEYS = reportQuery(EMPTY_REPORT_FILTER, 'list').map(([name]) => name);

function picksOf(value: string | null): ReportBookPick[] {
  const picks: ReportBookPick[] = [];
  for (const text of idsOfParam(value)) {
    if (text === 'home' || text === 'business') picks.push(text);
    else {
      const id = parseBookId(text);
      if (id.ok) picks.push(id.value);
    }
  }
  return picks;
}

function parsed<T>(texts: readonly string[], parse: (text: string) => { ok: boolean; value?: T }) {
  const values: T[] = [];
  for (const text of texts) {
    const result = parse(text);
    if (result.ok && result.value !== undefined) values.push(result.value);
  }
  return values;
}

function sideOf(value: string | null): EntrySide {
  return value === 'income' || value === 'expense' ? value : 'all';
}

function taxOf(value: string | null, rateText: string): ReportTaxChoice {
  if (value === 'with' || value === 'without') return { kind: value };
  return value === 'rate' ? { kind: 'rate', rateText } : { kind: 'any' };
}

/** The view an address names; the List when it names none. */
export function reportViewOf(search: string): ReportViewSettings['view'] {
  const value = new URLSearchParams(search).get('view');
  return REPORT_VIEWS.find((name) => name === value) ?? 'list';
}

/**
 * The report an address holds: ids, choices and dates from `search`, the typed parts from the tab
 * session. Null when the address holds no period (a new report).
 */
export function reportFromSearch(
  search: string,
  typed: CustomReportSession,
  ctx: ReportParamContext,
): ReportFilter | null {
  const params = new URLSearchParams(search);
  const period = reportPeriodFromParam(params.get('period'), ctx);
  if (period === null) return null;
  return {
    period,
    books: picksOf(params.get('books')),
    accountIds: parsed(idsOfParam(params.get('accounts')), parseAccountId),
    side: sideOf(params.get('side')),
    categoryIds: parsed(idsOfParam(params.get('categories')), parseCategoryId),
    notTheseCategories: params.get('not') === '1',
    subcategoryIds: parsed(idsOfParam(params.get('subs')), parseCategoryId),
    noSubcategory: params.get('nosub') === '1',
    tax: taxOf(params.get('tax'), typed.rateText),
    currencies: parsed(idsOfParam(params.get('currencies')), parseCurrencyCode),
    search: typed.search,
    minAmount: typed.minAmount,
    maxAmount: typed.maxAmount,
    ...(typed.typedMarks && { typedMarks: typed.typedMarks }),
  };
}
