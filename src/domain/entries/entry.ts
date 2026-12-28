import type { Account, AccountId } from '../accounts/account';
import type { BookId } from '../books/book';
import type { CategoryId } from '../categories/category';
import type { CivilDate } from '../dates/civil-date';
import type { UtcMillis } from '../dates/instant';
import type { CurrencyCode } from '../money/currency-code';
import type { MinorUnits } from '../money/money';
import { hasIdShape } from '../id-shape';
import { err, ok, type Result } from '../result';
import type { TaxRate } from '../tax/tax-rate';
import type {
  CategoryKind,
  CountableEntry,
  Direction,
  EntryKind,
  EntryStatus,
} from './entry-facts';
import { entryHasTax } from './entry-filter';

export type EntryId = string & { readonly __brand: 'EntryId' };

/** Letters, digits, `-` and `_`, 1 to 64 characters; the only way to make an EntryId from text. */
export function parseEntryId(text: string): Result<EntryId, 'invalid-id'> {
  return hasIdShape(text) ? ok(text as EntryId) : err('invalid-id');
}

export const SCHEDULE_KINDS = ['upcoming', 'repeating', 'subscription'] as const;
export type ScheduleKind = (typeof SCHEDULE_KINDS)[number];

export const REPEAT_UNITS = ['daily', 'weekly', 'monthly', 'yearly'] as const;
export type RepeatUnit = (typeof REPEAT_UNITS)[number];

export const TITLE_MAX = 500;
export const NOTE_MAX = 5000;

/** Every field of 02 §2.4. */
export interface Entry {
  readonly id: EntryId;
  readonly accountId: AccountId | null;
  readonly categoryId: CategoryId | null;
  readonly subcategoryId: CategoryId | null;
  readonly kind: EntryKind;
  readonly direction: Direction;
  readonly status: EntryStatus;
  readonly amount: MinorUnits;
  readonly currency: CurrencyCode;
  readonly occurredOn: CivilDate;
  /** Whole seconds since midnight, 0 to 86_399. */
  readonly timeOfDay: number | null;
  readonly title: string;
  readonly note: string;
  readonly bookId: BookId;
  readonly taxRateId: string | null;
  readonly taxLabel: string | null;
  readonly taxRate: TaxRate | null;
  readonly taxAmount: MinorUnits | null;
  readonly taxIsManual: boolean;
  readonly equivalentAmount: MinorUnits | null;
  readonly equivalentCurrency: CurrencyCode | null;
  readonly transferGroup: string | null;
  readonly loanId: string | null;
  readonly goalId: string | null;
  readonly manualBudgetId: string | null;
  readonly excludedBudgetIds: readonly string[];
  readonly scheduleKind: ScheduleKind | null;
  readonly dueOn: CivilDate | null;
  readonly repeatEvery: number | null;
  readonly repeatUnit: RepeatUnit | null;
  readonly repeatEndOn: CivilDate | null;
  readonly nextOccurrenceCreated: boolean;
  readonly seriesId: string | null;
  readonly seriesOn: CivilDate | null;
  readonly seriesDay: number | null;
  readonly createdAt: UtcMillis;
  readonly updatedAt: UtcMillis;
  /** The Tax Filing a tax payment or refund belongs to (#706); null on every other Entry. */
  readonly taxFilingId: string | null;
  /** A Transfer linked to a Goal takes money out of it (ADR 0057); the same on both halves. */
  readonly goalTakesOut: boolean;
  /** The part of a Loan Payment that is interest or fees; null when there is none, never zero. */
  readonly loanInterestAmount: MinorUnits | null;
}

/** The one no-tax set: every tax field empty. Spread by every place that writes an Entry with no tax. */
export const NO_TAX_FIELDS = {
  taxRateId: null,
  taxLabel: null,
  taxRate: null,
  taxAmount: null,
  taxIsManual: false,
} as const;

/** The fields a new Entry starts with before the user fills anything in: no time, tax, link, schedule or series. Both times are `now`. */
export function entryDefaults(now: UtcMillis) {
  return {
    timeOfDay: null,
    ...NO_TAX_FIELDS,
    equivalentAmount: null,
    equivalentCurrency: null,
    transferGroup: null,
    loanId: null,
    goalId: null,
    manualBudgetId: null,
    excludedBudgetIds: [],
    scheduleKind: null,
    dueOn: null,
    repeatEvery: null,
    repeatUnit: null,
    repeatEndOn: null,
    nextOccurrenceCreated: false,
    seriesId: null,
    seriesOn: null,
    seriesDay: null,
    taxFilingId: null,
    goalTakesOut: false,
    loanInterestAmount: null,
    createdAt: now,
    updatedAt: now,
  } satisfies Partial<Entry>;
}

export interface NewStandardEntryInput {
  readonly id: EntryId;
  readonly account: Account;
  readonly categoryId: CategoryId;
  readonly direction: Direction;
  readonly amount: MinorUnits;
  readonly occurredOn: CivilDate;
  readonly title: string;
  readonly note: string;
  readonly bookId: BookId;
  readonly now: UtcMillis;
}

/** A posted Standard Entry in its Account's currency; every tax, link, schedule and series field is empty. */
export function newStandardEntry(input: NewStandardEntryInput): Entry {
  return {
    id: input.id,
    accountId: input.account.id,
    categoryId: input.categoryId,
    subcategoryId: null,
    kind: 'standard',
    direction: input.direction,
    status: 'posted',
    amount: input.amount,
    currency: input.account.currency,
    occurredOn: input.occurredOn,
    title: input.title,
    note: input.note,
    bookId: input.bookId,
    ...entryDefaults(input.now),
  };
}

/** The facts totals need from an Entry; `tax` is its tax amount, null on a kind without tax. */
export function toCountableEntry(entry: Entry, categoryKind: CategoryKind | null): CountableEntry {
  return {
    amount: entry.amount,
    loanInterestAmount: entry.loanInterestAmount,
    currency: entry.currency,
    direction: entry.direction,
    status: entry.status,
    kind: entry.kind,
    categoryKind,
    tax: entryHasTax(entry) ? entry.taxAmount : null,
  };
}

/** What a row with no title and no Category says. */
export const NO_CATEGORY_LABEL = 'No category';

/** The line that names an Entry in a list: its title, else its Category's name, else "No category". */
export function entryDescription(entry: Pick<Entry, 'title'>, categoryName: string | null): string {
  return entry.title !== '' ? entry.title : (categoryName ?? NO_CATEGORY_LABEL);
}
