import type { Account, AccountId } from '../accounts/account';
import { isOnClosedAccount } from '../accounts/account-guards';
import { HOME_BOOK_ID, type Book, type BookId } from '../books/book';
import type { Category, CategoryId } from '../categories/category';
import { findCategoryNameClash } from '../categories/category-names';
import { findBookNameClash } from '../books/book-rules';
import { copyTargets, defaultCopyTarget } from '../entries/entry-copy';
import type { Entry } from '../entries/entry';
import { isRightTransfer } from '../entries/transfer-halves';
import { findNameClash } from '../name-key';
import { type SavedReport, savedReportsFull } from '../reports/saved-report';
import type { TaxFiling } from '../tax/tax-filing';
import { findSameFiling } from '../tax/tax-filing-draft';
import type { TaxRateRecord } from '../tax/tax-rate-record';
import { isWaitingInstallment } from '../loans/installment-changes';
import { inRecentlyDeleted } from './in-recently-deleted';
import type { RecentlyDeletedItem } from './item';
import {
  binnedLoanOf,
  loanRestoreRefusal,
  type LoanRestoreFacts,
  type LoanRestoreStop,
} from './restore-loan';
import { otherPlanRows } from './restore-loan-plans';
import { repairedForRestore } from './restore-repair';

export type ParentKind = 'account' | 'category' | 'subcategory' | 'book' | 'loan';

/** Whether an item can come back, and if not what stops it (ADR 0021). */
export type RestoreCheck =
  | { readonly kind: 'ok' }
  /** The Entry's Account is closed: pick one of `targets` (open, same currency). */
  | {
      readonly kind: 'account-closed';
      readonly targets: readonly Account[];
      readonly preselect: AccountId | null;
    }
  | { readonly kind: 'no-open-account' }
  /** The Entry's Manual Budget is in Recently Deleted: restore both, or the Entry without it. */
  | {
      readonly kind: 'budget-in-recently-deleted';
      readonly budgetItemId: string;
      readonly budgetName: string;
    }
  /** The Entry's Goal is in Recently Deleted: restore both, or the Entry without it. */
  | {
      readonly kind: 'goal-in-recently-deleted';
      readonly goalItemId: string;
      readonly goalName: string;
    }
  /** The Entry's Loan is in Recently Deleted: restore both, or the Entry without it. */
  | {
      readonly kind: 'loan-in-recently-deleted';
      readonly loanItemId: string;
      readonly loanName: string;
    }
  /** The Entry's Loan is gone for good, changed currency or side, archived or settled, or the amount no longer fits it (plan §10 item 11). */
  | { readonly kind: 'loan-refused'; readonly reason: LoanRestoreStop }
  | { readonly kind: 'transfer-half-closed' }
  /** The halves coming back and the live ones would not make one right Transfer (#700). */
  | { readonly kind: 'transfer-mismatch' }
  | { readonly kind: 'parent-in-recently-deleted'; readonly parent: ParentKind }
  | { readonly kind: 'parent-gone'; readonly parent: ParentKind }
  /** A live item of the same kind now holds this name (a Category, Subcategory, Book or Tax Rate). */
  | { readonly kind: 'name-taken'; readonly name: string }
  /** The list already holds the most Saved Reports (D31). */
  | { readonly kind: 'saved-reports-full' }
  /** The same return is on record again. */
  | { readonly kind: 'period-already-filed' };

/** The live rows that a restore is checked against. */
interface LiveRows {
  readonly accounts: readonly Account[];
  readonly categories: readonly Category[];
  readonly books: readonly Book[];
  /** Every Tax Rate, live and archived. */
  readonly taxRates: readonly TaxRateRecord[];
  /** Every live Saved Report. */
  readonly savedReports: readonly SavedReport[];
  /** Every live Tax Filing when a filing is being checked, else empty. */
  readonly taxFilings: readonly TaxFiling[];
  /** The live Loans the Entries in `bin` name. */
  readonly loans: readonly LoanRestoreFacts[];
  /** The live halves in the Transfer groups of the items being checked. */
  readonly transferHalves: readonly Entry[];
}

/** The live rows and the rest of the bin that a restore is checked against. */
export interface RestoreContext extends LiveRows {
  /** Every item now in Recently Deleted. */
  readonly bin: readonly RecentlyDeletedItem[];
}

const OK: RestoreCheck = { kind: 'ok' };

function missing(
  ctx: RestoreContext,
  type: RecentlyDeletedItem['itemType'],
  id: string,
  parent: ParentKind,
): RestoreCheck {
  const inBin = inRecentlyDeleted(ctx.bin, type, id);
  return { kind: inBin ? 'parent-in-recently-deleted' : 'parent-gone', parent };
}

function accountProblem(ctx: RestoreContext, id: AccountId | null): RestoreCheck | null {
  if (id === null || ctx.accounts.some((account) => account.id === id)) return null;
  return missing(ctx, 'account', id, 'account');
}

function categoryProblem(ctx: RestoreContext, entry: Entry): RestoreCheck | null {
  const refs: [CategoryId | null, ParentKind][] = [
    [entry.categoryId, 'category'],
    [entry.subcategoryId, 'subcategory'],
  ];
  for (const [id, parent] of refs) {
    if (id !== null && !ctx.categories.some((category) => category.id === id)) {
      return missing(ctx, 'category', id, parent);
    }
  }
  return null;
}

function bookProblem(ctx: RestoreContext, id: BookId): RestoreCheck | null {
  if (id === HOME_BOOK_ID || ctx.books.some((book) => book.id === id)) return null;
  return missing(ctx, 'book', id, 'book');
}

/** An archived Category or Book is still there, so it counts as present. */
function entryParentProblem(ctx: RestoreContext, entry: Entry): RestoreCheck | null {
  return (
    accountProblem(ctx, entry.accountId) ??
    categoryProblem(ctx, entry) ??
    bookProblem(ctx, entry.bookId)
  );
}

/** Only a Budget in the bin is a choice; one gone for good drops the link on restore. */
function budgetProblem(ctx: RestoreContext, entry: Entry): RestoreCheck | null {
  const binned = ctx.bin.find(
    (item) => item.itemType === 'budget' && item.itemId === entry.manualBudgetId,
  );
  if (binned === undefined) return null;
  return { kind: 'budget-in-recently-deleted', budgetItemId: binned.id, budgetName: binned.title };
}

/** Like `budgetProblem`: only a Goal in the bin is a choice. */
function goalProblem(ctx: RestoreContext, entry: Entry): RestoreCheck | null {
  const binned = ctx.bin.find((item) => item.itemType === 'goal' && item.itemId === entry.goalId);
  if (binned === undefined) return null;
  return { kind: 'goal-in-recently-deleted', goalItemId: binned.id, goalName: binned.title };
}

/** A Loan row: the Loan in the bin is a choice; otherwise the Loan's rules decide (plan §10 item 11). */
function loanProblem(ctx: RestoreContext, entry: Entry): RestoreCheck | null {
  if (entry.loanId === null) return null;
  const binned = binnedLoanOf(ctx.bin, entry);
  if (binned !== undefined) {
    return { kind: 'loan-in-recently-deleted', loanItemId: binned.id, loanName: binned.title };
  }
  const facts = ctx.loans.find(({ loan }) => loan.id === entry.loanId);
  const besidePlan =
    facts !== undefined && isWaitingInstallment(entry) && otherPlanRows([entry], facts).length > 0;
  const reason = loanRestoreRefusal(entry, facts) ?? (besidePlan ? 'other-plan' : null);
  return reason === null ? null : { kind: 'loan-refused', reason };
}

function checkEntry(entry: Entry, ctx: RestoreContext): RestoreCheck {
  const problem = entryParentProblem(ctx, entry);
  if (problem !== null) return problem;
  const loan = loanProblem(ctx, entry);
  // A Loan rule stops the restore whatever the Account; only the choice waits for the other checks.
  if (loan?.kind === 'loan-refused') return loan;
  if (!isOnClosedAccount(entry, ctx.accounts))
    return budgetProblem(ctx, entry) ?? goalProblem(ctx, entry) ?? loan ?? OK;
  // A Balance Correction never moves to another Account: it would make that balance wrong (ADR 0021).
  if (entry.kind === 'balance-correction') return { kind: 'no-open-account' };
  const targets = copyTargets(entry, ctx.accounts);
  if (targets.length === 0) return { kind: 'no-open-account' };
  // Picking an Account would bring the row back without its Loan, so the Loan comes back first.
  if (loan !== null) return { kind: 'parent-in-recently-deleted', parent: 'loan' };
  return { kind: 'account-closed', targets, preselect: defaultCopyTarget(targets) };
}

/** The Transfer halves an item would bring back: a Transfer's own, or those in a Goal. */
export function transferHalvesOf({ payload }: RecentlyDeletedItem): readonly Entry[] {
  if (payload.type === 'transfer') return payload.halves;
  if (payload.type !== 'goal') return [];
  return payload.entries.filter((entry) => entry.transferGroup !== null);
}

/** Whether each group `coming` joins stays one half alone, or one right pair. */
export function halvesFit(coming: readonly Entry[], ctx: RestoreContext): boolean {
  return coming.every(({ transferGroup }) => {
    const all = [...ctx.transferHalves, ...coming];
    const joined = all.filter((half) => half.transferGroup === transferGroup);
    const [half, pair, ...more] = new Map(joined.map((row) => [row.id, row])).values();
    if (half === undefined || pair === undefined) return true;
    return more.length === 0 && isRightTransfer(half, pair);
  });
}

const MISMATCH: RestoreCheck = { kind: 'transfer-mismatch' };

function checkTransfer(halves: readonly Entry[], ctx: RestoreContext): RestoreCheck {
  for (const half of halves) {
    const problem = entryParentProblem(ctx, half);
    if (problem !== null) return problem;
  }
  const closed = halves.some((half) => isOnClosedAccount(half, ctx.accounts));
  if (closed) return { kind: 'transfer-half-closed' };
  return halvesFit(halves, ctx) ? OK : MISMATCH;
}

function checkCategory(category: Category, ctx: RestoreContext): RestoreCheck {
  if (ctx.categories.some((live) => live.id === category.id)) {
    return { kind: 'name-taken', name: category.name };
  }
  const { parentId } = category;
  if (parentId !== null && !ctx.categories.some((live) => live.id === parentId)) {
    return missing(ctx, 'category', parentId, 'category');
  }
  const clash = findCategoryNameClash(
    { id: category.id, name: category.name, parentId },
    ctx.categories,
  );
  return clash === null ? OK : { kind: 'name-taken', name: category.name };
}

/**
 * A filing of all business Books, or of an archived Book, has nothing missing. Its own id is live
 * once the same return was filed again, which took it.
 */
function checkTaxFiling(filing: TaxFiling, ctx: RestoreContext): RestoreCheck {
  const isLive = ctx.taxFilings.some((live) => live.id === filing.id);
  if (isLive || findSameFiling(filing, ctx.taxFilings, ctx.books) !== null) {
    return { kind: 'period-already-filed' };
  }
  return (filing.bookId === null ? null : bookProblem(ctx, filing.bookId)) ?? OK;
}

/** What restoring this item would meet now. An Account item always returns ok (a missing or archived defaultBookId is cleared on restore). */
export function checkRestore(item: RecentlyDeletedItem, ctx: RestoreContext): RestoreCheck {
  const { payload } = repairedForRestore(item, ctx.categories);
  switch (payload.type) {
    case 'entry':
      return checkEntry(payload.entry, ctx);
    case 'transfer':
      return checkTransfer(payload.halves, ctx);
    case 'account':
    case 'budget':
    case 'loan':
      return OK;
    case 'goal':
      return halvesFit(transferHalvesOf(item), ctx) ? OK : MISMATCH;
    case 'book': {
      const clash = findBookNameClash(payload.book.name, ctx.books, payload.book.id);
      return clash === null ? OK : { kind: 'name-taken', name: payload.book.name };
    }
    case 'category':
      return checkCategory(payload.category, ctx);
    case 'tax-rate': {
      const { taxRate } = payload;
      return findNameClash(taxRate.name, ctx.taxRates, taxRate.id) === null
        ? OK
        : { kind: 'name-taken', name: taxRate.name };
    }
    case 'tax-filing':
      return checkTaxFiling(payload.filing, ctx);
    case 'saved-report': {
      const { report } = payload;
      if (findNameClash(report.name, ctx.savedReports, null) !== null) {
        return { kind: 'name-taken', name: report.name };
      }
      return savedReportsFull(ctx.savedReports.length) ? { kind: 'saved-reports-full' } : OK;
    }
  }
}
