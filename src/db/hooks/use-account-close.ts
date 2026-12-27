import {
  ALL_BOOKS_SCOPE,
  type Account,
  type AccountClosePlan,
  type AccountId,
  type Book,
  bookAfterAccountMove,
  type BookId,
  type Entry,
  halvesFit,
  hasActiveBusinessBook,
  transferHalvesOf,
} from '@/domain';
import { newId } from '@/shared/lib/new-id';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import type { BookMove } from '../repositories/account-close-books';
import {
  type CloseBefore,
  closeAccountStatements,
  type StopNames,
  undoCloseStatements,
} from '../repositories/account-close-statements';
import { listAccounts } from '../repositories/accounts-repository';
import { listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import { listArchivedLoans, listLoans } from '../repositories/loans-repository';
import { getGroupItems, listAllBinItems } from '../repositories/recently-deleted-repository';
import { restoreContext } from '../repositories/recently-deleted-restore';
import { loanRowsBackStatements } from '../repositories/recently-deleted-undo-group';
import { loanRowsOf } from '../repositories/recently-deleted-undo-loans';
import { listWaitingEntries } from '../repositories/schedule-queries';
import { saveKeys } from '../save/save-keys';
import { LEDGER_REFRESH } from './ledger-refresh';
import { queryKeys } from './query-keys';
import { useReadThenWrite } from './read-then-write';

export interface CloseAccountInput {
  account: Account;
  /** The Primary Account before the close; null when none was set. */
  primaryId: AccountId | null;
  /** What happens to the waiting Entries; `EMPTY_CLOSE_PLAN` when there are none. */
  plan: AccountClosePlan;
  /** The one Book in view, or null: a moved Entry's Book when the new Account has no default. */
  viewedBookId: BookId | null;
}

/** The moved Entries that changed Book; `bookName` is null when they went to more than one. */
export interface CloseRebooked {
  readonly count: number;
  readonly bookName: string | null;
}

export interface CloseAccountResult {
  previousPrimary: AccountId | null;
  /** The Recently Deleted group of the stops; the Undo reads it. */
  groupId: string;
  /** What else named the Account before the close; pass it to the Undo. */
  before: CloseBefore;
  /** Null when no Book changed, or while Books are hidden. */
  rebooked: CloseRebooked | null;
}

export interface UndoCloseInput {
  accountId: AccountId;
  previousPrimary: AccountId | null;
  plan: AccountClosePlan;
  groupId: string;
  /** From the close result; left out, Goal items, Loans and Books stay as the close left them. */
  before?: CloseBefore;
}

export interface UndoCloseResult {
  /** How many stopped Installments stayed in Recently Deleted because their Loan has changed. */
  readonly stayed: number;
  /** How many stopped Transfers stayed because their two sides do not match; left out when none. */
  readonly transfers?: number;
}

/** What an Account write that can move rows to or from Recently Deleted refreshes. */
export const ACCOUNT_BIN_REFRESH = [
  ...LEDGER_REFRESH,
  queryKeys.recentlyDeleted,
  queryKeys.devicePreference('primaryAccountId'),
  queryKeys.savedReports,
  queryKeys.devicePreference('customReportLast'),
];

/** The Books that follow their Entries in this plan (02 §4.2.4), from the rows as they are now. */
function bookMoves(
  plan: AccountClosePlan,
  rows: readonly Entry[],
  ctx: Parameters<typeof bookAfterAccountMove>[2],
): BookMove[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return plan.moves.flatMap((move) => {
    const target = ctx.accounts.find((account) => account.id === move.to);
    return move.ids.flatMap((id) => {
      const row = byId.get(id);
      if (row?.accountId !== move.from || target === undefined) return [];
      const to = bookAfterAccountMove(row, target, ctx);
      return to === row.bookId ? [] : [{ id, from: row.bookId, to }];
    });
  });
}

function rebookedBy(moved: readonly BookMove[], books: readonly Book[]): CloseRebooked | null {
  if (moved.length === 0 || !hasActiveBusinessBook(books)) return null;
  const [only, ...others] = new Set(moved.map((move) => move.to));
  const book = others.length === 0 ? books.find((candidate) => candidate.id === only) : undefined;
  return { count: moved.length, bookName: book?.name ?? null };
}

/**
 * Closes the Account with its plan in one write: the moves, the stops and the close succeed or
 * fail together. Reads the names only when something is stopped (the bin titles) or moved (the
 * Books that follow).
 */
export function useCloseAccount(): UseMutationResult<
  CloseAccountResult,
  DbError,
  CloseAccountInput
> {
  return useReadThenWrite(async (client, { account, primaryId, plan, viewedBookId }, now) => {
    const groupId = newId();
    const moving = plan.moves.length > 0;
    const [accounts, categories, books, waiting] = await Promise.all([
      moving || plan.stops.length > 0 ? listAccounts(client) : [],
      plan.stops.length > 0 ? listCategories(client) : [],
      moving ? listBooks(client) : [],
      // Every row the plan moves waits on the closing Account.
      moving
        ? listWaitingEntries(client, {
            scope: ALL_BOOKS_SCOPE,
            dueBy: null,
            kinds: null,
            accountId: account.id,
          })
        : [],
    ]);
    const goalItems = (await listAllBinItems(client)).filter(
      (item) => item.itemType === 'goal' && item.accountIds.includes(account.id),
    );
    const loans = !moving
      ? []
      : (
          await Promise.all([
            listLoans(client, ALL_BOOKS_SCOPE),
            listArchivedLoans(client, ALL_BOOKS_SCOPE),
          ])
        ).flat();
    const viewedBook = books.find((book) => book.id === viewedBookId);
    const rebooks = bookMoves(plan, waiting, { accounts, books, viewedBook });
    const before: CloseBefore = {
      goalItems,
      closedAt: now,
      loanIds: loans.flatMap(({ loan }) => (loan.accountId === account.id ? [loan.id] : [])),
      books: rebooks,
    };
    const names: StopNames = {
      categoryName: (entry) => categories.find((c) => c.id === entry.categoryId)?.name ?? null,
      accountName: (id) => accounts.find((a) => a.id === id)?.name ?? null,
    };
    const result: CloseAccountResult = {
      previousPrimary: primaryId,
      groupId,
      before,
      rebooked: rebookedBy(rebooks, books),
    };
    return {
      key: saveKeys.accountAction(newId()),
      statements: closeAccountStatements(account, primaryId, plan, now, groupId, names, before),
      result,
    };
  }, ACCOUNT_BIN_REFRESH);
}

/**
 * Reverses the close once: reopens, moves back, restores what is still in the stop group. The
 * Account always opens. Two kinds can stay in Recently Deleted and are counted in the result:
 * Installments of a Loan that changed since, and Transfers whose two sides do not match. `onLate`
 * hears the result of an Undo the Save Tracker kept, `onUnchecked` that its check failed three times.
 */
export function useUndoCloseAccount(
  onLate?: (result: UndoCloseResult) => void,
  onUnchecked?: () => void,
): UseMutationResult<UndoCloseResult, DbError, UndoCloseInput> {
  return useReadThenWrite<UndoCloseInput, UndoCloseResult>(
    async (client, { accountId, previousPrimary, plan, groupId, before }, now) => {
      const items = await getGroupItems(client, groupId);
      const others = items.filter((item) => loanRowsOf([item]).length === 0);
      // The Account is still closed here, so `checkRestore` would refuse all: only the match is asked.
      const context = await restoreContext(client, await listAllBinItems(client), others);
      const fitting = others.filter((item) => halvesFit(transferHalvesOf(item), context));
      return {
        key: saveKeys.accountAction(newId()),
        statements: [
          // First: the moves back write to the same Loans, and the guards must not see that.
          ...(await loanRowsBackStatements(client, items, now)),
          ...undoCloseStatements(accountId, previousPrimary, plan, fitting, now, before),
        ],
        result: { stayed: 0 },
      };
    },
    ACCOUNT_BIN_REFRESH,
    async (client, { groupId }, _, { again }) => {
      const left = await again(() => getGroupItems(client, groupId));
      const transfers = left.filter((item) => item.itemType === 'transfer').length;
      return { stayed: loanRowsOf(left).length, ...(transfers > 0 && { transfers }) };
    },
    onLate,
    onUnchecked,
  );
}
