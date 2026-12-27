import {
  type AccountId,
  type BookId,
  type BulkSkipReason,
  type EditorMode,
  type Entry,
  ENTRY_KINDS,
  type EntryFilterType,
  type EntryKind,
  isLoanKind,
  type ResolutionBlock,
} from '@/domain';

import { made } from './overview-fixture';

/** What one kind of Entry does under every rule that could count, move or change it. */
export interface KindDecision {
  /** A real row of this kind carries a Category. */
  readonly category: boolean;
  /** Income or Expense, with a Category: totals, Reports, Account period. */
  readonly side: boolean;
  /** In a return's figures, and able to carry tax. */
  readonly inReturn: boolean;
  readonly taxed: boolean;
  /** A Budget with no Category chosen counts it: `bare` by default, `all` with every opt-in. */
  readonly budget: { readonly bare: boolean; readonly all: boolean };
  /** It may wait to be paid and repeat. */
  readonly scheduled: boolean;
  /** Why a waiting row of it cannot be paid. */
  readonly block: ResolutionBlock | null;
  /** The Entry type choice that shows it; null is none. */
  readonly filterType: EntryFilterType | null;
  /** Why a bulk action leaves a Posted row on an open Account out; null writes it. */
  readonly bulk: {
    readonly category: BulkSkipReason | null;
    readonly account: BulkSkipReason | null;
    readonly book: BulkSkipReason | null;
    readonly delete: BulkSkipReason | null;
    readonly copy: BulkSkipReason | null;
  };
  readonly editor: EditorMode;
  readonly goal: boolean;
  /** The word in a CSV file's Kind cell that imports it; null when an import refuses it. */
  readonly csvWord: string | null;
}

const loanBulk = {
  category: 'loan',
  account: 'loan',
  book: 'loan',
  delete: null,
  copy: 'loan',
} as const;

/**
 * One decision per kind. A new kind has none here, so `every kind has a decision` turns red until
 * someone says what each rule does with it.
 */
export const KIND_DECISIONS: Readonly<Record<EntryKind, KindDecision>> = {
  standard: {
    category: true,
    side: true,
    inReturn: true,
    taxed: true,
    budget: { bare: true, all: true },
    scheduled: true,
    block: null,
    filterType: 'normal',
    bulk: { category: null, account: null, book: null, delete: null, copy: 'not-closed' },
    editor: 'standard',
    goal: true,
    csvWord: 'standard',
  },
  transfer: {
    category: false,
    side: false,
    inReturn: false,
    taxed: false,
    budget: { bare: false, all: false },
    scheduled: true,
    block: null,
    filterType: 'transfer',
    bulk: {
      category: 'transfer',
      account: 'transfer',
      book: 'transfer',
      delete: null,
      copy: 'transfer',
    },
    editor: 'transfer',
    goal: true,
    csvWord: 'transfer',
  },
  'balance-correction': {
    category: false,
    side: false,
    inReturn: false,
    taxed: false,
    budget: { bare: false, all: true },
    scheduled: false,
    block: 'balance-correction',
    filterType: 'balance-correction',
    bulk: {
      category: 'balance-correction',
      account: 'balance-correction',
      book: null,
      delete: null,
      copy: 'balance-correction',
    },
    editor: 'balance-correction',
    goal: false,
    csvWord: 'balance_correction',
  },
  'loan-principal': {
    category: false,
    side: false,
    inReturn: false,
    taxed: false,
    budget: { bare: false, all: true },
    scheduled: false,
    block: 'loan-row',
    filterType: 'loan',
    bulk: loanBulk,
    editor: 'standard',
    goal: false,
    csvWord: null,
  },
  'loan-payment': {
    category: true,
    side: true,
    inReturn: true,
    taxed: false,
    budget: { bare: false, all: true },
    scheduled: true,
    block: null,
    filterType: 'loan',
    bulk: loanBulk,
    editor: 'standard',
    goal: false,
    csvWord: null,
  },
  'loan-forgiveness': {
    category: true,
    side: true,
    inReturn: false,
    taxed: false,
    budget: { bare: false, all: true },
    scheduled: false,
    block: 'loan-row',
    filterType: 'loan',
    bulk: loanBulk,
    editor: 'standard',
    goal: false,
    csvWord: null,
  },
  // Money to or from the tax office (#706): it moves the Account and is in no other figure.
  'tax-settlement': {
    category: false,
    side: false,
    inReturn: false,
    taxed: false,
    budget: { bare: false, all: false },
    scheduled: false,
    block: 'tax-payment',
    filterType: 'tax-settlement',
    bulk: {
      category: 'tax-payment',
      account: null,
      book: null,
      delete: null,
      copy: 'tax-payment',
    },
    editor: 'tax-settlement',
    goal: false,
    csvWord: 'tax_settlement',
  },
};

export const EVERY_KIND: readonly (readonly [EntryKind, KindDecision])[] = ENTRY_KINDS.map(
  (kind) => [kind, KIND_DECISIONS[kind]],
);

export const OTHER_ACCOUNT = 'acc-other' as AccountId;

/**
 * A Posted 12.00 outflow of `kind` on "Cash" in the middle of December 2026, linked as that kind
 * really is (a Loan, a Transfer group) but with no Category unless `over` gives one.
 */
export function ofKind(kind: EntryKind, over: Partial<Entry> = {}, id = `k-${kind}`): Entry {
  return made(id, '2026-12-12', {
    kind,
    categoryId: null,
    bookId: 'home' as BookId,
    loanId: isLoanKind(kind) ? 'loan-1' : null,
    transferGroup: kind === 'transfer' ? `tg-${id}` : null,
    ...over,
  });
}

/** `ofKind` with the Category a real row of the kind carries. */
export function realOfKind(kind: EntryKind, over: Partial<Entry> = {}, id = `k-${kind}`): Entry {
  const categoryId = KIND_DECISIONS[kind].category
    ? ('cat-groceries' as Entry['categoryId'])
    : null;
  return ofKind(kind, { categoryId, ...over }, id);
}
