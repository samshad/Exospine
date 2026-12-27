/** "Make it a tax payment" (#706): which saved expense can become one, and the row it becomes. */
import type { Account } from '../accounts/account';
import { type BookId, HOME_BOOK_ID } from '../books/book';
import type { Category } from '../categories/category';
import type { UtcMillis } from '../dates/instant';
import { kindOf } from './countable-entries';
import { type Entry, NO_TAX_FIELDS } from './entry';
import { isRefundOf } from './refund';

/** Why an Entry cannot become a tax payment. `has-tax`: the tax in it is the only obstacle. */
export type TaxConvertBlock =
  | 'refund'
  | 'goal'
  | 'loan'
  | 'repeating'
  | 'subscription'
  | 'other-kind'
  | 'not-posted'
  | 'money-in'
  | 'not-expense'
  | 'amount-zero'
  | 'account-closed'
  | 'has-tax';

const TAX_KEYS = Object.keys(NO_TAX_FIELDS) as readonly (keyof typeof NO_TAX_FIELDS)[];
const REPEAT_KEYS = [
  'repeatEvery',
  'repeatUnit',
  'repeatEndOn',
  'seriesId',
  'seriesOn',
  'seriesDay',
] as const;

/** Null when the Entry can become a tax payment; a paid one-time bill can. */
export function canBecomeTaxPayment(
  entry: Entry,
  ctx: { readonly accounts: readonly Account[]; readonly categories: readonly Category[] },
): TaxConvertBlock | null {
  const side = kindOf(ctx.categories)(entry);
  const account = ctx.accounts.find((one) => one.id === entry.accountId);
  const blocks: readonly (readonly [boolean, TaxConvertBlock])[] = [
    [entry.loanId !== null, 'loan'],
    [entry.kind !== 'standard' || entry.transferGroup !== null, 'other-kind'],
    [entry.goalId !== null, 'goal'],
    [entry.scheduleKind === 'subscription', 'subscription'],
    [
      entry.scheduleKind === 'repeating' || REPEAT_KEYS.some((key) => entry[key] !== null),
      'repeating',
    ],
    [entry.status !== 'posted', 'not-posted'],
    [side !== null && isRefundOf(side, entry.direction, entry.amount), 'refund'],
    [entry.direction !== 'outflow', 'money-in'],
    [side !== 'expense', 'not-expense'],
    [entry.amount <= 0, 'amount-zero'],
    [account === undefined || account.isClosed, 'account-closed'],
    // Last, so that it is told only of a row that is otherwise fine.
    [TAX_KEYS.some((key) => entry[key] !== NO_TAX_FIELDS[key]), 'has-tax'],
  ];
  return blocks.find(([blocked]) => blocked)?.[1] ?? null;
}

/**
 * Whether the editor shows the button. In Home only with a period to pick; in a business Book also
 * without one, and on an expense with tax, to say what to do first.
 */
export function showsTaxPaymentButton(
  block: TaxConvertBlock | null,
  bookId: BookId,
  periods: number,
): boolean {
  const business = bookId !== HOME_BOOK_ID;
  if (block === 'has-tax') return business;
  return block === null && (business || periods > 0);
}

/** The tax payment an expense becomes; `updatedAt` is its new stamp. */
export function asTaxPayment(entry: Entry, filingId: string, updatedAt: UtcMillis): Entry {
  return {
    ...entry,
    kind: 'tax-settlement',
    taxFilingId: filingId,
    updatedAt,
    categoryId: null,
    subcategoryId: null,
    manualBudgetId: null,
    excludedBudgetIds: [],
    scheduleKind: null,
    dueOn: null,
    nextOccurrenceCreated: false,
  };
}
