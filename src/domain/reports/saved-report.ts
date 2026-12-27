import type { UtcMillis } from '../dates/instant';
import { amountTextInMarks, DEFAULT_MARKS } from '../money/amount-text';
import { findNameClash } from '../name-key';
import { err, ok, type Result } from '../result';
import { plainTaxRateText } from '../tax/tax-rate';
import type { ReportFilter } from './report-filter';
import {
  type CustomReportState,
  customReportStateJson,
  parseCustomReportStateText,
} from './report-state';

/** Branded Saved Report id; only stored ids are ever used. */
export type SavedReportId = string & { readonly __brand: 'SavedReportId' };

/** Non-empty, no leading or trailing spaces; the only way to make a SavedReportId from text. */
export function parseSavedReportId(raw: string): Result<SavedReportId, 'invalid-saved-report-id'> {
  if (raw === '' || raw !== raw.trim()) return err('invalid-saved-report-id');
  return ok(raw as SavedReportId);
}

/** A Custom Report kept under a name, in its place in the list. */
export interface SavedReport {
  readonly id: SavedReportId;
  readonly name: string;
  readonly state: CustomReportState;
  readonly sortOrder: number;
  readonly createdAt: UtcMillis;
  readonly updatedAt: UtcMillis;
}

/** The most Saved Reports a person can keep. */
export const SAVED_REPORTS_MAX = 200;

/** True when `count` Saved Reports already fill the cap, so no more can be added or restored. */
export function savedReportsFull(count: number): boolean {
  return count >= SAVED_REPORTS_MAX;
}

/**
 * Why a name cannot be saved: blank, or already used by another Saved Report (case and outer
 * spaces ignored). `editingId` is the report being renamed, so its own name is fine.
 */
export function savedReportNameProblem(
  name: string,
  reports: readonly SavedReport[],
  editingId: SavedReportId | null,
): 'blank' | 'name-taken' | null {
  if (name.trim() === '') return 'blank';
  return findNameClash(name, reports, editingId) === null ? null : 'name-taken';
}

/** A filter with every id list in one order, so two lists with the same members are equal. */
function sortedLists(filter: ReportFilter): ReportFilter {
  return {
    ...filter,
    books: [...filter.books].sort(),
    accountIds: [...filter.accountIds].sort(),
    categoryIds: [...filter.categoryIds].sort(),
    subcategoryIds: [...filter.subcategoryIds].sort(),
    currencies: [...filter.currencies].sort(),
  };
}

const PLAIN_MARKS = { decimal: '.', thousands: '' };

/** Both bounds and the tax rate in one plain form, so the same one typed in other marks compares equal. */
function plainBounds(filter: ReportFilter): ReportFilter {
  const from = filter.typedMarks ?? DEFAULT_MARKS;
  const { tax } = filter;
  return {
    ...filter,
    tax: tax.kind === 'rate' ? { ...tax, rateText: plainTaxRateText(tax.rateText, from) } : tax,
    minAmount: amountTextInMarks(filter.minAmount, from, PLAIN_MARKS),
    maxAmount: amountTextInMarks(filter.maxAmount, from, PLAIN_MARKS),
    typedMarks: undefined,
  };
}

/** A state in its one canonical form: defaults filled, lists sorted. */
function canonicalState(state: CustomReportState): CustomReportState {
  const read = parseCustomReportStateText(customReportStateJson(state)) ?? state;
  return { ...read, filter: sortedLists(read.filter) };
}

/**
 * True when two states ask the same question: compared in canonical form, never raw JSON, so a
 * state rebuilt from the address equals the one read from the stored row. Typed search, bounds,
 * rate text and every view setting count. While neither side has marks, nobody knows in which
 * marks the bounds were typed, so their texts are compared as they are.
 */
export function sameReportState(a: CustomReportState, b: CustomReportState): boolean {
  const states = [canonicalState(a), canonicalState(b)];
  const marked = states.some((state) => state.filter.typedMarks !== undefined);
  const [textA, textB] = states.map((state) =>
    customReportStateJson(marked ? { ...state, filter: plainBounds(state.filter) } : state),
  );
  return textA === textB;
}

/** True when the report narrows by Tax, groups by Tax rate or trends by Tax (story 127). */
export const hasTaxSettings = (state: CustomReportState): boolean =>
  state.filter.tax.kind !== 'any' ||
  state.view.groupBy === 'tax-rate' ||
  state.view.thenBy === 'tax-rate' ||
  state.view.trendMode === 'tax';
